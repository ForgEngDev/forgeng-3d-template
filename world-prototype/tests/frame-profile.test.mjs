import assert from "node:assert/strict";
import test from "node:test";
import {FrameProfile} from "../src/frameProfile.ts";
import {sampleRenderCpu} from "../src/renderCpuSample.ts";
import {gpuIntervals} from "../src/gpuIntervals.ts";

test("CPU render intervals partition the same frame and restore native methods after failure",()=>{
  let clock=0;
  const pass={end(){clock+=2;}};
  const encoder={beginRenderPass(){clock+=2;return pass;},finish(){clock++;}};
  const queue={writeBuffer(){clock+=3;},submit(){clock+=4;}};
  const device={queue,createCommandEncoder(){clock++;return encoder;}};
  const originals=[queue.writeBuffer,queue.submit,device.createCommandEncoder,encoder.beginRenderPass,pass.end];
  function draw(){
    clock+=5;
    const cmd=device.createCommandEncoder();
    clock+=2;
    const recording=cmd.beginRenderPass();
    clock+=6;
    queue.writeBuffer({},0,new Float32Array(8),2,3);
    recording.end();
    cmd.finish();
    queue.submit([]);
    clock+=2;
  }
  assert.deepEqual(sampleRenderCpu(device,draw,()=>clock),{
    uploads:3,submit:4,pass:10,encoder:4,other:7,total:28,
    writes:1,bytes:12,submits:1,passes:1,encoders:1,
  });
  assert.throws(()=>sampleRenderCpu(device,()=>{draw();throw Error("draw failed");},()=>clock),/draw failed/);
  assert.deepEqual([queue.writeBuffer,queue.submit,device.createCommandEncoder,encoder.beginRenderPass,pass.end],originals);
});

test("GPU intervals preserve gaps and merge repeated, overlapping passes on the same clock",()=>{
  const ids={main:5,transparent:6},offset=2n**60n;
  const ticks=ms=>BigUint64Array.from(ms.map(v=>offset+BigInt(v)*1000000n));
  assert.deepEqual(gpuIntervals({nextQueryIndex:10,timedPassIds:[6,5,5,0,26]},ticks([21,34,10,25,12,17,1,6,34,35]),ids),
    {spanMs:34,unionMs:30,overlapMs:4});
  assert.deepEqual(gpuIntervals({nextQueryIndex:4,timedPassIds:[5,6]},ticks([10,15,15,22]),ids),
    {spanMs:12,unionMs:12,overlapMs:0});
  assert.equal(gpuIntervals({nextQueryIndex:2,timedPassIds:[5]},ticks([1,2]),ids).overlapMs,undefined);
  assert.equal(gpuIntervals({nextQueryIndex:4,timedPassIds:[5,6]},ticks([1,2]),ids),undefined);
});

function sceneWithTiming(read){
  const queue={onSubmittedWorkDone:async()=>{}};
  return {update(){},prepareDraw(){},getEngine:()=>({getGpuTimings:read,getDevice:()=>({queue})})};
}

test("the profile excludes warmup and background gaps and restores scene methods",()=>{
  let count=0;
  const scene=sceneWithTiming(()=>({mainMs:3,shadowMs:4,canonical:{framesSampled:++count,availability:"available"}}));
  const original=scene.update, profile=new FrameProfile(scene);
  const render=profile.instrument(()=>{},new AbortController().signal);
  profile.frame(10);profile.frame(2900);profile.reset();
  for(let t=60000;t<=78000;t+=100){
    scene.update(.1);scene.prepareDraw();render(.1,0);profile.frame(t);
  }
  assert.match(profile.result,/10\.0 FPS · 150 kadrova/);
  assert.match(profile.result,/GPU glavni 3\.0 \/ 3\.0 · senke 4\.0 \/ 4\.0/);
  assert.match(profile.result,/refleksioni prolaz n\/d/);
  assert.equal(scene.update,original);
});
test("an unsupported or stale GPU timestamp is reported without inventing a duration",()=>{
  for(const availability of ["unsupported","available"]){
    const profile=new FrameProfile(sceneWithTiming(()=>({mainMs:4,canonical:{framesSampled:7,availability}})));
    for(let t=10;t<=18010;t+=250)profile.frame(t);
    assert.match(profile.result,/GPU glavni n\/d/);
    assert.ok(profile.result.includes("GPU uzorci glavnog prolaza 0 · "+availability));
  }
});

test("desktop capture takes thirty measured seconds after the last reset",()=>{
  const profile=new FrameProfile(sceneWithTiming(()=>undefined),30000);
  for(let t=0;t<=20000;t+=100)profile.frame(t);
  assert.equal(profile.result,"");
  profile.reset();
  for(let t=20100;t<52600;t+=100)profile.frame(t);
  assert.equal(profile.result,"");
  profile.frame(52600);
  assert.match(profile.result,/10\.0 FPS · 300 kadrova/);
});
