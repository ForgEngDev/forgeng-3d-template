import assert from "node:assert/strict";
import test from "node:test";
import {cascadeInstanceRanges} from "../src/cascadeInstances.ts";
import {clipCascadeCasters} from "../src/shadowCascadeVisibility.ts";

const identity=Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1);
const passes=[0,1].map(layer=>({layerIndex:layer,matrixIndex:layer,shadowKind:0}));
function fixture(){
  const matrices=new Float32Array(4*16);
  for(const [i,x] of [100,0,100,0].entries()){matrices.set(identity,i*16);matrices[i*16+12]=x;}
  let version=0;
  const mesh={getIndexCount:()=>24000,getInstanceCount:()=>4,getInstanceDataVersion:()=>version,
    getInstanceMatrices:()=>matrices,getWorldBounds:()=>[50,0,0,60],
    getLocalAabbForRayTracing:()=>({min:[-.1,-.1,-.1],max:[.1,.1,.1]}),usesExternalBuffer:()=>false};
  mesh.obalaCascadeRanges=cascadeInstanceRanges(mesh);
  const full=[{mesh,indexed:true,instanceOffset:39,instanceCount:4}];
  const lights=new Float32Array(32);lights.set(identity);lights.set(identity,16);lights[28]=-100;
  return {mesh,full,lights,move(){matrices[12]=0;version++;}};
}
test("each light volume keeps the original resident offsets and sees moving casters",()=>{
  const {full,lights,move}=fixture();
  const slots=layer=>clipCascadeCasters(full,layer,passes,lights).map(b=>[b.instanceOffset,b.instanceCount]);
  assert.deepEqual(slots(0),[[40,1],[42,1]]);
  assert.deepEqual(slots(1),[[39,1],[41,1]]);
  move();
  assert.deepEqual(slots(0),[[39,2],[42,1]]);
  lights[12]=-100;
  assert.deepEqual(slots(0),[[41,1]]);
  assert.equal(full[0].instanceCount,4);
  assert.equal(clipCascadeCasters(full,0,passes,lights).unclipped,full);
});
test("masked, externally positioned and nonresident groups retain their original draw",()=>{
  const {mesh,full,lights}=fixture();
  mesh.getAlphaCutoff=()=>.5;
  assert.equal(clipCascadeCasters(full,0,passes,lights),full);
  mesh.getAlphaCutoff=()=>0;mesh.usesExternalBuffer=()=>true;
  assert.equal(clipCascadeCasters(full,0,passes,lights),full);
  mesh.usesExternalBuffer=()=>false;full[0].indexed=false;
  assert.equal(clipCascadeCasters(full,0,passes,lights),full);
});
