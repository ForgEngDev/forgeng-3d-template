import assert from "node:assert/strict";
import test from "node:test";
import { erodeMountain } from "../src/mountain.ts";

test("runoff from two slopes incises their common valley and leaves the outlet fixed",()=>{
  const side=41, step=8, middle=20;
  const ground=new Float32Array(side*side), uplift=new Float32Array(ground.length);
  for(let z=0;z<side;z++)for(let x=0;x<side;x++){
    const i=z*side+x;
    ground[i]=100+1.4*(side-z)+2.3*Math.abs(middle-x);
    if(x>0 && x<side-1 && z>0 && z<side-1)uplift[i]=64;
  }
  const result=ground.slice();
  erodeMountain(result,uplift,side,step,1);
  for(const z of [8,18]){
    const loss=x=>ground[z*side+x]-result[z*side+x];
    assert.ok(loss(middle)>1.5*Math.max(loss(7),loss(33)));
  }
  for(let z=1;z<side-1;z++)
    assert.ok(result[z*side+middle]>=result[(z+1)*side+middle]);
  assert.deepEqual(result.slice(-side),ground.slice(-side));
});
