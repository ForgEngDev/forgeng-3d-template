import assert from "node:assert/strict";
import test from "node:test";
import {avenueRows} from "../src/avenueRows.ts";
import {planCurbTrees} from "../src/curbTrees.ts";
import {protectedStreets,WalkingTrees} from "../src/walkingTrees.ts";
import {ForestLod} from "../src/forestLod.ts";

function soil(x1,z1,x2,z2,y=20.15){
  return {positions:[x1,y,z1,x2,y,z1,x2,y,z2,x1,y,z2],indices:[0,1,2,0,2,3]};
}
const road={id:"cape-market",from:"west",to:"east",width:18,surveyedSidewalk:true,points:[[0,20,0],[100,20,0]]};
const region={roads:[road],trees:[[37,10.7],[37,-10.7],[70,10.7]]};
test("replants visible sidewalk beds and fills only the separated soil islands with tall palms",()=>{
  const [left,right]=planCurbTrees(region).bedsByRoad.get(road.id);
  const patches=[left,right].map(({center:[x,z]})=>soil(x-1.1,z-.65,x+1.1,z+.65));
  patches.push(soil(12,-1,43,1),soil(59,-1,89,1));
  const old={kind:"oak",origin:[23,20.15,0],scale:12,yaw:.1};
  const curb={...old,origin:[left.center[0],20.15,left.center[1]]};
  const park={...old,origin:[23,20,26]};
  const result=avenueRows(region,[old,curb,park],patches);
  assert.ok(result.includes(park)&&!result.includes(old)&&!result.includes(curb));
  const median=result.filter(p=>p.streetRow==="median");
  assert.ok(median.length>=2&&median.every(p=>p.kind==="palm"&&p.scale>=14.8&&p.origin[2]===0));
  assert.ok(median.every(p=>p.origin[0]<=43||p.origin[0]>=59));
  assert.equal(median.filter(p=>p.origin[0]===23).length,1);
  const sides=result.filter(p=>p.streetRow==="sidewalk");
  assert.equal(sides.length,2);
  for(const {center:[x,z]} of [left,right])assert.ok(sides.some(p=>p.origin[0]===x&&Math.abs(p.origin[2]-z)<.65&&p.kind!=="palm"));
});
test("a compact sidewalk specimen has the same narrower spread in rendering and collision while retaining full height",()=>{
  const p={kind:"poplar",streetRow:"sidewalk",origin:[0,0,0],scale:1,yaw:0};
  const tree={kind:p.kind,mesh:{positions:[-1,.25,0,1,.25,0,0,.75,.1],indices:[0,1,2]}};
  const path=[[1.42,0,-5],[1.42,0,5]];
  const field=new WalkingTrees();
  const [kept]=field.select(new Map([[p.kind,[p]]]),[tree],protectedStreets(undefined,[path]),()=>true).get(p.kind);
  assert.ok(kept.widthFactor<1&&kept.widthFactor>=.43);
  const matrix=t=>new ForestLod([t]).matrices[0];
  assert.ok(Math.abs(matrix(kept)[0]/matrix(p)[0]-kept.widthFactor)<1e-6);
  assert.equal(matrix(kept)[5],matrix(p)[5]);
  assert.equal(field.blocks(1.42,0,0,.62,2.55),false);
  assert.equal(field.blocks(0,0,0,.23,1.78),true);
});
test("undivided roads and unverified pavement receive no median trees",()=>{
  const r={...region,roads:[{...road,width:10}],trees:[]};
  assert.deepEqual(avenueRows(r,[],[soil(10,-1,85,1)]),[]);
  assert.deepEqual(avenueRows(region,[],[]),[]);
  const terraces={...region,roads:[{...road,id:"terraces-main",surveyedSidewalk:false}],trees:[]};
  assert.ok(avenueRows(terraces,[],[soil(15,-1,85,1)]).some(p=>p.streetRow==="median"&&p.kind==="palm"));
});
