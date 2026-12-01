import test from "node:test";
import assert from "node:assert/strict";
import {cityPavement,cityWalkingSurface,cityWalkWidth,streetWallAprons} from "../src/cityPavement.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {inside,segment} from "../src/math.ts";
import {islandRoad} from "../src/islandRoads.ts";

const node=(i,j)=>"cape-"+i+"-"+j;
function street(i,j,k,l,width){
  return {id:node(i,j)+"_"+node(k,l),from:node(i,j),to:node(k,l),
    points:[[i*70,0,j*70],[k*70,0,l*70]],width,maxGrade:0};
}
const roads=[street(0,0,1,0,14),street(1,0,1,1,6.3),street(1,1,0,1,6.3),street(0,1,0,0,6.3),street(0,0,-1,0,14)];
const corners=roads.slice(0,4).map(r=>[r.points[0][0],r.points[0][2]]);
const bed=[[24,24],[32,24],[32,31],[24,31]];
const model={width:15,depth:16,entry:[0,-7.7],exit:[0,-1]};
const site={origin:[43,0,25],yaw:0,model:0,frontStreet:roads[0].id};
const base={roads,sites:[site],models:[model],streetFixtures:{stops:[],signals:[{junction:node(0,0),roadId:roads[0].id}]}};

test("worker walk grid preserves curb heights and boundary ownership across city cells",()=>{
  const patches=cityPavement({...base,civicBlocks:[]}).surfaces;
  const original=cityWalkingSurface(patches),grid=packCityWalk(patches);
  const transported=walkFromGrid(structuredClone(grid,{transfer:[grid.patches.buffer]}));
  for(let x=-76;x<=81;x+=1.25)for(let z=-12;z<=83;z+=1.5)
    assert.equal(transported(x,z),original(x,z));
  for(const patch of patches)for(const [x,z] of patch.polygon)assert.equal(transported(x,z),original(x,z));
});

test("city entrances join full-width pavements and the civic plaza leaves planted and indoor spaces open",()=>{
  const block={corners,roads:roads.slice(0,4).map(r=>r.id),beds:[bed]};
  const plan=cityPavement({...base,civicBlocks:[block]}),height=cityWalkingSurface(plan.surfaces);
  assert.equal(cityWalkWidth(roads[0]),4.6);
  for(let d=.08;d<10.27;d+=.2) assert.ok(height(43,17.3-d)>.033);
  assert.ok(height(26,22)>.14);
  assert.equal(height(27,27),0);
  assert.equal(height(43,25),0);
  const residential=cityWalkingSurface(cityPavement({...base,civicBlocks:[]}).surfaces);
  assert.ok(residential(38.4,15)>.07,"commercial frontage reaches the facade across its width");
});

test("a surveyed civic parcel owns its own paving up to the recessed door",()=>{
  const streets=roads.map(road=>({...road,surveyedSidewalk:true}));
  const plan=cityPavement({...base,roads:streets,sites:[{...site,civicParcel:"M4"}]});
  assert.ok(plan.surfaces.some(patch=>patch.kind==="walk"&&patch.surveyed));
  assert.ok(plan.surfaces.every(patch=>patch.kind!=="forecourt"));
});

test("intersection mouths share their asphalt boundary with the lowered crossing, with a stop bar on the inbound lane",()=>{
  const plan=cityPavement({...base,civicBlocks:[]}),height=cityWalkingSurface(plan.surfaces);
  const zebra=plan.markings.find(p=>p[0][0]>3 && p[0][0]<10 && p[0][1]<0 && p[1][0]-p[0][0]>2);
  assert.ok(zebra);
  const x=(zebra[0][0]+zebra[1][0])/2;
  assert.ok(height(x,7.22)<.076,"the sidewalk has a dropped kerb on this crossing");
  assert.ok(height(x,8.7)>.145,"the through route above the ramp remains level");
  assert.ok(height(35,7.23)>.145);
  assert.ok(plan.markings.some(p=>p.every(q=>q[0]>x+2&&q[0]<x+4&&q[1]<0)));
  for(let x=-20.03;x<70;x+=1.31)for(let z=-16.01;z<25;z+=.93){
    const owners=plan.carriageways.filter(poly=>inside([x,z],poly)).length;
    assert.ok(owners<=1);
    if(owners)assert.ok(height(x,z)===0,"no duplicate carriageway and pavement");
  }
});

test("a flyover fork does not create ground asphalt when its node has a city prefix",()=>{
  const fork="cape-sea-fork";
  const links=[
    {id:"flyover",from:"bridge",to:fork,points:[[-50,12,0],[0,12,0]]},
    {id:"flyover-on",from:fork,to:"entry",points:[[0,12,0],[50,12,0]]},
    {id:"flyover-off",from:fork,to:"exit",points:[[0,12,0],[50,12,0.2]]},
  ].map(road=>({...road,width:3.7,bridges:[[0,1]]}));
  assert.deepEqual(cityPavement({roads:links,sites:[],models:[]}).carriageways,[]);
});

test("a narrow protected spot on the approach cannot discard an otherwise reachable city",()=>{
  const t={settings:{water:0,maxRoadGrade:.08},height:()=>12,base:()=>12,waterLevel:()=>0,
    landscape:{waterAt:()=>-Infinity,wetAt:()=>0}};
  const start={id:"edge",point:[76,12,38]},end={id:"cape",point:[861,12,433]};
  const hole=[221.86667,103.46667],outside=(x,z)=>Math.hypot(x-hole[0],z-hole[1])>2;
  const link=islandRoad("spur",[start],end,t,outside);
  assert.ok(link);
  assert.deepEqual(link.points[0],start.point);
  assert.deepEqual(link.points.at(-1),end.point);
  for(let i=1;i<link.points.length;i++)assert.ok(segment(...hole,link.points[i-1],link.points[i]).distance>=2);
});

test("an inset apartment wing shares the whole sidewalk frontage, including in a mixed outer neighbourhood",()=>{
  const road=roads[0],back=road.width/2+cityWalkWidth(road);
  const stair={...site,suburban:true,origin:[40,0,back+9],frontage:{width:2,points:[[40,0,back+1],[40,0,back]]}};
  const stepped={...model,family:"residential",envelope:{plates:[
    [[-7,-8],[0,-8],[0,7],[-7,7]],[[0,-5],[7,-5],[7,7],[0,7]],
  ]}};
  const paving=streetWallAprons(stair,stepped,road),owners=(x,z)=>paving.filter(p=>inside([x,z],p.polygon)).length;
  assert.equal(owners(35,back+.5),1);
  assert.equal(owners(45,back+3.5),1);
  assert.equal(owners(35,back+2),0);
  assert.equal(owners(45,back-.5),0);
  assert.equal(streetWallAprons(stair,{...stepped,family:"house"},road).length,0);
});
