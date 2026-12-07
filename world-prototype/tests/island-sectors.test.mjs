import assert from "node:assert/strict";
import test from "node:test";
import {Packr, Unpackr} from "msgpackr";
import {gzipSync, gunzipSync} from "node:zlib";
import {packSurface} from "../src/surfacePatches.ts";
import {ISLAND_SURFACE_LAYERS, validateIslandLayers, validateIslandSector} from "../src/islandSectors.ts";
import {CHUNKS_PER_SIDE, CHUNK_SIZE, WEST, NORTH} from "../src/terrain.ts";
import {decodeIslandSector} from "../src/readIslandSector.ts";
import {encodeIslandSector} from "../tools/encode-island-sector.mjs";

test("the release layer catalog must include every renderer layer exactly once", () => {
  validateIslandLayers([...ISLAND_SURFACE_LAYERS].reverse());
  const missing=ISLAND_SURFACE_LAYERS.filter(name=>name!=="roads");
  for (const catalog of [missing,[...missing,"curbs"],[...missing,"unknown"],[...ISLAND_SURFACE_LAYERS,"roads"]]) {
    assert.throws(()=>validateIslandLayers(catalog),/layer catalog/);
  }
});

test("neighboring road packets preserve each triangle, its winding, UVs and vertex normals", () => {
  const mesh = {positions:[], normals:[], uvs:[], indices:[]};
  for (const x of [498,505,519,526]) {
    for (const offset of [-2,2]) {
      mesh.positions.push(x,x*.02,offset);
      mesh.normals.push(-.02,.9998,0);
      mesh.uvs.push(x/2.1,offset/2.1);
    }
  }
  for (let k=0;k<6;k+=2) mesh.indices.push(k,k+1,k+2,k+2,k+1,k+3);
  const bySector = new Map();
  packSurface(mesh,[],{key:x=>Math.floor(x/512),add(key,patch){
    const list = bySector.get(key) ?? [];
    list.push(patch);
    bySector.set(key,list);
  }});
  assert.deepEqual([...bySector.keys()],[0,1]);
  function triangles(geometry) {
    const id = i => [
      ...geometry.positions.slice(i*3,i*3+3), ...geometry.normals.slice(i*3,i*3+3),
      ...geometry.uvs.slice(i*2,i*2+2)
    ].map(Math.fround).join(",");
    const result = [];
    for (let j=0;j<geometry.indices.length;j+=3)
      result.push(Array.from(geometry.indices.slice(j,j+3),id).join("|"));
    return result;
  }
  const restored = Array.from(bySector.values()).flat().flatMap(triangles);
  assert.deepEqual(restored.sort(),triangles(mesh).sort());
  assert.ok(bySector.get(0)[0].maxX>512, "ownership bounds include whole boundary triangles");
});

test("sector round-trip keeps typed geometry and rejects tiles from a different grid cell", () => {
  const entry = {col:0,row:0,id:"0_0"};
  const tiles = [0,1,CHUNKS_PER_SIDE,CHUNKS_PER_SIDE+1].map(index=>({
    index,tile:{
      positions:Float32Array.of(WEST+(index%CHUNKS_PER_SIDE)*CHUNK_SIZE,2,NORTH+Math.floor(index/CHUNKS_PER_SIDE)*CHUNK_SIZE),
      normals:Float32Array.of(0,1,0),uvs:Float32Array.of(0,0),indices:new Uint32Array()
    }
  }));
  const source = {format:1,id:entry.id,tiles,surfaces:{}};
  const packed = new Packr({structuredClone:true,moreTypes:true}).pack(source);
  const restored = new Unpackr().unpack(gunzipSync(gzipSync(packed)));
  validateIslandSector(restored,entry);
  assert.deepEqual(restored,source);
  assert.equal(decodeIslandSector(restored),restored);
  restored.tiles[0].index=2;
  assert.throws(()=>validateIslandSector(restored,entry),/Invalid terrain/);
});

test("the release codec restores geometry bit-for-bit across zero, sign and exponent boundaries", () => {
  const bits=Uint32Array.of(0x80000000,0x00000000,0x3f800000,0xbf800000,0x41000000,0x7fc00012);
  const floats=new Float32Array(bits.buffer);
  const tile={positions:floats,normals:floats,uvs:floats.subarray(1,5),indices:Uint32Array.of(0,0xffffffff,4,0x80000000)};
  const source={format:1,id:"1_2",tiles:[{index:3,tile}],surfaces:{roads:[{...tile,minX:-20}]}};
  const wire=new Packr({structuredClone:true,moreTypes:true}).pack(encodeIslandSector(source));
  const decoded=decodeIslandSector(new Unpackr().unpack(gunzipSync(gzipSync(wire))));
  for(const copy of [decoded.tiles[0].tile,decoded.surfaces.roads[0]]){
    for(const key of ["positions","normals","uvs","indices"]){
      const a=tile[key],b=copy[key];
      assert.equal(a.constructor,b.constructor);
      assert.deepEqual(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),new Uint8Array(b.buffer,b.byteOffset,b.byteLength));
    }
  }
  assert.equal(decoded.surfaces.roads[0].minX,-20);
});

test("only grid-aligned terrain UVs may be derived, preserving signed zero and explicit pavement UVs",()=>{
  const mesh={positions:Float32Array.of(-0,2,16,24,5,-12),normals:Float32Array.of(0,1,0,0,1,0),
    uvs:Float32Array.of(-0,1,1.5,-.75),indices:new Uint32Array()};
  const custom={...mesh,uvs:Float32Array.of(0,1,1.5,-.75)};
  const source={format:1,id:"0_0",tiles:[{index:0,tile:mesh},{index:1,tile:custom}],surfaces:{roads:[mesh,custom]}};
  const compressed=encodeIslandSector(source);
  assert.equal(compressed.format,3);
  assert.equal(compressed.tiles[0].tile.uvs,undefined);
  assert.ok(compressed.tiles[1].tile.uvs instanceof Uint8Array);
  assert.ok(compressed.surfaces.roads[0].uvs instanceof Uint8Array);
  assert.ok(compressed.surfaces.roads[1].uvs instanceof Uint8Array);
  assert.deepEqual(decodeIslandSector(compressed),source);
  assert.throws(()=>decodeIslandSector({...compressed,format:2}),/must include texture coordinates/);
  const legacy={...compressed,format:2,tiles:compressed.tiles.slice(1)};
  assert.deepEqual(decodeIslandSector(legacy),{...source,tiles:source.tiles.slice(1)});
  delete compressed.surfaces.roads[0].uvs;
  assert.throws(()=>decodeIslandSector(compressed),/must include texture coordinates/);
});
