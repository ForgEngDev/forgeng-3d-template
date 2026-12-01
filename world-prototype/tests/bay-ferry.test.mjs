import test from "node:test";
import assert from "node:assert/strict";
import {planBayFerry,ferryFloor,ferryPose,furnishTerminals} from "../src/bayFerry.ts";
import {ferryModel} from "../src/ferryModel.ts";

function inlet(){
  const sea=2,ground=(_x,z)=>sea+(Math.abs(z)-180)*.12;
  const terrain={settings:{water:sea},surface:ground,waterLevel:()=>sea,landscape:{waterAt:()=>-Infinity}};
  const cities=[["cape",310],["terraces",-310]].map(([id,z])=>({id,center:[0,ground(0,z),z],focus:[0,ground(0,z),z]}));
  const roads=cities.map(({id,center:[,y,z]})=>({id:id+"-main",width:9,points:[[-150,y,z],[150,y,z]]}));
  const world={region:{settlements:cities,roads,sites:[],models:[],walks:[]}};
  return {world,terrain};
}

test("the ferry joins public roads on two dry shores, berths in open water and stays clear of a low bridge",()=>{
  const {world,terrain}=inlet(),service=planBayFerry(world,terrain);
  assert.ok(service);
  for(const terminal of service.terminals){
    assert.equal(terminal.access[0][2],world.region.roads.find(r=>r.id===terminal.roadId).points[0][2]);
    const first=terminal.access.at(-1),quay=terminal.quay,mid=first.map((v,k)=>(v+quay[k])/2);
    assert.ok(terminal.access.every(([x,y,z])=>Math.abs(y-terrain.surface(x,z)-.052)<1e-6));
    assert.ok(Math.abs(ferryFloor(service,mid[0],mid[2])-mid[1])<1e-5);
    assert.equal(ferryFloor(service,terminal.berth[0],terminal.berth[2]),-Infinity);
    assert.ok(terrain.surface(terminal.berth[0],terminal.berth[2])<service.water-1.8);
  }
  const parts=[];furnishTerminals(service,parts,terrain);
  assert.ok(parts.some(p=>p.id==="ferry-0-shelter-roof")&&parts.some(p=>p.id==="ferry-1-pier"));
  const court=parts.find(p=>p.id==="ferry-1-market-apron");
  assert.ok(court&&parts.some(p=>p.id==="ferry-1-awning"));
  assert.ok(Math.abs(ferryFloor(service,court.center[0],court.center[2])-(court.center[1]+court.size[1]/2))<1e-6);
  world.region.roads.push({id:"crossing",width:12,points:[[-1600,6,0],[1600,6,0]],bridges:[[0,1]]});
  assert.equal(planBayFerry(world,terrain),undefined);
});

test("the double-ended ferry dwells, crosses in both directions and returns to the same berth and heading",()=>{
  const {world,terrain}=inlet(),service=planBayFerry(world,terrain),first=ferryPose(service,0);
  const second=ferryPose(service,first.half+7),forward=ferryPose(service,first.half/2+11);
  const back=ferryPose(service,first.half*1.5+11);
  assert.equal(first.dockedAt,0);assert.equal(second.dockedAt,1);
  assert.equal(forward.dockedAt,undefined);assert.equal(back.dockedAt,undefined);
  assert.equal(second.yaw,first.yaw);
  assert.ok(Math.hypot(forward.point[0]-back.point[0],forward.point[2]-back.point[2])<1e-5);
  const repeated=ferryPose(service,first.period*100+8);
  assert.equal(repeated.dockedAt,0);
  assert.ok(Math.hypot(repeated.point[0]-first.point[0],repeated.point[2]-first.point[2])<1e-5);
  const mesh=ferryModel();assert.equal(mesh.colors.length/4,mesh.positions.length/3);
  assert.ok(mesh.normals.every(Number.isFinite));
});
