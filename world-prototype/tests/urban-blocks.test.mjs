import test from "node:test";
import assert from "node:assert/strict";
import {urbanBlocks} from "../src/urbanBlocks.ts";
import {peninsulaStreetWidths,peninsulaSurvey} from "../src/peninsulaStreets.ts";
import {gradeCityStreets} from "../src/cityStreetGrade.ts";
import {inDistrict} from "../src/districtFootprint.ts";
import {residentialCourt} from "../src/urbanFrontage.ts";
import {inside,polygonsOverlap} from "../src/math.ts";

test("a street follows a hollow between intersections and meets its neighbours at the surveyed height",()=>{
  const first=[0,50,0],cross=[120,50,0],last=[120,50,90];
  const roads=[[first,cross],[cross,last]].map((points,i)=>({id:"cape-"+i,points,width:8,maxGrade:0}));
  const natural=(x,z)=>12+.035*z-1.4*Math.sin(Math.PI*x/120);
  const formations=gradeCityStreets(roads,natural,.08);
  assert.equal(formations[0].points.at(-1),formations[1].points[0]);
  const dip=formations[0].points.find(p=>Math.abs(p[0]-60)<.01);
  assert.ok(Math.abs(dip[1]-10.6)<1e-8);
  for(const bed of formations){
    assert.equal(bed.kind,"road");
    assert.ok(bed.halfWidth+bed.blend<15);
    for(const [x,y,z] of bed.points)assert.ok(Math.abs(y-natural(x,z))<1e-8);
  }
  assert.ok(roads.every(r=>r.maxGrade<=.08));
});

test("short station blocks and contour blocks remain connected to the surveyed gateway",()=>{
  const cells=Array.from({length:63},(_,n)=>({i:n%7,j:Math.floor(n/7)}));
  const flat={base:()=>12,waterLevel:()=>0,landscape:{wetAt:()=>0}};
  const plan=urbanBlocks("cape",7,9,86,cells,[3,9],42,(x,z)=>[x,12,z],flat,()=>true);
  assert.deepEqual(plan.gate.point,[-43,12,387]);
  assert.equal(plan.blocks.filter(b=>b.landmark).length,1);
  assert.equal(plan.blocks.reduce((a,b)=>a+b.area,0),cells.length);
  const junctions=new Map();
  for(const {corners} of plan.blocks)for(let i=0;i<corners.length;i++){
    const a=corners[i],b=corners[(i+1)%corners.length];
    const links=junctions.get(a.id)??new Set();links.add(b.id);junctions.set(a.id,links);
    const back=junctions.get(b.id)??new Set();back.add(a.id);junctions.set(b.id,back);
  }
  assert.ok([...junctions.values()].filter(s=>s.size===3).length>12);
  const corridor={row:3,first:0,last:6};
  const widths=peninsulaStreetWidths("cape",plan.blocks,plan.gate,corridor,flat);
  const reached=new Set([plan.gate.id]);
  for(let i=0;i<widths.size;i++)for(const key of widths.keys()){
    const [a,b]=key.split("_");
    if(reached.has(a)||reached.has(b)){reached.add(a);reached.add(b);}
  }
  for(const key of widths.keys())assert.ok(key.split("_").every(id=>reached.has(id)));
  assert.ok(reached.has("cape-3-4")||reached.has("cape-4-4"),"the main street serves the station block");
  assert.ok([...widths.values()].includes(17.6));
  assert.ok([...widths.values()].includes(12.4));
});

test("an interior intersection follows a curving contour while a level district retains straight streets",()=>{
  const cells=Array.from({length:81},(_,n)=>({i:n%9,j:Math.floor(n/9)}));
  const at=(x,z)=>[x,30,z],terrain={base:()=>30,waterLevel:()=>0,landscape:{wetAt:()=>0}};
  const point=ground=>peninsulaSurvey(cells,9,9,80,at,{...terrain,base:ground},()=>true)(5,5);
  const level=point(terrain.base);
  const hillside=point((x,z)=>30+.11*z+1.2*Math.cos((x-40)*Math.PI/80));
  assert.deepEqual(level,[40,30,40]);
  assert.ok(hillside[2]<level[2]-4);
});

test("the cape boulevard, collectors and access streets have successively steeper design limits",()=>{
  for(const [width,target] of [[17.6,.06],[12.4,.075],[10.4,.075],[7,.09]]){
    const road={id:"cape-grade",points:[[0,5,0],[100,18,0]],width,maxGrade:0};
    gradeCityStreets([road],x=>5+.13*x,.12);
    assert.ok(Math.abs(road.maxGrade-target)<1e-8);
  }
});

test("urban reservation follows actual curved frontage and honours the requested setback",()=>{
  const town={center:[0,0,0],halfWidth:80,halfDepth:80,yaw:0,cols:1,rows:1,spacing:100,runs:[{row:0,first:0,last:0}],
    boundary:[[-50,-45,50,-30],[50,-30,35,45],[35,45,-50,40],[-50,40,-50,-45]]};
  assert.equal(inDistrict(town,0,0,0),true);
  assert.equal(inDistrict(town,40,-43,0),false);
  assert.equal(inDistrict(town,40,-43,12),true);
});

test("a residential court has a sidewalk passage clear of the adjoining homes",()=>{
  const corners=[[0,0],[80,0],[80,70],[0,70]].map(([x,z])=>({point:[x,0,z]}));
  const roads=corners.map(()=>({width:7}));
  const box=(x,z)=>[[x,z],[x+13,z],[x+13,z+15],[x,z+15]];
  const lots=[box(10,8),box(52,8),box(34,45)],gardens=[],paving=[],trees=[];
  residentialCourt([40,32],corners,roads,lots,gardens,paving,trees);
  assert.equal(paving.length,1);assert.equal(gardens.length,2);
  assert.ok(lots.every(lot=>[...gardens,...paving].every(p=>!polygonsOverlap(lot,p))));
  assert.ok(trees.every((tree,i)=>inside(tree,gardens[i])));
  const paths=[];
  residentialCourt([40,32],corners,roads,[...lots,box(35,25)],[],paths,[]);
  assert.equal(paths.length,0);
});

