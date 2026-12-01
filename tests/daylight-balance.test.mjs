import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {setupLight} from '../src/scene/light.ts';
import {l as common} from '../src/vendor/forgeng/runtime/renderer/chunks/ShadowShaderAbi.js';

// Execute the actual scalar directional-light branch of the WGSL function.
// RGB is represented by one channel; geometry, shadow and light energy are real inputs.
const start=common.indexOf('fn getLightRadiance(');
const body=common.slice(common.indexOf('{',start)+1,common.indexOf('let range=',start));
const directional=vm.runInNewContext(`(light,normal,L,applyShadow,visibility)=>{${body.replace('calculateShadow(lightIndex,light,worldPos,normal,receiveShadows,rb)','visibility')}return NaN;}`,{
 select:(a,b,c)=>c?b:a,dot:(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),
 smoothstep:(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);},
});
const sun={direction:{w:0},color:{rgb:1},params:{x:2.5}};
test('sun cannot light a back-facing wall, even with a bright relief normal or shadow bias',()=>{
 const L=[0,0,1];
 for(const visibility of [0,.25,1]) for(const apply of [false,true]) {
  assert.equal(directional(sun,[0,0,-1],L,apply,visibility),0);
  assert.equal(directional(sun,[1,0,0],L,apply,visibility),0);
 }
 assert.equal(directional(sun,L,L,true,0),0,'cast shadow blocks the same sunlight');
 assert.equal(directional(sun,L,L,true,1),2.5);
 assert.equal(directional(sun,L,L,false,0),2.5,'receive-shadows toggle retains normal front lighting');
 const grazing=[.9992,0,.04];
 assert.equal(directional(sun,grazing,L,true,1),1.25,'horizon transition is smooth');
});
test('daylight uses full sun occlusion and an independent sky fill',()=>{
 let ambient;const shadows={};const api={Lighting:{getSnapshot:()=>({})},setAmbientLight:(...v)=>ambient=v,lightingSettings:{shadows},updateShadowSettings(){}};
 setupLight({getRenderApi:()=>api,add:{directionalLight:()=>({})}});
 assert.equal(shadows.strength,1);
 assert.ok(ambient[3]>=.1&&ambient[3]<=.25);
 assert.ok(ambient.slice(0,3).every(v=>v>=.8&&v<=1));
});
test('indirect diffuse energy does not disappear at grazing camera angles or square ambient intensity',()=>{
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 const ambientExpr=shader.match(/var diffuseAmbient=kD\*baseColor\*\(([^;]+)\)\*ao;/)[1];
 const compute=vm.runInNewContext(`(diffuseIBL,iblIntensity,ambientColor,ambientStrength,uShadowSettings)=>(${ambientExpr})`);
 for(const intensity of [.04,.16,.3])assert.equal(compute(0,0,intensity,intensity,{ambientIntensity:intensity}),intensity);
 const expressions=[...shader.matchAll(/let kD=([^;]+);let ambientNormal=/g)].map(m=>m[1]);
 assert.equal(expressions.length,3,'mesh, instanced and meshlet paths');
 for(const expr of expressions){
  const energy=vm.runInNewContext(`(F_env,baseF0,finalMetallic,transmission)=>(${expr.replaceAll('vec3<f32>(1.0)','1')})`);
  assert.equal(energy(.04,.04,0,0),.96);
  assert.equal(energy(.999,.04,0,0),.96,'orbiting must not extinguish diffuse sky fill');
  assert.equal(energy(.04,.8,1,0),0,'metal retains specular-only response');
  assert.equal(energy(.04,.04,0,1),0,'transmission retains separate path');
 }
});
