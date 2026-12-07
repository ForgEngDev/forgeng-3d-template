import assert from "node:assert/strict";
import test from "node:test";
import {retryAsset} from "../src/assetRetry.ts";

test("an interrupted asset read retries without reloading successful reads",async()=>{
  let attempts=0;
  const waits=[];
  const result=await retryAsset(async()=>{
    if(++attempts===1)throw new TypeError("Failed to fetch");
    return "texture";
  },async ms=>waits.push(ms));
  assert.equal(result,"texture");
  assert.equal(attempts,2);
  assert.deepEqual(waits,[350]);
});

test("permanent HTTP failures and cancellation fail immediately",async()=>{
  for(const error of [Error('TextureLoader: failed to load "roof.webp" (404)'),new DOMException("Canceled","AbortError")]){
    await assert.rejects(retryAsset(async()=>{throw error;},async()=>assert.fail("Unexpected retry")),e=>e===error);
  }
});

test("temporary HTTP failures stop after three attempts",async()=>{
  let attempts=0;
  await assert.rejects(retryAsset(async()=>{
    attempts++;
    throw Error('TextureLoader: failed to load "roof.webp" (503)');
  },async()=>{}),/503/);
  assert.equal(attempts,3);
});
