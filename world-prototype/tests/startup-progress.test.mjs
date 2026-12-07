import assert from "node:assert/strict";
import test from "node:test";
import {gzipSync} from "node:zlib";
import {taskPercent,startupTasks} from "../src/startupProgress.ts";
import {unpackGzipBody} from "../src/packetProgress.ts";
import {startupTransfers} from "../src/startupTransfers.ts";

test("startup percentages use work counts and reserve completion for a finished task",()=>{
  assert.equal(startupTasks.reduce((sum,[,,weight])=>sum+weight,0),100);
  assert.equal(taskPercent({task:"sectors",loaded:144,total:576}),25);
  assert.equal(taskPercent({task:"sectors",loaded:576,total:576}),99);
  assert.equal(taskPercent({task:"sectors",done:true}),100);
  assert.equal(taskPercent({task:"sectors",loaded:0,total:0}),undefined);
});

test("packet loading reports compressed bytes while returning the original data",async()=>{
  const contents="Obala".repeat(200),compressed=gzipSync(contents),events=[];
  const response=new Response(compressed,{headers:{"content-length":String(compressed.length)}});
  const result=await unpackGzipBody(response,(bytes,total)=>events.push([bytes,total]));
  assert.equal(new TextDecoder().decode(result),contents);
  assert.deepEqual(events[0],[0,compressed.length]);
  assert.deepEqual(events.at(-1),[compressed.length,compressed.length]);
});

test("startup transfer measurements distinguish cached responses, revalidation, retries and missing data",()=>{
  const record=(name,encodedBodySize,transferSize,extra={})=>({name,encodedBodySize,transferSize,startTime:20,...extra});
  const files=["download","cache","validated","unknown"];
  const entries=[
    record("download",9000,9300,{startTime:5}),
    record("download",40,340,{responseStatus:503}),
    record("download",5000,5300,{responseStatus:200}),
    record("cache",6000,0),
    record("validated",8000,300),
    record("unknown",0,0),
    record("unrelated",4000,4300),
  ];
  assert.deepEqual(startupTransfers(files,10,entries),{
    expectedFiles:4,measuredFiles:3,cachedFiles:2,networkBytes:5040,cachedBytes:14000,encodedBytes:19000,
  });
});
