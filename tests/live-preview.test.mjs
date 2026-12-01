import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LivePreview} from '../src/scene/livePreview.ts';
import {OrbitCamera} from '../src/scene/camera.ts';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('live preview coalesces input and commits only the latest selection during asynchronous allocation',async()=>{
  const frames=[],releases=[],applied=[],started=[];let value=0,active=0,maxActive=0;
  const preview=new LivePreview(async current=>{
    const snapshot=value;started.push(snapshot);maxActive=Math.max(maxActive,++active);
    await new Promise(resolve=>releases.push(resolve));
    if(current())applied.push(snapshot);active--;
  },fn=>frames.push(fn));
  value=1;preview.request();value=2;preview.request();assert.equal(frames.length,1);
  frames.shift()();assert.deepEqual(started,[2]);
  value=3;preview.request();value=4;preview.request();assert.equal(frames.length,0);
  releases.shift()();await flush();assert.deepEqual(applied,[]);assert.equal(frames.length,1);
  frames.shift()();releases.shift()();await flush();
  assert.deepEqual(started,[2,4]);assert.deepEqual(applied,[4]);assert.equal(maxActive,1);
});
test('live preview recovers from errors and discards work after teardown',async()=>{
  const frames=[],errors=[];let renderCount=0,release,committed=false;
  const preview=new LivePreview(async current=>{if(++renderCount===1)throw Error('bad input');await new Promise(r=>release=r);committed=current();},fn=>frames.push(fn),e=>errors.push(e.message));
  preview.request();frames.shift()();await flush();assert.deepEqual(errors,['bad input']);
  preview.request();frames.shift()();preview.dispose();release();await flush();
  assert.equal(committed,false);preview.request();assert.equal(frames.length,0);
});
test('camera frames the wing from its exposed side and preserves user rotation for live numeric edits',()=>{
  const positions=[],targets=[];
  const camera=new OrbitCamera({setFOV(){},setClipping(){},setPosition(...p){positions.push(p);},setTarget(...p){targets.push(p);},updateMatrix(){}});
  camera.fit(13,14,11,-2,{centerZ:-1.7,yaw:Math.PI*1.25});
  assert.ok(positions.at(-1)[0]<0&&positions.at(-1)[2]<-1.7);
  assert.equal(targets.at(-1)[2],-1.7);
  camera.orbit(.2,-.1);camera.zoom(-.15);const yaw=camera.yaw,elevation=camera.elevation;
  camera.fit(13,14,14,-2,{centerZ:-1.7,yaw:Math.PI*1.25,preserveView:true});
  assert.equal(camera.yaw,yaw);assert.equal(camera.elevation,elevation);
  camera.preset('iso');assert.equal(camera.yaw,Math.PI*1.25);
});
