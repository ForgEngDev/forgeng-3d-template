import {ceilingBouncePlan} from '../src/scene/ceilingBounce.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {familyProfile} from '../src/scene/families.ts';
import {interiorLampPlan,interiorFloorZones} from '../src/scene/interiorData.ts';
import {RoomLightingController,roomSwitchPlan} from '../src/scene/roomLighting.ts';
import {frameFinishPlan,isFinishedPart} from '../src/scene/frameFinish.ts';
import {compileStaticBatches} from '../src/scene/staticBatches.ts';
import {exteriorLampPlan,EXTERIOR_LIGHT_LIMIT} from '../src/scene/lightingPlan.ts';
import {prepareLampGlow} from '../src/scene/lampGlow.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {FORGENG_LIGHT_CAPACITY} from '../src/vendor/forgeng/runtime/renderer/light-capacity.js';
const make=(family,form='rectangle',max=false)=>generateCatalog('large',2,{...DEFAULT_SITE,family,form,floors:max?familyProfile(family).max:familyProfile(family).min,basementFloors:familyProfile(family).belowMax,attic:false,slope:0});

test('apartment, office and tower rooms each have a ceiling light and supported switch at every floor limit',()=>{
 for(const family of ['residential','office','tower'])for(const form of ['rectangle','l','u','wide','stepped'])for(const max of [false,true]){
  const m=make(family,form,max),lamps=interiorLampPlan(m),switches=roomSwitchPlan(m);
  assert.deepEqual(lamps.map(l=>l.id).sort(),m.rooms.map(r=>r.id).sort());
  assert.deepEqual(switches.map(s=>s.roomId).sort(),lamps.map(l=>l.id).sort());
  const roomById=new Map(m.rooms.map(r=>[r.id,r]));
  const openings=[...(m.shafts??[]),...(m.stairOpenings??[])];
  for(const l of lamps){
   const r=roomById.get(l.id),x=l.position[0]*1000+m.width/2,z=l.position[2]*1000+m.depth/2;
   assert.ok(x>r.clear.x0&&x<r.clear.x1&&z>r.clear.z0&&z<r.clear.z1);
   if(r.id.includes(':core'))assert.ok(openings.every(h=>x<h.x0||x>h.x1||z<h.z0||z>h.z1));
  }
  const byWall=new Map();
  for(const p of m.parts){
   if(p.wallId){let a=byWall.get(p.wallId);if(!a){a=[];byWall.set(p.wallId,a);}a.push(p);}
   let b=byWall.get(p.id);if(!b){b=[];byWall.set(p.id,b);}b.push(p);
  }
  for(const s of switches){const list=byWall.get(s.wallId)??[];const support=list.some(p=>s.position[1]>p.center[1]-p.size[1]/2&&s.position[1]<p.center[1]+p.size[1]/2);assert.ok(support,s.roomId);}
 }
});

test('every rendered indoor floor triangle stays inside its room, exterior slabs use tiles and sides stay plain',()=>{
 for(const family of ['residential','office','tower'])for(const form of ['rectangle','stepped']){
  const m=make(family,form),zones=interiorFloorZones(m),batches=frameFinishPlan(m);let floors=0,terraces=0;
  assert.ok(batches.length<500,'room clipping must reuse geometry across floors');
  for(const b of batches.filter(b=>b.parts.some(p=>p.kind==='roofing'))){
   const normals=Array.from(b.geometry.indices).map(i=>b.geometry.normals[i*3+1]);
   if(normals.some(n=>n<.99))assert.equal(b.role,'interior','flat roof underside and edges must be plain, not roof finish');
   else assert.equal(b.role,'roof');
  }
  for(const b of batches){
   if(!['floor','wetFloor','utilityFloor','terrace'].includes(b.role))continue;
   for(const p of b.parts){
    const g=b.geometry,ix=Array.from(g.indices);
    for(let i=0;i<ix.length;i+=3){const vertices=ix.slice(i,i+3).map(n=>[0,1,2].map(k=>g.positions[n*3+k]*p.size[k]+p.center[k]));
     if(b.role==='terrace'){terraces++;continue;}
     floors++;assert.ok(ix.slice(i,i+3).every(n=>g.normals[n*3+1]>.99),'floor must not coat vertical faces');
     assert.ok(zones.some(z=>z.role===b.role&&vertices.every(v=>Math.abs(v[1]-z.y)<.002&&v[0]>=z.x0-1e-6&&v[0]<=z.x1+1e-6&&v[2]>=z.z0-1e-6&&v[2]<=z.z1+1e-6)),`${family}/${form}: ${p.id} has floor outside a room`);
    }
   }
  }
  assert.ok(floors>0&&terraces>0);
  for(const b of batches.filter(b=>b.parts.some(p=>p.id.includes(':balcony')&&p.kind==='floor')))assert.ok(['terrace','interior'].includes(b.role));
 }
});

const exteriorSource=readFileSync(new URL('../src/scene/exteriorLighting.ts',import.meta.url),'utf8');
const ExteriorLighting=vm.runInNewContext(stripTypeScriptTypes(exteriorSource.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';ExteriorLighting',{exteriorLampPlan,prepareLampGlow,partMatrix,setInstance(){}});
test('urban exterior lighting keeps all fixtures but recycles a bounded set of active sources between floors',async()=>{
 const registered=new Set,meshes=[];
 const mat={setMetallic(){},setRoughness(){},setEmissive(){},setEmissiveColor(){},setBloomEnabled(){}};
 const create=type=>options=>{const light={type,options,setEnabled(v){this.on=v;},setRoomBounceData(data){this.bounce=data;},setShadowParticipation(){},setAttenuation(){}};registered.add(light);return light;};
 const scene={getEngine:()=>({}),getRenderApi:()=>({unregisterLight:l=>registered.delete(l)}),add:{spotLight:create('spot'),pointLight:create('point'),instancedMesh:(_g,capacity)=>({castShadows(){return this;},name(){return this;},async build(){const mesh={setInstanceCount(n){assert.ok(n<=capacity);this.count=n;},getMaterial:()=>mat,destroy(){}};meshes.push(mesh);return mesh;}})}};
 const b={model:make('residential','wide',true),night:true,interiorLights:true,separation:0,lod:0,mode:'complete',selectedLevel:null,walkingLevel:0,groups:{ground:true,upper:true,basement:true,yard:true}};
 const renderer=new ExteriorLighting;await renderer.build(scene);
 for(const level of [0,5,2,0]){b.walkingLevel=level;renderer.update(b);assert.ok(registered.size<=EXTERIOR_LIGHT_LIMIT);assert.equal(meshes[1].count,exteriorLampPlan(b.model).length);const before=[...registered];renderer.update(b);assert.deepEqual([...registered],before);}
 b.interiorLights=false;renderer.update(b);assert.ok([...registered].every(l=>!l.on));
 b.model=make('tower','wide',true);b.interiorLights=true;renderer.update(b);assert.ok(registered.size<=EXTERIOR_LIGHT_LIMIT);renderer.destroy();assert.equal(registered.size,0);
});

test('urban entrances have seated joinery, integrated thresholds and facade-attached lamps',()=>{
 for(const family of ['residential','office','tower']){
  const m=make(family),plan=exteriorLampPlan(m);
  assert.ok(plan.some(l=>l.type==='spot')&&plan.some(l=>l.type==='point'));
  for(const l of plan.filter(l=>l.type==='spot')){
   const o=m.openings.find(o=>'exterior:'+o.id===l.id),w=m.walls.find(w=>w.id===o.wallId),axis=w.axis==='x'?0:2;
   assert.ok(Math.abs(l.position[axis]-(o.offset+o.width/2-(axis===0?m.width:m.depth)/2)/1000)<1e-8);
  }
  for(const o of m.openings.filter(o=>m.walls.find(w=>w.id===o.wallId).exterior&&o.type!=='passage')){
   assert.ok(Number.isFinite(o.mountOffset));
   const axis=m.walls.find(w=>w.id===o.wallId).axis==='x'?2:0;
   for(const p of m.parts.filter(p=>p.openingId===o.id&&p.kind==='frame'&&!p.id.startsWith('threshold:')))assert.ok(p.size[axis]<=.080001);
   if(o.type==='door')assert.ok(m.parts.some(p=>p.id==='threshold:'+o.id));
  }
  assert.ok(m.parts.some(p=>p.id.includes(':handrail')));assert.ok(m.parts.some(p=>p.id.startsWith('urban-rain:')));
 }
});

test('setback tower downpipes follow a solid facade from the roof to grade',()=>{
 const m=generateCatalog('large',921,{...DEFAULT_SITE,family:'tower',form:'stepped',floors:44,urbanGrid:'6x4',attic:false,slope:0});
 const pipes=m.parts.filter(p=>p.id.startsWith('urban-rain:pipe'));
 assert.ok(pipes.length>0);
 const westEdge=-m.width/2000-m.profile.frame/2000-.11;
 for(const pipe of pipes){
  const [x,,z]=pipe.center,u=(z+m.depth/2000)*1000;
  assert.ok(Math.abs(x-westEdge)<1e-8);
  for(let floor=0;floor<m.floorCount;floor++){
   const walls=m.walls.filter(w=>w.id.startsWith(`L${floor}:`)&&w.exterior&&w.axis==='z'&&w.at===0);
   for(const offset of [-80,80]){
    assert.ok(walls.some(w=>w.start<=u+offset&&w.end>=u+offset),'support on storey '+floor);
   }
   assert.ok(!walls.some(w=>w.openings.some(o=>u+130>o.offset&&u-130<o.offset+o.width)));
  }
  const suffix=pipe.id.slice('urban-rain:pipe'.length);
  const spout=m.parts.find(p=>p.id==='urban-rain:scupper'+suffix);
  assert.ok(isFinishedPart(pipe)&&isFinishedPart(spout));
  assert.equal(spout.center[2],z);
  assert.ok(Math.abs(spout.center[1]-(pipe.center[1]+pipe.size[1]/2))<1e-8);
  assert.ok(m.parts.some(p=>p.id.startsWith('parapet:44:')&&p.id.includes(':drain'+suffix+'-')));
 }
});

test('flat roof downpipes and scuppers share one opaque batch when they fit the same spatial cell',()=>{
 const model=make('residential');
 const pipes=model.parts.filter(p=>p.id.startsWith('urban-rain:')&&p.shape);
 assert.ok(pipes.some(p=>p.shape==='roundColumn')&&pipes.some(p=>p.shape==='pipeHorizontal'));
 const groups=compileStaticBatches(frameFinishPlan(model)).filter(batch=>pipes.some(p=>batch.parts.has(p)));
 assert.equal(groups.length,1);
 assert.deepEqual(groups[0].parts,new Set(pipes));
});

const source=readFileSync(new URL('../src/scene/interiorLighting.ts',import.meta.url),'utf8');
const InteriorLighting=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';InteriorLighting',{ceilingBouncePlan,interiorLampPlan,EXTERIOR_LIGHT_LIMIT,FORGENG_LIGHT_CAPACITY,prepareLampGlow,partMatrix,setInstance(){}});
test('tall buildings keep all room states but fit active spots into the engine budget without losing the visited floor',async()=>{
 const lights=[],material={setRoughness(){},setMetallic(){},setEmissive(){},setEmissiveColor(){},setBloomEnabled(){}};
 const scene={getEngine:()=>({}),add:{instancedMesh:()=>({castShadows(){return this;},name(){return this;},async build(){return {setInstanceCount(){},getMaterial:()=>material,destroy(){}};}}),spotLight:()=>{const l={setEnabled(v){this.on=v;},setRoomBounceData(data){this.bounce=data;},setShadowParticipation(){},setPosition(...v){this.position=v;},setRange(){},setIntensity(){},setConeAngles(){},setAttenuation(){}};lights.push(l);return l;}}};
 const m=make('tower','wide',true),roomLights=new RoomLightingController(roomSwitchPlan(m),true),b={model:m,roomLights,mode:'complete',lod:0,selectedLevel:null,walkingLevel:0,groups:{ground:true,upper:true,basement:true},separation:0,interiorLights:true,night:true};
 const renderer=new InteriorLighting;await renderer.build(scene);
 for(const level of [0,12,23,-4,0]){b.walkingLevel=level;renderer.update(b);assert.ok(lights.length<=115);
  for(const l of interiorLampPlan(m).filter(l=>l.level===level))assert.ok(lights.some(g=>g.on&&g.position.every((v,i)=>v===l.position[i])),l.id);
  const before=JSON.stringify(lights);renderer.update(b);assert.equal(JSON.stringify(lights),before);
 }
 const id='L12:hall';roomLights.set(id,false);b.walkingLevel=12;renderer.update(b);assert.equal(roomLights.isOn(id),false);assert.equal(roomLights.snapshot().states.length,m.rooms.length);
});
