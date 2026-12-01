import assert from 'node:assert/strict';
import test from 'node:test';
import {createCanvasSurfaceReader, resizeCanvasToLayout, resizeRenderSurface} from '../src/vendor/forgeng/core/canvas-surface.js';

function setup() {
  const canvas = {clientWidth:393, clientHeight:844, width:300, height:150, ownerDocument:{hidden:false}};
  const options = {pixelRatio:1,maxPixelRatio:2};
  const read = createCanvasSurfaceReader(canvas,options);
  const core = {canvas,device:{},context:{},msaaSampleCount:4,allocations:0,recoveries:[],
    createRenderTargets(width,height,samples) {
      assert.equal(samples,4);
      Object.assign(canvas,{width,height});this.sceneColorTexture={width,height};this.allocations++;
    },
    requestSurfaceRecovery(reason) { this.recoveries.push(reason); },
    resize(w,h) { resizeRenderSurface(this,w,h); },
  };
  return {canvas,core,read,options};
}

test('hiding and restoring the tab preserves the manually scaled backing store and its attachments',()=>{
  const {canvas,core,read}=setup();
  for(const [w,h] of [[491,1055],[314,675]]){
    core.resize(w,h);
    for(const hidden of [true,false]){
      canvas.ownerDocument.hidden=hidden;
      const snap=read();
      assert.deepEqual([snap.logicalWidth,snap.logicalHeight],[393,844]);
      assert.deepEqual([snap.physicalWidth,snap.physicalHeight],[w,h]);
      assert.equal(snap.pixelRatio,w/393);assert.equal(snap.visible,!hidden);
      assert.deepEqual([canvas.width,canvas.height],[core.sceneColorTexture.width,core.sceneColorTexture.height]);
    }
  }
});

test('an explicit resize repairs stale attachments even when the DOM canvas already has the requested size',()=>{
  const {canvas,core,read,options}=setup();
  core.resize(491,1055);
  Object.assign(canvas,{width:393,height:844});
  core.resize(393,844);core.resize(393,844);
  assert.equal(core.allocations,2);assert.deepEqual(core.recoveries,['resize','resize']);
  Object.assign(canvas,{clientWidth:844,clientHeight:393});
  assert.deepEqual([read().physicalWidth,read().physicalHeight],[393,844]);
  resizeCanvasToLayout(canvas,core,options);
  assert.deepEqual(core.sceneColorTexture,{width:844,height:393});
  assert.deepEqual([read().physicalWidth,read().physicalHeight],[844,393]);
});
