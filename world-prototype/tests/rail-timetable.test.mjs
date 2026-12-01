import test from "node:test";
import assert from "node:assert/strict";
import {railTimetable} from "../src/railTimetable.ts";
import {regionalTrainCab} from "../src/regionalTrainCab.ts";
import {islandRailService} from "../src/islandRailService.ts";

function timetable(points,stops,kind="regional"){
  const chain=[0];
  points.slice(1).forEach((p,i)=>chain.push(chain[i]+Math.hypot(p[0]-points[i][0],p[2]-points[i][2])));
  return railTimetable({points,stops,kind,stations:stops.map(String)},chain);
}
test("express reaches line speed on a long straight, stops and reverses at the same berth",()=>{
  const train=timetable([[0,0,0],[16000,0,0]],[0,1]);
  const oneWay=train.period/2;
  assert.equal(train.motion(8).metres,0);
  assert.equal(train.motion(oneWay+8).metres,16000);
  const cruiseSpeed=train.motion(130).metres-train.motion(129).metres;
  assert.ok(Math.abs(cruiseSpeed-250/3.6)<1e-6);
  assert.equal(train.motion(oneWay+8).increasing,false);
  const passage=train.passingTime(7500);
  assert.equal(train.motion(passage).increasing,false);
  assert.ok(Math.abs(train.motion(passage).metres-7500)<.001);
  assert.equal(train.motion(train.period).metres,0);
  assert.ok(Math.abs(train.motion(53).metres+train.motion(oneWay+53).metres-16000)<1e-6);
});
test("express brakes before a tight bend in both directions",()=>{
  const r=120,points=[[0,0,0],[2000,0,0],[3990,0,0],[4000,0,0]];
  for(let i=1;i<=32;i++){
    const a=i*Math.PI/64;
    points.push([4000+r*Math.sin(a),0,r*(1-Math.cos(a))]);
  }
  points.push([4120,0,130],[4120,0,2120],[4120,0,4120]);
  const train=timetable(points,[0,points.length-1]),limits=[0,0];
  for(let t=0;t<train.period;t+=.25){
    const {metres,increasing}=train.motion(t);
    if(metres<4010||metres>4178)continue;
    const speed=Math.abs(train.motion(t+.25).metres-metres)*4;
    limits[Number(increasing)]=Math.max(limits[Number(increasing)],speed);
  }
  for(const speed of limits)assert.ok(Math.abs(speed-Math.sqrt(1.15*r))<.1);
});
test("express nose narrows towards the tip and carries outward-facing front panels",()=>{
  const mesh=regionalTrainCab(),xs=mesh.positions.filter((_,i)=>i%3===0),front=Math.max(...xs);
  const tip=[],rear=[];
  for(let i=0;i<xs.length;i++){
    if(xs[i]===front)tip.push(Math.abs(mesh.positions[3*i+2]));
    if(xs[i]===Math.min(...xs))rear.push(Math.abs(mesh.positions[3*i+2]));
  }
  assert.ok(Math.max(...tip)<.3&&Math.max(...rear)>1.3);
  assert.ok(xs.some((x,i)=>x===front&&mesh.normals[3*i]>.99));
  assert.equal(mesh.indices.length%3,0);
});

test("a reversing R1 train departs from its arrival track and takes the terminal crossover",()=>{
  const points=Array.from({length:121},(_,i)=>[i*10,0,0]);
  const line={points,stops:[5,115],stations:["A","B"],kind:"regional",structures:Array(120).fill("formation")};
  const train=islandRailService(line);
  const z=(t)=>train.cabMatrices(t)[0][14];
  assert.ok(Math.abs(z(0)+2.15)<1e-5);
  assert.ok(Math.abs(z(train.period-.01)-z(.01))<1e-5);
  assert.ok(Math.abs(z(train.period/2-.01)-z(train.period/2+.01))<1e-5);
  assert.ok(Math.abs(z(train.period/4)-2.15)<1e-5);
  assert.ok(Math.abs(z(3*train.period/4)+2.15)<1e-5);
  const legacy=islandRailService({...line,structures:undefined});
  assert.equal(legacy.cabMatrices(35)[0][14],0);
});
