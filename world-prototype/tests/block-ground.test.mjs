import test from "node:test";
import assert from "node:assert/strict";
import {planBlockGround,surveyBlockGround} from "../src/blockGround.ts";
import {blockGroundMask} from "../src/blockGroundMask.ts";
import {cityPavement,cityWalkingSurface} from "../src/cityPavement.ts";
import {inside,polygonsOverlap} from "../src/math.ts";

function block(use="high-street"){
  const polygon=[[0,0],[50,0],[100,0],[100,80],[50,80],[0,80]];
  const roads=polygon.map(([x,z],i)=>{
    const [u,v]=polygon[(i+1)%polygon.length];
    return {id:"cape-street-"+i,from:"cape-"+i,to:"cape-"+((i+1)%polygon.length),points:[[x,0,z],[u,0,v]],width:6.8,maxGrade:0};
  });
  const sites=[[22,20],[68,20],[20,58],[73,58]].map(([x,z],i)=>({origin:[x,0,z],model:0,yaw:0,frontStreet:roads[[0,1,4,3][i]].id}));
  const model={width:12,depth:10,family:"residential",floors:5,entry:[0,-5],exit:[0,-1]};
  return {roads,sites,models:[model],gardens:[[[8,36],[22,36],[22,42],[8,42]]],trees:[],peninsulaBlocks:[{district:"cape",use,polygon}]};
}
test("mixed blocks pave to the sidewalk and their lane fits the gap between occupied plates",()=>{
  const region=block(),p=planBlockGround(region),[alley]=p.alleys;
  assert.equal(p.alleys.length,1);
  assert.ok(alley.through&&alley.kind==="service"&&alley.width>=4.5);
  assert.ok(p.surfaces.some(s=>inside([22,12],s.polygon)),"hardscape between the front wall and public sidewalk");
  assert.ok(!p.surfaces.some(s=>inside([42,33],s.polygon)),"vacant land inside a sparse mixed block becomes a garden");
  assert.ok(!p.surfaces.some(s=>inside([14,38],s.polygon)),"planted opening");
  assert.ok(!p.surfaces.some(s=>inside([55,2],s.polygon)),"public street");
  for(const {origin:[x,,z]} of region.sites){
    assert.ok(!polygonsOverlap(alley.polygon,[[x-6,z-5],[x+6,z-5],[x+6,z+5],[x-6,z+5]]));
  }
  assert.ok(!polygonsOverlap(alley.polygon,region.gardens[0]));
  assert.equal(planBlockGround(region),p);
});
test("terrain survey, the worker and the camera agree on grade-approved passages and planted openings",()=>{
  const w=block();
  surveyBlockGround(w,{surface:()=>10,waterLevel:()=>0});
  const plan=planBlockGround(w),count=w.trees.length;
  assert.ok(w.blockAlleys.length&&w.blockCourts.length&&count);
  assert.deepEqual(planBlockGround(structuredClone(w)),plan);
  const [service]=w.blockAlleys;
  const p=cityPavement(w,w.blockAlleys),lift=cityWalkingSurface(p.surfaces);
  const road=w.roads.find(q=>q.id===service.startRoad),[a,b]=road.points;
  const [x,z]=service.from,dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
  const s=((x-a[0])*dx+(z-a[2])*dz)/len,side=Math.sign(dx*(z-a[2])-dz*(x-a[0]));
  const at=d=>[a[0]+(dx*s-side*dz*d)/len,a[2]+(dz*s+side*dx*d)/len];
  assert.ok(lift(...at(road.width/2+.25))<.08,"depressed kerb leads into the service court");
  assert.ok(lift(...at(road.width/2+2.2))>.14,"pedestrian through route stays raised");
  surveyBlockGround(w,{surface:()=>0,waterLevel:()=>5});
  assert.deepEqual(w.blockAlleys,[]);assert.equal(w.trees.length,count);
  assert.deepEqual(planBlockGround(structuredClone(w)).alleys,[]);
});
test("garden quarters keep private yards, and park blocks receive no development surface",()=>{
  const p=planBlockGround(block("garden"));
  assert.ok(p.surfaces.some(s=>inside([22,13],s.polygon)),"short entrance from the frontage");
  assert.ok(!p.surfaces.some(s=>inside([46,42],s.polygon)),"open rear gardens");
  assert.deepEqual(p.alleys,[]);
  assert.deepEqual(planBlockGround(block("lakeside")),{surfaces:[],alleys:[]});
});
test("a civic tower plaza extends between its occupied wings and through the former bounding box",()=>{
  const w=block(),site=w.sites[0],polygon=w.peninsulaBlocks[0].polygon;
  const plates=[[[-12,-3],[0,-3],[0,3],[-12,3]],[[0,-3],[4,-3],[4,12],[0,12]]];
  w.sites=[site];w.models=[{...w.models[0],width:26,depth:28,envelope:{plates}}];
  w.civicBlocks=[{corners:polygon,roads:w.roads.map(r=>r.id),beds:[]}];
  const height=cityWalkingSurface(cityPavement(w).surfaces);
  assert.ok(height(16,26)>0,"between the tower wings");
  assert.equal(height(16,20),0,"ground floor footprint");
});
test("distant and close material masks preserve trails, small lane coverage and planted openings",()=>{
  const {surfaces}=planBlockGround(block());
  for(const size of [32,256]){
    const trail=new Uint8Array(size*size).fill(14);
    const mask=blockGroundMask(surfaces,trail,0,0,100,size);
    const pixel=(x,z)=>mask.slice(4*(Math.floor(z/100*size)*size+Math.floor(x/100*size)),4*(Math.floor(z/100*size)*size+Math.floor(x/100*size))+4);
    assert.equal(pixel(22,12)[0],14);
    assert.ok(pixel(22,12)[2]>200);
    assert.deepEqual([...pixel(14,38)],[14,0,0,0]);
    assert.ok(mask.some((v,i)=>i%4===3&&v>180));
  }
});
