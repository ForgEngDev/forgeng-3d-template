import test from "node:test";
import assert from "node:assert/strict";
import {playerCrossingDetector} from "../src/crossingPlayer.ts";
import {crossingWalkerMesh,drawCrossingWalker} from "../src/crossingWalkerModel.ts";

test("the player calls once facing a zebra and stays protected until the far curb",()=>{
  const crossing={junction:"square",landings:[[0,12,0],[10,13,0]]};
  const player=playerCrossingDetector([crossing]);
  const look=(x,z,y,dx,dz,green=false)=>player.update([x,y,z],[x+dx,y,z+dz],()=>green);
  look(-1,0,13.6,0,1);
  assert.equal(player.waiting("square"),false,"walking past the curb");
  look(-1,0,13.6,1,0);
  assert.equal(player.waiting("square"),true,"looking across");
  look(-1,0,13.6,1,0,true);
  look(-1,0,13.6,1,0);
  assert.equal(player.waiting("square"),false,"standing still after service");
  look(5,0,14.1,1,0);
  assert.equal(player.occupied("square"),true);
  look(10,0,14.6,-1,0);
  assert.equal(player.occupied("square"),false);
  assert.equal(player.waiting("square"),false,"arrived at the far curb");
  look(10,5,14.6,-1,0);
  look(10,0,14.6,-1,0);
  assert.equal(player.waiting("square"),true,"a fresh return visit");
  look(5,0,23,1,0);
  assert.equal(player.occupied("square"),false,"a camera above the crossing");
  player.update(undefined,undefined,()=>false);
  assert.equal(player.waiting("square"),false);
});

test("one shoe stays in contact with the zebra throughout a stride",()=>{
  const {positions}=crossingWalkerMesh("leg"),floor=17;
  for(let gait=0;gait<Math.PI*2;gait+=.12){
    let lowest=Infinity;
    drawCrossingWalker({position:[3,floor,9],variant:5,heading:.7,gait,stage:"crossing"},floor,(part,m)=>{
      if(part!=="leg")return;
      for(let i=0;i<positions.length;i+=3){
        lowest=Math.min(lowest,m[1]*positions[i]+m[5]*positions[i+1]+m[9]*positions[i+2]+m[13]);
      }
    });
    assert.ok(Math.abs(lowest-floor)<.00001);
  }
});
