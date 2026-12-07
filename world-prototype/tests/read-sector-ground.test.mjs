import assert from "node:assert/strict";
import test from "node:test";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {VERSION} from "../src/contracts.ts";
import {ISLAND_SURFACE_LAYERS, SECTOR_SPAN, SECTORS_PER_SIDE} from "../src/islandSectors.ts";
import {readSectorGround} from "../src/readSectorGround.ts";
import {retrySectorFile} from "../src/sectorRecovery.ts";
import {readPacket} from "../src/islandPacket.ts";
import {restoreTerrainLod} from "../src/terrainLod.ts";
import {encodeWords} from "../tools/encode-island-sector.mjs";
import {CHUNKS_PER_SIDE, CHUNK_SIZE, WEST, NORTH} from "../src/terrain.ts";

test("full island restores row-major tiles, shared cuts, walk planes and per-layer patches from independent sectors", async t => {
  const manifestUrl = new URL("https://example.invalid/release/island-sectors-test.json");
  const sectors = Array.from({length: SECTORS_PER_SIDE ** 2}, (_, i) => {
    const col = i % SECTORS_PER_SIDE, row = Math.floor(i / SECTORS_PER_SIDE), id = col + "_" + row;
    const minX = WEST + col * SECTOR_SPAN, minZ = NORTH + row * SECTOR_SPAN;
    return {col, row, id, url: "sectors/" + id + ".bin", bytes: i % 4 === 0 ? 2_500_000 : 163840,
      minX, minZ, maxX: minX + SECTOR_SPAN, maxZ: minZ + SECTOR_SPAN};
  }).reverse();
  const manifest = {format: 1, version: VERSION, originX: WEST, originZ: NORTH, span: SECTOR_SPAN,
    sectors, extrasUrl: "extras.bin", surfaceLayers: ISLAND_SURFACE_LAYERS};
  const pack = new Packr({structuredClone: true});
  const binary = value => new Response(gzipSync(pack.pack(value)));
  const sharedCut = {sectorCutId: 7, xmin: 0, xmax: 1, zmin: 0, zmax: 1, planes: []};
  let unreadable;
  let sectorAttempts = 0;
  const reads=new Map(),updates=[];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.href === manifestUrl.href) return Response.json(manifest);
    assert.equal(options.cache, undefined);
    if (url.pathname.endsWith("/extras.bin")) {
      return binary({plants: [], walkGrid: {patches: new Float64Array(0), cells: new Map()}});
    }
    const entry = sectors.find(s => url.pathname.endsWith("/" + s.url));
    if (entry.id === unreadable) return new Response(null, {status: 404});
    reads.set(entry.id,(reads.get(entry.id)??0)+1);
    if (entry === sectors[0] && ++sectorAttempts <= 3) throw new TypeError("Failed to fetch");
    const tiles = Array.from({length: 4}, (_, q) => {
      const col = 2 * entry.col + q % 2, row = 2 * entry.row + Math.floor(q / 2);
      return {index: row * CHUNKS_PER_SIDE + col, tile: {
        positions: new Float32Array([WEST + col * CHUNK_SIZE, 1, NORTH + row * CHUNK_SIZE]),
        normals: new Float32Array([0, 1, 0]), uvs: new Float32Array(2), indices: new Uint32Array(0),
        cuts: [sharedCut],
      }};
    });
    const surfaces = entry.col <= 1 && entry.row === 0 ? {roads: [tiles[0].tile]} : {};
    return binary({format: 1, id: entry.id, tiles, surfaces});
  });
  const {renderTiles, packed, walkGrid} = await readSectorGround(manifestUrl,undefined,update=>updates.push(update));
  assert.equal(renderTiles.length, CHUNKS_PER_SIDE ** 2);
  assert.equal(renderTiles[0].positions[0], WEST);
  assert.equal(renderTiles.at(-1).positions[2], NORTH + (CHUNKS_PER_SIDE - 1) * CHUNK_SIZE);
  assert.equal(renderTiles[0].cuts[0], renderTiles.at(-1).cuts[0]);
  assert.deepEqual(packed.roads.map(patch => patch.positions[0]), [WEST + SECTOR_SPAN, WEST]);
  assert.deepEqual(packed.curbs, []);
  assert.ok(walkGrid.cells instanceof Map);
  assert.equal(sectorAttempts,4);
  assert.ok(sectors.slice(1).every(entry=>reads.get(entry.id)===1));
  assert.equal(updates.filter(update=>update.detail?.includes("novi pokušaj")).length,3);
  unreadable = sectors[0].id;
  await assert.rejects(readSectorGround(manifestUrl), /404/);
});

test("an idle sector download exposes its timeout reason for retry", async t => {
  t.mock.method(globalThis,"fetch",async (_url,{signal})=>new Response(new ReadableStream({
    start(controller){
      signal.addEventListener("abort",()=>controller.error(new DOMException("The operation was aborted","AbortError")),{once:true});
    },
  })));
  const signal=new AbortController().signal;
  await assert.rejects(readPacket(new URL("https://example.invalid/sector.bin"),signal,{maxIdleMs:10}),
    {name:"TimeoutError"});
});

test("sector recovery reports the failed file and stops retrying a sustained outage",async()=>{
  const signal=new AbortController().signal,url=new URL("https://example.invalid/12_15.bin");
  let attempts=0;
  const delays=[];
  await assert.rejects(retrySectorFile(url,signal,async()=>{
    attempts++;throw new TypeError("Failed to fetch");
  },()=>{},async ms=>{delays.push(ms);}),/12_15\.bin · Failed to fetch/);
  assert.equal(attempts,7);
  assert.deepEqual(delays,[500,2000,5000,10000,20000,30000]);
});

test("cancelling a pending zone retry stops the request immediately",async()=>{
  const controller=new AbortController(),url=new URL("https://example.invalid/sector.bin");
  let attempts=0;
  await assert.rejects(retrySectorFile(url,controller.signal,async()=>{
    attempts++;throw new TypeError("Failed to fetch");
  },()=>queueMicrotask(()=>controller.abort())),{name:"AbortError"});
  assert.equal(attempts,1);
});

test("precomputed terrain reuses the fitted grid and restores exact added vertices",()=>{
  const tile={positions:new Float32Array([10,1,20,11,2,20]),normals:new Float32Array([0,1,0,0,1,0]),
    uvs:new Float32Array([.625,1.25,.6875,1.25]),indices:new Uint32Array()};
  const clippedHeight=1+2**-35;
  const saved={x:10,z:20,span:256,overview:{error:.125,
    vertices:encodeWords(new Uint32Array([1,0x80000000,0]),1),
    extra:new Float64Array([10.5,clippedHeight,20,-0,1,0,.65625,1.25]),
    indices:encodeWords(new Uint32Array([0,1,2]),1)}};
  assert.deepEqual(restoreTerrainLod(saved,tile,256),{error:.125,mesh:{
    positions:[11,2,20,10.5,clippedHeight,20,10,1,20],normals:[0,1,0,-0,1,0,0,1,0],
    uvs:[.6875,1.25,.65625,1.25,.625,1.25],indices:[0,1,2]}});
  assert.equal(restoreTerrainLod({...saved,overview:null},tile,256),undefined);
  assert.throws(()=>restoreTerrainLod(saved,tile,512),/does not match/);
});
