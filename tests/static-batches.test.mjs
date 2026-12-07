import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {FAMILIES} from '../src/scene/families.ts';
import {isArchitecturalFamily} from '../src/scene/architecturalFamilies.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {FrameFinishRenderer,frameFinishPlan,instanceCapacity} from '../src/scene/frameFinish.ts';
import {compileStaticBatches,shouldUseStaticBatches} from '../src/scene/staticBatches.ts';
import {LiftController,prepareLifts} from '../src/scene/lifts.ts';

// Compare the complete multiset of world-space vertices/UVs/materials, including
// duplicates. This catches missing, duplicated, moved, mirrored or retextured faces.
const triangleBag=(batches,baked)=>{
 const bag=new Map();
 const round=Math.round;
 for(const b of batches){if(b.contactOnly)continue;
  const g=b.geometry,pos=g.positions,uvs=g.uvs,idx=g.indices,len=idx.length;
  for(const p of baked?[b.sample]:b.parts){
   const m=baked?null:partMatrix(p,0),role=b.role??`${p.kind}|${p.variant}|${p.tint??''}`;
   for(let i=0;i<len;i+=3){
    const i0=idx[i],i1=idx[i+1],i2=idx[i+2];
    let key=role+':';
    for(let k=0;k<3;k++){
     const ix=k===0?i0:k===1?i1:i2,p3=ix*3,u2=ix*2;
     const x=pos[p3],y=pos[p3+1],z=pos[p3+2];
     const wx=m?m[0]*x+m[4]*y+m[8]*z+m[12]:x;
     const wy=m?m[1]*x+m[5]*y+m[9]*z+m[13]:y;
     const wz=m?m[2]*x+m[6]*y+m[10]*z+m[14]:z;
     const u=uvs?uvs[u2]:0,v=uvs?uvs[u2+1]:0;
     key+=(k?';':'')+`${round(wx*1e6)},${round(wy*1e6)},${round(wz*1e6)},${round(u*1e6)},${round(v*1e6)}`;
    }
    bag.set(key,(bag.get(key)??0)+1);
   }
  }
 }return bag;
};
test('static compiler preserves every active triangle and UV for every family and curved architecture',()=>{
 for(const f of FAMILIES){
  const model=generateCatalog('family',1,{...DEFAULT_SITE,family:f.id,floors:f.floors,form:'rectangle',attic:false,slope:0,basement:f.belowMax>0,basementFloors:Math.min(1,f.belowMax)});prepareLifts(model);
  const plan=frameFinishPlan(model),compiled=compileStaticBatches(plan);
  if(f.id==='supertall'){assert.equal(compiled.length,0,'large repeated geometry must retain instancing');continue;}
  if(!isArchitecturalFamily(f.id))assert.ok(shouldUseStaticBatches(plan,compiled),f.id);
  if(compiled.length)assert.deepEqual(triangleBag(compiled,true),triangleBag(plan,false),f.id);
  for(const b of compiled){assert.ok(b.geometry.indices.length<=36000);for(let i=0;i<b.geometry.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...b.geometry.normals.slice(i,i+3))-1)<1e-6);}
 }
 for(const form of ['oval','rotunda']){
  const plan=frameFinishPlan(generateCatalog('compact',3,{...DEFAULT_SITE,family:'assembly',floors:2,form,attic:false})),compiled=compileStaticBatches(plan);
  assert.deepEqual(triangleBag(compiled,true),triangleBag(plan,false),form);
 }
});

test('baked normals remain perpendicular to transformed sloped/rotated surfaces',()=>{
 const geometry={positions:[0,0,0,1,0,0,0,0,1],normals:[0,1,0,0,1,0,0,1,0],uvs:[0,0,1,0,0,1],indices:[0,1,2]};
 const p={id:'slope',kind:'roofing',variant:0,center:[13,5,-7],size:[8,.3,5],yaw:.7,shearYx:.5};
 const [b]=compileStaticBatches([{key:'slope',geometry,parts:[p],role:'roof'}]),g=b.geometry,n=g.normals.slice(0,3);
 for(const offset of [3,6]){const edge=g.positions.slice(offset,offset+3).map((v,k)=>v-g.positions[k]);assert.ok(Math.abs(edge.reduce((v,x,k)=>v+x*n[k],0))<1e-6);}
});

function mockScene(){const meshes=[];return {meshes,scene:{add:{instancedMesh:(g,capacity)=>({name(){return this;},skipCooperativeYield(){},async build(){const mesh={count:0,capacity,g,destroyed:false,setInstanceCount(n){assert.ok(n<=capacity);this.count=n;},setInstanceMatrix(){},setInstanceColor(){},getMaterial:()=>({setRoughness(){},setMetallic(){},setAlbedo(){}}),destroy(){this.destroyed=true;this.count=0;}};meshes.push(mesh);return mesh;}})}}};}
test('fast path restores editable faces for sections, exploded views, missing layers and untextured materials',async()=>{
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,attic:true,slope:0}),r=new FrameFinishRenderer(),mock=mockScene();r.initialize(mock.scene);
 const plan=await r.prepare(m);r.commit(plan);const visible=new Set(m.parts),textures={active:()=>true,apply(){}};
 r.render(visible,'warm',textures,0,'plastic',true);assert.equal(r.statistics.path,'compiled');
 const triangles=r.statistics.triangles;assert.equal(triangles,plan.filter(b=>!b.contactOnly).reduce((n,b)=>n+b.geometry.indices.length/3*b.parts.length,0));
 assert.equal(mock.meshes.filter(m=>m.count>0).length,r.statistics.draws);
 for(const [parts,finish,tex,separation,allowed] of [[visible,'warm',textures,0,false],[visible,'construction',textures,0,true],[visible,'warm',textures,.2,true],[new Set([...visible].filter(p=>p.kind!=='wall')),'warm',textures,0,true],[visible,'warm',{active:()=>false,apply(){}},0,true]]){
  r.render(parts,finish,tex,separation,'wood',allowed);assert.equal(r.statistics.path,'editable');assert.equal(mock.meshes.filter(m=>m.count>0).length,r.statistics.draws);
 }
 r.render(visible,'warm',textures,0,'wood',true);assert.equal(r.statistics.triangles,triangles);r.destroy();assert.ok(mock.meshes.every(m=>m.destroyed));
});

test('small instance allocations preserve exact capacity boundaries',()=>{
 for(let n=1;n<10000;n++){const c=instanceCapacity(n);assert.ok(c>=n);assert.ok(c<=Math.max(n*2,n+127));}
 assert.equal(instanceCapacity(1),1);assert.equal(instanceCapacity(3),4);assert.equal(instanceCapacity(129),256);
});

test('cancelled replacement keeps the active model and releases pending compiled buffers',async()=>{
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,attic:false,slope:0}),r=new FrameFinishRenderer(),mock=mockScene();r.initialize(mock.scene);
 const plan=await r.prepare(m);r.commit(plan);const visible=new Set(m.parts),textures={active:()=>true,apply(){}};
 r.render(visible,'warm',textures,0,'plastic',true);const before={...r.statistics},existing=new Set(mock.meshes);
 const pending=await r.prepare(m,()=>mock.meshes.length<=existing.size+2);assert.equal(pending,undefined);
 assert.ok(mock.meshes.filter(m=>!existing.has(m)).every(m=>m.destroyed));
 r.render(visible,'warm',textures,0,'plastic',true);assert.deepEqual(r.statistics,before);
 const unused=await r.prepare(m);r.discard(unused);r.destroy();assert.ok(mock.meshes.every(m=>m.destroyed));
});

test('idle lift reuses geometry; movement, doors, viewed floors and reset invalidate it',()=>{
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'office',floors:4}),defs=prepareLifts(m),lifts=new LiftController(defs),initial=lifts.parts(),key=lifts.renderKey;
 for(let i=0;i<60;i++){lifts.update(1/60);assert.equal(lifts.renderKey,key);assert.equal(lifts.parts(),initial);}
 assert.notEqual(lifts.parts(0),initial);assert.equal(lifts.parts(),initial);
 lifts.request(defs[0].id,1);lifts.update(1);assert.notEqual(lifts.renderKey,key);assert.notEqual(lifts.parts(),initial);
 const traveling=lifts.parts();lifts.update(4);assert.notEqual(lifts.parts(),traveling);
 lifts.reset(defs);assert.notEqual(lifts.renderKey,key);assert.deepEqual(lifts.parts(),initial);
});

// v0.50: visible storeys are baked independently; boundary faces are restored.
import {walkingFinishPlan,WalkingBatches} from '../src/scene/walkingBatches.ts';
test('walking compiler preserves triangles, UVs and exposed contact faces at floor-window boundaries',()=>{
 for(const family of ['house','residential','office','tower','supertall']){
  const model=generateCatalog('compact',1,{...DEFAULT_SITE,family,floors:family==='supertall'?80:family==='tower'?12:3,attic:false});prepareLifts(model);
  const plan=frameFinishPlan(model);
  for(const level of [0,family==='supertall'?40:2]){
   const visible=new Set(model.parts.filter(p=>p.level===undefined||Math.abs(p.level-level)<=2));
   const selected=walkingFinishPlan(plan,visible),compiled=compileStaticBatches(selected,{byLevel:true,maxBytes:16*1024*1024});
   if(family==='supertall')assert.ok(!shouldUseStaticBatches(selected,compiled),'Y tower should retain cheaper instancing');
   else assert.ok(shouldUseStaticBatches(selected,compiled),family+' '+level);
   assert.deepEqual(triangleBag(compiled,true),triangleBag(selected,false),family+' '+level);
   for(const b of selected)for(const p of b.parts){assert.ok(visible.has(p));}
   console.log('walking batches',family,level,selected.length,'->',compiled.length);
  }
 }
});
test('walking batch replacement cancels stale work and retains only one visible window',async()=>{
 const model=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,attic:false});
 const plan=frameFinishPlan(model),mock=mockScene();let ready;
 const done=new Promise(resolve=>ready=resolve),batches=new WalkingBatches(mock.scene,()=>ready());
 batches.request(plan,new Set(model.parts));batches.clear();
 const visible=new Set(model.parts.filter(p=>p.level===0));batches.request(plan,visible);await done;
 assert.ok(batches.ready.length);const active=batches.ready.map(x=>x.mesh);
 assert.ok(mock.meshes.every(m=>active.includes(m)||m.destroyed));
 batches.request(plan,new Set(visible));assert.deepEqual(batches.ready.map(x=>x.mesh),active);
 batches.clear();assert.ok(mock.meshes.every(m=>m.destroyed));
});
