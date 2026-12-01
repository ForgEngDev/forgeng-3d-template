import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const files=[
 'core/forge-core.esm.js',
 'runtime/assets/chunks/engine-asset-services.js',
 'runtime/renderer/chunks/ShadowShaderAbi.js',
];
test('every IBL shader clamps LUT lookup to texel centers without changing cubemap sampling',()=>{
 const functions=files.map(file=>{
  const source=readFileSync(new URL('../src/vendor/forgeng/'+file,import.meta.url),'utf8');
  const body=source.match(/fn getSpecularIBL\([^}]+\}/)?.[0];
  assert.ok(body,file);
  assert.ok(body.includes('let lutHalfTexel=0.5/vec2f(textureDimensions(brdfLUT));'),file);
  assert.ok(body.includes('let lutUv=clamp(vec2f(v,r),lutHalfTexel,vec2f(1.0)-lutHalfTexel);'),file);
  assert.ok(body.includes('textureSampleLevel(brdfLUT,iblSampler,lutUv,0.0)'),file);
  assert.ok(body.includes('textureSampleLevel(prefilteredMap,iblSampler,d,r*f32(textureNumLevels(prefilteredMap)-1u))'),file);
  return body;
 });
 assert.equal(new Set(functions).size,1);
});

// The environment sampler repeats U. A BRDF LUT does not repeat: its left edge
// represents grazing incidence, its right edge normal incidence. Bilinear
// filtering across that seam caused a camera-centered white disc on each plane.
function sampleRepeat(row,u){
 const x=u*row.length-.5,i=Math.floor(x),t=x-i;
 const at=k=>row[(k%row.length+row.length)%row.length];
 return at(i)*(1-t)+at(i+1)*t;
}
const clampLut=(u,n)=>Math.max(.5/n,Math.min(1-.5/n,u));
test('face-on reflection never samples the grazing edge, including float overshoot',()=>{
 for(const width of [16,32,128,256]){
  const grazing=Array.from({length:width},(_,i)=>(1-i/(width-1))**5);
  assert.ok(sampleRepeat(grazing,1)>.49,'old lookup reproduces the false highlight');
  for(const angle of [0,.0001,.01,.03]){
   const u=Math.cos(angle),fixed=sampleRepeat(grazing,clampLut(u,width));
   assert.ok(fixed<1e-6,`${width}, ${angle}: ${fixed}`);
  }
  assert.equal(sampleRepeat(grazing,clampLut(1.000001,width)),0);
  assert.equal(sampleRepeat(grazing,clampLut(-.000001,width)),1);
  // Interior values and genuine grazing reflections remain untouched.
  for(const u of [.1,.3,.5,.9])assert.equal(sampleRepeat(grazing,clampLut(u,width)),sampleRepeat(grazing,u));
 }
});
