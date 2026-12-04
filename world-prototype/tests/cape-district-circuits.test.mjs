import assert from "node:assert/strict";
import test from "node:test";
import {capeCoreStreets} from "../src/capeCoreStreets.ts";
import {capeDistrictCircuit} from "../src/capeDistrictCircuits.ts";
import {applyCapeTraffic} from "../src/capeTraffic.ts";
import {capeTurn} from "../src/capeRoadRules.ts";
import {DEFAULTS} from "../src/contracts.ts";

function plan(roads){
  const region={capeCorePreview:true,roads:structuredClone(roads),trees:[]};
  applyCapeTraffic({region,settings:DEFAULTS,earthworks:[]});
  return region;
}

test("three district circuits serve previously unused streets in both directions and keep the core and bus stops",()=>{
  const isExtension=road=>/^cape-core-(west|north|south)-/.test(road.id);
  const baseline=plan(capeCoreStreets.filter(road=>!isExtension(road))).capeTraffic.routes;
  const {capeTraffic,streetFixtures,roads}=plan(capeCoreStreets),{routes}=capeTraffic;
  assert.equal(routes.length,baseline.length);
  assert.deepEqual(routes.filter(route=>route.bus),baseline.filter(route=>route.bus));
  const before=new Set(baseline.flatMap(r=>r.lanes)),after=new Set(routes.flatMap(r=>r.lanes));
  assert.ok([...before].every(lane=>after.has(lane)),"retain service on every existing directed lane");
  assert.ok(after.size>=before.size+40);
  const source=new Map(roads.map(r=>[r.id,r]));
  const controls=new Map(streetFixtures.capeApproaches.map(a=>[a.roadId+"/"+a.junction,a.turns]));
  const directed=id=>{
    const forward=id.endsWith(">"),road=source.get(id.slice(0,-1));
    assert.ok(road&&(forward||!road.oneWay));
    const [a,b]=forward?road.points:road.points.toReversed(),dx=b[0]-a[0],dz=b[2]-a[2],span=Math.hypot(dx,dz);
    return {road,from:forward?road.from:road.to,to:forward?road.to:road.from,dx:dx/span,dz:dz/span};
  };
  const districts={Zapad:"west",Sever:"north",Jug:"south"};
  for(const [i,route] of routes.entries()){
    const family=districts[route.name.slice(0,-1)];
    if(!family){assert.deepEqual(route,baseline[i]);continue;}
    assert.equal(Math.round(route.lanes.length/4),Math.round(baseline[i].lanes.length/4),"same planned fleet allocation");
    assert.ok(route.lanes.filter(lane=>lane.startsWith("cape-core-"+family+"-")).length>=6);
    assert.ok(route.lanes.filter(lane=>before.has(lane)).length>=3);
    const edges=route.lanes.map(directed);
    for(const [at,edge] of edges.entries()){
      const next=edges[(at+1)%edges.length],turn=capeTurn(edge.dx,edge.dz,next.dx,next.dz);
      assert.equal(edge.to,next.from);
      assert.notEqual(edge.road,next.road);
      const legal=controls.get(edge.road.id+"/"+edge.to);
      if(legal)assert.ok(legal.includes(turn));
      assert.ok(after.has(edge.road.id+(edge.from===edge.road.from?"<":">")));
    }
  }
});

test("a missing directed connection rejects the entire district circuit for that layout",()=>{
  let segments=0;
  assert.equal(capeDistrictCircuit("Zapad",(from,to)=>++segments===2?undefined:[{from,to}]),undefined);
  assert.equal(segments,2);
});
