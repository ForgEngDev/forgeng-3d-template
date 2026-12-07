import test from "node:test";
import assert from "node:assert/strict";
import {FramePacing} from "../src/framePacing.ts";

test("draw pacing keeps the requested rate across different display refresh rates",()=>{
  for(const hz of [60,75,90,120,144])for(const target of [30,60]){
    const clock=new FramePacing();clock.setTarget(target);
    let frames=0;
    for(let i=0;i<hz*10;i++)if(clock.due(i*1000/hz))frames++;
    assert.ok(Math.abs(frames-target*10)<=1,`${target} FPS on ${hz} Hz: ${frames}`);
    assert.equal(clock.due(20_000),true);
    assert.equal(clock.due(20_001),false);
  }
});
test("a prolonged missed budget scales the viewport, an idle pause resets timing",()=>{
  const clock=new FramePacing();let frame;
  for(let i=0;i<=240;i++)frame=clock.submitted(i*50)??frame;
  assert.equal(frame.fps,20);assert.equal(frame.p95,50);assert.equal(frame.scale,.8);
  clock.reset();
  assert.equal(clock.submitted(125_000),undefined);
  for(let i=1;i<=31;i++)frame=clock.submitted(125_000+i*1000/30)??frame;
  assert.ok(Math.abs(frame.fps-30)<.001);
  clock.setTarget(60);assert.equal(clock.scale,1);
});

test("repeated frame stalls lower the scale even when the average meets the target",()=>{
  const clock=new FramePacing();
  let time=0,frame;
  clock.submitted(time);
  for(let i=1;i<=70;i++)frame=clock.submitted(time+=i%10===0?68:29)??frame;
  assert.ok(frame.fps>=29);
  assert.equal(frame.p95,68);
  assert.equal(frame.scale,.9);
});

test("a steady 75 Hz display does not reduce the scale at a 60 FPS target",()=>{
  const clock=new FramePacing();clock.setTarget(60);
  for(let i=0;i<75*8;i++){
    const now=i*1000/75;
    if(clock.due(now))clock.submitted(now);
  }
  assert.equal(clock.scale,1);
});

test("a dense phone display can resolve finer edges within each frame budget and still fall back under load",()=>{
  const clock=new FramePacing();
  clock.setViewport(393,844,3);
  assert.equal(clock.scale,1.25);
  const run=(ms,frames)=>{clock.reset();for(let i=0;i<=frames;i++)clock.submitted(i*ms);};
  run(1000/30,70*30);
  assert.equal(clock.scale,1.5);
  clock.setViewport(844,393,3);assert.equal(clock.scale,1.5);
  run(50,35*20);assert.equal(clock.scale,.8);
  clock.setViewport(393,844,3);assert.equal(clock.scale,.8,"resizing cannot undo the fallback");
  clock.setTarget(60);clock.setViewport(393,844,3);assert.equal(clock.scale,1);
  run(1000/60,90*60);
  assert.ok(clock.scale>1 && 393*844*clock.scale**2<=480_000);
  clock.setViewport(1366,768,2);assert.equal(clock.scale,1,"large canvases keep the CSS pixel budget");
  clock.setViewport(393,844,1);run(1000/60,90*60);assert.equal(clock.scale,1);
});

test("adaptive scale, layout and FPS changes only resize on a draw and coalesce to the latest dimensions",()=>{
  const clock=new FramePacing(),sizes=[];
  const apply=()=>clock.applyViewportBeforeDraw((w,h)=>sizes.push([w,h]));
  clock.setViewport(400,800,2);
  apply();
  assert.deepEqual(sizes,[[500,1000]]);
  for(let i=0;i<=61;i++)clock.submitted(i*50);
  assert.equal(clock.scale,1.15);
  assert.equal(sizes.length,1);
  apply();apply();
  assert.deepEqual(sizes.at(-1),[460,920]);
  assert.equal(sizes.length,2);
  clock.setViewport(400,750,2);clock.setTarget(60);clock.setViewport(400,720,2);
  assert.equal(sizes.length,2);
  apply();apply();
  assert.deepEqual(sizes,[[500,1000],[460,920],[400,720]]);
  clock.setViewport(0,0,1);apply();
  clock.setViewport(400,720,2);apply();
  assert.equal(sizes.length,3);
});
