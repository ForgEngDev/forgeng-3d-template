import assert from "node:assert/strict";
import test from "node:test";
import {ShadowMapTrial} from "../src/shadowMapTrial.ts";

test("only reuse during frozen B frames, clear counters on reset and resume animation on completion",()=>{
  const trial=new ShadowMapTrial();
  let rendered=100,reused=10,previousKey=null;
  trial.frame(10);
  trial.record({rendered,reused});
  trial.frame(6600);
  assert.ok(trial.active);
  trial.reset();
  assert.equal(trial.key,null);
  assert.equal(trial.active,false);
  for(let t=7000;t<35000&&!trial.result;t+=100){
    const key=trial.key;
    if(key&&previousKey===key)reused++;else rendered++;
    previousKey=key;
    trial.record({rendered,reused});
    trial.frame(t);
  }
  assert.match(trial.result,/A 10\.0 FPS[\s\S]*B 10\.0 FPS/);
  assert.match(trial.result,/· A [1-9]\d*\/0 · B 1\/[1-9]\d*/);
  assert.equal(trial.key,null);
  assert.equal(trial.active,false);
});
