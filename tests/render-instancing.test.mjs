import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// Exercise the actual pinned engine's collector/preparation, without a GPU.
// This catches the regression where transparent panes erase every opaque batch.
const source=readFileSync(new URL("../src/vendor/forgeng/core/forge-core.esm.js",import.meta.url),"utf8");
const instancedClass=source.slice(source.indexOf('class er extends mi{'),source.indexOf('function tr(e)',source.indexOf('class er extends mi{')));
const RuntimeInstancedMesh=vm.runInNewContext(`${instancedClass};er`,{
  mi:class {getDrawInfo(pass,index){return this.renderInMainPass?{pass,index}:null;}},
});

test('empty instanced meshes cannot enter the standalone fallback and draw entity zero',()=>{
  // renderStandaloneAndPhysics visits renderables absent from collected batches.
  // Empty batches are absent, so their inherited StandardMesh draw used to draw
  // one prism at entity 0: coplanar ghost faces on the first structural column.
  const mesh=Object.create(RuntimeInstancedMesh.prototype);
  mesh.renderInMainPass=true;
  mesh._instanceCount=0;
  for(const pass of [0,1,2])assert.equal(mesh.getDrawInfo(pass),null);
  assert.equal(mesh.getDrawInfo(0,27),null);
  mesh._instanceCount=2;
  assert.deepEqual(mesh.getDrawInfo(0,27),{pass:0,index:27});
  mesh.renderInMainPass=false;
  assert.equal(mesh.getDrawInfo(0,27),null);
  mesh.renderInMainPass=true;
  mesh._instanceCount=0;
  assert.equal(mesh.getDrawInfo(0),null,'hiding a previously populated LOD/layer must suppress its draw');
});
const collector=source.slice(source.indexOf("class Iv{"),source.indexOf("function _v("));
const preparation=source.slice(source.indexOf("class iy{"),source.indexOf("function ry("));
class InstancedMesh {
  constructor(id,count){this.id=id;this.count=count;this.material={};this.indexBuffer={};}
  getDrawInfo(){return {};}
  usesExternalBuffer(){return false;}
  getInstanceCount(){return this.count;}
  getEntityInstanceDataAt(index,meshId,materialId){return {id:this.id,index,meshId,materialId};}
}
const stagingSource=source.slice(source.indexOf('class Cm{'),source.indexOf('class Bm{'));
const Staging=vm.runInNewContext(`${stagingSource};Cm`,{i:(o,k,v)=>o[k]=v,Rm:112});
class TexturedMesh extends InstancedMesh {
 constructor(id,count,mode){super(id,count);this.uniformData=new Float32Array(24);this.uniformData[23]=mode;this.version=1;this.receiveShadows=true;this.shadowReceiverBiasMul=1;this.matrices=new Float32Array(16*16);for(let i=0;i<16;i++)for(const j of [0,5,10,15])this.matrices[i*16+j]=1;}
 getSurfaceMode(){return this.uniformData[23];}
 getInstanceMatrices(){return this.matrices;}
 getInstanceColors(){return null;}
 getBatchColor(){return [1,1,1,1];}
 getAlphaCutoff(){return 0;}
 getInstanceDataVersion(){return this.version;}
 bumpInstanceDataVersion(){this.version++;}
 getDirtyRange(){return this.dirty??null;}
 markDirtyIndex(i){this.dirty={min:Math.min(this.dirty?.min??i,i),max:Math.max(this.dirty?.max??i,i)};}
 clearDirtyRange(){this.dirty=null;}
 getEntityInstanceDataAt(index,meshId,materialId){return {worldMatrix:this.matrices.subarray(index*16,index*16+16),color:this.getBatchColor(),receiveShadows:1,alphaCutoff:0,shadowReceiverBiasMul:1,surfaceGridEnable:this.getSurfaceMode(),meshId,materialId};}
}
// Use the real setter too: changing a mode must invalidate all active instances,
// even if an unrelated matrix update already marked only one instance dirty.
const setter=source.slice(source.indexOf('setSurfaceMode(e){'),source.indexOf('update(){',source.indexOf('setSurfaceMode(e){')));
TexturedMesh.prototype.setSurfaceMode=vm.runInNewContext(`({${setter}}).setSurfaceMode`);
const {Collector,Preparation}=vm.runInNewContext(`${collector}${preparation};({Collector:Iv,Preparation:iy})`,{
  i:(object,key,value)=>object[key]=value,er:InstancedMesh,Av:object=>object,
  ke:object=>typeof object.getDrawInfo==="function",Fe:{Main:0,Shadow:1},
});

test("mixed transparent frame uploads all opaque instances before glass",()=>{
  const opaque=[new InstancedMesh("walls",5),new InstancedMesh("beams",2)];
  const glass=[0,1].map(id=>({material:{},indexBuffer:{},getDrawInfo:()=>({}),
    getEntityInstanceData:(meshId,materialId)=>({id:"glass"+id,meshId,materialId})}));
  let uploaded,epoch=0;
  const staging={fillFromArray:items=>{uploaded=[...items];}};
  const scene={getEngine:()=>({useInstancedRendering:true,lighting:{shadows:{offScreenShadowCasters:false}}}),
    getOpaqueCutoutObjects:()=>opaque,getTransparentObjects:()=>glass};
  const frame=new Preparation({
    getInstanceDataCollector:()=>new Collector(),getEntityInstanceStaging:()=>staging,
    getGlobalEntityBuffer:()=>({getMaxInstances:()=>64,uploadFrame:()=>{}}),
    getEntityBufferUploadEpoch:()=>epoch,setEntityBufferUploadEpoch:value=>{epoch=value;},
  }).prepareInstancedFrameData(scene,{});
  assert.equal(uploaded.length,9);
  assert.equal(frame.instancedTransparentStart,7);
  assert.equal(frame.instancedBatches.reduce((sum,b)=>sum+b.instanceCount,0),7);
  assert.deepEqual(uploaded.map(item=>item.id),[...Array(5).fill("walls"),"beams","beams","glass0","glass1"]);
  for(const batch of frame.instancedBatches)
    assert.equal(uploaded[batch.instanceOffset].id,batch.mesh.id);
});

test("opaque-only frames retain fast fill; mixed frames expand single and multiple meshes",()=>{
  for(const meshes of [[new InstancedMesh("wall",3)],[new InstancedMesh("wall",3),new InstancedMesh("beam",2)]]){
    const c=new Collector();
    const fast=c.collectBatches(meshes);
    assert.equal(fast.instances.length,0);
    assert.ok(fast.fastFillMesh||fast.fastFillBatches);
    const mixed=c.collectBatches(meshes,0,false);
    assert.equal(mixed.instances.length,meshes.reduce((sum,m)=>sum+m.count,0));
    assert.equal(mixed.batches.length,meshes.length);
  }
});

test("offscreen shadow draws in a transparent frame address their own uploaded transforms",()=>{
  function mesh(id,count,x){
    const m=new TexturedMesh(id,count,0);
    for(let i=0;i<count;i++)m.matrices[i*16+12]=x+i;
    m.getShadowCastingCapability=()=>({castsShadow:true});
    m.getShadowBatchDrawInfo=()=>({});
    return m;
  }
  const pavement=mesh("pavement",2,100),fence=mesh("fence",1,200);
  const hill=mesh("hill",2,300),trees=mesh("trees",3,400);
  let casters=[hill],epoch=0;
  const scene={getEngine:()=>({useInstancedRendering:true,lighting:{shadows:{offScreenShadowCasters:true}}}),
    getOpaqueCutoutObjects:()=>[pavement],getTransparentObjects:()=>[fence],getShadowCasterObjects:()=>[pavement,...casters]};
  const collector=new Collector(),staging=new Staging(16);
  const prep=new Preparation({
    getInstanceDataCollector:()=>collector,getEntityInstanceStaging:()=>staging,
    getGlobalEntityBuffer:()=>({getMaxInstances:()=>16,uploadFrame(){}}),
    getEntityBufferUploadEpoch:()=>epoch,setEntityBufferUploadEpoch:value=>{epoch=value;},
  });
  for(const visibleCasters of [[hill],[hill,trees],[trees],[]]){
    casters=visibleCasters;
    const frame=prep.prepareInstancedFrameData(scene,{});
    assert.equal(frame.instancedTransparentStart,pavement.count);
    let offset=pavement.count+fence.count;
    assert.equal(staging.getCount(),offset+casters.reduce((n,m)=>n+m.count,0));
    assert.equal(frame.offScreenShadowBatches.length,casters.length);
    for(const batch of frame.offScreenShadowBatches){
      assert.equal(batch.instanceOffset,offset);
      for(let i=0;i<batch.instanceCount;i++)
        assert.equal(staging.f32[28*(offset+i)+12],batch.mesh.matrices[16*i+12]);
      offset+=batch.instanceCount;
    }
    pavement.count=1;
  }
});

test('camera visibility and fast uploads preserve world texture mapping on every instance',()=>{
 for(const multi of [false,true]){
  const meshes=[new TexturedMesh('floor',3,2),...(multi?[new TexturedMesh('facade',2,5)]:[])],staging=new Staging(64),cache=new Map(),collector=new Collector();let epoch=0,glassVisible=true;
  const glass=new TexturedMesh('glass',1,0);
  glass.getEntityInstanceData=(meshId,materialId)=>glass.getEntityInstanceDataAt(0,meshId,materialId);
  const scene={getEngine:()=>({useInstancedRendering:true,lighting:{shadows:{offScreenShadowCasters:false}}}),getOpaqueCutoutObjects:()=>meshes,getTransparentObjects:()=>glassVisible?[glass]:[]};
  const prepare=new Preparation({getInstanceDataCollector:()=>collector,getEntityInstanceStaging:()=>staging,getGlobalEntityBuffer:()=>({getMaxInstances:()=>64,uploadFrame:()=>{},uploadRange:()=>{}}),getFastFillUploadCache:()=>cache,getEntityBufferUploadEpoch:()=>epoch,setEntityBufferUploadEpoch:v=>{epoch=v;},isSameFastFillState:(a,b)=>a.version===b.version&&a.count===b.count&&a.meshId===b.meshId&&a.materialId===b.materialId});
  const check=()=>{prepare.prepareInstancedFrameData(scene,{});let offset=0;for(const mesh of meshes)for(let j=0;j<mesh.count;j++,offset++)assert.equal(staging.f32[offset*28+23],mesh.getSurfaceMode(),`${multi?'multi':'single'} ${mesh.id}/${j}`);};
  check();glassVisible=false;check(); // camera removes glass: collector takes fast path
  meshes[0].bumpInstanceDataVersion();meshes[0].markDirtyIndex(1);check(); // partial dirty upload
  meshes.at(-1).count++;check(); // append-only range upload
  meshes[0].markDirtyIndex(1);meshes[0].setSurfaceMode(6);check(); // all instances change material mapping
  meshes[0].count--;check(); // shrink without losing surface mode
  glassVisible=true;check(); // camera returns to mixed transparent rendering
  glassVisible=false;check();
 }
});

test('affine instance normals use inverse transpose instead of the position transform',()=>{
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 assert.ok(!shader.includes('normalize(rotMat*input.normal)'));
 assert.equal(shader.split('cross(rotMat[1],rotMat[2]),cross(rotMat[2],rotMat[0]),cross(rotMat[0],rotMat[1])').length-1,2);
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 const m=[[3,.2,1],[0,4,0],[2,.1,.15]],n=[1,0,1],t=[1,0,-1],co=[cross(m[1],m[2]),cross(m[2],m[0]),cross(m[0],m[1])];
 const apply=(a,v)=>[0,1,2].map(i=>a.reduce((s,c,j)=>s+c[i]*v[j],0));
 assert.ok(Math.abs(dot(apply(co,n),apply(m,t)))<1e-9,'transformed normal stays perpendicular to a tangent on a skew prism');
 assert.ok(Math.abs(dot(apply(m,n),apply(m,t)))>1,'old path would illuminate the wrong face');
});
