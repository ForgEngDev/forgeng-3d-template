import assert from "node:assert/strict";
import test from "node:test";
import {streetFrontage} from "../src/urbanFrontage.ts";
import {sitePoint} from "../src/townPlan.ts";

const corners=[[0,9,0],[110,12,0],[110,14,90],[0,11,90]].map(point=>({point}));
const roads=corners.map((a,i)=>({id:"cape-"+i,width:8,points:[a.point,corners[(i+1)%4].point]}));
const model={width:18,depth:16,exit:[0,-1],entry:[0,-8],entryHeight:.3};

function lot(ground){
  const lots={sites:[],walks:[],foundations:[]};
  // A street with its own vertical curve lies above the chord between its junctions.
  const frontage=streetFrontage("cape",true,false,corners,roads,[model],x=>9+3*x/110+.25,lots,undefined,ground);
  return {...lots,placed:frontage.place(0,0,.5,5)};
}

test("a waterfront foundation fits the surveyed slope and its entrance meets the actual street",()=>{
  const ground=(x,z)=>9+3*x/110+.045*z;
  const {placed,sites,walks,foundations}=lot(ground);
  assert.ok(placed);
  const foundation=foundations[0],floor=foundation.points[0][1],site=sites[0];
  assert.equal(site.origin[1],floor-model.entryHeight+.10);
  for(const u of [-foundation.halfWidth,0,foundation.halfWidth])for(const v of [-foundation.halfDepth,0,foundation.halfDepth]){
    const [x,z]=sitePoint(site,u,v);
    assert.ok(Math.abs(floor-ground(x,z))<=1.8);
  }
  const [,lead,curb]=walks[0];
  assert.deepEqual(foundations.find(e=>e.kind==="access").points,walks[0]);
  assert.equal(curb[1],10.75);
  assert.ok(Math.abs(lead[1]-curb[1])<=.15*Math.hypot(lead[0]-curb[0],lead[2]-curb[2])+1e-8);
});

test("a lot with a steep bank or a street high above its shore produces no fill",()=>{
  for(const ground of [(x,z)=>9+3*x/110+.32*(z-12),()=>2]){
    const {placed,sites,walks,foundations}=lot(ground);
    assert.equal(placed,false);
    assert.deepEqual([sites,walks,foundations],[[],[],[]]);
  }
});
