import assert from "node:assert/strict";
import test from "node:test";
import {planCurbTrees} from "../src/curbTrees.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {inside} from "../src/math.ts";

const road={id:"cape-market",from:"west",to:"east",width:12,points:[[0,20,0],[100,20,0]]};

test("only existing curbside trees receive beds and every bed leaves a continuous through band",()=>{
  const streetTree=[37,7.7],park=[37,17],trunkInRoad=[30,1],tightCorner=[3,7.7];
  const r={roads:[road],trees:[streetTree,park,trunkInRoad,tightCorner]};
  const plan=planCurbTrees(r),[bed]=plan.bedsByRoad.get(road.id);
  assert.deepEqual(plan.placements.get(streetTree),bed.center);
  assert.equal(plan.placements.has(park),false);
  assert.equal(plan.placements.get(trunkInRoad),null);
  assert.equal(plan.placements.get(tightCorner),null);
  assert.ok(6+4.6-Math.max(...bed.polygon.map(p=>p[1]))>=1.8);
  assert.ok(Math.min(...bed.polygon.map(p=>p[1]))-6>=.44);
  const narrow=planCurbTrees({...r,roads:[{...road,sidewalkWidth:2.6}]});
  assert.equal(narrow.bedsByRoad.size,0);
  assert.equal(narrow.placements.get(streetTree),null);
  const city=cityPavement({...r,models:[],sites:[]});
  assert.ok(city.surfaces.some(s=>s.kind==="medianSoil"&&inside(bed.center,s.polygon)));
  assert.ok(!city.surfaces.some(s=>s.kind==="walk"&&inside(bed.center,s.polygon)));
  assert.ok(city.surfaces.some(s=>s.kind==="walk"&&inside([bed.center[0],bed.center[1]+1.5],s.polygon)));
});

test("bus stops and doorways retain their approach clearance along a planted street",()=>{
  const source=[40,7.7],stop=[40,20,7.6],r={roads:[road],trees:[source],
    streetFixtures:{stops:[{origin:stop}],signals:[]}};
  assert.equal(planCurbTrees(r).placements.get(source),null);
  const passage=planCurbTrees({...r,streetFixtures:undefined,walks:[[[37,20,6],[37,20,20]],[[42,20,6],[42,20,20]]]});
  assert.equal(passage.placements.get(source),null);
});
