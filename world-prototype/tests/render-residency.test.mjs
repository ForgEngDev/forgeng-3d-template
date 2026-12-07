import test from "node:test";
import assert from "node:assert/strict";
import {restoreForgeInstanceIndices, uploadResidentInstances} from "../src/residentInstances.ts";
import {reuseMainVisibility, saveMainVisibility, withFrameVisibility} from "../src/frameVisibility.ts";
import {clipCascadeCasters} from "../src/shadowCascadeVisibility.ts";
import {readFileSync} from "node:fs";
import {reuseFrameVisibility} from "../tools/resident-instance-packing.ts";

test("empty instance groups skip bounds and reappear on the next populated frame",()=>{
  const engine=readFileSync(new URL("../../src/vendor/forgeng/core/forge-core.esm.js",import.meta.url),"utf8");
  const patched=reuseFrameVisibility(engine,"./frameVisibility.ts");
  const start=patched.indexOf("submitForMainFromSubmitted(e,t){");
  const end=patched.indexOf("add(",patched.indexOf("saveMainVisibility(this,e,t)}",start));
  assert.ok(start>0&&end>start);
  class Instances {
    count=0; boundsCalls=0;
    getInstanceCount(){return this.count;}
    getWorldBounds(){this.boundsCalls++;return Float32Array.of(1,2,3,4);}
  }
  const Queue=Function("er","Ue","reuseMainVisibility","saveMainVisibility",
    "return class { "+patched.slice(start,end)+" }")(Instances,(sphere,radius)=>sphere[0]===1&&radius===4,reuseMainVisibility,saveMainVisibility);
  const mesh=new Instances(),queue=Object.assign(new Queue(),{submitted:[mesh],opaque:[],cutout:[],transparent:[],
    add(object){this.opaque.push(object);},sortOpaqueAndCutout(){},sortTransparentByDistance(){}});
  for(const count of [0,1,0,3]){
    mesh.count=count;
    withFrameVisibility(()=>queue.submitForMainFromSubmitted([0,0,0],{mainFrustumCulling:true,frustumPlanes:[[1,0,0,0]]}));
    assert.equal(queue.opaque.length,Number(count>0));
  }
  assert.equal(mesh.boundsCalls,2);
});

function setupBuffer(capacity = 16, limit = 64) {
  let staging = makeStaging(capacity), epoch = 0;
  const uploads = [];
  function makeStaging(size) {
    const u32 = new Uint32Array(size * 28);
    return {
      u32,
      fillRangeFromInstancedMeshRaw(matrices, src, dst, count, tint, receive, cutoff, meshId, materialId, bias, colors, surfaceMode) {
        const words = new Float32Array(u32.buffer);
        for (let i = 0; i < count; i++) {
          const offset = (dst+i) * 28;
          words.set(matrices.subarray((src+i)*16,(src+i+1)*16), offset);
          words.set(colors?.subarray((src+i)*4,(src+i+1)*4) ?? tint, offset+16);
          words.set([receive,cutoff,bias,surfaceMode],offset+20);
          u32.set([meshId,materialId,0,0],offset+24);
        }
      },
      writeInstance(index, record) { u32[index*28] = record.marker; },
    };
  }
  const buffer = {
    device: {limits:{maxStorageBufferBindingSize:limit*112},queue:{
      writeBuffer(target, _, indices) { target.set(indices); },
    }},
    getBuffer() { return this.storage; },
    getMaxInstances() { return this.identityVisibleIndices.length; },
    resize(size) {
      this.storage = new Uint32Array(size*28);
      this.identityVisibleIndices = Uint32Array.from({length:size}, (_,i) => i);
      this.visibleIndicesBuffer = this.identityVisibleIndices.slice();
    },
    uploadRange(data, first, count) {
      uploads.push([first, count]);
      this.storage.set(data.u32.subarray(first*28,(first+count)*28),first*28);
    },
  };
  buffer.resize(capacity);
  const options = {
    getEntityBufferResizeTarget(count) { return count; },
    getEntityBufferUploadEpoch() { return epoch; },
    setEntityBufferUploadEpoch(value) { epoch = value; },
    getEntityInstanceStaging() { return staging; },
    setEntityInstanceStaging(value) { staging = value; },
  };
  return {buffer, options, uploads, makeStaging, upload: groups => uploadResidentInstances(buffer, groups, options, makeStaging)};
}

function group(meshId, count) {
  let version = 1, dirty = null;
  const matrices = new Float32Array(16*32);
  for (let i = 0; i < 32; i++) matrices[i*16] = meshId*100+i;
  return {
    indexed: true, instanceCount:count, meshId, materialId:2,
    mesh:{
      receiveShadows:true,shadowReceiverBiasMul:1, cutoff:0,
      getAlphaCutoff(){return this.cutoff;},
      getBatchColor:()=>[1,1,1,1], getSurfaceMode:()=>0,
      getInstanceMatrices:()=>matrices, getInstanceColors:()=>undefined,
      getInstanceDataVersion:()=>version, getDirtyRange:()=>dirty,
      clearDirtyRange:()=>{dirty=null;},
      set(index,value){matrices[index*16]=value;version++;dirty={min:index,max:index};},
    },
  };
}

function matrixMarkers(buffer, count) {
  const values = new Float32Array(buffer.storage.buffer);
  return Array.from(buffer.visibleIndicesBuffer.subarray(0,count), offset => values[offset*28]);
}

test("unchanged instances stay resident when the logical draw order changes", () => {
  const {buffer, upload, uploads, options} = setupBuffer();
  const oak = group(1,3), rail = group(2,2);
  assert.equal(upload([oak,rail]),true);
  assert.deepEqual(matrixMarkers(buffer,5),[100,101,102,200,201]);
  assert.equal(buffer.storage[26],1);
  uploads.length=0;
  assert.equal(upload([rail,oak]),true);
  assert.deepEqual(matrixMarkers(buffer,5),[200,201,100,101,102]);
  assert.deepEqual(uploads,[]);
  oak.mesh.set(1,999);
  upload([rail,oak]);
  assert.deepEqual(matrixMarkers(buffer,5),[200,201,100,999,102]);
  assert.deepEqual(uploads,[[1,1]]);
  uploads.length=0;
  oak.mesh.cutoff=.42;
  upload([rail,oak]);
  assert.deepEqual(uploads,[[0,3]]);
  restoreForgeInstanceIndices(buffer,options);
  assert.deepEqual(buffer.visibleIndicesBuffer,buffer.identityVisibleIndices);
});

test("shared shadow records, growth, retirement and storage limits keep the correct indices", () => {
  const {buffer, upload, uploads} = setupBuffer(2,8);
  const oak = group(1,2), rail = group(2,2);
  assert.equal(upload([oak,rail,oak]),true);
  assert.deepEqual(matrixMarkers(buffer,6),[100,101,200,201,100,101]);
  oak.instanceCount=4;
  assert.equal(upload([rail,oak]),true);
  assert.deepEqual(matrixMarkers(buffer,6),[200,201,100,101,102,103]);
  assert.equal(upload([rail,oak,oak]),false);
  for (let i=0; i<=90; i++) upload([rail]);
  uploads.length=0;
  assert.equal(upload([group(3,5),rail]),true);
  assert.deepEqual(matrixMarkers(buffer,7),[300,301,302,303,304,200,201]);
  assert.ok(uploads.length > 0);
});

test("visibility lists are shared only within the same render and camera", () => {
  const wall = {}, leaves = {}, water = {};
  const position = [0,5,0];
  const context = {mainFrustumCulling:true,frustumPlanes:[[1,0,0,10]]};
  const queue = {submitted:[wall,leaves,water],opaque:[wall],cutout:[leaves],transparent:[water]};
  withFrameVisibility(() => {
    saveMainVisibility(queue,position,context);
    queue.opaque.length=queue.cutout.length=queue.transparent.length=0;
    assert.equal(reuseMainVisibility(queue,position,context),true);
    assert.deepEqual([queue.opaque,queue.cutout,queue.transparent],[[wall],[leaves],[water]]);
    assert.equal(reuseMainVisibility(queue,[1,5,0],context),false);
    assert.equal(reuseMainVisibility(queue,position,{mainFrustumCulling:false}),false);
    context.frustumPlanes[0][3]=9;
    assert.equal(reuseMainVisibility(queue,position,context),false);
  });
  assert.equal(reuseMainVisibility(queue,position,context),false);
});

test("cascade clipping keeps wind-driven leaves and the original caster set for fallbacks", () => {
  const caster=(position, cutoff=0)=>({mesh:{getWorldBounds:()=>position,getAlphaCutoff:()=>cutoff}});
  const near = caster([0,0,.5,.1]);
  const border = caster([1.2,0,.5,.1]);
  const far = caster([5,0,.5,.1]);
  const wind = caster([5,0,.5,.1],.42);
  const full = [near,border,far,wind];
  const matrix = Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1);
  const passes = [{layerIndex:1,matrixIndex:0,shadowKind:0}];
  assert.equal(clipCascadeCasters(full,0,passes,matrix),full);
  const visible = clipCascadeCasters(full,1,passes,matrix);
  assert.deepEqual(Array.from(visible),[near,border,wind]);
  assert.equal(visible.unclipped,full);
  const none = clipCascadeCasters([far],1,passes,matrix);
  assert.equal(none.length,0);
  assert.deepEqual(none.unclipped,[far]);
});
