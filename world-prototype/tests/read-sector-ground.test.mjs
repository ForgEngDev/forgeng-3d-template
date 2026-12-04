import assert from "node:assert/strict";
import test from "node:test";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {VERSION} from "../src/contracts.ts";
import {ISLAND_SURFACE_LAYERS, SECTOR_SPAN, SECTORS_PER_SIDE} from "../src/islandSectors.ts";
import {readSectorGround} from "../src/readSectorGround.ts";
import {groundTransferSnapshot, preferCachedGround} from "../src/groundTransfers.ts";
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
  let expectCacheOnly = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.href === manifestUrl.href) return Response.json(manifest);
    if (expectCacheOnly) {
      assert.equal(options.cache, "only-if-cached");
      assert.equal(options.mode, "same-origin");
    }
    if (url.pathname.endsWith("/extras.bin")) {
      return binary({plants: [], walkGrid: {patches: new Float64Array(0), cells: new Map()}});
    }
    const entry = sectors.find(s => url.pathname.endsWith("/" + s.url));
    if (entry.id === unreadable) return new Response(null, {status: 404});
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
  const {renderTiles, packed, walkGrid} = await readSectorGround(manifestUrl);
  assert.equal(renderTiles.length, CHUNKS_PER_SIDE ** 2);
  assert.equal(renderTiles[0].positions[0], WEST);
  assert.equal(renderTiles.at(-1).positions[2], NORTH + (CHUNKS_PER_SIDE - 1) * CHUNK_SIZE);
  assert.equal(renderTiles[0].cuts[0], renderTiles.at(-1).cuts[0]);
  assert.deepEqual(packed.roads.map(patch => patch.positions[0]), [WEST + SECTOR_SPAN, WEST]);
  assert.deepEqual(packed.curbs, []);
  assert.ok(walkGrid.cells instanceof Map);
  unreadable = sectors[0].id;
  await assert.rejects(readSectorGround(manifestUrl), /404/);
  expectCacheOnly = true;
  t.mock.method(performance, "getEntriesByType", () => [{
    name: new URL("island-models.bin", manifestUrl).href,
    transferSize: 2e6, encodedBodySize: 2e6, responseStart: 100, responseEnd: 45000,
  }]);
  assert.equal(await readSectorGround(manifestUrl), null);
});

test("bulk request choice uses overlapping transfer times and excludes local cache hits", () => {
  const url = new URL("https://example.invalid/release/island-sectors.json");
  const sectors = [{url: "terrain.bin", bytes: 100e6}];
  const make = (asset, networkBytes, end) => ({
    name: new URL(asset, url).href, networkBytes, bodyBytes: 10e6, start: 100, end,
  });
  const fast = [make("island-models.bin", 10e6, 5100), make("island-plan.bin", 10e6, 5200)];
  assert.equal(preferCachedGround(url, sectors, fast, 0), false);
  assert.equal(preferCachedGround(url, sectors, fast, 0, {saveData: true}), true);
  const cached = [make("island-models.bin", 0, 100000)];
  assert.equal(preferCachedGround(url, sectors, cached, 0), false);
  assert.equal(preferCachedGround(url, sectors, cached, 0, {effectiveType: "3g"}), true);
});

test("page and worker share a link while opening sectors become reusable", () => {
  const url = new URL("https://example.invalid/release/island-sectors.json");
  const sectors = ["north", "east", "south", "west"].map((name, i) => ({
    url: "sectors/" + name + "-0123456789abcdef0123.bin", bytes: [9e6, 20e6, 25e6, 120e6][i],
  }));
  const sample = (file, bytes, start, end) => ({
    name: new URL(file, url).href, bodyBytes: bytes, networkBytes: bytes, start, end,
  });
  const worker = [sample("island-plan.bin", 10e6, 1000, 24000), sample("island-models.bin", 42e6, 1200, 55000)];
  const page = [sample("island-overview.bin", 4e6, 1100, 9500),
    sample(sectors[0].url, 9e6, 12500, 32000), sample(sectors[1].url, 20e6, 11000, 52000)];
  assert.equal(preferCachedGround(url, sectors, worker, 0), true);
  assert.equal(preferCachedGround(url, sectors, [...worker, ...page], 0), true);
  // This exact content hash also finished on an earlier visit in the same document.
  page.push({...sample(sectors[2].url, 25e6, 10, 800), networkBytes: 0});
  assert.equal(preferCachedGround(url, sectors, [...page, ...worker], 1000), false);
  assert.equal(preferCachedGround(url, sectors, [...page, ...worker], 1000, {saveData:true}), true);
  // An incomplete cached body must still be budgeted for download.
  page.at(-1).bodyBytes -= 1;
  assert.equal(preferCachedGround(url, sectors, [...page, ...worker], 1000), true);
});

test("timing snapshots align time origins and skip foreign or failed responses", t => {
  const url = new URL("https://example.invalid/release/island-sectors.json");
  const cached = {name: new URL("island-models.bin", url).href, transferSize: 300, encodedBodySize: 42e6,
    decodedBodySize: 42e6, responseStart: 10, responseEnd: 12, responseStatus: 304};
  t.mock.method(performance, "getEntriesByType", () => [cached,
    {...cached, responseStatus: 404}, {...cached, name: "https://another.invalid/asset.bin"}]);
  assert.deepEqual(groundTransferSnapshot(url), [{name: cached.name, start: performance.timeOrigin+10,
    end: performance.timeOrigin+12, bodyBytes: 42e6, networkBytes: 300}]);
});
