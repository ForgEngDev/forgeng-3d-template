import test from "node:test";
import assert from "node:assert/strict";
import {groundDetailMarker,TerrainDetailTrial} from "../src/terrainDetailTrial.ts";

test("skip each terrain contribution only beyond its full fade and margin",()=>{
  for(const canopy of [false,true]){
    assert.equal(groundDetailMarker(111.99,canopy),24);
    assert.equal(groundDetailMarker(112,canopy),74);
    const far=canopy?802:472;
    assert.equal(groundDetailMarker(far-.01,canopy),74);
    assert.equal(groundDetailMarker(far,canopy),75);
  }
});

test("use the nearest tile edge and restore ordinary sampling on return",()=>{
  const writes=[];
  const mesh={getMaterial:()=>({setAdvanced4Raw:(...values)=>writes.push(values)}),
    getLocalAabbForRayTracing:()=>({min:[0,0,0],max:[1000,5,1000]})};
  const t=new TerrainDetailTrial();t.track(mesh);t.mode="all";
  t.update([999,0,500],true);assert.equal(writes.length,0);
  t.update([1500,0,500],true);t.update([1510,0,500],true);
  t.update([1510,0,500],false);
  t.mode="off";t.update([1510,0,500],false);
  assert.deepEqual(writes,[[12,74,3],[12,75,3],[12,24,3]]);
  t.release(mesh);t.mode="all";t.update([3000,200,0],true);
  assert.equal(writes.length,3);
});
