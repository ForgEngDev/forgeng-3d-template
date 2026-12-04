import {readPacket} from "./islandPacket.ts";
import {readIslandSector} from "./readIslandSector.ts";
import {groundTransferSnapshot, preferCachedGround} from "./groundTransfers.ts";
import {readIslandSectorManifest, validateIslandSector, type IslandSectorPacket, type SectorRenderTile} from "./islandSectors.ts";
import type {RenderTile} from "./geometry.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import {CHUNKS_PER_SIDE} from "./terrain.ts";
import type {buildWorkerGroundExtras} from "./workerGround.ts";

type GroundExtras = ReturnType<typeof buildWorkerGroundExtras>;

/** Restore the full-resolution geometry, including the tile ordering used by water and collision. */
export async function readSectorGround(url: URL, pageTransfers?: () => Promise<ReturnType<typeof groundTransferSnapshot>>, signal?:AbortSignal) {
  const controller = new AbortController();
  const lifetime=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  const fileSignal = (bytes = 0) => AbortSignal.any([lifetime,
    AbortSignal.timeout(Math.max(60000, Math.ceil(bytes / 128)))]);
  const manifest = await readIslandSectorManifest(url, fileSignal());
  const transfers = pageTransfers ? await pageTransfers() : [];
  const cacheOnly = preferCachedGround(url, manifest.sectors, transfers.concat(groundTransferSnapshot(url)), performance.timeOrigin,
    (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection);
  const request: RequestInit = cacheOnly
    ? {priority: "low", mode: "same-origin", cache: "only-if-cached"}
    : {priority: "low"};
  const tiles = new Array<RenderTile>(CHUNKS_PER_SIDE ** 2);
  const sharedCuts = new Map<number, NonNullable<SectorRenderTile["cuts"]>[number]>();
  const bySector = new Array<IslandSectorPacket["surfaces"]>(manifest.sectors.length);
  let loadedTiles = 0;
  // Keep the large decoded buffers bounded. A separate pool lets the small
  // sector packets use idle network capacity without queuing behind them.
  const small:number[]=[],large:number[]=[];
  manifest.sectors.forEach(({bytes},index)=>(bytes<=256*1024?small:large).push(index));
  large.sort((a,b)=>manifest.sectors[b].bytes-manifest.sectors[a].bytes);

  async function loadSector(index:number) {
    lifetime.throwIfAborted();
    const entry = manifest.sectors[index];
    const packet = await readIslandSector(new URL(entry.url, url), fileSignal(entry.bytes), request);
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
  }
  function loadSectors(queue:number[],workers:number) {
    let next=0;
    return Promise.all(Array.from({length:Math.min(workers,queue.length)},async()=>{
      while(next<queue.length)await loadSector(queue[next++]);
    }));
  }
  try {
    // Keep only a few compressed and decoded input buffers alive at once.
    const [extras] = await Promise.all([
      readPacket<GroundExtras>(new URL(manifest.extrasUrl, url), fileSignal(), request),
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
    return {renderTiles: tiles, packed, ...extras};
  } catch (error) {
    if (cacheOnly) return null;
    throw error;
  } finally {
    controller.abort();
  }
}
