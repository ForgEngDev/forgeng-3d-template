import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frameFinishPlan,worldFaces,isFramePart,isFinishedPart,adjacentFace,faceFinishResolver} from '../src/scene/frameFinish.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {textureRole,exteriorWalls,BuildingTextures} from '../src/scene/textures.ts';
import {walkingFinishPlan} from '../src/scene/walkingBatches.ts';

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

test('beam faces are hidden only where a solid wall fully covers them',()=>{
 const beam={id:'beam',kind:'beam',variant:0,center:[0,.5,0],size:[2,1,1]};
 const left={id:'left',kind:'wall',variant:0,center:[-.5,1.4,0],size:[1,1,1]};
 const right={...left,id:'right',center:[.5,1.5,0]};
 const parts=[beam,left,right];
 const model={parts,width:2000,depth:1000,walls:[],rooms:[]};
 const faces=worldFaces(beam);
 const top=faces.filter(f=>f.normal[1]>.99),side=faces.filter(f=>f.normal[2]>.99);
 const contains=(batch,face)=>batch.parts.includes(beam)&&face.indices.every(i=>batch.geometry.indices.includes(i));
 const plan=frameFinishPlan(model);
 assert.ok(top.every(face=>plan.some(batch=>batch.contactOnly&&contains(batch,face))));
 assert.ok(side.every(face=>plan.some(batch=>!batch.contactOnly&&contains(batch,face))));
 for(const visible of [parts,[beam,left],[beam,right]]){
  const walking=walkingFinishPlan(plan,new Set(visible));
  assert.ok(top.every(face=>walking.some(batch=>contains(batch,face))===(visible.length<parts.length)));
 }
 const open=frameFinishPlan({...model,parts:[beam,left,{...right,size:[.8,1,1]}]});
 assert.ok(top.every(face=>open.some(batch=>!batch.contactOnly&&contains(batch,face))));
});

test('wall meshes keep the exposed ends, opening reveals and gable faces',()=>{
 const wall=(id,center,size)=>({id,kind:'wall',variant:0,center,size});
 const left=wall('left',[-.5,1,0],[1,2,.35]);
 const middle=wall('middle',[.4,1,0],[1,2,.35]);
 const right=wall('right',[2.5,1,0],[1,2,.35]);
 const gable={...wall('gable',[0,2.4,0],[2,.8,.35]),shape:'gable'};
 const fullLeft={...left,center:[-.5,1,0]};
 const fullMiddle={...middle,center:[.5,1,0]};
 const model={width:4000,depth:1000,walls:[],rooms:[]};
 const faceVisible=(plan,part,axis,sign)=>worldFaces(part)
  .filter(face=>face.normal[axis]*sign>.99)
  .every(face=>plan.some(batch=>!batch.contactOnly&&batch.parts.includes(part)&&face.indices.every(i=>batch.geometry.indices.includes(i))));

 const walls=frameFinishPlan({...model,parts:[left,middle,right]});
 assert.equal(faceVisible(walls,left,0,1),false);
 assert.ok(faceVisible(walls,middle,0,1));
 assert.ok(faceVisible(walls,right,0,-1));
 assert.ok(faceVisible(walls,left,2,1)&&faceVisible(walls,left,2,-1));

 const roof=frameFinishPlan({...model,parts:[fullLeft,fullMiddle,gable]});
 assert.equal(faceVisible(roof,gable,1,-1),false);
 assert.equal(faceVisible(roof,fullLeft,1,1),false);
 assert.ok(faceVisible(roof,gable,2,1)&&faceVisible(roof,gable,2,-1));
 const section=walkingFinishPlan(roof,new Set([gable,fullLeft]));
 assert.ok(faceVisible(section,gable,1,-1));
});

test('slab contacts preserve room floor finishes and the exposed ceiling soffit',()=>{
 const floor={id:'floor',kind:'floor',variant:0,center:[0,.9,0],size:[4,.2,2]};
 const wall={id:'wall',kind:'wall',variant:0,center:[1.5,2,0],size:[1,2,2]};
 const ceiling={...floor,id:'ceiling',kind:'ceiling',center:[0,3,0]};
 const upper={...floor,id:'upper',center:[0,3.2,0],size:[4,.3,2]};
 const room={x0:0,x1:3000,z0:0,z1:2000};
 const parts=[floor,wall,ceiling,upper];
 const model={family:'residential',groundElevation:1000,width:4000,depth:2000,parts,walls:[],rooms:[{...room,clear:room,id:'L0:bathroom',name:'Bathroom'}]};
 const plan=frameFinishPlan(model);
 const floorBatches=plan.filter(b=>b.parts.includes(floor)&&b.key.startsWith('room-floor:'));
 assert.deepEqual(floorBatches.map(b=>[b.role,b.contactOnly,b.geometry.indices.length]),[['wetFloor',false,6],['terrace',true,6]]);
 const hasCeilingFace=(b,sign)=>b.parts.includes(ceiling)&&b.geometry.indices.some(i=>b.geometry.normals[i*3+1]*sign>.99);
 assert.ok(plan.some(b=>!b.contactOnly&&hasCeilingFace(b,-1)));
 assert.ok(plan.some(b=>b.contactOnly&&hasCeilingFace(b,1)));
 assert.ok(!plan.some(b=>!b.contactOnly&&hasCeilingFace(b,1)));
 const section=walkingFinishPlan(plan,new Set([floor,ceiling]));
 assert.ok(section.some(b=>b.role==='terrace'&&b.parts.includes(floor)));
 assert.ok(section.some(b=>hasCeilingFace(b,1)));
 const independent=frameFinishPlan(model,{slabContacts:false});
 assert.ok(independent.some(b=>!b.contactOnly&&b.role==='terrace'&&b.parts.includes(floor)));
});

test('joint tops covered by columns return with their finish when the column is hidden',()=>{
 const joint={id:'joint',kind:'joint',variant:0,center:[0,.5,0],size:[1,1,1]};
 const floor={...joint,id:'floor',kind:'floor',center:[1,.5,0]};
 const column={id:'column',kind:'column',variant:0,center:[0,2,0],size:[1,2,1]};
 const parts=[joint,floor,column];
 for(const [family,role] of [['house','floor'],['residential','terrace']]){
  const plan=frameFinishPlan({family,parts,width:2000,depth:1000,walls:[],rooms:[]});
  const top=batch=>batch.parts.includes(joint)&&batch.role===role&&batch.geometry.indices.every(i=>batch.geometry.normals[i*3+1]>.99);
  assert.ok(plan.some(batch=>batch.contactOnly&&top(batch)));
  assert.ok(!walkingFinishPlan(plan,new Set(parts)).some(top));
  assert.ok(walkingFinishPlan(plan,new Set([joint,floor])).some(top));
  assert.ok(plan.some(batch=>!batch.contactOnly&&batch.parts.includes(joint)&&batch.geometry.indices.some(i=>batch.geometry.normals[i*3+2]>.99)));
 }
});

test('rotated construction uses the same contact rules at tower height',()=>{
 const yaw=.73,base=352.35;
 const rotate=([x,y,z])=>[x*Math.cos(yaw)-z*Math.sin(yaw),base+y,x*Math.sin(yaw)+z*Math.cos(yaw)];
 const part=(kind,center,size,turn=0)=>({id:kind,kind,variant:0,center:rotate(center),size,yaw:yaw+turn});
 const wall=part('wall',[0,1.5,0],[2,2,.4]);
 const beam=part('beam',[0,.25,0],[2,.5,.4]);
 const joint=part('joint',[1.2,.25,0],[.4,.5,.4],Math.PI/2);
 const floor=part('floor',[0,.25,.7],[2,.5,1]);
 const ceiling=part('ceiling',[0,2.7,0],[2,.4,.4]);
 const parts=[wall,beam,joint,floor,ceiling];
 const model={parts,width:4000,depth:3000,walls:[],rooms:[]};
 const triangles=(plan,part)=>plan.filter(b=>!b.contactOnly&&b.parts.includes(part)).reduce((n,b)=>n+b.geometry.indices.length/3,0);
 const plan=frameFinishPlan(model);
 const ungrouped=frameFinishPlan(model,{rotatedContacts:false});
 for(const p of parts)assert.ok(triangles(plan,p)<triangles(ungrouped,p),p.id);
 for(const p of parts)assert.equal(triangles(walkingFinishPlan(plan,new Set([p])),p),12,p.id);

 const ceilingWithGap={...ceiling,center:rotate([0,2.70005,0])};
 const separated=frameFinishPlan({...model,parts:[wall,ceilingWithGap]});
 assert.equal(triangles(separated,ceilingWithGap),12);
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
