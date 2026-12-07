import test from "node:test";
import assert from "node:assert/strict";
import {cityPavement,cityWalkingSurface,cityWalkWidth,streetWallAprons} from "../src/cityPavement.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {inside,segment} from "../src/math.ts";
import {islandRoad} from "../src/islandRoads.ts";
import {planCapeParking} from "../src/capeSidewalk.ts";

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

test("the public sidewalk follows a steep street continuously behind its concrete curb",()=>{
  const road={id:"cape-core-0-0_1-0",from:"west",to:"east",points:[[0,10,0],[100,22,0]],
    width:7.2,sidewalkWidth:3.6,maxGrade:.12,surveyedSidewalk:true};
  const grade=x=>12+x*.12;
  const {surfaces,curbFaces}=cityPavement({roads:[road],sites:[],models:[]},[],grade);
  const walk=surfaces.filter(p=>p.kind==="walk"),curbs=surfaces.filter(p=>p.kind==="curbCap");
  assert.ok(curbFaces.some(p=>p.every(q=>Math.abs(q[2]-3.6)<1e-8)&&p[3][1]-p[0][1]>.19));
  assert.ok(curbs.length>0);
  const floor=walkFromGrid(packCityWalk(walk),true);
  for(let x=23.1;x<77;x+=.1){
    assert.ok(Math.abs(floor(x,5.4)-grade(x)-.15)<1e-7,"the inherited street grade has no steps");
    assert.ok(Math.abs(floor(x,4)-floor(x,6.9))<1e-7,"the walk has no transverse ramp midblock");
  }
});

test("garden court sidewalks ignore terrain humps and meet both sides of a driveway at grade",()=>{
  const street=x=>20+.06*x;
  const driveway=(x,z)=>street(x)+.07*(z-3.6);
  const lo=46.25,hi=53.75;
  const road={id:"cape-waterfront-homes-cross-1",from:"west",to:"east",points:[[0,20,0],[100,26,0]],
    width:7.2,sidewalkWidth:3.6,courtSidewalk:0,driveways:[{mouth:[50,3.6],width:hi-lo,
      shoulders:[[[lo,driveway(lo,3.6),3.6],[lo,driveway(lo,9),9]],
        [[hi,driveway(hi,3.6),3.6],[hi,driveway(hi,9),9]]],
      footprints:[[[lo,3.6],[hi,3.6],[hi,9],[lo,9]]]}]};
  const {surfaces}=cityPavement({roads:[road],sites:[],models:[]},[],(x,z)=>street(x)+(Math.abs(z)>4?Math.sin(x)*2:0));
  const floor=walkFromGrid(packCityWalk(surfaces.filter(p=>p.kind==="walk")),true);
  for(const z of [4.1,5.6,6.9]){
    assert.ok(Math.abs(floor(35,z)-street(35)-.15)<1e-8);
    assert.ok(Math.abs(floor(lo,z)-driveway(lo,z))<1e-8);
    assert.ok(Math.abs(floor(hi,z)-driveway(hi,z))<1e-8);
    assert.equal(floor(50,z),0,"the vehicle apron owns the crossing");
    let before=floor(38,z);
    for(let i=1;i<=240;i++){
      const x=38+i/10,y=x>lo&&x<hi?driveway(x,z):floor(x,z);
      assert.ok(Math.abs(y-before)<.024,"no abrupt change between sidewalk and asphalt");
      before=y;
    }
  }
});

test("ordinary streets get a surveyed sidewalk and very steep streets keep a ramp beside their treads",()=>{
  const street=(id,z,grade)=>({id,from:id+"-west",to:id+"-east",points:[[0,16,z],[100,16+100*grade,z]],
    width:7.2,sidewalkWidth:3.6,maxGrade:grade});
  const east=street("east-quiet",0,.055),hill=street("terraces-steep",40,.137);
  const ground=(x,z)=>{
    const side=z<20?0:40,grade=z<20?.055:.137;
    return 16+grade*x+Math.max(0,Math.abs(z-side)-3.6)*Math.sin(x*.65);
  };
  const plan=cityPavement({roads:[east,hill],sites:[],models:[],trees:[[49,45]]},[],ground);
  const floor=walkFromGrid(packCityWalk(plan.surfaces.filter(p=>p.continuous)),true);
  assert.ok(plan.curbFaces.some(face=>face.every(p=>Math.abs(p[2]-3.6)<1e-8)));
  let treads=0,previous=floor(32,44.55);
  for(let i=1;i<=360;i++){
    const x=32+i*.1;
    assert.ok(Math.abs(floor(x,4.35)-floor(x,6.65))<1e-7,"humps do not tilt a sidewalk across its width");
    assert.ok(Math.abs(floor(x,46.6)-(16+.137*x+.15))<1e-7,"an uninterrupted band follows the building entrances");
    const y=floor(x,44.55);
    assert.ok(y>0&&Math.abs(y-previous)<=.155001);
    if(y-previous>.10)treads++;
    previous=y;
  }
  assert.ok(treads>=8,"the steep part has level treads and short risers");
  assert.equal(plan.curbTrees.bedsByRoad.get(hill.id)?.length,0,"tree pits leave the stair treads continuous");
  assert.ok(plan.terrainCovers.some(p=>inside([52.36,46.66],p)));
});

test("each zebra meets a flush curb ramp without depressing the through route around the corner",()=>{
  const grid=roads.map(road=>({...road,id:road.id.replace(/^cape-/,"cape-core-"),
    sidewalkWidth:3.6,surveyedSidewalk:true}));
  const plan=cityPavement({roads:grid,sites:[],models:[]},[],()=>12);
  const walk=walkFromGrid(packCityWalk(plan.surfaces.filter(p=>p.continuous)),true);
  const bar=plan.markings.find(p=>p[0][0]>3&&p[0][0]<10&&p[0][1]<0&&p[1][0]-p[0][0]>2);
  const x=(bar[0][0]+bar[1][0])/2;
  assert.ok(plan.surfaces.some(p=>p.kind==="warning"&&inside([x,7.3],p.polygon)));
  assert.ok(Math.abs(walk(x,7.001)-12)<1e-7);
  assert.ok(Math.abs(walk(x,9.9)-12.15)<1e-7);
  for(let z=7.5;z<9.3;z+=.05)assert.ok(Math.abs(walk(x,z+.05)-walk(x,z))<=.05*.083+1e-7);
  assert.deepEqual(plan.curbDrops,[],"neither curb ramp requires a guard across the crossing");
});

test("a raised roadway joins the whole corner before the zebra ramp",()=>{
  const grid=roads.map(road=>({...road,points:road.points.map(([x,,z])=>[x,10,z]),sidewalkWidth:3.6}));
  const plan=cityPavement({roads:grid,sites:[],models:[]},[],()=>12);
  const floor=walkFromGrid(packCityWalk(plan.surfaces.filter(p=>p.continuous)),true);
  const bar=plan.markings.find(p=>p[0][0]>3&&p[0][0]<10&&p[0][1]<0&&p[1][0]-p[0][0]>2);
  const x=(bar[0][0]+bar[1][0])/2;
  assert.ok(Math.abs(floor(x,7.001)-12)<1e-7,"the crossing starts at the built asphalt edge");
  assert.ok(Math.abs(floor(x,10.4)-12.15)<1e-7,"the back of the sidewalk approaches the same corner");
  for(let z=7.5;z<9.3;z+=.05){
    assert.ok(Math.abs(floor(x,z+.05)-floor(x,z))<=.05*.083+1e-7,"no transverse hump forms in the ramp");
  }
});

test("the upper side of a tall curb can be guarded in either direction",()=>{
  const road={id:"cape-core-raised-road",from:"west",to:"east",points:[[0,10,0],[100,10,0]],
    width:7.2,sidewalkWidth:3.6,maxGrade:0,surveyedSidewalk:true};
  const plan=cityPavement({roads:[road],sites:[],models:[]},[],x=>x<50?10:12);
  const north=plan.curbDrops.filter(({upper})=>upper[0][2]>0);
  assert.ok(north.some(({upper,inward})=>Math.abs(upper[0][2]-3.6)<1e-8&&inward[1]>0),
    "guard sits on the curb where the sidewalk is higher than the road");
  assert.ok(north.some(({upper,inward})=>Math.abs(upper[0][2]-3.8)<1e-8&&inward[1]<0),
    "guard sits on the cap where the road is higher than the sidewalk");
});

test("rounded curb returns share an exact edge with the asphalt and keep paving behind it",()=>{
  const grid=[street(0,0,1,0,7.2),street(0,0,0,1,7.2),street(-1,0,0,0,7.2),street(0,-1,0,0,7.2)];
  const roadLevel=(x,z)=>12+.02*x+.035*z;
  const plan=cityPavement({roads:grid,sites:[],models:[]},[],roadLevel);
  const curb=plan.curbFaces.filter(p=>plan.curbWallSides.get(p)?.roadContact);
  const floor=walkFromGrid(packCityWalk(plan.surfaces.filter(p=>p.continuous)),true);
  const radius=2.55,center=3.6+radius;
  for(let t=.04;t<Math.PI/2;t+=.04){
    const sample=r=>[center-Math.sin(t)*r,center-Math.cos(t)*r];
    const insideRoad=sample(radius+.045),insideWalk=sample(radius-.045);
    assert.ok(plan.carriageways.some(p=>inside(insideRoad,p)),"asphalt reaches the rounded edge");
    assert.ok(!plan.carriageways.some(p=>inside(insideWalk,p)),"the curb owns the edge on the sidewalk side");
    assert.ok(floor(...insideWalk)>12.15,"the curb and walk seal the edge");
    assert.ok(plan.terrainCovers.some(p=>inside(insideWalk,p)),"soil is removed below the edge");
  }
  const diagonal=center-radius/Math.sqrt(2);
  const seam=curb.flat().filter(([x,,z])=>Math.abs(x-diagonal)<1e-8&&Math.abs(z-diagonal)<1e-8);
  assert.equal(seam.length,4,"both halves of the curb wall reach the same diagonal");
  assert.equal(new Set(seam.map(p=>p[1])).size,2,"both halves meet at the same top and bottom heights");
  assert.ok(plan.curbJoints.some(p=>p.every(([x,,z])=>x>20&&x<40&&z>=3.6-1e-8&&z<=3.8+1e-8)));
});

test("a curbside tree pit follows the built sidewalk and owns the cut beneath it",()=>{
  const road={id:"cape-core-tree-bed",from:"west",to:"east",points:[[0,10,0],[100,13,0]],
    width:7.2,sidewalkWidth:3.6,maxGrade:.03,surveyedSidewalk:true};
  const plan=cityPavement({roads:[road],sites:[],models:[],trees:[[41,5]]},[],x=>20+x*.04);
  const [bed]=plan.curbTrees.bedsByRoad.get(road.id)??[];
  assert.ok(bed);
  const [x,z]=bed.center;
  const soil=walkFromGrid(packCityWalk(plan.surfaces.filter(p=>p.treeBed)),true);
  assert.ok(Math.abs(soil(x,z)-(20+x*.04+.15-.055))<1e-8);
  assert.equal(plan.curbTrees.soilHeights.get(bed.center),soil(x,z));
  assert.ok(plan.terrainCovers.some(p=>inside(bed.center,p)),"natural ground is hidden beneath the sealed tree pit");
  assert.ok(!plan.surfaces.some(p=>p.kind==="walk"&&inside(bed.center,p.polygon)),"sidewalk leaves the tree pit clear");
});

test("curb parking keeps a 1.8 metre walking band and skips bus streets",()=>{
  const road={id:"cape-core-0-0_1-0",from:"west",to:"east",points:[[0,10,0],[100,12,0]],
    width:7.2,sidewalkWidth:3.6,maxGrade:.02,surveyedSidewalk:true};
  const bus={...road,id:"cape-core-0-1_1-1"};
  planCapeParking([road,bus],new Set([bus.id]));
  assert.ok(road.pullout?.parking);
  assert.equal(bus.pullout,undefined);
  const {side,width,start,end,taper}=road.pullout;
  const {carriageways,surfaces,laneDashes}=cityPavement({roads:[road],sites:[],models:[]},[],x=>10+.02*x);
  const pavement=walkFromGrid(packCityWalk(surfaces.filter(p=>p.kind==="walk")),true);
  const outer=road.width/2+road.sidewalkWidth;
  const back=road.width/2+width+.20;
  assert.ok(outer-back>=1.8);
  for(let x=start+taper+.12;x<end-taper-.12;x+=.7){
    assert.ok(carriageways.some(p=>inside([x,side*(road.width/2+width-.1)],p)));
    assert.ok(pavement(x,side*(back+.05))>10);
    assert.ok(pavement(x,side*(outer-.05))>10);
  }
  assert.ok(laneDashes.filter(p=>p.every(([,z])=>z*side>2.9)).length>=9,"individual painted stalls");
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
