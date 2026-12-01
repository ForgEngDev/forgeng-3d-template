import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {getInstancedWorldBounds} from '../src/vendor/forgeng/core/instance-bounds.js';
import {partMatrix} from '../src/scene/buildingData.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {proxyParts} from '../src/scene/lod.ts';

const source=readFileSync(new URL('../src/vendor/forgeng/core/forge-core.esm.js',import.meta.url),'utf8');
const start=source.indexOf('class er extends mi{'),end=source.indexOf('function tr(e)',start);
const RuntimeMesh=vm.runInNewContext(source.slice(start,end)+';er',{
 mi:class {},i:(o,k,v)=>o[k]=v,Ji:{},getInstancedWorldBounds,Qi:new Float32Array([0,0,0,150]),
});
const inFrustum=vm.runInNewContext(source.slice(source.indexOf('function Ue('),source.indexOf('function ze('))+';Ue');
const cube={localBoundsMin:[-.5,-.5,-.5],localBoundsMax:[.5,.5,.5],localBoundsCenter:[0,0,0],localBoundsRadius:Math.sqrt(3)/2};
function mesh(parts,geometry=cube,capacity=parts.length){
 const m=new RuntimeMesh(capacity);m.geometry=geometry;
 parts.forEach((p,i)=>m.setInstanceMatrix(i,partMatrix(p,0)));m.setInstanceCount(parts.length);return m;
}
const part=(center,size=[1,1,1],extra={})=>({id:'test',kind:'wall',variant:0,center,size,...extra});
const frustum=(x,y,z,half=30)=>[[1,0,0,half-x],[-1,0,0,half+x],[0,1,0,half-y],[0,-1,0,half+y],[0,0,1,half-z],[0,0,-1,half+z]];
function assertCornersInside(m){const b=m.getWorldBounds(),g=m.geometry;
 for(let i=0;i<m.getInstanceCount();i++){const a=m.getInstanceMatrices().slice(i*16,i*16+16);
  for(const x of [g.localBoundsMin[0],g.localBoundsMax[0]])for(const y of [g.localBoundsMin[1],g.localBoundsMax[1]])for(const z of [g.localBoundsMin[2],g.localBoundsMax[2]]){
   const p=[a[0]*x+a[4]*y+a[8]*z+a[12],a[1]*x+a[5]*y+a[9]*z+a[13],a[2]*x+a[6]*y+a[10]*z+a[14]];
   assert.ok(Math.hypot(...p.map((v,k)=>v-b[k]))<=b[3]+1e-6,`corner ${p} escaped ${b}`);
  }
 }
}

test('actual pinned engine keeps tower batches visible when the origin leaves the close-up frustum',()=>{
 const m=mesh([part([0,2,0],[20,4,20]),part([20,400,-15],[8,.8,6]),part([0,700,0],[3,4,3])]);
 const planes=frustum(20,400,-15);
 assert.equal(inFrustum([0,0,0],150,planes),false,'old hard-coded bounds reproduce the disappearing structure');
 const b=m.getWorldBounds();assert.equal(inFrustum(b.subarray(0,3),b[3],planes),true);assertCornersInside(m);
 const elsewhere=frustum(5000,400,0);assert.equal(inFrustum(b.subarray(0,3),b[3],elsewhere),false,'off-screen culling stays enabled');
});

test('instance bounds contain rotated, sheared, reflected and translated geometry including baked chunks',()=>{
 const p=[part([30,600,-100],[4,.2,8],{yaw:1.3,shearYx:.7}),part([-400,-20,60],[2,70,.3],{yaw:-.8}),part([100000,30000,-20000],[2,.4,3])];
 const m=mesh(p);const reflected=partMatrix(p[0],0);for(let k=0;k<3;k++)reflected[k]*=-1;m.setInstanceMatrix(0,reflected);assertCornersInside(m);
 const baked=mesh([part([0,0,0])],{...cube,localBoundsMin:[20,600,-10],localBoundsMax:[45,632,4],localBoundsCenter:[32.5,616,-3]});assertCornersInside(baked);assert.ok(baked.getWorldBounds()[1]>600);
});

test('cached bounds follow matrix edits, growth, shrinkage, empty batches and geometry replacement',()=>{
 const m=mesh([part([0,300,0])],cube,3),a=m.getWorldBounds();assert.equal(m.getWorldBounds(),a);
 m.setInstanceMatrix(1,partMatrix(part([0,800,0]),0));m.setInstanceCount(2);const b=m.getWorldBounds();assert.notEqual(b,a);assert.ok(b[1]>500);
 m.setInstanceMatrix(1,partMatrix(part([0,900,0]),0));assert.ok(m.getWorldBounds()[1]>b[1]);assertCornersInside(m);
 m.setInstanceCount(1);assert.ok(m.getWorldBounds()[3]<1);assert.equal(m.getWorldBounds()[1],300);
 m.setInstanceCount(0);assert.deepEqual(Array.from(m.getWorldBounds()),[0,0,0,0]);
 m.setInstanceCount(1);m.geometry={...cube,localBoundsMin:[-10,-10,-10],localBoundsMax:[10,10,10]};assert.ok(m.getWorldBounds()[3]>17);assertCornersInside(m);
 const other=mesh([part([900,0,0])]);assert.notEqual(other.getWorldBounds(),m.getWorldBounds(),'each batch owns independent bounds');
});

test('every supertall size retains full and proxy bounds at all storey elevations',()=>{
 for(const [preset,floors] of [['compact',80],['family',160],['large',180]]){
  const model=generateCatalog(preset,1,{...DEFAULT_SITE,family:'supertall',floors,slope:0});
  // Cubic facade/deck members suffice to reproduce the original queue failure.
  for(const parts of [model.parts.filter(p=>!p.shape&&['beam','column','joint'].includes(p.kind)),proxyParts(model,1).filter(p=>!p.shape),proxyParts(model,2).filter(p=>!p.shape)]){
   const m=mesh(parts),b=m.getWorldBounds();assertCornersInside(m);
   for(const n of [0,Math.floor(floors/2),floors-1])assert.equal(inFrustum(b.subarray(0,3),b[3],frustum(0,n*4+2,0,60)),true,`${preset}/${floors}/${n}`);
  }
 }
});

test('runtime LOD selection is monotonic through zoom in/out and full detail never switches to a proxy',()=>{
 const runtime=readFileSync(new URL('../src/scene/gameRuntime.ts',import.meta.url),'utf8'),line=runtime.split('\n').find(s=>s.includes("const select=el<HTMLSelectElement>('detail-mode')"));
 const choose=vm.runInNewContext(`(function(mode){${line.replace("el<HTMLSelectElement>('detail-mode').value",'mode')}return requested;})`);
 for(const floors of [80,160,180]){
  const ctx={walking:false,building:{canSimplify:true,model:{width:110000,depth:110000,floorCount:floors}},orbit:{distance:0}};
  let previous=0;for(let d=1;d<=8000;d+=5){ctx.orbit.distance=d;const lod=choose.call(ctx,'auto');assert.ok(lod>=previous);previous=lod;assert.equal(choose.call(ctx,'full'),0);}
  for(let d=8000;d>=1;d-=5){ctx.orbit.distance=d;const lod=choose.call(ctx,'auto');assert.ok(lod<=previous);previous=lod;}
 }
});
