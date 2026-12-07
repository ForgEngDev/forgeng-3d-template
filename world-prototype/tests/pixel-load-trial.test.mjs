import test from "node:test";
import assert from "node:assert/strict";
import {PixelLoadTrial} from "../src/pixelLoadTrial.ts";

test("repeat all three arms at the intended size, exclude resize stalls and restore quality",()=>{
  const street={mode:"off",savedTriangles:0,drawDelta:0},trial=new PixelLoadTrial(street);
  const camera={position:[1,2,3],target:[0,0,0]},canvas={width:0,height:0};
  trial.setViewport(400,800);
  let now=1,previousScale=.8;
  while(!trial.result&&now<65000){
    const scale=trial.scale;
    canvas.width=scale*400;canvas.height=scale*800;
    const dt=scale!==previousScale?1100:scale===.6?80:street.mode==="off"?150:145;
    now+=dt;trial.frame(now,camera,canvas);previousScale=scale;
    assert.equal(trial.geometryHeight,640);
  }
  assert.match(trial.result,/A 320×640 .*med 150 · p95 150 ms · p95 po krugu 150\/150/);
  assert.match(trial.result,/B 320×640 .*med 145 · p95 145 ms · p95 po krugu 145\/145/);
  assert.match(trial.result,/C 240×480 .*med 80 · p95 80 ms · p95 po krugu 80\/80/);
  assert.equal(trial.scale,.8);
  assert.equal(street.mode,"all");
});

test("moving the camera or interrupting the test restarts the comparison",()=>{
  const street={mode:"off",savedTriangles:0,drawDelta:0},trial=new PixelLoadTrial(street);
  const camera={position:[0,0,0],target:[0,0,1]},canvas={width:300,height:600};
  for(let now=10;now<=9010;now+=100)trial.frame(now,camera,canvas);
  assert.equal(street.mode,"all");
  camera.position[0]=1;trial.frame(9110,camera,canvas);
  assert.equal(street.mode,"off");assert.match(trial.label,/1\/6/);
  trial.reset();assert.equal(trial.result,"");assert.equal(trial.scale,.8);
});
