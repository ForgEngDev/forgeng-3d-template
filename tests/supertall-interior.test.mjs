import {ceilingBouncePlan} from '../src/scene/ceilingBounce.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
import {roomSwitchPlan,RoomLightingController,nearbyRoomSwitch} from '../src/scene/roomLighting.ts';
import {selectTowerLamps,towerVisitCircuits,towerLitWindows,towerRoomPosition,insideTowerRoom} from '../src/scene/superTallInterior.ts';
import {BuildingTextures} from '../src/scene/textures.ts';
import {prepareLampGlow} from '../src/scene/lampGlow.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {FORGENG_LIGHT_CAPACITY} from '../src/vendor/forgeng/runtime/renderer/light-capacity.js';
import {EXTERIOR_LIGHT_LIMIT,exteriorLampPlan} from '../src/scene/lightingPlan.ts';

const make=(preset='compact',floors=80)=>generateCatalog(preset,1,{...DEFAULT_SITE,family:'supertall',floors,basement:true,basementFloors:1});
const model=make();
test('Y corridor walls share both faces with 800 mm columns in every wing and tier',()=>{
 for(const preset of ['compact','large']){
  const m=preset==='compact'?model:make(preset,180);
  for(const p of m.parts.filter(p=>/:room-?1:wall\d+$/.test(p.id))){
   assert.equal(p.size[2],.8,p.id);
   const a=p.yaw??0,v=-Math.sin(a)*p.center[0]+Math.cos(a)*p.center[2];
   assert.ok(Math.abs(Math.abs(v)-1.5)<1e-8,p.id);
   const floor=m.groundElevation/1000+p.level*4;
   assert.ok(p.center[1]-p.size[1]/2>=floor-1e-7&&p.center[1]+p.size[1]/2<=floor+3.2+1e-7,p.id);
  }
  const halls=m.rooms.filter(r=>r.id.endsWith(':hall')&&!r.id.startsWith('L0:'));assert.ok(halls.length>0);
  for(const r of halls)assert.equal(r.z1-r.z0,2200);
 }
});
test('Y ground wings are open lobbies and typical floors have two main rooms per wing',()=>{
 assert.equal(model.storeys.find(s=>s.elevation===0).model.rooms.length,7);
 for(const wing of [0,1,2]){
  const id=`L0:W${wing}`,lobby=model.rooms.find(r=>r.id===id+':hall');
  assert.equal(lobby.z1-lobby.z0,10000);
  assert.ok(lobby.area>250);
  assert.ok(!model.parts.some(p=>p.id.startsWith(id+':room')));
  const entry=model.customJoinery.openings.find(o=>o.id===`entry:${wing}`);
  assert.deepEqual(entry.connects,[lobby.id,'outside']);
  assert.equal(entry.leaves.length,2);
  assert.ok(entry.leaves.reduce((span,leaf)=>span+leaf.width,0)>2);
  const rooms=model.rooms.filter(r=>r.id.startsWith(`L1:W${wing}:room`));
  assert.equal(rooms.length,3);
  assert.ok(rooms.filter(r=>!r.id.endsWith(':bath')).every(r=>r.area>65));
 }
});
test('Y lobby supports are confined to the facade and clear the whole width of each wing',()=>{
 for(const [preset,m] of [['compact',model],['large',make('large')]]){
  for(const wing of [0,1,2]){
   const prefix=`L0:W${wing}`,lobby=m.rooms.find(r=>r.id===prefix+':hall');
   const columns=m.parts.filter(p=>p.kind==='column'&&p.id.startsWith(prefix+':column'));
   assert.equal(columns.length,preset==='compact'?14:18);
   for(const p of columns){
    const yaw=p.yaw??0,v=-Math.sin(yaw)*p.center[0]+Math.cos(yaw)*p.center[2];
    assert.ok(Math.abs(v)-p.size[2]/2>=lobby.z1/1000-1e-8,p.id);
   }
   const beams=m.parts.filter(p=>p.kind==='beam'&&p.id.startsWith(`L1:W${wing}:deck:transfer`));
   assert.equal(beams.length,columns.length/2);
   assert.ok(beams.every(p=>p.center[1]-p.size[1]/2>=m.groundElevation/1000+2.9));
  }
 }
});
test('rotated Y lamps occupy their own rooms and avoid the central shaft and stair void',()=>{
 const lamps=interiorLampPlan(model);assert.equal(lamps.length,model.rooms.length);
 for(const l of lamps){
  const r=model.rooms.find(r=>r.id===l.id),[x,y,z]=l.position;
  assert.ok(insideTowerRoom(r.polygon,x*1000+model.width/2,z*1000+model.depth/2),l.id);
  assert.ok(Math.abs(y-((model.groundElevation+(l.level+1)*4000-800)/1000-.08))<1e-8);
  if(l.id.endsWith(':hub'))assert.ok(Math.hypot(x,z)>4.7,'outside lift bank');
  assert.ok(l.range>=6&&l.outerAngle===88);
 }
 assert.equal(exteriorLampPlan(model).length,3);
});
test('Y switches sit on real walls and retain rotated room containment',()=>{
 const defs=roomSwitchPlan(model);assert.ok(defs.length>model.rooms.length*.7);
 for(const wing of [0,1,2])assert.ok(defs.some(s=>s.roomId===`L0:W${wing}:hall`));
 for(const s of defs.filter(s=>s.level===0)){
  const support=model.parts.find(p=>p.id===s.wallId);assert.ok(support);
  const feet=s.position.map((v,i)=>i===1?s.floorY:v+s.normal[i]*.4);
  if(!insideTowerRoom(s.polygon,feet[0],feet[2]))continue;
  const dir=s.position.map((v,i)=>v-feet[i]-(i===1?1.62:0)),n=Math.hypot(...dir);
  assert.equal(nearbyRoomSwitch([s],feet,dir.map(v=>v/n))?.id,s.id);
  assert.equal(nearbyRoomSwitch([s],[feet[0],feet[1]+4,feet[2]],dir),undefined);
 }
});
test('overview circuits are bounded and span the height; visits keep room and directly connected neighbours',()=>{
 const lamps=interiorLampPlan(model),overview=selectTowerLamps(lamps,115,null);
 assert.ok(overview.length>0&&overview.length<=115);
 assert.ok(new Set(overview.map(l=>l.level)).size>=10);
 assert.ok(overview.some(l=>l.level===79));
 const windows=towerLitWindows(model,new Set(overview.map(l=>l.id)));
 assert.ok(windows.length>0&&windows.length<=128);
 for(const level of [-1,0,40,79])for(const wing of [0,1,2]){
  const r=model.rooms.find(r=>r.id===`L${level}:W${wing}:hall`),[x,z]=towerRoomPosition(model,r);
  const ids=towerVisitCircuits(model,[x,model.groundElevation/1000+level*4,z],level);
  assert.equal(ids[0],r.id);assert.ok(ids.length<=3);
  for(const id of ids.slice(1))assert.ok(model.circulation.some(pair=>pair.includes(id)&&pair.includes(r.id)));
 }
});
test('Y marble defaults respect explicit user selection and restore domestic defaults',async()=>{
 const t=new BuildingTextures();t.prepare=async function(selection){this.selection=selection;return true;};
 await t.prepareFamily('supertall');assert.equal(t.selection.floor,'uismeddl');
 await t.prepareFamily('house');assert.equal(t.selection.floor,'thxkdinl');
 t.floorAutomatic=false;t.selection.floor='tgjpcanc';await t.prepareFamily('supertall');assert.equal(t.selection.floor,'tgjpcanc');
});
const source=readFileSync(new URL('../src/scene/interiorLighting.ts',import.meta.url),'utf8');
const Renderer=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';InteriorLighting',{ceilingBouncePlan,interiorLampPlan,selectTowerLamps,towerVisitCircuits,towerLitWindows,FORGENG_LIGHT_CAPACITY,EXTERIOR_LIGHT_LIMIT,prepareLampGlow,partMatrix,setInstance(){}});
test('actual Y lighting renderer powers a bounded shadowed visit and preserves off switches between floors',async()=>{
 const lights=[],mat={setMetallic(){},setRoughness(){},setEmissive(){},setEmissiveColor(){},setBloomEnabled(){}};
 const scene={getEngine:()=>({}),add:{instancedMesh:(_shape,capacity)=>({name(){return this;},castShadows(){return this;},async build(){return {getMaterial:()=>mat,setInstanceCount(n){assert.ok(n<=capacity);},destroy(){}};}}),spotLight:()=>{const l={setEnabled(v){this.on=v;},setRoomBounceData(data){this.bounce=data;},setShadowParticipation(v){this.shadow=v;},setPosition(...v){this.position=v;},setRange(){},setIntensity(){},setConeAngles(){},setAttenuation(){}};lights.push(l);return l;}}};
 const state=new RoomLightingController();state.reset(roomSwitchPlan(model),true,model.rooms.map(r=>r.id));
 const b={model,roomLights:state,night:true,interiorLights:true,mode:'complete',lod:0,selectedLevel:null,walkingLevel:0,walkingPosition:[0,0,0],separation:0,groups:{ground:true,upper:true,basement:true}};
 const renderer=new Renderer();await renderer.build(scene);
 for(const level of [0,40,79,-1]){
  const r=model.rooms.find(r=>r.id===`L${level}:W1:hall`),[x,z]=towerRoomPosition(model,r);b.walkingPosition=[x,model.groundElevation/1000+level*4,z];b.walkingLevel=level;renderer.update(b);
  const on=lights.filter(l=>l.on);assert.ok(on.length>0&&on.length<=3);assert.ok(on.every(l=>l.shadow));assert.ok(lights.length<=115);
 }
 state.setAll(false);renderer.update(b);assert.ok(lights.every(l=>!l.on));
 state.set('L-1:W1:hall',true);renderer.update(b);assert.equal(lights.filter(l=>l.on).length,1);
 assert.equal(state.count,model.rooms.length);
});
