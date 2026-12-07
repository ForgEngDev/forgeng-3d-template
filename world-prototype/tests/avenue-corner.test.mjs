import assert from "node:assert/strict";
import test from "node:test";
import {avenueCamera,avenueCanopy,avenueFronts,avenueRoadDetail,fitAvenueCorners} from "../src/avenueCorner.ts";

const street={id:"cape-core-1-1_2-1",points:[[0,20,0],[106,16,0]]};
const model={entry:[0,-13.34],entryHeight:.35,width:36.8,depth:27.2,
  skyline:[{id:"weather-roof:1",center:[0,15,0],size:[36,.3,27]}]};
function region(){
  return {models:[model,{...model,entry:[0,-13.41]}],roads:[street],
    sites:["G2","D3","M2","O2","C4","G4","D1","I1","H1"].map((civicParcel,i)=>({
      civicParcel,model:[0,0,1,1,0,0,0,1,1][i],origin:[i*40,0,0],yaw:0}))};
}

test("camera stays independent of both corner buildings and uses the surveyed avenue",()=>{
  const r=region(),before=avenueCamera(r)(0);
  assert.ok(fitAvenueCorners(r));
  assert.deepEqual(r.sites.map(s=>s.model),[1,1,1,1,0,1,1,1,1]);
  assert.deepEqual(avenueCamera(r)(0),before);
  assert.equal(avenueFronts(r).signs.length,2);
  r.models[1]={...model,width:28};
  r.sites[0].model=0;
  fitAvenueCorners(r);
  assert.equal(r.sites[0].model,0);
});
test("canopy preserves median, signal clearances and original planting positions",()=>{
  const plants=[[-40,10.5],[-41,-10.5],[5,10.5],[99,-11],[25,0],[160,11]]
    .map(([u,v])=>({kind:"palm",origin:[u,20,v],scale:7,yaw:0,dryness:.1}));
  const result=avenueCanopy(region(),plants);
  assert.ok(result.slice(0,2).some(p=>p.kind!=="palm"));
  assert.deepEqual(result.slice(2),plants.slice(2));
  assert.deepEqual(result.map(p=>p.origin),plants.map(p=>p.origin));
});
test("asphalt patches follow the road grade and stay clear of the median and crossings",()=>{
  const g={positions:[],indices:[],colors:[]};avenueRoadDetail(region(),g);
  assert.ok(g.indices.length>0);
  for(let i=0;i<g.positions.length;i+=3){
    const [u,y,v]=g.positions.slice(i,i+3);
    assert.ok(u>=14&&u<70&&Math.abs(v)>2&&Math.abs(v)<9);
    assert.ok(y>20-4*u/106&&y<20.05-4*u/106);
  }
});
