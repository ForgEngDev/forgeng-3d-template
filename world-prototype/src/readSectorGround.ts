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
  const request = {priority:"high",maxIdleMs:60000} as const;
  const lod=manifest.terrainLod;
  const extrasUrl=new URL(manifest.extrasUrl,url);
  const lodUrl=lod?new URL(lod.url,url):undefined;
  const sectorUrls=manifest.sectors.map(entry=>new URL(entry.url,url));
  const tiles = new Array<RenderTile>(CHUNKS_PER_SIDE ** 2);
  const sharedCuts = new Map<number, NonNullable<SectorRenderTile["cuts"]>[number]>();
  const bySector = new Array<IslandSectorPacket["surfaces"]>(manifest.sectors.length);
  let loadedTiles = 0;
  let packets=0,bytes=0;
  let workerMeasuredFiles=0,workerCachedFiles=0,workerEncodedBytes=0,workerNetworkBytes=0,workerCachedBytes=0;
  const total=manifest.sectors.length;
  const update=()=>report?.({task:"sectors",loaded:packets,total,bytes,detail:`${packets} / ${total} zona · veličina paketa`});
  update();
  // Decode sectors in parallel across a small pool of nested workers so gzip,
  // msgpackr, and delta-word decoding saturate multiple CPU cores instead of blocking one.
  type PoolWorker = {
    worker: Worker;
    call: (sectorUrl: string) => Promise<{
      packet: IslandSectorPacket;
      transfer?: {encodedBytes: number; networkBytes: number; cachedBytes: number; cached: boolean};
    }>;
  };
  const pool: PoolWorker[] = [];
  if (typeof Worker !== "undefined") {
    const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency || 4) : 4;
    const poolCount = Math.min(2, Math.max(1, cores - 2));
    for (let w = 0; w < poolCount; w++) {
      try {
        const worker = new Worker(new URL("./packetDecode.worker.ts", import.meta.url), {type: "module"});
        let nextId = 1;
        const pending = new Map<number, {
          resolve: (value: {packet: IslandSectorPacket; transfer?: {encodedBytes: number; networkBytes: number; cachedBytes: number; cached: boolean}}) => void;
          reject: (reason: unknown) => void;
        }>();
        worker.onmessage = (event: MessageEvent) => {
          const data = event.data as {
            id: number;
            ok: boolean;
            packet?: IslandSectorPacket;
            transfer?: {encodedBytes: number; networkBytes: number; cachedBytes: number; cached: boolean};
            error?: string;
          };
          const slot = pending.get(data.id);
          if (!slot) return;
          pending.delete(data.id);
          if (data.ok && data.packet) slot.resolve({packet: data.packet, transfer: data.transfer});
          else slot.reject(new Error(data.error ?? "Sector worker decode failed"));
        };
        worker.onerror = (err) => {
          for (const slot of pending.values()) slot.reject(new Error(err.message || "Sector worker error"));
          pending.clear();
        };
        pool.push({
          worker,
          call(sectorUrl: string) {
            return new Promise((resolve, reject) => {
              if (lifetime.aborted) { reject(lifetime.reason); return; }
              const id = nextId++;
              const onAbort = () => {
                if (pending.delete(id)) reject(lifetime.reason);
              };
              lifetime.addEventListener("abort", onAbort, {once: true});
              pending.set(id, {
                resolve: (value) => { lifetime.removeEventListener("abort", onAbort); resolve(value); },
                reject: (reason) => { lifetime.removeEventListener("abort", onAbort); reject(reason); },
              });
              worker.postMessage({type: "sector", id, url: sectorUrl, priority: request.priority, maxIdleMs: request.maxIdleMs});
            });
          },
        });
      } catch {
        break;
      }
    }
  }
  // Keep the large decoded buffers bounded. A separate pool lets the small
  // sector packets use idle network capacity without queuing behind them.
  const small:number[]=[],large:number[]=[];
  manifest.sectors.forEach(({bytes},index)=>(bytes<=256*1024?small:large).push(index));
  large.sort((a,b)=>manifest.sectors[b].bytes-manifest.sectors[a].bytes);

  async function loadSector(index:number, poolWorker?:PoolWorker) {
    lifetime.throwIfAborted();
    const entry = manifest.sectors[index];
    const packet = await read(sectorUrls[index], async () => {
      if (poolWorker) {
        const result = await poolWorker.call(sectorUrls[index].href);
        if (result.transfer) {
          workerMeasuredFiles++;
          if (result.transfer.cached) workerCachedFiles++;
          workerEncodedBytes += result.transfer.encodedBytes;
          workerNetworkBytes += result.transfer.networkBytes;
          workerCachedBytes += result.transfer.cachedBytes;
        }
        return result.packet;
      }
      return readIslandSector(sectorUrls[index],lifetime,request);
    });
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
  function loadSectors(queue:number[],workers:number,workerOffset=0) {
    let next=0;
    return Promise.all(Array.from({length:Math.min(workers,queue.length)},async(_,slot)=>{
      const poolWorker = pool.length ? pool[(workerOffset + slot) % pool.length] : undefined;
      while(next<queue.length)await loadSector(queue[next++], poolWorker);
    }));
  }
  try {
    // Keep concurrency aligned with HTTP/1.1's 6-connection browser cap so large sectors
    // and island-models.bin don't suffer head-of-line socket starvation.
    const largeConcurrency = 3;
    const smallConcurrency = 3;
    const [extras,terrainLod] = await Promise.all([
      read(extrasUrl,()=>readPacket<GroundExtras>(extrasUrl,lifetime,request)),
      lod&&lodUrl?read(lodUrl,()=>readPacket<TerrainLodPacket>(lodUrl,lifetime,request)).then(packet=>{
        if(packet?.format!==1 || !Array.isArray(packet.batches))throw Error("Invalid island terrain LOD packet");
        bytes+=lod.bytes;update();
        return packet.batches;
      }):undefined,
      loadSectors(large,largeConcurrency,0),
      loadSectors(small,smallConcurrency,1),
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
      const localFiles=[url.href,extrasUrl.href];
      if(lodUrl)localFiles.push(lodUrl.href);
      if(!pool.length)localFiles.push(...sectorUrls.map(sector=>sector.href));
      const localTransfers=startupTransfers(localFiles,started);
      const expectedFiles=2+(lodUrl?1:0)+sectorUrls.length;
      const transfers=pool.length?{
        expectedFiles,
        measuredFiles:localTransfers.measuredFiles+workerMeasuredFiles,
        cachedFiles:localTransfers.cachedFiles+workerCachedFiles,
        encodedBytes:localTransfers.encodedBytes+workerEncodedBytes,
        networkBytes:localTransfers.networkBytes+workerNetworkBytes,
        cachedBytes:localTransfers.cachedBytes+workerCachedBytes,
      }:localTransfers;
      report({task:"sectors",transfers,bytes:transfers.measuredFiles===transfers.expectedFiles?transfers.encodedBytes:bytes});
    }
    return {renderTiles: tiles, packed, terrainLod, ...extras};
  } finally {
    controller.abort();
    for (const item of pool) item.worker.terminate();
  }
}
