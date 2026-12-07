import test from "node:test";
import assert from "node:assert/strict";
import {FacadeGlassTrial} from "../src/facadeGlassTrial.ts";
import {StreetBenchmark} from "../src/streetBenchmark.ts";

test("the glass trial preserves independent door visibility, shadows and other materials",()=>{
  const trial=new FacadeGlassTrial();
  const pane={renderInMainPass:true,castShadows:true},frame={renderInMainPass:true};
  trial.track(pane,"entry-glazing");
  trial.track(frame,"window-sashes");
  trial.mode="all";
  assert.equal(pane.renderInMainPass,false);
  assert.equal(pane.castShadows,true);
  assert.equal(frame.renderInMainPass,true);
  pane.renderInMainPass=false;
  trial.mode="off";
  assert.equal(pane.renderInMainPass,false);
  pane.renderInMainPass=true;
  assert.equal(pane.renderInMainPass,true);
});

test("moving the camera restarts the glass comparison and the final frame restores the panes",()=>{
  const trial=new FacadeGlassTrial(),bench=new StreetBenchmark(false),matrix=new Float32Array(16);
  for(let t=1;t<=8001;t+=100)trial.frame(bench,t,matrix);
  assert.equal(trial.mode,"all");
  matrix[12]=8;trial.frame(bench,8101,matrix);
  assert.match(bench.label,/1\/4/);
  assert.equal(trial.mode,"off");
  for(let t=8201;t<=36001;t+=100)trial.frame(bench,t,matrix);
  assert.match(bench.result,/A 10\.0 FPS[\s\S]*B 10\.0 FPS/);
  assert.equal(trial.mode,"off");
});
