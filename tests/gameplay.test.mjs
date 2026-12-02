import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CollisionWorld,Walker,matrixSolid,partSolids} from '../src/scene/physics.ts';
import {LiftController,prepareLifts,liftDoorObstructed,liftLocal} from '../src/scene/lifts.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {generateJoinery} from '../src/scene/joineryData.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {proxyParts,cityBlocks} from '../src/scene/lod.ts';
import {exportGLB,exportRecipe} from '../src/scene/exporter.ts';
import validator from 'gltf-validator';
const part=(id,center,size,extra={})=>({id,kind:'wall',variant:0,center,size,...extra});
const model=(family='office',floors=2)=>generateCatalog('compact',1,{family,floors,basement:true,slope:0,clearance:350,yard:true});

test('walker collides with rotated walls, steps up treads, falls through actual holes and cannot tunnel',()=>{
 const floor=part('floor',[0,-.15,0],[10,.3,10]),wall=part('wall',[0,1.5,2],[10,3,.2],{yaw:.15});
 const w=new Walker(new CollisionWorld([floor,wall]));w.spawn([0,0,0]);for(let i=0;i<120;i++)w.update(1/60,0,.08,false);assert.ok((w.position[2]-2)*Math.cos(.15)-w.position[0]*Math.sin(.15)<-.329);
 w.world.reset([floor,{...wall,yaw:0}]);w.spawn([0,0,0]);w.update(.2,0,50,false);assert.ok(w.position[2]<1.8);
 const steps=Array.from({length:8},(_,i)=>part('step'+i,[0,(i+1)*.17-.035,1+i*.28],[1.5,.07,.28],{kind:'stairs'}));w.world.reset([floor,...steps]);w.spawn([0,0,.4]);for(let i=0;i<110;i++)w.update(1/60,0,.025,false);assert.ok(w.position[1]>1.2);
 w.world.reset([part('left',[-2,-.15,0],[3,.3,10]),part('right',[2,-.15,0],[3,.3,10])]);w.spawn([0,0,0]);for(let i=0;i<40;i++)w.update(1/60,0,0,false);assert.ok(w.position[1]<-2);
});

test('lift interlock, queue, obstruction sensor and rider remain valid during travel',()=>{
 const m=model(),defs=prepareLifts(m),lift=new LiftController(defs),d=defs[0],s=lift.states[0];assert.ok(d);
 lift.request(d.id,0);lift.update(2);assert.equal(s.phase,'open');assert.equal(s.door,1);
 lift.blocked=()=>true;lift.request(d.id,1);lift.update(5);assert.equal(s.phase,'open');assert.equal(s.y,d.ground);
 lift.blocked=()=>false;
 const w=new Walker(new CollisionWorld(m.parts));w.spawn([d.center[0],d.ground+.02,d.center[1]]);
 let travelled=false;
 for(let i=0;i<1200;i++){
  const before=s.y;lift.update(1/60);if(w.supportLift)w.position[1]+=s.y-before;
  const dynamic=lift.parts().flatMap(p=>partSolids(p).map(c=>({...c,lift:p.id.endsWith(':cabin-floor')?d.id:undefined})));
  w.update(1/60,0,0,false,dynamic);
  if(s.phase==='moving'){travelled=true;assert.equal(s.door,0);assert.ok(Math.abs(w.position[1]-s.y)<.035,'passenger stays on cabin floor');}
  if(s.level===1&&s.phase==='open')break;
 }
 assert.ok(travelled);assert.equal(s.level,1);assert.equal(s.door,1);assert.ok(Math.abs(w.position[1]-(d.ground+d.pitch))<.035);
 assert.throws(()=>lift.request(d.id,999));assert.throws(()=>lift.update(-1));
 // An absent car never leaves its landing doorway open.
 const closed=lift.parts(0).filter(p=>p.id.includes('landing-door0'));assert.equal(closed.length,2);assert.ok(closed.every(p=>p.size[0]>.5));
});

test('door animation pauses against a player and resumes after obstruction clears',()=>{
 const m=model(),j=generateJoinery(m),c=new OpeningController(j.openings),d=j.openings.find(d=>!d.fixed);c.canMove=()=>false;c.setOpen(d.id,true);c.update(2);assert.equal(c.getAngle(d.id),0);c.canMove=()=>true;c.update(2);assert.equal(c.getAngle(d.id),d.maxAngle);
});

test('city and LOD retain deterministic silhouettes while reducing geometry',()=>{
 const m=model('supertall',80),full=m.parts.length,a=proxyParts(m,1),b=proxyParts(m,2);assert.ok(a.length<full/8,'exterior LOD keeps the facade grid with at least 8x fewer parts');assert.ok(b.length<a.length);assert.equal(Math.max(...b.map(p=>p.center[1]+p.size[1]/2)),m.height/1000);
 const blocks=cityBlocks(m);assert.equal(blocks.length,48);assert.equal(new Set(blocks.map(b=>b.family)).size,5);assert.ok(blocks.flatMap(b=>b.parts).length<12000);
 assert.deepEqual(proxyParts(m,2),b);
});

test('GLB exports validate with Khronos, preserve animated hinges, materials and lift travel',async()=>{
 for(const family of ['house','office','supertall','assembly','opera']){
  const m=model(family,family==='supertall'?80:2),lift=new LiftController(prepareLifts(m)),j=generateJoinery(m),c=new OpeningController(j.openings);
  const bytes=exportGLB(m,j,c,lift,'warm'),report=await validator.validateBytes(bytes,{maxIssues:30});assert.equal(report.issues.numErrors,0,JSON.stringify(report.issues.messages));
  const view=new DataView(bytes.buffer),doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+view.getUint32(12,true))));
  assert.ok(doc.animations.some(a=>a.name.startsWith('open:')));if(lift.definitions.length){assert.ok(doc.animations.some(a=>a.name.startsWith('travel:')));assert.ok(doc.animations.some(a=>a.name.startsWith('lift-doors:')));}assert.ok(doc.materials.some(m=>m.alphaMode==='BLEND'));
  if(family==='supertall')assert.ok(doc.materials.some(m=>m.name==='glass'&&m.pbrMetallicRoughness.baseColorFactor[3]===.78),'curtain glazing survives GLB export');
  if(family==='house')assert.ok(doc.materials.some(m=>m.name==='glass'&&m.pbrMetallicRoughness.baseColorFactor[3]===.26),'house glazing remains clear');
  assert.equal(doc.scenes[0].nodes.length+doc.nodes.filter(n=>n.children).reduce((s,n)=>s+n.children.length,0),doc.nodes.length);
  const recipe=exportRecipe(m,j,c,lift,'warm');assert.equal(recipe.parts.length,m.parts.length);assert.equal(recipe.openingState.version,1);
 }
});

test('walkers traverse generated U stairs in the house, office and rotated tower wing',()=>{
 for(const family of ['house','office','supertall']){
  const m=model(family,family==='supertall'?80:2),parts=m.parts.filter(p=>p.kind==='stairs'&&(family==='supertall'?p.id.startsWith('L0:W1:')&&!p.id.includes('guard'):family==='office'?p.id.startsWith('L0:'):/^stair-(out-\d+|return-\d+|half-landing)$/.test(p.id)));
  const stair=parts.filter(p=>p.size[1]<.2).sort((a,b)=>(a.center[1]+a.size[1]/2)-(b.center[1]+b.size[1]/2));
  assert.ok(stair.length>10,family+' stairs');const world=new CollisionWorld(m.parts),w=new Walker(world),first=stair[0];w.spawn([first.center[0],first.center[1]+first.size[1]/2,first.center[2]]);
  for(const p of stair.slice(1)){
   const target=[p.center[0],p.center[2]],steps=Math.ceil(Math.hypot(target[0]-w.position[0],target[1]-w.position[2])/.025);
   for(let i=0;i<steps;i++){const dx=target[0]-w.position[0],dz=target[1]-w.position[2],d=Math.hypot(dx,dz);w.update(1/60,d?dx/d*Math.min(.025,d):0,d?dz/d*Math.min(.025,d):0,false);}
  }
  const last=stair.at(-1);assert.ok(w.position[1]>last.center[1]-.2,family+' ascent '+JSON.stringify(w.position));
 }
});

test('lift save/restore preserves a queued journey and rejects an open moving cabin',()=>{
 const defs=prepareLifts(model()),a=new LiftController(defs);a.request(defs[0].id,1);a.update(.75);const b=new LiftController(defs);b.restore(a.snapshot());a.update(2);b.update(2);assert.deepEqual(a.snapshot(),b.snapshot());const bad=a.snapshot();bad.states[0].door=.5;bad.states[0].phase='moving';assert.throws(()=>b.restore(bad));
});


test('all Y-core cabins depart with a centered passenger; the threshold still blocks closure',()=>{
 const defs=prepareLifts(model('supertall',80)),lifts=new LiftController(defs);
 for(const d of defs){const s=lifts.states.find(s=>s.id===d.id);assert.equal(liftDoorObstructed(d,s,[d.center[0],s.y,d.center[1]]),false);const [x,z]=liftLocal(d,0,d.depth/2+d.landingOffset/2);assert.equal(liftDoorObstructed(d,s,[x,s.y,z]),true);lifts.request(d.id,1);}
 lifts.blocked=(d,s)=>liftDoorObstructed(d,s,[d.center[0],s.y,d.center[1]]);
 lifts.update(10);for(const s of lifts.states)assert.equal(s.level,1);
});
