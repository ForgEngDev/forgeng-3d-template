import test from "node:test";
import assert from "node:assert/strict";
import {StreetVisibility,visibleRanges} from "../src/streetVisibility.ts";
import {FramePacing} from "../src/framePacing.ts";

test("trim only outside slots, retain original offsets and cap draw fragmentation",()=>{
 for(let bits=0;bits<256;bits++){
  const flags=Uint8Array.from({length:8},(_,i)=>(bits>>i)&1);
  const ranges=visibleRanges(flags,8,6400)??[0,8];
  assert.ok(ranges.length<=4);
  for(let i=0;i<8;i++)if(flags[i])assert.ok(ranges.some((start,k)=>k%2===0&&i>=start&&i<start+ranges[k+1]));
 }
});

test("camera turns and moving slots are visible on the next opaque pass without moving the source",()=>{
 const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 const data=new Float32Array(32);
 data.set(identity);data.set(identity,16);data[12]=1000;
 let version=0;
 const mesh={getIndexCount:()=>12000,getInstanceMatrices:()=>data,getInstanceDataVersion:()=>version,
  usesExternalBuffer:()=>false,getLocalAabbForRayTracing:()=>({min:[-1,-1,-1],max:[1,1,1]})};
 const opt=new StreetVisibility(new URLSearchParams("streetCull=all"));
 opt.attach(mesh,"roads");
 assert.deepEqual(mesh.obalaMainRanges(2,{matrix:identity}),[1,1]);
 const changed=identity.slice();changed[12]=-1000;
 const pass={matrix:changed};
 assert.deepEqual(mesh.obalaMainRanges(2,pass),[0,1]);
 data[28]=1000;version++;
 assert.equal(mesh.obalaMainRanges(2,pass),undefined);
 assert.equal(data[12],1000);assert.equal(data[28],1000);
 const plain={...mesh};delete plain.obalaMainRanges;opt.attach(plain,"vegetation");
 assert.equal(plain.obalaMainRanges,undefined);
});
test("fixed-resolution comparisons hold 80 percent through slow and fast windows",()=>{
 const p=new FramePacing(.8);p.setViewport(390,844,3);
 let last,frame;for(let i=0;i<500;i++){p.applyViewportBeforeDraw((w,h)=>last=[w,h]);frame=p.submitted(i*50)??frame;}
 assert.deepEqual(last,[312,675]);assert.equal(frame.scale,.8);assert.equal(frame.median,50);
});
import {StreetBenchmark} from "../src/streetBenchmark.ts";
import {resolveBenchmark,omitFirstResolve,finalStoreBenchmark,finalColorStore} from "../src/resolveBenchmark.ts";
test("discard only the final multisampled color in the B arm, independently of the first resolve",()=>{
 const bench=new StreetBenchmark(false);
 let discarded=0;
 for(let t=10;t<28000;t+=100){
   const enabled=finalStoreBenchmark.mode==="all";
   assert.equal(finalColorStore(),enabled?"discard":"store");
   assert.equal(omitFirstResolve(),false);
   if(enabled)discarded++;
   bench.frame(t,finalStoreBenchmark);
 }
 assert.ok(discarded>0);
 assert.equal(finalStoreBenchmark.omitted,discarded);
 assert.match(bench.result,/A 10\.0 FPS[\s\S]*B 10\.0 FPS/);
});
test("the MSAA comparison only omits the intermediate resolve in its B arm",()=>{
 const bench=new StreetBenchmark(false);
 assert.equal(omitFirstResolve(),false);
 for(let t=10;t<28000;t+=100){
   const expected=resolveBenchmark.mode==="all";
   assert.equal(omitFirstResolve(),expected);
   bench.frame(t,resolveBenchmark);
 }
 assert.ok(resolveBenchmark.omitted>0);
 assert.match(bench.result,/A 10\.0 FPS[\s\S]*B 10\.0 FPS/);
 assert.doesNotMatch(bench.result,/poziva|△/);
});
test("phone comparison samples both arms twice and restores the optimized mode",()=>{
 const bench=new StreetBenchmark(),state={mode:"all",savedTriangles:1500,drawDelta:0};
 assert.equal(bench.result,"");
 assert.match(bench.label,/1\/4 · još oko 26 s/);
 let t=10;for(;t<28000;){bench.frame(t,state);t+=state.mode==="off"?100:50;}
 assert.match(bench.label,/A 10\.0 FPS/);assert.match(bench.label,/\nB 20\.0 FPS/);
 const result=bench.result;
 assert.equal(result,bench.label);
 assert.equal(state.mode,"all");bench.reset();bench.frame(t+30000,state);
 assert.equal(bench.result,result);
});
