import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {l as shader} from '../src/vendor/forgeng/runtime/renderer/chunks/ShadowShaderAbi.js';
import {directionalShadowReceiver} from '../src/vendor/forgeng/runtime/renderer/chunks/DirectionalShadowReceiver.js';
import {setupLight} from '../src/scene/light.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {worldFaces} from '../src/scene/frameFinish.ts';

const threshold=shader.match(/if\(abs\(jDet\)>(.*?)\)\s*\{\s*let invDet=1\.0\/jDet;/)[1];
const validPlane=vm.runInNewContext(`(jDet,duvdx,duvdy)=>abs(jDet)>(${threshold})`,{abs:Math.abs,max:Math.max,length:v=>Math.hypot(...v)});
const prebiasExpr=shader.match(/let hwPcfPrebias=([^;]+);/)[1];
const prebias=vm.runInNewContext(`(hwPcfPrebiasRaw,baseBias,isDirectional)=>(${prebiasExpr})`,{min:Math.min,select:(a,b,c)=>c?b:a});

test('wide spot receiver plane survives small screen derivatives and covers the hardware PCF footprint',()=>{
 const f=1/Math.tan(88*Math.PI/180),near=.1,far=50,d=1.925,res=2048;
 let exposedOldFailure=false;
 for(const h of [1.5,2,2.6])for(const pixelWorld of [.01,.005,.0025,.001]){
  // A vertical wall x=d under a downward spot: u=.5+f*d/(2*h), v=.5+f*z/(2*h).
  const duvdx=[0,f/(2*h)*pixelWorld],duvdy=[f*d/(2*h*h)*pixelWorld,0];
  const determinant=duvdx[0]*duvdy[1]-duvdy[0]*duvdx[1];
  assert.ok(validPlane(determinant,duvdx,duvdy));
  exposedOldFailure ||= Math.abs(determinant)<1e-9;
  const gradient=-2*far*near/((far-near)*f*d),hwRaw=Math.abs(gradient)*.5/res;
  const bias=prebias(hwRaw,6e-5,false);
  // Shadow depth is affine in UV on this plane. Every bilinear comparison tap
  // must stay behind its matching planar depth, even on the adverse half texel.
  for(const offset of [-.5,-.25,0,.25,.5])assert.ok(-bias<=gradient*offset/res+1e-12);
  assert.equal(prebias(hwRaw,6e-5,true),Math.min(hwRaw,6e-5*6),'directional bias retains its existing bound');
 }
 assert.ok(exposedOldFailure,'fixture exercises the former absolute cutoff');
 assert.equal(validPlane(0,[1e-8,0],[2e-8,0]),false,'degenerate derivatives must not divide by zero');
});

test('all three render paths use the same shadow receiver',()=>{
 assert.ok(shader.includes(directionalShadowReceiver));
 for(const file of ['core/forge-core.esm.js','runtime/assets/chunks/engine-asset-services.js']){
  const source=readFileSync(new URL('../src/vendor/forgeng/'+file,import.meta.url),'utf8');
  assert.ok(source.includes('+directionalShadowReceiver+'));
 }
});

const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function hit(origin,dir,vertices){
 const [a,b,c]=vertices,e1=sub(b,a),e2=sub(c,a),p=cross(dir,e2),det=dot(e1,p);
 if(Math.abs(det)<1e-9)return false;
 const t=sub(origin,a),u=dot(t,p)/det;if(u<0||u>1)return false;
 const q=cross(t,e1),v=dot(dir,q)/det;if(v<0||u+v>1)return false;
 return dot(e2,q)/det>1e-4;
}
test('default daylight has an unobstructed path through the living-room window onto its floor',()=>{
 let config;const api={Lighting:{getSnapshot:()=>({})},setAmbientLight(){},lightingSettings:{shadows:{}},updateShadowSettings(){}};
 setupLight({getRenderApi:()=>api,add:{directionalLight:c=>{config=c;return {};}}});
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0});
 const o=m.openings.find(o=>o.wallId==='L0:x:0:0:4200');
 // Quarter pane, avoiding the central mullion. Start on the floor reached by
 // this ray; test every real structural triangle toward the sun.
 const window=[(o.offset+o.width*.65-m.width/2)/1000,o.baseY+(o.sill+o.height*.5)/1000,-m.depth/2000];
 const dir=config.direction,travel=(o.baseY-window[1])/dir[1];
 const floor=window.map((v,i)=>v+dir[i]*travel);floor[1]+=.003;
 const living=m.rooms.find(r=>r.id==='L0:living');
 assert.ok(floor[0]>(living.clear.x0-m.width/2)/1000&&floor[0]<(living.clear.x1-m.width/2)/1000);
 assert.ok(floor[2]>(living.clear.z0-m.depth/2)/1000&&floor[2]<(living.clear.z1-m.depth/2)/1000);
 const toSun=dir.map(v=>-v),blockers=m.parts.filter(p=>worldFaces(p).some(f=>hit(floor,toSun,f.vertices)));
 assert.deepEqual(blockers.map(p=>p.id),[]);
});
