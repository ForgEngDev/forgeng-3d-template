import assert from "node:assert/strict";
import test from "node:test";
import {motorwayPlanting} from "../src/motorwayPlanting.ts";
import {motorwayProtection,protectionMeshes,protectionSolids} from "../src/motorwayProtection.ts";
import {motorwayDriveStops} from "../src/motorwayDriveStops.ts";
import {motorwayRoute} from "../src/motorwayNetwork.ts";
import {CORE_NORTH,CORE_SIZE,CORE_WEST} from "../src/terrain.ts";
import {circleContact} from "../../src/scene/physics.ts";

const side=(x,z,dx,dz)=>Array.from({length:21},(_,i)=>[x+i*10*dx,9,z+i*10*dz]);
const road=(id,from,to,points,extra={})=>({id,from,to,points,width:18,motorway:true,...extra});
const roads=[road("a","ring-km0","east",side(0,0,1,0),{bridges:[[13,17]]}),
  road("b","east","south",side(200,0,0,1)),road("c","south","west",side(200,200,-1,0),{tunnels:[[5,11]]}),
  road("d","west","ring-km0",side(0,200,0,-1)),
  road("ring-ramp-spur","east","local",[[200,9,0],[226,9,10],[250,8,16]],{width:7,motorway:false}),
  road("access","park","town",[[70,9,-64],[70,9,-5]],{width:6,motorway:false}),
  road("overpass","hill","town",[[100,17,-64],[100,17,5]],{width:6,motorway:false})];
const terrain={surface:()=>8.8,waterLevel:()=>0};

test("travel links use dry northern and eastern stations and a station inside the tunnel",()=>{
  const mapped=roads.map(r=>({...r,points:r.points.map(([x,y,z])=>[CORE_WEST+CORE_SIZE+500+x,y,CORE_NORTH-700+z])}));
  mapped[2].tunnels=[[3,17]];
  const route=motorwayRoute(mapped);
  const stops=motorwayDriveStops(mapped);
  assert.deepEqual(stops.map(s=>s.id),["drive-north","drive-east","drive-tunnel"]);
  for(const stop of stops){
    const {p,elevated,bridge}=route.frame(stop.km*1000);
    assert.deepEqual(p,stop.point);
    assert.equal(elevated,stop.id==="drive-tunnel");
    assert.equal(bridge,false);
  }
  assert.equal(motorwayDriveStops([]).length,0);
});

test("trees, street planting and grass respect shoulders, merging lanes and the vertical road envelope",()=>{
  const allowed=motorwayPlanting(roads);
  assert.equal(allowed(30,12.4,8.8,1.2,1),false);
  assert.equal(allowed(30,16,8.8,10,5),false);
  assert.equal(allowed(30,22,8.8,10,5),true);
  assert.equal(allowed(150,0,-5,18,4),false,"crown would grow through deck");
  assert.equal(allowed(150,0,1,1.2,1),true,"low plants below bridge");
  assert.equal(allowed(130,200,19,8,3),true,"intact hillside above tunnel");
  assert.equal(allowed(130,200,13,8,3),false,"exposed portal");
  assert.equal(allowed(240,13,8.8,7,2),false,"ramp");
});

test("roadside meshes and colliders keep the asphalt, approaches, bridge and bore clear",()=>{
  const runs=motorwayProtection(roads,terrain),solids=protectionSolids(runs);
  assert.ok(runs.some(r=>r.kind==="fence")&&runs.some(r=>r.kind==="rail"));
  const blocked=(x,z)=>solids.some(s=>circleContact(s.points,x,z,.2));
  for(const kind of ["rail","fence"]){
    const r=runs.find(run=>run.kind===kind&&run.posts.some(p=>p.station>14&&p.station<98));
    const p=r.posts.find(p=>p.station>14&&p.station<98);
    assert.ok(blocked(p.p[0],p.p[2]));
    assert.equal(blocked(70,-Math.abs(p.p[2])),false,"local road opening");
    assert.equal(blocked(100,-Math.abs(p.p[2])),true,"grade-separated road leaves the perimeter closed");
  }
  assert.equal(blocked(50,6.7),false);
  assert.equal(blocked(150,-17.2),false,"bridge");
  const meshes=protectionMeshes(runs);
  for(const m of Object.values(meshes)){
    assert.equal(m.positions.length,m.normals.length);
    assert.equal(m.positions.length/3,m.uvs.length/2);
    assert.ok(m.indices.length>0&&m.indices.every(i=>i<m.positions.length/3));
    assert.ok(m.positions.every(Number.isFinite));
  }
});
