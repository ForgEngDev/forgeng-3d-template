import {VERSION} from "./contracts.ts";
import type {RenderTile} from "./geometry.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import {CHUNKS_PER_SIDE, CHUNK_SIZE, WEST, NORTH} from "./terrain.ts";

export const SECTOR_SPAN = 2 * CHUNK_SIZE;
export const SECTORS_PER_SIDE = CHUNKS_PER_SIDE / 2;

// A release declares every renderer layer, including empty ones. Keep this table
// checked against the generator's type without loading its geometry code here.
const layerNames = {
  sportsTrack:true, sportsCourts:true, sportsField:true, sportsPaint:true, sportsStone:true, villaPaving:true,
  structures:true, tunnelExterior:true, tunnelLights:true, tunnelLining:true, roadDividers:true, tunnelDividers:true,
  tunnelAsphalt:true, motorwayAsphalt:true, waterfrontAsphalt:true, waterfrontWalk:true, waterfrontConcrete:true,
  railBallast:true, railSteel:true, railConcrete:true, railCanopies:true, railTrackbed:true, railEarth:true, railOverhead:true,
  boundaryFence:true, safetyRail:true, sidewalkGuards:true, cityCrossings:true, plazas:true, gardens:true, sidewalks:true, sidewalkJoints:true,
  curbs:true, streetBed:true, roads:true, shoulders:true, access:true, marks:true, parcels:true, zones:true, rejected:true, park:true
} satisfies Record<keyof PackedSurfaces,true>;

export const ISLAND_SURFACE_LAYERS = Object.freeze(Object.keys(layerNames) as (keyof PackedSurfaces)[]);
export function validateIslandLayers(layers: unknown): void {
  if (!Array.isArray(layers) || layers.length !== ISLAND_SURFACE_LAYERS.length ||
      !ISLAND_SURFACE_LAYERS.every(layer => layers.includes(layer))) {
    throw Error("Incomplete island surface layer catalog");
  }
}

export interface IslandSectorEntry {
  id: string;
  url: string;
  bytes: number;
  col: number;
  row: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface IslandSectorManifest {
  format: 1;
  version: string;
  originX: number;
  originZ: number;
  span: number;
  extrasUrl: string;
  terrainLod?: {url:string;bytes:number};
  surfaceLayers: (keyof PackedSurfaces)[];
  sectors: IslandSectorEntry[];
}

type SectorCut = NonNullable<RenderTile["cuts"]>[number] & {sectorCutId: number};
export interface SectorRenderTile extends RenderTile {
  cuts?: SectorCut[];
}

export interface IslandSectorPacket {
  format: 1;
  id: string;
  tiles: {index: number; tile: SectorRenderTile}[];
  surfaces: Partial<PackedSurfaces>;
}

export async function readIslandSectorManifest(url: URL, signal: AbortSignal): Promise<IslandSectorManifest> {
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error("Island sectors HTTP " + response.status);
  const manifest: IslandSectorManifest = await response.json();
  if (manifest.format !== 1 || manifest.version !== VERSION ||
      manifest.originX !== WEST || manifest.originZ !== NORTH || manifest.span !== SECTOR_SPAN ||
      typeof manifest.extrasUrl !== "string" ||
      !Array.isArray(manifest.sectors) || manifest.sectors.length !== SECTORS_PER_SIDE ** 2) {
    throw Error("Incompatible island sector manifest");
  }
  validateIslandLayers(manifest.surfaceLayers);
  if(manifest.terrainLod!==undefined && (!manifest.terrainLod ||
    !/^island-terrain-lod-[a-f0-9]{20}\.bin$/.test(manifest.terrainLod.url) ||
    !Number.isSafeInteger(manifest.terrainLod.bytes) || manifest.terrainLod.bytes<=0)){
    throw Error("Invalid island terrain LOD descriptor");
  }
  const ids = new Set<string>();
  for (const entry of manifest.sectors) {
    if (!Number.isInteger(entry.col) || !Number.isInteger(entry.row) ||
        entry.col < 0 || entry.col >= SECTORS_PER_SIDE || entry.row < 0 || entry.row >= SECTORS_PER_SIDE ||
        entry.id !== entry.col + "_" + entry.row || ids.has(entry.id) ||
        ![entry.minX, entry.maxX, entry.minZ, entry.maxZ].every(Number.isFinite) ||
        entry.minX > entry.maxX || entry.minZ > entry.maxZ ||
        typeof entry.url !== "string" || !(entry.bytes > 0)) throw Error("Invalid island sector entry");
    ids.add(entry.id);
  }
  return manifest;
}

function validGeometry(tile: RenderTile) {
  return tile.positions instanceof Float32Array && tile.normals instanceof Float32Array &&
    tile.uvs instanceof Float32Array && tile.indices instanceof Uint32Array &&
    tile.positions.length % 3 === 0 && tile.positions.length === tile.normals.length &&
    tile.positions.length / 3 * 2 === tile.uvs.length && tile.indices.length % 3 === 0;
}

export function validateIslandSector(packet: IslandSectorPacket, entry: IslandSectorEntry): void {
  if (packet.format !== 1 || packet.id !== entry.id || packet.tiles?.length !== 4 || !packet.surfaces) {
    throw Error("Incompatible island sector " + entry.id);
  }
  const indices = new Set<number>();
  for (const {index, tile} of packet.tiles) {
    const col = index % CHUNKS_PER_SIDE, row = Math.floor(index / CHUNKS_PER_SIDE);
    if (!Number.isInteger(index) || indices.has(index) || Math.floor(col/2) !== entry.col ||
        Math.floor(row/2) !== entry.row || !validGeometry(tile) ||
        tile.positions[0] !== WEST + col * CHUNK_SIZE || tile.positions[2] !== NORTH + row * CHUNK_SIZE) {
      throw Error("Invalid terrain in sector " + entry.id);
    }
    indices.add(index);
  }
  for (const [layer,patches] of Object.entries(packet.surfaces)) {
    if (!Object.hasOwn(layerNames,layer) || !Array.isArray(patches) || !patches.every(validGeometry)) {
      throw Error("Invalid streets in sector " + entry.id);
    }
  }
}
