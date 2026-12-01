import {proxyParts} from '../src/scene/lod.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {FAMILIES,isAuxiliary} from '../src/scene/families.ts';
import {generateJoinery,leafMatrix} from '../src/scene/joineryData.ts';
import {roomSwitchPlan} from '../src/scene/roomLighting.ts';
import {interiorLampPlan,roomFloor} from '../src/scene/interiorData.ts';
import {prepareLifts} from '../src/scene/lifts.ts';
import {partSolids,heightAt,Walker,CollisionWorld,spawnPoint} from '../src/scene/physics.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const config=f=>({family:f.id,floors:f.floors,basement:f.belowMin>0,basementFloors:f.belowMin,slope:0,clearance:350,yard:true,attic:false,form:'rectangle'});
for(const f of FAMILIES.filter(f=>isAuxiliary(f.id)))test(f.id+': unique solids, access, room lights and usable generation range',()=>{
 for(const [preset,seed,floors,below] of [['compact',1,f.min,f.belowMin],['large',2,f.max,f.belowMax]]){
  const m=generateCatalog(preset,seed,{...config(f),floors,basementFloors:below});
  assert.equal(m.storeys.length,floors+below);assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length,'part IDs');
  assert.equal(new Set(m.rooms.map(p=>p.id)).size,m.rooms.length,'room IDs');
  for(const p of m.parts){assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0),p.id);assert.ok(p.center.every(Number.isFinite),p.id);}
  const seen=new Set(['outside']);for(let i=0;i<m.rooms.length+3;i++)for(const [a,b] of m.circulation){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}
  assert.ok(m.rooms.every(r=>seen.has(r.id)),m.rooms.filter(r=>!seen.has(r.id)).map(r=>r.id).join(','));
  const lights=interiorLampPlan(m),switches=roomSwitchPlan(m);assert.equal(lights.length,m.rooms.filter(r=>!r.id.startsWith('A:')&&!r.id.startsWith('wing:')).length);assert.equal(switches.length,lights.length,'every room gets a supported switch');
  const solid=m.parts.filter(p=>!['terrain','railing','paving'].includes(p.kind)&&!p.id.startsWith('joinery-stop:')).map(p=>({p,s:shape(p)}));
  for(let i=0;i<solid.length;i++)for(let j=i+1;j<solid.length;j++){
   const a=solid[i],b=solid[j];if(a.p.id.includes('raised-panel')||b.p.id.includes('raised-panel'))continue;
   assert.ok(!overlaps(a.s,b.s),a.p.id+' overlaps '+b.p.id);
  }
  const walker=new Walker(new CollisionWorld(m.parts));walker.spawn(spawnPoint(m));for(let i=0;i<30;i++)walker.update(1/60,0,0,false);assert.ok(Math.abs(walker.position[1]-m.groundElevation/1000)<.05,'spawn rests on the floor');
  assert.ok(generateJoinery(m).pieces.length<20000);
 }
});
test('parking ramps connect adjacent floors without crossings and match physics heights',()=>{
 for(const family of ['parkingGarage','undergroundGarage']){
  const f=FAMILIES.find(f=>f.id===family),m=generateCatalog('large',2,{...config(f),floors:f.max,basementFloors:f.belowMax});
  assert.equal(m.vehicleRamps.length,f.max+f.belowMax-1);assert.ok(m.parkingSpaces.length>30);assert.equal(prepareLifts(m).length,1);
  for(const r of m.vehicleRamps){
   const p=m.parts.find(p=>p.id===r.id),s=partSolids(p)[0],x=((r.rect.x0+r.rect.x1)/2-m.width/2)/1000;
   const a=heightAt(s,x,(r.rect.z0-m.depth/2)/1000)*1000,b=heightAt(s,x,(r.rect.z1-m.depth/2)/1000)*1000;
   assert.ok(Math.abs(a-(r.forward?r.startY:r.endY))<.01);assert.ok(Math.abs(b-(r.forward?r.endY:r.startY))<.01);
   assert.ok((r.endY-r.startY)/(r.rect.z1-r.rect.z0)<.15);assert.ok(r.rect.x1-r.rect.x0>=6000);
  }
  assert.ok(m.rooms.filter(r=>r.name==='Parking').every(r=>roomFloor(r)==='utilityFloor'));
 }
});
test('attached garage has a real internal doorway and its own outside gate',()=>{
 const f=FAMILIES.find(f=>f.id==='attachedGarage'),m=generateCatalog('compact',1,config(f));
 const door=m.openings.find(o=>o.type==='door'&&o.id.includes('garage-connection'));assert.ok(door);assert.ok(!door.connects.includes('outside'));
 assert.ok(m.openings.some(o=>o.type==='door'&&o.connects.includes('L0:garage:work')&&o.connects.includes('outside')&&o.width>=2700));
 assert.equal(m.rooms.filter(r=>r.id==='L0:garage:work').length,1);
});


test('vehicle approaches meet both terrain corners and the entry floor on cross slopes',()=>{
 for(const family of ['garage','parkingGarage','attachedGarage'])for(const slope of [-20,0,20]){
  const f=FAMILIES.find(f=>f.id===family),m=generateCatalog('compact',1,{...config(f),slope});
  const ps=m.parts.filter(p=>p.id.includes('vehicle:approach'));assert.equal(ps.length,2);
  const solids=ps.flatMap(partSolids);
  const corners=solids.flatMap(s=>s.points.map(([x,z])=>({x,z,y:heightAt(s,x,z)})));
  const z0=Math.min(...corners.map(p=>p.z)),z1=Math.max(...corners.map(p=>p.z));
  const far=corners.filter(p=>Math.abs(p.z-z0)<.001),near=corners.filter(p=>Math.abs(p.z-z1)<.001);
  for(const p of near)assert.ok(Math.abs(p.y-m.groundElevation/1000)<.0001);
  const a=far.reduce((a,b)=>a.x<b.x?a:b),b=far.reduce((a,b)=>a.x>b.x?a:b);
  assert.ok(Math.abs((b.y-a.y)/(b.x-a.x)+slope/100)<.00001,'terrain crossfall preserved');
 }
});

test('auxiliary doors and windows clear their static surroundings through the entire swing',()=>{
 for(const f of FAMILIES.filter(f=>isAuxiliary(f.id))) {
  const m=generateCatalog('compact',1,config(f)),solids=m.parts.filter(p=>!['terrain','railing','paving'].includes(p.kind)).map(p=>({p,s:shape(p)}));
  const j=generateJoinery(m);
  for(const d of j.openings)for(const leaf of d.leaves)for(const amount of [0,.1,.25,.5,.75,1]){
   const matrix=leafMatrix(leaf,amount*d.maxAngle,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]);
   const box=shape({center:[matrix[12],matrix[13],matrix[14]],size:[leaf.width,leaf.height,leaf.thickness],yaw:Math.atan2(matrix[2],matrix[0])});
   for(const q of solids)assert.ok(!overlaps(box,q.s),`${f.id}: ${leaf.id} at ${amount} overlaps ${q.p.id}`);
  }
 }
});

test('service LOD preserves open carports, parking ramps and attached-garage footprint',()=>{
 for(const family of ['carport','parkingGarage','undergroundGarage']){
  const f=FAMILIES.find(f=>f.id===family),m=generateCatalog('compact',1,config(f));
  for(const detail of [1,2]){const lod=proxyParts(m,detail);assert.ok(!lod.some(p=>p.id==='lod:body'));for(const ramp of m.vehicleRamps??[])assert.ok(lod.some(p=>p.id===ramp.id));if(family==='carport')assert.equal(lod.filter(p=>p.kind==='wall').length,m.parts.filter(p=>p.kind==='wall').length);}
 }
 const f=FAMILIES.find(f=>f.id==='attachedGarage'),m=generateCatalog('compact',1,config(f));assert.equal(proxyParts(m).filter(p=>p.id.startsWith('lod:body')).length,m.massing.length);assert.ok(m.massing.length>=2);
});
