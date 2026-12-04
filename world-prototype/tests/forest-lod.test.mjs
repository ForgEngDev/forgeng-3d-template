import test from "node:test";
import assert from "node:assert/strict";
import {ForestLod} from "../src/forestLod.ts";
import {createCameraFrustum} from "../src/cameraFrustum.ts";
import {testCamera} from "./testCamera.mjs";

const tree=(x,z)=>({kind:"hornbeam",scale:10,yaw:.7,origin:[x,0,z]});
function capture(trees,detailed=false){
  const forest=new ForestLod(trees,false,detailed),draws={};
  for(const [tier,level] of Object.entries(forest.levels)){
    const slots=[];draws[tier]=slots;
    level.sinks.push({
      write:(i,m,alpha)=>{slots[i]={x:m[12],z:m[14],height:m[5],alpha};},
      tint:(i,alpha)=>slots[i].alpha=alpha,
      resize:n=>slots.length=n,
    });
  }
  return {draws,look:(x,z,forward=1,height=720,shadow=2.5)=>{
    const camera=testCamera([x,5,z],[x,5,z+forward],{far:detailed?3000:500});
    const {outsideSphere}=createCameraFrustum(camera.viewProjectionMatrix);
    forest.update(camera.position,0,0,forward,height*camera.projectionMatrix[5]/2,outsideSphere,shadow);
  }};
}
test("tree tiers share a full-height transform and complementary pixel masks in both directions",()=>{
  const {draws,look}=capture([tree(0,0)]);
  for(const d of [25,38,60,144,280,144,60,38,25]){
    look(0,-d);
    const active=Object.values(draws).flat();
    assert.ok(active.every(p=>p.height===10 && p.z===0));
    if(d===38 || d===144){
      assert.equal(active.length,2);
      assert.ok(Math.abs(active[0].alpha-active[1].alpha-2)<1e-5);
    }else assert.equal(active.length,1);
  }
  look(0,-60,1,1440);
  assert.equal(draws.near.length,1);
});
test("a detailed crown has a continuous proxy across the distance and keeps its hero up close",()=>{
  const {draws,look}=capture([tree(0,0)],true);
  for(let distance=12;distance<570;distance+=.75){
    look(0,-distance);
    const instances=Object.values(draws).flat();
    assert.ok(instances.length>=1 && instances.length<=2,`distance ${distance}`);
    if(instances.length===1)assert.equal(instances[0].alpha,1);
    else assert.equal(instances[0].alpha-instances[1].alpha,2);
  }
  look(0,-12);
  assert.equal(draws.near.length,1);
  look(0,-33);
  assert.equal(draws.near.length,0);
  assert.equal(draws.middle.length,1);
});
test("turning in place evicts hidden cells and preserves trees near the shadow receiver",()=>{
  const {draws,look}=capture([tree(0,100),tree(0,-130),tree(0,-12)]);
  look(0,0);
  const visible=()=>new Set(Object.values(draws).flat().map(p=>p.z));
  assert.deepEqual(visible(),new Set([100,-12]));
  look(0,0,-1);
  assert.deepEqual(visible(),new Set([-130,-12]));
  look(0,-800);
  assert.equal(visible().size,0);
});
import {StandardShaderManager} from "../../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js";
test("colour and masked-shadow modules expand all WGSL placeholders and share the complementary discard",()=>{
  const device={createShaderModule:({code})=>code};
  const main=StandardShaderManager.getShaderInstanced(device);
  const shadow=StandardShaderManager.getShadowShaderInstancedMasked(device);
  for(const code of [main,shadow]){
    assert.ok(!code.includes("$$"));
    assert.ok(code.includes("(threshold < progress) != incoming"));
  }
  assert.ok(main.includes("if (inst.color.a < 0.0)"));
  assert.ok(shadow.includes("if (in.instanceTintAlpha < 0.0)"));
});
