import test from "node:test";
import assert from "node:assert/strict";
import {finishPeninsulaEntrances,walkableFrontage} from "../src/peninsulaEntrances.ts";

test("a steep lip in the middle of an otherwise level entrance path is detected",()=>{
  const path=[[0,3,0],[.7,3,0],[6.7,3,0]];
  const terrain={surface:x=>3+Math.max(0,1-Math.abs(x-2.2)),waterLevel:()=>0};
  assert.equal(walkableFrontage(path,terrain),false);
  assert.equal(walkableFrontage(path,{...terrain,surface:x=>3+x*.05}),true);
});

test("infill on a historic street is checked without moving the original address opposite",()=>{
  const old={origin:[10,9,0],model:0,yaw:0,frontStreet:"cape-old"};
  const added={...old,origin:[0,2,0]},lot={district:"cape",use:"residential",polygon:[[-3,-3],[3,-3],[3,3],[-3,3]]};
  const oldWalk=[[10,9,0],[10,9,2]],walks=[oldWalk,[[0,2,0],[0,2,2]]];
  const r={roads:[{id:"cape-old"}],sites:[old,added],walks,settlements:[{count:2}],
    peninsulaBlocks:[lot],trees:[],gardens:[],models:[{width:5,depth:4,entryHeight:.3}]};
  finishPeninsulaEntrances(r,{surface:(x,z)=>2+z,waterLevel:()=>0},{sites:new Set([added]),blocks:new Set([lot])});
  assert.deepEqual(r.sites,[old]);assert.deepEqual(r.walks,[oldWalk]);
  assert.deepEqual(old.origin,[10,9,0]);assert.equal(lot.use,"park");
});

test("a house on a road cut becomes a garden while the next city's entry and the ferry path retain their positions",()=>{
  const model={width:8,depth:6,entryHeight:.35};
  const street="east-estuary-street",site=(x,road)=>({origin:[x,0,0],model:0,yaw:0,frontStreet:road});
  const rejected=site(0,street),kept=site(20,street),neighbour=site(40,"old-avenue");
  const block=x=>({district:"east-estuary",use:"residential",polygon:[[x-5,-5],[x+5,-5],[x+5,5],[x-5,5]]});
  const walk=x=>[[x,0,0],[x+4,0,0]],ferry=walk(80);
  const r={sites:[rejected,kept,neighbour],walks:[walk(0),walk(20),walk(40),ferry],
    roads:[{id:street}],settlements:[{count:2},{count:1}],models:[model],trees:[],gardens:[],
    peninsulaBlocks:[block(0),block(20)]};
  finishPeninsulaEntrances(r,{surface:x=>x<10?4+x:5,waterLevel:()=>0});
  assert.deepEqual(r.sites,[kept,neighbour]);
  assert.deepEqual(r.settlements.map(c=>c.count),[1,1]);
  assert.deepEqual(r.walks,[[[20,5,0],[24,5,0]],walk(40),ferry]);
  assert.equal(r.peninsulaBlocks[0].use,"park");
  assert.equal(r.peninsulaBlocks[1].use,"residential");
  assert.equal(r.gardens.length,1);
  assert.deepEqual(r.trees,[[0,0]]);
});
