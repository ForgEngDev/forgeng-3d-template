import test from "node:test";
import assert from "node:assert/strict";
import {buildTransit} from "../src/urbanTransit.ts";
import {connectStormDrainage} from "../src/canalDrainage.ts";
import {metroTrain} from "../src/metroTrain.ts";
import {reflectionField} from "../src/reflectionField.ts";
import {segment} from "../src/math.ts";
import {waterSurface} from "../src/geometry.ts";

test("street runoff spills down both sides of the crest and reaches salt water below the city",()=>{
  // The low freshwater hole beside the west basin is closer than the sea.
  const surface=(x,z)=>Math.abs(x+110)<12&&z< -42&&z> -74?-3:38-.16*Math.abs(x);
  const ground={settings:{water:0},surface,base:surface,landscape:{coreCoastDistance:x=>237.5-Math.abs(x)}};
  const wards=[-150,-90,-30,30,90].map(x=>({
    corners:[[x,-20],[x+60,-20],[x+60,40],[x,40]].map(([u,v])=>({point:[u,surface(u,v),v]})),
    streets:Array.from({length:4},()=>({width:10}))
  }));
  const parts=[],transit=buildTransit(wards,parts,surface);
  // A foundation on the direct eastern line requires a different alignment.
  const site={model:0,origin:[180,3,0]};
  connectStormDrainage({transit,sites:[site],models:[{width:12,depth:12}],furniture:parts,roads:[]},ground);
  const {branches,inlets}=transit.drainage;
  assert.equal(branches.length,2);
  assert.equal(inlets.length,wards.length);
  assert.ok(inlets.every(p=>p.grate[1]>p.mouth[1]));
  assert.deepEqual(branches[0].source,branches[1].source);
  assert.ok(branches[0].outlet[0]<-237&&branches[1].outlet[0]>237);
  for(const {open,conduit,outlet,apron} of branches){
    const profile=[...open,...conduit,outlet];
    for(let i=1;i<profile.length;i++)assert.ok(profile[i][1]<=profile[i-1][1]);
    for(const [x,y,z] of conduit.slice(1,-1))assert.ok(surface(x,z)-y>=2.35-1e-6);
    assert.ok(surface(outlet[0],outlet[2])<0);
    assert.ok(segment(site.origin[0],site.origin[2],conduit[0],outlet).distance>Math.hypot(6,6)+3);
    assert.ok(apron.up>apron.down);
  }
  assert.equal(transit.reaches.filter(r=>r.spill).length,wards.length-1);
  const water=waterSurface([],0,[],[],undefined,transit.reaches,transit.drainage);
  assert.ok(water.positions.every(Number.isFinite));
  const sea=waterSurface([],0);
  assert.equal((water.positions.length-sea.positions.length)/12,wards.length*2-1+branches.length);
});

test("streets pass under continuous track above separate level canal basins",()=>{
  const parts=[],wards=[];
  for(let i=0;i<7;i++)wards.push({corners:[[i,0],[i+1,0],[i+1,1],[i,1]].map(([u,v])=>({point:[u*90,20+1.5*u+v,v*90]})),streets:Array.from({length:4},()=>({width:10}))});
  const {reaches}=buildTransit(wards,parts);
  reaches.forEach(({track,outline,level,bridges},i)=>{
    if(i){
      assert.deepEqual(track[0],reaches[i-1].track[1]);
      assert.deepEqual(outline[0],reaches[i-1].outline[1]);
    }
    assert.ok(track[0][1]-bridges[0][0][1]>7);
    assert.ok(level<bridges[0][0][1]-1);
  });
  assert.equal(parts.filter(p=>p.id.endsWith("-platform")).length,3);
  const train=metroTrain(reaches);
  assert.equal(train.position(0),train.position(7));
  assert.equal(train.position(train.period),train.position(0));
  assert.ok(train.position(16)>train.position(8));
  assert.ok(train.matrices(19).every(m=>m.every(Number.isFinite)));
});

test("window rays use actual building footprint, height and street surface",()=>{
  const region={center:[0,16,0],models:[{width:42,depth:20,skyline:[{center:[0,30,0],size:[42,60,20]}]}],
    sites:[{origin:[0,16,0],model:0,yaw:Math.PI/2}],roads:[{id:"cape-test",points:[[38,16,-80],[38,16,80]],width:12}]};
  const {size,data}=reflectionField(region,{surface:()=>16,waterLevel:()=>0});
  const read=(x,z)=>[...data.slice(4*((size/2+Math.floor(z/5))*size+size/2+Math.floor(x/5)),4*((size/2+Math.floor(z/5))*size+size/2+Math.floor(x/5))+4)];
  assert.deepEqual(read(2,17),[48,20,95,1]);
  assert.deepEqual(read(17,2),[48,0,35,0]);
  assert.deepEqual(read(38,22),[48,0,60,0]);
});

test("canal walls, viaduct supports and station stairs meet the sloping finished ground",()=>{
  const block={corners:[[0,0],[100,0],[100,80],[0,80]].map(([x,z])=>({point:[x,20+x*.018,z]})),
    streets:Array.from({length:4},()=>({width:10}))};
  const ground=(x,z)=>20+x*.018-2.6*Math.sin(x*Math.PI/100)*Math.sin(z*Math.PI/80);
  const parts=[],{reaches:[basin]}=buildTransit([block],parts,ground);
  assert.ok(basin.level<ground(50,80*.46)-2);
  for(const part of parts.filter(p=>p.id==="metro-pier")){
    const [x,y,z]=part.center;
    assert.ok(Math.abs(y-part.size[1]/2-ground(x,z)+.15)<1e-8);
    assert.ok(Math.abs(y+part.size[1]/2-(20+x*.018+6.05))<1e-8);
  }
  const stairs=parts.filter(p=>p.id.startsWith("metro-0-step-"));
  const first=stairs[0],last=stairs.at(-1);
  assert.ok(first.center[1]+first.size[1]/2-ground(37,first.center[2])<=.18);
  assert.ok(Math.abs(last.center[1]+last.size[1]/2-(20+53*.018+8.44))<1e-8);
});
