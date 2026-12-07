import {createHash} from "node:crypto";
import {mkdirSync, readFileSync, unlinkSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
import {Packr, Unpackr} from "msgpackr";
import {prepareSurfaces, terrainTileStream} from "../src/geometry.ts";
import {groundCover, geologyMap} from "../src/groundCover.ts";
import {SECTOR_SPAN, SECTORS_PER_SIDE, validateIslandLayers} from "../src/islandSectors.ts";
import {worldProtection} from "../src/motorwayProtection.ts";
import {streetLayout} from "../src/streetFootprints.ts";
import {packSurface} from "../src/surfacePatches.ts";
import {Terrain, CHUNK_SIZE, CHUNKS_PER_SIDE, WEST, NORTH, terrainStep} from "../src/terrain.ts";
import {buildWorkerGroundExtras} from "../src/workerGround.ts";
import {encodeIslandSector} from "./encode-island-sector.mjs";
import {bakeTerrainLod} from "./bake-terrain-lod.mjs";
import {ReflectionGround} from "../src/reflectionGround.ts";
import {bakeReflectionGround} from "./bake-reflection-ground.mjs";

const digest = bytes => createHash("sha256").update(bytes).digest("hex").slice(0,20);
const fastPacker = new Packr({moreTypes:true});
const fastUnpacker = new Unpackr({moreTypes:true});
function savePacket(dir, stem, packet, structured=false) {
  const raw = (structured ? new Packr({structuredClone:true, moreTypes:true}) : fastPacker).pack(packet);
  const bytes = gzipSync(raw,{level:5});
  const url = stem + "-" + digest(bytes) + ".bin";
  writeFileSync(join(dir,url),bytes);
  return {url, bytes:bytes.length};
}

function sectorKey(x,z) {
  const grid = value => Math.max(0,Math.min(SECTORS_PER_SIDE-1,Math.floor(value / SECTOR_SPAN)));
  return grid(x-WEST) + SECTORS_PER_SIDE * grid(z-NORTH);
}

export function bakeIslandSectors(world,dir) {
  mkdirSync(join(dir,"sectors"),{recursive:true});
  const sectors = Array.from({length:SECTORS_PER_SIDE**2},(_,key)=>{
    const col = key % SECTORS_PER_SIDE, row = Math.floor(key / SECTORS_PER_SIDE);
    const minX = WEST + col * SECTOR_SPAN, minZ = NORTH + row * SECTOR_SPAN;
    const id = col + "_" + row;
    return {
      entry:{col,row,id,minX,minZ,maxX:minX+SECTOR_SPAN,maxZ:minZ+SECTOR_SPAN},
      packet:{format:1,id,tiles:[],surfaces:{}}
    };
  });
  const terrain = new Terrain(world.settings,world.earthworks).enableCache();
  const layout = streetLayout(world,terrain);
  const atlasTiles = [];
  const renderTiles = [];
  let index = 0, cutId = 0;
  for (const {data,cuts} of terrainTileStream(world,terrain,layout)) {
    const x = WEST + index % CHUNKS_PER_SIDE * CHUNK_SIZE;
    const z = NORTH + Math.floor(index / CHUNKS_PER_SIDE) * CHUNK_SIZE;
    // Soil sampling reads only the original regular grid. Keep its original
    // precision without retaining every excavated triangle as a JS array.
    const regular = (1 + CHUNK_SIZE/terrainStep(x)) * (1 + CHUNK_SIZE/terrainStep(z)) * 3;
    atlasTiles.push({data:{
      positions:Float32Array.from(data.positions.slice(0,regular)),
      normals:Float32Array.from(data.normals.slice(0,regular))
    }});
    for (const cut of cuts ?? []) cut.sectorCutId ??= cutId++;
    const tile = {
      positions:Float32Array.from(data.positions),normals:Float32Array.from(data.normals),
      uvs:Float32Array.from(data.uvs),indices:Uint32Array.from(data.indices),cuts
    };
    sectors[sectorKey(x,z)].packet.tiles.push({index,tile});
    renderTiles.push(tile);
    index++;
  }
  const terrainLod=bakeTerrainLod(world,renderTiles,terrain.landscape.channels,dir);
  renderTiles.length=0;
  // Spill terrain tiles and atlasTiles to temp files before prepareSurfaces to cut peak build RAM by ~900 MB.
  const spilledTiles = new Map();
  for (const sector of sectors) {
    if (!sector.packet.tiles.length) continue;
    const tmpPath = join(dir, "sectors", `.tmp-tiles-${sector.entry.id}.bin`);
    writeFileSync(tmpPath, fastPacker.pack(sector.packet.tiles));
    spilledTiles.set(sector.entry.id, tmpPath);
    sector.packet.tiles = [];
  }
  const atlasTmpPath = join(dir, "sectors", ".tmp-atlas.bin");
  writeFileSync(atlasTmpPath, fastPacker.pack(atlasTiles));
  atlasTiles.length = 0;
  terrain.clearGridCache();
  const localWalks = [];
  // The sector renderer never displays the soil fallback beneath asphalt.
  const surfaces = prepareSurfaces(world,terrain,layout,worldProtection(world,terrain),localWalks,false);
  const surfaceLayers = Object.keys(surfaces);
  validateIslandLayers(surfaceLayers);
  // Release each layer's number arrays after all its triangles have a packed owner.
  for (const layer of surfaceLayers) {
    packSurface(surfaces[layer],[],{key:sectorKey,add(key,patch){
      const {entry,packet} = sectors[key];
      (packet.surfaces[layer] ??= []).push(patch);
      entry.minX = Math.min(entry.minX,patch.minX);
      entry.maxX = Math.max(entry.maxX,patch.maxX);
      entry.minZ = Math.min(entry.minZ,patch.minZ);
      entry.maxZ = Math.max(entry.maxZ,patch.maxZ);
    }});
    delete surfaces[layer];
  }
  terrain.clearGridCache();
  const entries = [];
  let reflectionGroundUrl;
  if(world.region?.capeWaterfront){
    const packed=Object.fromEntries(surfaceLayers.map(layer=>[layer,sectors.flatMap(s=>s.packet.surfaces[layer]??[])]));
    const field=bakeReflectionGround(new ReflectionGround(terrain,packed));
    reflectionGroundUrl=savePacket(dir,"reflection-ground",field).url;
  }
  for (const sector of sectors) {
    const tmpPath = spilledTiles.get(sector.entry.id);
    if (tmpPath) {
      sector.packet.tiles = fastUnpacker.unpack(readFileSync(tmpPath));
      unlinkSync(tmpPath);
    }
    const file = savePacket(dir,"sectors/"+sector.entry.id,encodeIslandSector(sector.packet));
    entries.push({...sector.entry,...file});
    sector.packet = undefined;
  }
  const extras = buildWorkerGroundExtras(world,terrain,layout,localWalks);
  const extrasUrl = savePacket(dir,"island-ground-extras",extras,true).url;
  const restoredAtlas = fastUnpacker.unpack(readFileSync(atlasTmpPath));
  unlinkSync(atlasTmpPath);
  const cover = groundCover(world,restoredAtlas,extras.plants,terrain);
  restoredAtlas.length = 0;
  const geology = geologyMap(terrain);
  const manifest = JSON.stringify({format:1,version:world.version,originX:WEST,originZ:NORTH,
    span:SECTOR_SPAN,surfaceLayers,sectors:entries,extrasUrl,terrainLod});
  const sectorManifest = "island-sectors-" + digest(manifest) + ".json";
  writeFileSync(join(dir,sectorManifest),manifest);
  writeFileSync(join(dir,"island-sectors.json"),manifest);
  return {cover,geology,sectorManifest,plants:extras.plants,reflectionGroundUrl};
}
