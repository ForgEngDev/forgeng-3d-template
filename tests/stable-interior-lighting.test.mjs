import {ceilingBouncePlan} from '../src/scene/ceilingBounce.ts';
import {RoomLightingController,roomSwitchPlan} from '../src/scene/roomLighting.ts';
import {prepareLampGlow} from '../src/scene/lampGlow.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {interiorLampPlan} from '../src/scene/interiorData.ts';
import {EXTERIOR_LIGHT_LIMIT} from '../src/scene/lightingPlan.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {FORGENG_LIGHT_CAPACITY} from '../src/vendor/forgeng/runtime/renderer/light-capacity.js';
import {i as injectShadowAbi} from '../src/vendor/forgeng/runtime/renderer/chunks/ShadowShaderAbi.js';

const source=readFileSync(new URL('../src/scene/interiorLighting.ts',import.meta.url),'utf8');
const InteriorLighting=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';InteriorLighting',{ceilingBouncePlan,prepareLampGlow,interiorLampPlan,partMatrix,FORGENG_LIGHT_CAPACITY,EXTERIOR_LIGHT_LIMIT,setInstance(){}});
const core=readFileSync(new URL('../src/vendor/forgeng/core/forge-core.esm.js',import.meta.url),'utf8');
const uploadSource=core.slice(core.indexOf('writeLightUniform(e,t){'),core.indexOf('writeShadowMatrices(e,t,i,r,s,a){'));
const upload=vm.runInNewContext(`({${uploadSource}}).writeLightUniform`);
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};
function building(model){const roomLights=new RoomLightingController(roomSwitchPlan(model),true);let all=true;return {roomLights,get interiorLights(){return all;},set interiorLights(v){all=v;roomLights.setAll(v);},model,mode:'complete',lod:0,selectedLevel:null,walkingLevel:null,groups:{basement:true,ground:true,upper:true},separation:0};}
async function rig(model){
 const lights=[];let changes=0;
 const material={setRoughness(){},setMetallic(){},setEmissive(v){this.emissive=v;},setEmissiveColor(engine,...color){this.color=color;},setBloomEnabled(v){this.bloom=v;}};
 const mesh={setInstanceCount(){},getMaterial:()=>material,destroy(){}};
 const scene={getEngine:()=>({}),add:{spotLight:()=>{const l={enabled:false,setRoomBounceData(data){this.bounce=data;},setShadowParticipation(){},setConeAngles(inner,outer){this.cone=[inner,outer];},setAttenuation(...v){this.attenuation=v;},position:[],range:0,intensity:0,setEnabled(v){this.enabled=v;changes++;},setPosition(...v){this.position=v;changes++;},setRange(v){this.range=v;changes++;},setIntensity(v){this.intensity=v;changes++;},getGPUData(){const d=new Float32Array(32);d[3]=2;d[4]=this.intensity;d[5]=this.range;d.set(this.position,12);return d;}};lights.push(l);return l;},instancedMesh:()=>({castShadows(){return this;},name:name=>({build:async()=>name==='interior-ceiling-lamps'?mesh:{...mesh,getMaterial:()=>({...material})}})})}};
 const lighting=new InteriorLighting();await lighting.build(scene);const b=building(model);
 const snapshot=()=>lights.map(l=>({enabled:l.enabled,position:[...l.position],range:l.range,intensity:l.intensity}));
 const packed=()=>{const sun={getGPUData:()=>new Float32Array(32)},active=[sun,...lights.filter(l=>l.enabled)];const data=new Float32Array(4+32*FORGENG_LIGHT_CAPACITY);const count=upload.call({options:{maxLights:FORGENG_LIGHT_CAPACITY,getShadowSettings:()=>({}),getLightUniformBuffer:()=>({})},lightData:data},{queue:{writeBuffer(){}}},active);return {count,data};};
 return {lighting,b,lights,material,snapshot,packed,changes:()=>changes};
}
test('room lights and actual GPU upload remain unchanged for a complete camera orbit',async()=>{
 const m=generateCatalog('compact',1,settings),r=await rig(m),lamps=interiorLampPlan(m);
 r.lighting.update(r.b,[0,1,20]);const baseline=r.snapshot(),gpu=r.packed(),changes=r.changes();
 assert.ok(lamps.length>7,'fixture exercises the old eight-light renderer limit');
 assert.equal(gpu.count,lamps.length+1,'all rooms plus sun reach the GPU');
 for(let angle=0;angle<Math.PI*2;angle+=.12)for(const y of [1,5,15]){
  r.lighting.update(r.b,[Math.cos(angle)*20,y,Math.sin(angle)*20]);
  assert.deepEqual(r.snapshot(),baseline);assert.deepEqual(r.packed(),gpu);assert.equal(r.changes(),changes);
 }
});
test('level, switch, separation and model changes keep stable fixture ownership and disable stale lights',async()=>{
 const m=generateCatalog('compact',1,settings),r=await rig(m),lamps=interiorLampPlan(m);r.lighting.update(r.b);
 const poses=r.lights.map(l=>[...l.position]);
 r.b.selectedLevel=1;r.lighting.update(r.b);r.lights.forEach((l,i)=>{assert.deepEqual(l.position,poses[i]);assert.equal(l.enabled,lamps[i].level===1);});
 for(const patch of [{interiorLights:false},{interiorLights:true,separation:.3},{separation:0,mode:'frame'},{mode:'complete',lod:1}]){Object.assign(r.b,patch);r.lighting.update(r.b);assert.ok(r.lights.every(l=>!l.enabled));}
 Object.assign(r.b,{selectedLevel:null,lod:0});r.lighting.update(r.b);assert.ok(r.lights.every(l=>l.enabled));
 r.b.model=generateCatalog('compact',2,{...settings,floors:1,basement:false});r.b.roomLights.reset(roomSwitchPlan(r.b.model),true);r.lighting.update(r.b);
 const reduced=interiorLampPlan(r.b.model);assert.equal(r.lights.filter(l=>l.enabled).length,reduced.length);assert.ok(r.lights.slice(reduced.length).every(l=>!l.enabled));
 r.lighting.destroy();assert.ok(r.lights.every(l=>!l.enabled));
});
test('largest domestic grid fits and uploads every planned fixture without nearest-camera truncation',async()=>{
 const m=generateCatalog('large',1,{...settings,floors:3,basement:true,basementCount:1,attic:true,roomColumns:6,roomRows:4,form:'u'}),r=await rig(m),count=interiorLampPlan(m).length;
 assert.ok(count>24);assert.ok(count+1<=FORGENG_LIGHT_CAPACITY);r.lighting.update(r.b);assert.equal(r.packed().count,count+1);
});
test('CPU allocation, upload and all shader ABI copies share the same light capacity',()=>{
 assert.match(injectShadowAbi('$$SHADOW_ABI$$'),new RegExp(`const MAX_LIGHTS:i32=${FORGENG_LIGHT_CAPACITY};`));
 assert.ok(4*(4+32*FORGENG_LIGHT_CAPACITY)<=65536);
 for(const token of ['getMaxLights:()=>FORGENG_LIGHT_CAPACITY','maxLights:FORGENG_LIGHT_CAPACITY','}},FORGENG_LIGHT_CAPACITY,1,2)'])assert.ok(core.includes(token),token);
 assert.ok(core.includes('size:4*(4+32*t.getMaxLights())'));assert.ok(core.includes('size:8*t.getMaxLights()*4'));
 for(const file of ['core/forge-core.esm.js','runtime/assets/chunks/engine-asset-services.js','runtime/renderer/chunks/ShadowShaderAbi.js']){
  const code=readFileSync(new URL('../src/vendor/forgeng/'+file,import.meta.url),'utf8');assert.ok(!code.includes('MAX_LIGHTS:i32=8;'));assert.ok(code.includes('"const MAX_LIGHTS:i32="+FORGENG_LIGHT_CAPACITY'));
 }
});


test('ceiling diffusers have an emissive color and stop glowing when their lights switch off',async()=>{
 const r=await rig(generateCatalog('compact',1,settings));
 assert.deepEqual(r.material.color,[1,.91,.78]);assert.equal(r.material.bloom,true);assert.equal(r.material.emissive,0);
 r.lighting.update(r.b);assert.ok(r.material.emissive>1);
 r.b.interiorLights=false;r.lighting.update(r.b);assert.equal(r.material.emissive,0);
 r.b.interiorLights=true;r.b.separation=.4;r.lighting.update(r.b);assert.equal(r.material.emissive,0);
 r.b.separation=0;r.lighting.update(r.b);assert.ok(r.material.emissive>1);
});


test('one room switch changes only its spot source and preserves other GPU light slots',async()=>{
 const r=await rig(generateCatalog('compact',1,settings));r.lighting.update(r.b);const before=r.snapshot();
 const id=interiorLampPlan(r.b.model)[2].id;r.b.roomLights.toggle(id);r.lighting.update(r.b);
 const after=r.snapshot();after.forEach((light,i)=>{assert.deepEqual(light.position,before[i].position);assert.equal(light.intensity,before[i].intensity);assert.equal(light.enabled,i===2?false:before[i].enabled);});
 r.b.roomLights.toggle(id);r.lighting.update(r.b);assert.deepEqual(r.snapshot(),before);
 r.b.interiorLights=false;r.b.roomLights.set(id,true);r.lighting.update(r.b);assert.equal(r.lights.filter(l=>l.enabled).length,1,'room switch also works when the global command previously turned everything off');
});
