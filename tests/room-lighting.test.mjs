import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {familyProfile} from '../src/scene/families.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
import {RoomLightingController,roomSwitchPlan,nearbyRoomSwitch} from '../src/scene/roomLighting.ts';
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};

test('every domestic room with a ceiling spot has one switch supported by a solid interior wall face',()=>{
 for(const family of ['house','logCabin','hut','rural'])for(const preset of ['compact','family','large'])for(let seed=1;seed<=8;seed++){
  const f=familyProfile(family),m=generateCatalog(preset,seed,{...settings,family,floors:Math.min(2,f.max),basement:f.belowMax>0,basementCount:Math.min(1,f.belowMax)}),switches=roomSwitchPlan(m);
  assert.deepEqual(switches.map(s=>s.roomId).sort(),interiorLampPlan(m).map(l=>l.id).sort(),`${family}/${preset}/${seed}`);
  for(const s of switches){
   assert.ok(Math.abs(s.position[1]-s.floorY-1.1)<1e-9);
   const w=m.walls.find(w=>w.id===s.wallId),axis=s.axis==='x'?2:0,along=s.axis==='x'?0:2;
   const at=(w.at-(axis===0?m.width:m.depth)/2)/1000;
   assert.ok(Math.abs(Math.abs(s.position[axis]-at)-(w.thickness/2000+.009))<1e-8);
   const u=s.position[along]*1000+(along===0?m.width:m.depth)/2;
   assert.ok(!w.openings.some(o=>u>o.offset-90&&u<o.offset+o.width+90&&o.sill<1160&&o.sill+o.height>1040),'switch must not float in an opening');
   assert.ok(w.rooms.includes(s.roomId));
  }
 }
});
test('room state toggles independently, restores atomically and removes obsolete rooms on regeneration',()=>{
 const m=generateCatalog('compact',1,settings),defs=roomSwitchPlan(m),c=new RoomLightingController(defs,true);let events=0;c.subscribe(()=>events++);
 const id=defs[0].roomId;c.toggle(id);assert.equal(c.onCount,defs.length-1);assert.equal(c.isOn(id),false);assert.equal(events,1);
 const saved=JSON.parse(JSON.stringify(c.snapshot()));c.setAll(false);c.restore(saved);assert.deepEqual(c.snapshot(),saved);
 const before=c.snapshot();assert.throws(()=>c.restore({version:1,states:[{roomId:id,on:true},{roomId:id,on:false}]}));assert.deepEqual(c.snapshot(),before);
 assert.equal(c.toggle('unknown'),false);c.reset(defs.slice(0,1),false);assert.equal(c.onCount,0);assert.equal(c.snapshot().states.length,1);
 c.set(id,true);assert.equal(c.anyOn,true);
});
test('interaction requires proximity, facing, the same floor and the same room',()=>{
 const defs=roomSwitchPlan(generateCatalog('compact',1,settings)),s=defs.find(s=>s.roomId==='L0:hall');
 const feet=s.position.map((v,i)=>i===1?s.floorY:v+s.normal[i]*.65),direction=s.position.map((v,i)=>v-feet[i]-(i===1?1.62:0));
 const length=Math.hypot(...direction),look=direction.map(v=>v/length);
 assert.equal(nearbyRoomSwitch(defs,feet,look)?.id,s.id);
 assert.equal(nearbyRoomSwitch(defs,feet,look.map(v=>-v)),undefined);
 assert.equal(nearbyRoomSwitch([s],[feet[0],feet[1]+3,feet[2]],look),undefined);
 const behind=feet.map((v,i)=>i===1?v:s.position[i]-s.normal[i]*.65);assert.notEqual(nearbyRoomSwitch(defs,behind,look)?.id,s.id);
 assert.equal(nearbyRoomSwitch([s],[feet[0]+10,feet[1],feet[2]],look),undefined);
});
