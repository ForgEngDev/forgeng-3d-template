import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {prepareLampGlow,updateLampBloom} from '../src/scene/lampGlow.ts';
import {exteriorLampPlan} from '../src/scene/lightingPlan.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';

test('night bloom uses the public facade, toggles off, and does not reconfigure on camera frames',()=>{
 const configs=[],states=[];
 const scene={getRenderApi:()=>({PostFx:{configureBloom:v=>configs.push(v),enableBloom:v=>states.push(v)}})};
 updateLampBloom(scene,false);updateLampBloom(scene,true);
 for(let i=0;i<60;i++)updateLampBloom(scene,true);
 updateLampBloom(scene,false);updateLampBloom(scene,true);
 assert.equal(configs.length,1);assert.ok(configs[0].threshold>1);assert.ok(configs[0].strength>0);
 assert.deepEqual(states,[false,true,false,true]);
});

test('outdoor diffusers emit from exposed geometry and extinguish with the real lamp controller',async()=>{
 const meshes=[];const engine={};
 const source=readFileSync(new URL('../src/scene/exteriorLighting.ts',import.meta.url),'utf8');
 const Lighting=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace('export class','class'))+';ExteriorLighting',{
  prepareLampGlow,exteriorLampPlan,partMatrix,setInstance(mesh,i,matrix){mesh.instances[i]=Array.from(matrix);},
 });
 const light=()=>({setEnabled(){},setShadowParticipation(){},setAttenuation(){}});
 const scene={getEngine:()=>engine,getRenderApi:()=>({unregisterLight(){}}),add:{spotLight:light,pointLight:light,instancedMesh:()=>{
  const material={setMetallic(){},setRoughness(){},setEmissive(v){this.emissive=v;},setBloomEnabled(v){this.bloom=v;},setEmissiveColor(owner,...color){assert.equal(owner,engine);this.color=color;}};
  const mesh={instances:[],material,setInstanceCount(v){this.count=v;},getMaterial:()=>material,destroy(){}};
  const builder={castShadows(){return this;},name(v){mesh.name=v;return this;},async build(){meshes.push(mesh);return mesh;}};return builder;
 }}};
 const model=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0});
 const b={model,night:true,interiorLights:true,separation:0,lod:0,mode:'complete',selectedLevel:null,groups:{ground:true,upper:true,yard:true}};
 const lighting=new Lighting;await lighting.build(scene);lighting.update(b);
 const body=meshes.find(m=>m.name==='outdoor-lamp-housings'),lens=meshes.find(m=>m.name==='outdoor-lamp-lenses');
 assert.deepEqual(lens.material.color,[1,.8,.54]);assert.equal(lens.material.bloom,true);assert.ok(lens.material.emissive>1);assert.equal(body.material.bloom,undefined);
 assert.equal(lens.count,exteriorLampPlan(model).length);
 const bounds=m=>[0,1,2].map((axis)=>[m[12+axis]-Math.abs(m[axis*5])/2,m[12+axis]+Math.abs(m[axis*5])/2]);
 for(const lm of lens.instances.slice(0,lens.count))for(const bm of body.instances.slice(0,body.count)){
  const a=bounds(lm),c=bounds(bm);assert.ok(a.some((v,i)=>Math.min(v[1],c[i][1])-Math.max(v[0],c[i][0])<1e-5),'opaque housing must not bury the luminous diffuser');
 }
 b.interiorLights=false;lighting.update(b);assert.equal(lens.material.emissive,0);
 b.interiorLights=true;b.separation=.3;lighting.update(b);assert.equal(lens.material.emissive,0);
 b.separation=0;lighting.update(b);assert.ok(lens.material.emissive>1);
});
