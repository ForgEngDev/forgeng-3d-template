import test from "node:test";
import assert from "node:assert/strict";
import { beachSand } from "../src/beachSand.ts";
import { groundFlora } from "../src/groundFlora.ts";
import { Terrain } from "../src/terrain.ts";

function coast() {
  return {
    seed: 71, settings: {water: 0},
    base: (x,z) => x <= 0 || Math.hypot(x-720,z)<48 ? -1 : 1,
    surface(x,z) { return this.base(x,z); },
    biome: Terrain.prototype.biome,
    surfaceNormal: () => [0,1,0], waterLevel: () => 0, lakeAt: () => undefined,
    landscape: { waterAt: () => -Infinity, wetAt: () => .44 },
  };
}

test("marine sand follows the open shore, fades inland and leaves low freshwater basins and cliffs alone",()=>{
  const t=coast();
  assert.ok(beachSand(t,24,0,1,.1)>.95);
  assert.ok(beachSand(t,64,0,1,.1)<beachSand(t,32,0,1,.1));
  assert.equal(beachSand(t,720,0,1,.1),0);
  assert.equal(beachSand(t,24,0,1,1),0);
  assert.equal(beachSand(t,24,0,7,.1),0);
  t.settings.water=-3;
  assert.equal(beachSand(t,24,0,1,.1),0);
});

test("streamed grass and ferns skip the swash even when the coarse cover texel is all turf",()=>{
  const terrain=coast(),rawTurf=new Uint8Array(64*64*4);
  for(let k=2;k<rawTurf.length;k+=4)rawTurf[k]=150;
  const field=groundFlora({roads:[],parcels:[],settings:{seed:"swash"}},terrain,rawTurf);
  const plants={grass:[],fern:[],flowers:[]};
  const sinks=Object.fromEntries(Object.entries(plants).map(([kind,list])=>[kind,{
    write:(i,m)=>list[i]=m,resize:n=>list.length=n,
  }]));
  field([15,2,0],sinks);
  assert.equal(plants.grass.length+plants.fern.length+plants.flowers.length,0);
  field([400,2,0],sinks);
  assert.ok(plants.grass.length>0 && plants.fern.length>0);
});
