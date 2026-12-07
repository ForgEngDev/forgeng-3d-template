import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {capePedestrians} from "../src/capePedestrians.ts";
import {decodeHumanAsset,getHumanAppearance,HUMAN_OUTFITS,HUMAN_BODY_PARTS,HUMAN_GROOMING} from "../vendor/humans/humans.esm.mjs";

test("pedestrians visit the quay shops and cross only at its surveyed zebra",()=>{
  const street={id:"cape-core-north-avenue-extension-outer-5",points:[[0,0,0],[110,0,0]],
    width:7.2,sidewalkWidth:3,surveyedSidewalk:true};
  const zebra={roadId:street.id,junction:"quay",landings:[[6,.15,-4],[6,.15,4]]};
  const crowd=capePedestrians([street,{...street,id:"cape-core-crown-cross-2-3"}],[zebra],"quay");
  assert.equal(crowd.walkers.length,200);
  const fronts=new Set();
  for(let tick=0;tick<500;tick++){
    crowd.tick(tick/10,()=>"walk");
    for(const {position:[x,,z]} of crowd.walkers){
      if(x>30)fronts.add(Math.sign(z));
      if(Math.abs(z)<street.width/2)assert.ok(Math.abs(x-6)<1);
    }
  }
  assert.equal(fronts.size,2);
});

test("the crowd cycles through marked zebras only and stays on the sidewalks between them",()=>{
  const road={id:"cape-core-crown-cross-2-3",points:[[0,2,0],[100,2,0]],width:18.6,
    sidewalkWidth:3.6,surveyedSidewalk:true};
  const crossing=x=>({roadId:road.id,junction:"junction-"+x,landings:[[x,2.055,-9.7],[x,2.055,9.7]]});
  const zebras=[crossing(12),crossing(88)];
  // Give each direction an independent continuous sidewalk on a full-size city fixture.
  const roads=[road],crossings=[...zebras];
  for(let i=1;i<36;i++){
    const z=i*65,id="cape-core-fixture-"+i;
    roads.push({...road,id,points:[[0,2,z],[100,2,z]]});
    for(const x of [12,88])crossings.push({roadId:id,junction:id+"-"+x,landings:[[x,2.055,z-9.7],[x,2.055,z+9.7]]});
  }
  const traffic=capePedestrians(roads,crossings,"test crowd");
  const replay=capePedestrians([...roads].reverse(),[...crossings].reverse(),"test crowd");
  assert.equal(traffic.walkers.length,200);
  assert.deepEqual(traffic.walkers.map(w=>w.position),replay.walkers.map(w=>w.position));
  assert.equal(new Set(traffic.walkers.map(w=>w.crossing.roadId)).size,36);
  assert.ok(traffic.walkers.some(w=>Math.sin(w.heading)>.9));
  assert.ok(traffic.walkers.some(w=>Math.sin(w.heading)<-.9));
  const crossed=new Set(),waiting=new Set(),last=new Map();
  const green=(_zebra,seconds)=>seconds>=80&&seconds%35<10?"walk":"stop";
  for(let frame=0;frame<=3200;frame++){
    const now=frame/10;
    traffic.tick(now,green);
    for(const pedestrian of traffic.walkers){
      const {crossing,stage,position:[x,,z]}=pedestrian;
      const previous=last.get(pedestrian);
      if(stage==="crossing"){
        assert.ok(traffic.occupied(crossing.junction));
        if(previous!=="crossing")assert.equal(green(crossing,now),"walk");
        assert.ok(Math.abs(x-crossing.landings[0][0])<.6);
      }else {
        const centre=(crossing.landings[0][2]+crossing.landings[1][2])/2;
        assert.ok(Math.abs(z-centre)>9.7);
        if(stage==="waiting"){
          assert.ok(traffic.waiting(crossing.junction));
          waiting.add(pedestrian);
        }
        if(previous==="crossing")crossed.add(pedestrian);
      }
      last.set(pedestrian,stage);
    }
  }
  assert.equal(traffic.walkers.length,200);
  assert.ok(waiting.size>0);
  assert.equal(crossed.size,200);
});

test("the delivery shares one body and planted trousers across the idle cycle",()=>{
  const file=readFileSync(new URL("../vendor/humans/male-shared-motion.bin",import.meta.url));
  const bytes=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
  const human=decodeHumanAsset(bytes);
  assert.equal(human.walk.length,24);
  assert.equal(human.idle.length,12);
  assert.equal(human.idle[0],human.curb);
  assert.ok(human.idleSeconds>3&&human.idleSeconds<4);
  assert.deepEqual(Object.keys(human.grooming),HUMAN_GROOMING);
  for(const frame of [...human.walk,...human.idle]){
    assert.deepEqual(Object.keys(frame.parts),HUMAN_BODY_PARTS);
    assert.equal(frame.head[15],1);
    for(const part of Object.values(frame.parts)){
      assert.equal(part.positions.length,part.normals.length);
      assert.equal(part.colors.length,part.positions.length/3*4);
    }
    for(const outfit of [["skin","details","arms","tshirt","straight"],["skin","details","polo","slim"]]){
      assert.ok(outfit.reduce((sum,key)=>sum+frame.parts[key].indices.length/3,0)<=4250);
    }
  }
  assert.ok(human.bytes<1024**2);
  assert.notDeepEqual(human.walk[0].parts.straight.positions,human.walk[12].parts.straight.positions);
  assert.notDeepEqual(human.walk[0].head,human.walk[12].head);
  assert.notDeepEqual(human.idle[0].head,human.idle[3].head);
  assert.notDeepEqual(human.idle[0].parts.tshirt.positions,human.idle[3].parts.tshirt.positions);
  for(const pose of human.idle){
    assert.equal(pose.parts.straight,human.curb.parts.straight);
    assert.equal(pose.parts.slim,human.curb.parts.slim);
    const shoes=human.curb.parts.details.positions;
    for(let i=0;i<shoes.length;i+=3){
      if(shoes[i+1]<.14)assert.deepEqual(pose.parts.details.positions.subarray(i,i+3),shoes.subarray(i,i+3));
    }
  }
  assert.throws(()=>decodeHumanAsset(bytes.slice(0,-1)),/mesh size/);
  assert.deepEqual(getHumanAppearance(1024),getHumanAppearance(1024));
  const appearances=Array.from({length:100},(_,seed)=>getHumanAppearance(seed));
  assert.deepEqual(new Set(appearances.map(look=>look.outfit)),new Set(HUMAN_OUTFITS));
  assert.deepEqual(new Set(appearances.map(look=>look.haircut)),new Set(["bald","crop","swept"]));
  assert.ok(appearances.some(look=>look.beard)&&appearances.some(look=>!look.beard&&look.moustache));
  assert.ok(new Set(appearances.map(look=>JSON.stringify(look.skin))).size>=6);
  assert.ok(Math.max(...appearances.map(look=>look.height))-Math.min(...appearances.map(look=>look.height))>.22);
  assert.ok(new Set(appearances.map(look=>JSON.stringify(look.shirt))).size>=10);
});

test("the Studio detail preserves garment UVs and plays the crowd animation in sync",()=>{
  const load=(name)=>{
    const file=readFileSync(new URL("../vendor/humans/"+name,import.meta.url));
    return decodeHumanAsset(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
  };
  const crowd=load("male-shared-motion.bin");
  const studio=load("male-studio-motion.bin");
  assert.equal(studio.walk.length,crowd.walk.length);
  assert.equal(studio.idle.length,crowd.idle.length);
  assert.equal(studio.stride,crowd.stride);
  assert.equal(studio.idleSeconds,crowd.idleSeconds);
  assert.ok(studio.walk[0].parts.skin.indices.length>2*crowd.walk[0].parts.skin.indices.length);
  assert.ok(studio.walk[0].parts.details.indices.length>3*crowd.walk[0].parts.details.indices.length);
  for(const name of ["tshirt","polo","straight","slim"]){
    const first=studio.walk[0].parts[name];
    assert.equal(first.uvs.length,first.positions.length/3*2);
    assert.ok(new Set(first.uvs).size>16);
    assert.equal(studio.idle[0].parts[name].uvs,first.uvs);
    assert.equal(crowd.walk[0].parts[name].uvs,undefined);
  }
});
