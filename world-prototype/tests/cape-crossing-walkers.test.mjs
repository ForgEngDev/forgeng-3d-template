import test from "node:test";
import assert from "node:assert/strict";
import {capeCrossingWalkers} from "../src/capeCrossingWalkers.ts";

function crossing(junction,roadId,x=0){
  const landings=[[x,10.055,-9.7],[x,11.025,9.7]];
  return {junction,roadId,landings,ends:[],groups:2,offset:0};
}
const ground=(_x,z)=>10+(z+9.7)*.05;

test("a walker requests a crossing from the sidewalk, obeys WALK and clears the full zebra",()=>{
  const zebra=crossing("junction","avenue"),crowd=capeCrossingWalkers([zebra],ground);
  let now=0;
  const until=(predicate,color)=>{
    for(let i=0;i<2500;i++){
      crowd.tick(now,()=>color);now+=.1;
      if(predicate())return;
    }
    assert.fail("walker did not reach the expected state");
  };
  until(()=>crowd.walkers[0]?.stage==="approach","stop");
  const person=crowd.walkers[0],side=Math.sign(person.position[2]);
  assert.ok(Math.abs(person.position[2])>9.7&&person.position[0]>4);
  until(()=>crowd.waiting("junction"),"clearance");
  assert.equal(crowd.occupied("junction"),false);
  assert.equal(person.gait,0);
  const curb=[...person.position];
  until(()=>crowd.waiting("junction"),"stop");
  assert.deepEqual(person.position,curb);
  until(()=>crowd.occupied("junction"),"walk");
  assert.equal(crowd.waiting("junction"),false);
  let distanceToFarCurb=Math.abs(person.position[2]+side*10.5);
  for(let i=0;i<300&&crowd.occupied("junction");i++){
    crowd.tick(now,()=>"clearance");now+=.1;
    assert.ok(Math.abs(person.position[0])<1e-8||person.stage==="depart");
    const distance=Math.abs(person.position[2]+side*10.5);
    assert.ok(distance<=distanceToFarCurb+.001);distanceToFarCurb=distance;
    assert.ok(Math.abs(person.position[1]-ground(person.position[0],person.position[2]))<.16);
  }
  assert.equal(person.stage,"depart");
  assert.ok(Math.sign(person.position[2])===-side&&Math.abs(person.position[2])>9.7);
  until(()=>crowd.walkers.length===0,"stop");
});

test("arrivals vary by corner, remain deterministic, and suspended time introduces no phantom waits",()=>{
  const fixtures=Array.from({length:12},(_,i)=>crossing("j"+i,"road"+i,i*70));
  const busStops=fixtures.slice(0,4).map(({roadId})=>({roadId}));
  const a=capeCrossingWalkers(fixtures,ground,busStops),b=capeCrossingWalkers([...fixtures].reverse(),ground,busStops);
  const first=new Map(),visits=new Map();
  for(let tenth=0;tenth<=7000;tenth++){
    const seconds=tenth/10;
    const color=()=>seconds%40>=22&&seconds%40<32?"walk":"stop";
    a.tick(seconds,color);b.tick(seconds,color);
    assert.ok(a.walkers.length<=a.capacity);
    const current=new Map(b.walkers.map(w=>[w.crossing.junction,w]));
    for(const walker of a.walkers){
      const id=walker.crossing.junction,other=current.get(id);
      assert.deepEqual(walker.position,other.position);
      assert.equal(walker.stage,other.stage);
      if(walker.stage==="approach"){
        if(!visits.has(id))visits.set(id,new Set());
        visits.get(id).add(walker);
        if(!first.has(id))first.set(id,seconds);
      }
    }
  }
  assert.equal(first.size,12);
  assert.ok(Math.max(...first.values())-Math.min(...first.values())>40);
  const arrivals=busStops.length,station=[...visits].filter(([id])=>Number(id.slice(1))<arrivals);
  const residential=[...visits].filter(([id])=>Number(id.slice(1))>=arrivals);
  const mean=values=>values.reduce((sum,[,walkers])=>sum+walkers.size,0)/values.length;
  assert.ok(mean(station)>mean(residential));
  const before=new Map(a.walkers.map(w=>[w,[...w.position]]));
  a.tick(86400,()=>"stop");
  for(const w of a.walkers){
    const p=before.get(w);
    if(p)assert.ok(Math.hypot(w.position[0]-p[0],w.position[2]-p[2])<.4);
    else assert.equal(w.stage,"approach");
  }
});
