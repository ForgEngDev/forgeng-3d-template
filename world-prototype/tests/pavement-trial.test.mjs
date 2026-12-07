import test from "node:test";
import assert from "node:assert/strict";
import {pavementCells,PavementTrial} from "../src/pavementTrial.ts";

const surface={
  positions:new Float32Array([0,0,0,0,1,0,1,0,0,100,0,0,100,1,0,101,0,0]),
  indices:new Uint32Array([0,1,2,3,4,5,2,1,0,0,4,5])
};

test("preserve input order, keep crossing triangles and update a returning camera",()=>{
  const select=pavementCells(surface);
  const left=(x,y,z,r)=>x-r>2,right=(x,y,z,r)=>x+r<98;
  const a=select(left);
  assert.deepEqual([...a.selected.subarray(0,a.length)],[0,1,2,2,1,0,0,4,5]);
  assert.equal(select(left).changed,false);
  const b=select(right);
  assert.deepEqual([...b.selected.subarray(0,b.length)],[3,4,5,0,4,5]);
  assert.equal(select(()=>true).length,0);
  assert.equal(select(()=>false).length,12);
  assert.equal(select(left).length,9);
});

test("the candidate reuses GPU indices when the visible cells stay the same",()=>{
  const trial=new PavementTrial(),mesh={},untouched={},writes=[],buffer={destroy(){this.done=true;}};
  const device={createBuffer:()=>buffer,queue:{writeBuffer:(...args)=>writes.push(args)}};
  const original=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={INDEX:16,COPY_DST:8};
  try{
    trial.attach(untouched,"sidewalks",surface,device);
    assert.equal(untouched.obalaPavementDraw,undefined);
    trial.attach(mesh,"curbs",surface,device);
    const matrix=Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
    const draw=()=>({instanceCount:1,indexCount:12,indexBuffer:"original"});
    const a=draw();mesh.obalaPavementDraw(a,{matrix});assert.equal(a.indexBuffer,"original");
    trial.mode="all";
    trial.setEye([0,1,0],{surface:()=>0});
    for(let i=0;i<2;i++){const b=draw();assert.equal(mesh.obalaPavementDraw(b,{matrix}),true);assert.equal(b.indexCount,9);assert.equal(b.indexBuffer,buffer);}
    assert.equal(writes.length,1);
    trial.setEye([0,100,0],{surface:()=>0});
    const aerial=draw();mesh.obalaPavementDraw(aerial,{matrix});assert.equal(aerial.indexCount,12);
    mesh.obalaReleasePavement();assert.equal(buffer.done,true);
  }finally{if(original===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=original;}
});
