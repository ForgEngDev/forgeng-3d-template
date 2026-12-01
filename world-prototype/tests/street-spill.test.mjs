import test from "node:test";
import assert from "node:assert/strict";
import {lampAtlas,streetFixtures,streetLamps,streetSpill} from "../src/streetLighting.ts";

test("the peninsula collectors share an atlas and leave the entrance walk clear",()=>{
  const road={id:"bay-south-shore-1-2_2-2",from:"peninsula-node-1-2",to:"peninsula-node-2-2",
    width:13.2,points:[[0,3,0],[100,3,0]]};
  const world={parcels:[],roads:[],parcelEdges:[],region:{sites:[],roads:[road],walks:[[[37.5,3,4],[37.5,3,13]]]}};
  const lamps=streetLamps(world,{surface:()=>3});
  assert.deepEqual(lamps.filter(l=>l.base[2]>0).map(l=>l.base[0]),[12.5,62.5,87.5]);
  assert.deepEqual(lamps.filter(l=>l.base[2]<0).map(l=>l.base[0]),[12.5,37.5,62.5,87.5]);
  assert.ok(lamps.every(l=>l.district==="peninsula"));
});

test("the cliff road uses the lenses already mounted on its surveyed poles",()=>{
  const road={id:"vip-bay-road",from:"town-a",to:"lookout",width:7.2,points:[[0,3,0],[100,8,0]]};
  const lens={id:"vip-road-13-lamp-lens",kind:"frame",variant:0,center:[16,8.55,4],size:[.23,.04,.55]};
  const world={roads:[],parcels:[],parcelEdges:[],region:{roads:[road],walks:[],vipCoast:{roadId:road.id},
    sites:[{frontStreet:road.id}],furniture:[lens]}};
  const lights=streetLamps(world,{surface:()=>3});
  assert.equal(lights.length,1);assert.deepEqual(lights[0].head,lens.center);
  assert.deepEqual(streetFixtures(lights),{bodies:[],lenses:[lens]});
});

test("a long city keeps a nine-metre light pool and fits the device's texture limit",()=>{
  const lamps=[[12,5,12],[2847,5,4398]].map(head=>({head}));
  for(const limit of [1024,8192]){
    const atlas=lampAtlas(lamps,limit);
    assert.ok(atlas.width<=limit&&atlas.height<=limit&&atlas.width*atlas.height<=2048**2);
  }
  const small=lampAtlas(lamps.slice(0,1),8192);
  assert.equal(small.sx,2);assert.equal(small.sz,2);
  const a=lampAtlas(lamps,8192);
  let data;
  const device={limits:{maxTextureDimension2D:8192},createTexture:()=>({}),queue:{writeTexture:(_,bytes)=>{data=bytes;}}};
  const surface={minX:2842,maxX:2852,minZ:4394,maxZ:4402,
    positions:[2842,0,4394,2852,0,4394,2847,0,4402],indices:[0,1,2]};
  globalThis.GPUTextureUsage={TEXTURE_BINDING:4,COPY_DST:2};
  try{
    const {mesh}=streetSpill({getEngine:()=>({getDevice:()=>device})},lamps,{roads:[surface],sidewalks:[],park:[]});
    assert.equal(mesh.indices.length,3);
    assert.ok(mesh.uvs.every(uv=>uv>.98&&uv<=1));
    const alpha=(x,z)=>data[4*(Math.floor((z-a.top)*a.sz)*a.width+Math.floor((x-a.left)*a.sx))+3];
    for(const {head:[x,,z]} of lamps){
      assert.ok(alpha(x,z)>225);assert.ok(alpha(x+4,z)>25);
      assert.equal(alpha(x+10,z),0);assert.equal(alpha(x,z-10),0);
    }
  }finally{delete globalThis.GPUTextureUsage;}
});
