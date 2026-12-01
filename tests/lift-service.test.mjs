import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {FAMILIES} from '../src/scene/families.ts';
import {LiftController,prepareLifts,liftCoordinates,liftDoorObstructed} from '../src/scene/lifts.ts';
import {CollisionWorld,Walker,partSolids} from '../src/scene/physics.ts';

const hasLift=['parkingGarage','undergroundGarage','residential','office','tower','supertall','hotel','theater','opera','assembly','university','palace'];
function model(f,extra={}){const below=Math.min(1,f.belowMax);return generateCatalog('compact',1,{...DEFAULT_SITE,family:f.id,floors:f.floors,basement:below>0,basementFloors:below,slope:0,...extra});}

test('every generated lift serves top and basement on demand and stays parked without requests',()=>{
 for(const f of FAMILIES){const m=model(f),defs=prepareLifts(m),lifts=new LiftController(defs);assert.equal(defs.length>0,hasLift.includes(f.id),f.id);
  const initial=lifts.snapshot();lifts.update(20);assert.deepEqual(lifts.snapshot(),initial,'no automatic traffic');
  for(const target of ['last','first']){for(const d of defs)lifts.request(d.id,d[target]);lifts.update(150);for(const d of defs){const s=lifts.states.find(s=>s.id===d.id);assert.equal(s.level,d[target],f.id+'/'+d.id);assert.equal(s.y,d.ground+d[target]*d.pitch);assert.equal(s.door,0);assert.equal(s.phase,'closed');}const parked=lifts.snapshot();lifts.update(30);assert.deepEqual(lifts.snapshot(),parked);}
 }
});

test('passengers travel in all lift families, each Y cabin and the oval institution',()=>{
 const models=FAMILIES.filter(f=>hasLift.includes(f.id)).map(f=>model(f,{floors:f.min}));
 models.push(model(FAMILIES.find(f=>f.id==='opera'),{floors:2,form:'oval'}));
 for(const m of models){const defs=prepareLifts(m),world=new CollisionWorld(m.parts),lifts=new LiftController(defs),riders=defs.map(d=>{const w=new Walker(world);w.spawn([d.center[0],d.ground,d.center[1]]);return w;});
  const target=defs[0].last>0?1:defs[0].first;
  for(const d of defs)lifts.request(d.id,target);
  for(let i=0;i<1000;i++){
   const old=lifts.states.map(s=>s.y);lifts.update(1/60);
   for(const [n,w] of riders.entries()){
    const d=defs[n],s=lifts.states[n];if(w.supportLift)w.position[1]+=s.y-old[n];
    const level=Math.round((w.position[1]-d.ground)/d.pitch),dynamic=lifts.parts(level).flatMap(p=>partSolids(p).map(c=>({...c,lift:p.id.endsWith(':cabin-floor')?p.id.split(':')[0]:undefined})));
    w.update(1/60,0,0,false,dynamic);
    assert.ok(Math.abs(w.position[1]-s.y)<.04,`${m.family}/${d.id}: rider ${w.position[1]} vs cabin ${s.y}`);
    if(s.phase==='moving')assert.equal(s.door,0);
   }
   if(lifts.states.every(s=>s.level===target&&s.phase==='open'))break;
  }
  for(const s of lifts.states)assert.equal(s.level,target,m.family+' arrived');
 }
});

const source=readFileSync(new URL('../src/scene/gameRuntime.ts',import.meta.url),'utf8');
function runtime(){
 const nodes=new Map(['lift-select','lift-floor'].map(id=>[id,{value:id==='lift-select'?'lift0':'2',replaceChildren(){},add(){}}]));
 const Runtime=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace(/export /g,''),{mode:'transform'})+';GameRuntime',{
  LiftController,Walker,CollisionWorld,liftCoordinates,liftDoorObstructed,PartRenderer:class{},AbortController,document:{getElementById:id=>nodes.get(id)},Option:class{constructor(text,value){this.text=text;this.value=value;}},
 });
 const r=new Runtime({}, {}, {}, {}, {}),defs=[0,1].map(i=>({id:'lift'+i,name:'Lift '+i,center:[i*10,0],yaw:0,width:2,depth:2,doorWidth:1.1,first:-1,last:4,ground:.35,pitch:3.2,landingOffset:.1}));
 r.lifts.reset(defs);r.walking=true;r.walker.spawn([10,.35,0]);r.toggleNearbyLight=()=>false;
 return {r,nodes};
}

test('walk destination operates the nearby cabin while explicit panel commands retain their selected lift',()=>{
 const {r,nodes}=runtime();r.requestLift(true);assert.deepEqual(r.lifts.states[1].queue,[2]);assert.deepEqual(r.lifts.states[0].queue,[]);assert.equal(nodes.get('lift-select').value,'lift1');
 nodes.get('lift-select').value='lift0';r.requestLift();assert.deepEqual(r.lifts.states[0].queue,[2]);
 r.walker.position[0]=50;r.requestLift(true);assert.deepEqual(r.lifts.states[0].queue,[2],'distant HUD command cannot send a different lift');
});

test('landing call queues a moving cabin, but E inside the moving cabin does not create a false stop',()=>{
 const {r,nodes}=runtime();r.lifts.request('lift1',4);r.lifts.update(.5);assert.equal(r.lifts.states[1].phase,'moving');
 r.interact();assert.deepEqual(r.lifts.states[1].queue,[0]);assert.equal(nodes.get('lift-select').value,'lift1');
 r.lifts.states[1].queue=[];r.walker.supportLift='lift1';r.walker.position[1]=r.lifts.states[1].y;r.interact();assert.deepEqual(r.lifts.states[1].queue,[]);
});
