import {prepareLampGlow} from '../src/scene/lampGlow.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {setupLight,setNight} from '../src/scene/light.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {exteriorLampPlan,EXTERIOR_LIGHT_LIMIT} from '../src/scene/lightingPlan.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {FORGENG_LIGHT_CAPACITY} from '../src/vendor/forgeng/runtime/renderer/light-capacity.js';
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};

test('night disables the sun and daylight IBL, and repeated toggles restore the exact day state',()=>{
 const sun={enabled:true,setEnabled(v){this.enabled=v;}};const state={ambient:[.86,.91,1,.16],ibl:.35,intensity:1,fallback:false,autoFallback:true,color:[.25,.35,.55],shadows:{quality:3,primaryShadowOnly:true,maxShadowLights:1}};
 const facade={getSnapshot:()=>({environment:{ambientColor:state.ambient.slice(0,3),ambientIntensity:state.ambient[3],iblIntensity:state.ibl,skyboxIntensity:state.intensity,skyboxUseFallback:state.fallback,skyboxAutoFallbackWhenNoEnv:state.autoFallback,skyboxFallbackColor:[...state.color]},shadows:{...state.shadows}}),setIBLIntensity:v=>state.ibl=v,setSkyboxIntensity:v=>state.intensity=v,setSkyboxUseFallback:v=>state.fallback=v,setSkyboxAutoFallbackWhenNoEnv:v=>state.autoFallback=v,setSkyboxFallbackColor:(...v)=>state.color=v,configureShadows:v=>Object.assign(state.shadows,v)};
 const api={Lighting:facade,lightingSettings:{shadows:state.shadows},setAmbientLight:(...v)=>state.ambient=v,updateShadowSettings(){}};
 const scene={getEngine:()=>({}),getRenderApi:()=>api,add:{directionalLight:()=>sun}};setupLight(scene);const baseline=structuredClone(state);
 for(let i=0;i<4;i++){
  setNight(scene,true);assert.equal(sun.enabled,false);assert.equal(state.ibl,0);assert.equal(state.autoFallback,false,'automatic day environment must not overwrite night sky');assert.equal(state.fallback,true);assert.ok(state.ambient[3]<.02);assert.equal(state.shadows.maxShadowLights,4);
  setNight(scene,false);assert.equal(sun.enabled,true);for(const key of ['ambient','ibl','intensity','fallback','autoFallback','color'])assert.deepEqual(state[key],baseline[key]);assert.equal(state.shadows.primaryShadowOnly,true);assert.equal(state.shadows.quality,3);
 }
});
test('exterior lamps are attached to door facades or real paving, with a bounded shadow and light budget',()=>{
 for(const preset of ['compact','large'])for(const floors of [1,3])for(const slope of [0,15]){
  const model=generateCatalog(preset,4,{...settings,floors,slope,roomColumns:preset==='large'?6:-1,roomRows:4}),plan=exteriorLampPlan(model);
  assert.ok(plan.some(l=>l.type==='spot'));assert.equal(plan.filter(l=>l.type==='point').length,4);
  assert.ok(plan.length<=EXTERIOR_LIGHT_LIMIT);assert.ok(plan.length+interiorLampPlan(model).length+1<=FORGENG_LIGHT_CAPACITY);
  assert.equal(plan.filter(l=>l.shadow).length,2);
  for(const l of plan){assert.ok(l.position.every(Number.isFinite));assert.ok(l.range>0&&l.intensity>0);
   if(l.type==='point')assert.ok(model.parts.some(p=>p.kind==='paving'&&p.group==='yard'&&Math.abs(l.position[0]-p.center[0])<p.size[0]/2&&Math.abs(l.position[2]-p.center[2])<p.size[2]/2&&Math.abs(l.baseY-p.center[1]-p.size[1]/2)<1e-8));
   else {const door=model.openings.find(o=>'exterior:'+o.id===l.id),wall=model.walls.find(w=>w.id===door.wallId),axis=wall.axis==='x'?2:0,worldAt=(wall.at-(axis===0?model.width:model.depth)/2)/1000;assert.ok(Math.abs(l.position[axis]-worldAt)>wall.thickness/2000);assert.equal(l.direction[1],-1);}
  }
 }
 const bare=generateCatalog('compact',1,{...settings,yard:false});assert.equal(exteriorLampPlan(bare).filter(l=>l.type==='point').length,0);
});

const source=readFileSync(new URL('../src/scene/exteriorLighting.ts',import.meta.url),'utf8');
const ExteriorLighting=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';ExteriorLighting',{prepareLampGlow,exteriorLampPlan,partMatrix,setInstance(){}});
test('exterior fixtures use real spot and point API lights, switch together and unregister on regeneration',async()=>{
 const registered=new Set,types=[];const mat={setMetallic(){},setRoughness(){},setEmissive(){},setEmissiveColor(){},setBloomEnabled(){}};
 const create=type=>options=>{const light={type,options,enabled:false,shadow:false,setEnabled(v){this.enabled=v;},setShadowParticipation(v){this.shadow=v;},setAttenuation(){}};registered.add(light);types.push(type);return light;};
 const builder={castShadows(){return this;},name(){return this;},async build(){return {setInstanceCount(){},getMaterial:()=>mat,destroy(){}};}};
 const scene={getEngine:()=>({}),getRenderApi:()=>({unregisterLight:l=>registered.delete(l)}),add:{spotLight:create('spot'),pointLight:create('point'),instancedMesh:()=>builder}};
 const b={model:generateCatalog('compact',1,settings),night:true,interiorLights:true,separation:0,lod:0,mode:'complete',selectedLevel:null,groups:{ground:true,upper:true,yard:true}};
 const lighting=new ExteriorLighting;await lighting.build(scene);lighting.update(b);assert.ok(types.includes('spot')&&types.includes('point'));assert.ok([...registered].every(l=>l.enabled));assert.equal([...registered].filter(l=>l.shadow).length,2);
 b.interiorLights=false;lighting.update(b);assert.ok([...registered].every(l=>!l.enabled));
 b.interiorLights=true;b.night=false;lighting.update(b);assert.ok([...registered].every(l=>l.enabled&&!l.shadow));
 b.model=generateCatalog('compact',2,{...settings,yard:false});lighting.update(b);assert.equal(registered.size,exteriorLampPlan(b.model).length);assert.ok([...registered].every(l=>l.type==='spot'));
 lighting.destroy();assert.equal(registered.size,0);
});
