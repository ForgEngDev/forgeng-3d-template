import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frameFinishPlan,worldFaces,isFramePart,isFinishedPart,adjacentFace,faceFinishResolver} from '../src/scene/frameFinish.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {textureRole,exteriorWalls,BuildingTextures} from '../src/scene/textures.ts';

test('frame finish preserves surface area and orientation without overlay coatings',()=>{
 for(const settings of [{family:'house',floors:3,form:'l'},{family:'assembly',floors:2,form:'oval',basement:false},{family:'office',floors:2}]){
  const model=generateCatalog('family',1,{...DEFAULT_SITE,...settings}),plan=frameFinishPlan(model),actual=new Map();
  const areas=faces=>{const sum=[0,0,0];for(const f of faces){const [a,b,c]=f.vertices,u=b.map((v,k)=>v-a[k]),v=c.map((n,k)=>n-a[k]);[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]].forEach((n,k)=>sum[k]+=Math.abs(n)/2);}return sum;};
  for(const batch of plan)for(const p of batch.parts){
   const g=batch.geometry,m=partMatrix(p,0),vertices=[];
   for(let i=0;i<g.positions.length;i+=3){const [x,y,z]=g.positions.slice(i,i+3);vertices.push([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]);}
   const faces=[];for(let i=0;i<g.indices.length;i+=3)faces.push({vertices:Array.from(g.indices).slice(i,i+3).map(j=>vertices[j])});
   const sum=actual.get(p)??[0,0,0];areas(faces).forEach((n,k)=>sum[k]+=n);actual.set(p,sum);
  }
  for(const p of model.parts.filter(isFinishedPart))areas(worldFaces(p)).forEach((n,k)=>assert.ok(Math.abs(n-actual.get(p)[k])<1e-4,p.id));
 }
});
test('house exterior frame faces meet matching facade and shared floor faces meet parquet',()=>{
 const model=generateCatalog('family',1,{...DEFAULT_SITE,family:'house',floors:2}),exterior=exteriorWalls(model),plan=frameFinishPlan(model);
 const facade=plan.filter(b=>b.role==='facade'),floor=plan.filter(b=>b.role==='floor');
 for(const kind of ['beam','column','joint'])assert.ok(facade.some(b=>b.parts.some(p=>p.kind===kind)),kind);
 for(const kind of ['beam','joint'])assert.ok(floor.some(b=>b.parts.some(p=>p.kind===kind)),kind);
 const wallFaces=model.parts.filter(p=>textureRole(p,exterior)==='facade').flatMap(worldFaces);
 for(const batch of facade)for(const p of batch.parts){const selected=new Set(Array.from(batch.geometry.indices));for(const f of worldFaces(p).filter(f=>f.indices.every(i=>selected.has(i))))assert.ok(wallFaces.some(w=>adjacentFace(f,w)),p.id);}
 // A single edge beam needs different materials on its top and side.
 const facadeIds=new Set(facade.flatMap(b=>b.parts.map(p=>p.id)));assert.ok(floor.some(b=>b.parts.some(p=>facadeIds.has(p.id))));
});
test('a frame touching a wall only at its end does not acquire facade on its interior sides',()=>{
 const wall={id:'wall',kind:'wall',wallId:'outer',size:[2,2,.35],center:[0,1,0],variant:0};
 const beam={id:'beam',kind:'beam',size:[.35,.35,4],center:[0,2.175,1.825],variant:0};
 const plan=frameFinishPlan({parts:[wall,beam],width:2000,depth:4000,walls:[{id:'outer',exterior:true,axis:'x',at:0}]});
 assert.ok(plan.some(b=>b.role==='facade'));assert.ok(plan.some(b=>b.role==='interior'));
 for(const b of plan.filter(b=>b.role==='facade'&&b.parts.includes(beam)))for(const f of worldFaces(beam).filter(f=>f.indices.every(i=>Array.from(b.geometry.indices).includes(i))))assert.ok(f.normal[2]<-.99);
});

test('wall interiors and slab undersides never inherit facade or parquet textures',()=>{
 for(const form of ['rectangle','l','u']){
  const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,form}),resolve=faceFinishResolver(m),plan=frameFinishPlan(m);
  for(const p of m.parts.filter(p=>p.kind==='wall'&&p.wallId)){
   const wall=m.walls.find(w=>w.id===p.wallId),faces=worldFaces(p);
   if(!wall.exterior){assert.ok(faces.every(f=>resolve(p,f)==='interior'));continue;}
   const room=m.rooms.find(r=>wall.rooms.includes(r.id)),axis=wall.axis==='x'?2:0;
   const sign=wall.at<(axis===2?(room.z0+room.z1)/2:(room.x0+room.x1)/2)?-1:1;
   assert.ok(faces.some(f=>resolve(p,f)==='facade'));
   for(const f of faces)assert.equal(resolve(p,f),f.normal[axis]*sign>.99?'facade':'interior');
  }
  for(const b of plan.filter(b=>['floor','wetFloor','utilityFloor'].includes(b.role)))for(const i of b.geometry.indices)assert.ok(b.geometry.normals[i*3+1]>.99,b.key);
  for(const kind of ['beam','column','joint'])assert.ok(plan.some(b=>b.role==='interior'&&b.parts.some(p=>p.kind===kind)));
 }
});
test('wall and frame batches use identical world projection and physical tile scale',async()=>{
 const textures=new BuildingTextures();textures.initialize({getEngine:()=>({textureManager:{load:async url=>({view:{url},sampler:{}})}})});await textures.prepare(textures.selection);
 const make=()=>{const calls={};return {calls,getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>calls[key]=args}),setSurfaceMode:mode=>calls.mode=mode,refreshMaterialBindings:()=>{}};};
 const wall=make(),beam=make(),joint=make();for(const mesh of [wall,beam,joint])textures.apply(mesh,'facade');
 assert.deepEqual(beam.calls,wall.calls);assert.deepEqual(joint.calls,wall.calls);
 assert.equal(wall.calls.mode,2); // uses world position, never local per-instance UVs
});
