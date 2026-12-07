import {readPacket} from "./islandPacket.ts";
import {readIslandSector} from "./readIslandSector.ts";
import {retrySectorFile} from "./sectorRecovery.ts";
import {readIslandSectorManifest, validateIslandSector, type IslandSectorPacket, type SectorRenderTile} from "./islandSectors.ts";
import type {RenderTile} from "./geometry.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import {CHUNKS_PER_SIDE} from "./terrain.ts";
import type {buildWorkerGroundExtras} from "./workerGround.ts";
import type {StartupReporter} from "./startupProgress.ts";
import type {TerrainLodPacket} from "./terrainLod.ts";
import {startupTransfers} from "./startupTransfers.ts";

type GroundExtras = ReturnType<typeof buildWorkerGroundExtras>;

/** Restore the full-resolution geometry, including the tile ordering used by water and collision. */
export async function readSectorGround(url: URL, signal?:AbortSignal,report?:StartupReporter) {
  const started=performance.now();
  const controller = new AbortController();
  const lifetime=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  function read<T>(file:URL,load:()=>Promise<T>){
    return retrySectorFile(file,lifetime,load,detail=>report?.({task:"sectors",detail}));
  }
  const manifest = await read(url,()=>readIslandSectorManifest(url,
    AbortSignal.any([lifetime,AbortSignal.timeout(60000)])));
  const request = {priority:"low",maxIdleMs:60000} as const;
  const lod=manifest.terrainLod;
  const extrasUrl=new URL(manifest.extrasUrl,url);
  const lodUrl=lod?new URL(lod.url,url):undefined;
  const sectorUrls=manifest.sectors.map(entry=>new URL(entry.url,url));
  const tiles = new Array<RenderTile>(CHUNKS_PER_SIDE ** 2);
  const sharedCuts = new Map<number, NonNullable<SectorRenderTile["cuts"]>[number]>();
  const bySector = new Array<IslandSectorPacket["surfaces"]>(manifest.sectors.length);
  let loadedTiles = 0;
  let packets=0,bytes=0;
  const total=manifest.sectors.length;
  const update=()=>report?.({task:"sectors",loaded:packets,total,bytes,detail:`${packets} / ${total} zona · veličina paketa`});
  update();
  // Keep the large decoded buffers bounded. A separate pool lets the small
  // sector packets use idle network capacity without queuing behind them.
  const small:number[]=[],large:number[]=[];
  manifest.sectors.forEach(({bytes},index)=>(bytes<=256*1024?small:large).push(index));
  large.sort((a,b)=>manifest.sectors[b].bytes-manifest.sectors[a].bytes);

  async function loadSector(index:number) {
    lifetime.throwIfAborted();
    const entry = manifest.sectors[index];
    const packet = await read(sectorUrls[index],()=>readIslandSector(sectorUrls[index],lifetime,request));
    validateIslandSector(packet, entry);
    for (const {index: tileIndex, tile} of packet.tiles) {
      if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= tiles.length || tiles[tileIndex]) {
        throw Error("Island sector tile index mismatch");
      }
      // Adjacent terrain batches share excavation masks. Restore that identity across files
      // so their overview meshes apply each cut exactly once.
      if (tile.cuts) {
        for (let i = 0; i < tile.cuts.length; i++) {
          const cut = tile.cuts[i], id = cut.sectorCutId;
          if (!Number.isSafeInteger(id) || id < 0) throw Error("Island sector missing excavation index");
          const shared = sharedCuts.get(id);
          if (shared) tile.cuts[i] = shared;
          else sharedCuts.set(id, cut);
        }
      }
      tiles[tileIndex] = tile;
      loadedTiles++;
    }
    bySector[index] = packet.surfaces;
    packets++;bytes+=entry.bytes;
    if(packets%8===0||packets===total)update();
  }
  function loadSectors(queue:number[],workers:number) {
    let next=0;
    return Promise.all(Array.from({length:Math.min(workers,queue.length)},async()=>{
      while(next<queue.length)await loadSector(queue[next++]);
    }));
  }
  try {
    // Keep only a few compressed and decoded input buffers alive at once.
    const [extras,terrainLod] = await Promise.all([
      read(extrasUrl,()=>readPacket<GroundExtras>(extrasUrl,lifetime,request)),
      lod&&lodUrl?read(lodUrl,()=>readPacket<TerrainLodPacket>(lodUrl,lifetime,request)).then(packet=>{
        if(packet?.format!==1 || !Array.isArray(packet.batches))throw Error("Invalid island terrain LOD packet");
        bytes+=lod.bytes;update();
        return packet.batches;
      }):undefined,
      loadSectors(large,3),
      loadSectors(small,6),
    ]);
    if (loadedTiles !== tiles.length || !Array.isArray(extras.plants) ||
      !(extras.walkGrid?.patches instanceof Float64Array) || !(extras.walkGrid.cells instanceof Map)) {
      throw Error("Incomplete island ground data");
    }
    const packed = {} as PackedSurfaces;
    for (const layer of manifest.surfaceLayers) {
      packed[layer] = bySector.flatMap(sector => sector[layer] ?? []);
    }
    if(report){
      const files=[url.href,extrasUrl.href,...sectorUrls.map(sector=>sector.href)];
      if(lodUrl)files.push(lodUrl.href);
      const transfers=startupTransfers(files,started);
      report({task:"sectors",transfers,bytes:transfers.measuredFiles===transfers.expectedFiles?transfers.encodedBytes:bytes});
    }
    return {renderTiles: tiles, packed, terrainLod, ...extras};
  } finally {
    controller.abort();
  }
}
