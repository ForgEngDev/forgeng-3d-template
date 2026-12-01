import assert from "node:assert/strict";
import test from "node:test";
import {railWalkingGround} from "../src/railWalkingGround.ts";

test("a walker uses the rendered bank and ballast and keeps distinct levels at bridges and bores",()=>{
  const tile=(x,x1,z,z1,y,y1)=>({
    positions:Float32Array.from([x,y,z,x,y1,z1,x1,y1,z1,x1,y,z]),
    indices:Uint32Array.from([0,1,2,0,2,3]),minX:x,maxX:x1,minZ:z,maxZ:z1
  });
  const points=[0,50,100,150,200].map(x=>[x,12,0]);
  const rail={lines:[{points,structures:["formation","cut","viaduct","tunnel"]}]};
  const floor=railWalkingGround(rail,{railEarth:[tile(0,50,5,15,11.4,6.4)],
    railTrackbed:[tile(0,200,-4.3,4.3,11.84,11.84)],railBallast:[]});
  assert.ok(Math.abs(floor(25,10,9)-8.9)<1e-5);
  assert.ok(Math.abs(floor(64,1,14)-11.84)<1e-5);
  for(const x of [125,175])assert.ok(Math.abs(floor(x,2,12)-11.84)<1e-5);
  assert.equal(floor(125,2,4),undefined);
  assert.equal(floor(175,2,23),undefined);
  assert.equal(floor(27,50,10),undefined);
});
