import assert from "node:assert/strict";
import test from "node:test";
import {openingDistricts} from "../src/openingDistricts.ts";

const district={cx:0,cz:0,base:0,ground:new Uint8Array(12),heights:new Int16Array(4),
  xyz:new Uint16Array([0,0,0,0,0,128,128,0,0]),indices:new Uint16Array([0,1,2]),kinds:new Uint8Array(3)};

for(const cancel of [false,true])test(cancel?"canceling an in-flight district releases every staged mesh":"a district exposes road and terrain together after the road material is ready",async()=>{
  const meshes=[];
  const scene={add:{instancedMesh(){
    const mesh={count:0,dead:false,name(){return this;},castShadows(){return this;},skipCooperativeYield(){return this;},
      async build(){meshes.push(this);return this;},setInstanceMatrix(){},setInstanceColor(){},
      setInstanceCount(count){this.count=count;},destroy(){assert.equal(this.dead,false);this.dead=true;}};
    return mesh;
  }}};
  const roadStarted=Promise.withResolvers(),release=Promise.withResolvers(),controller=new AbortController();
  const stream=openingDistricts(scene,new URL("https://example.invalid/"),controller.signal,
    {span:256,keys:["0_0"],props:[],palette:[[120,120,120]]},async(_,finish)=>{
      if(finish==="asphalt"){roadStarted.resolve();await release.promise;}
    });
  const loading=stream.arrive([district],{},()=>true);
  await roadStarted.promise;
  assert.equal(meshes.length,2);
  assert.ok(meshes.every(mesh=>mesh.count===0));
  if(cancel){controller.abort();stream.dispose();}
  release.resolve();await loading;
  if(!cancel)assert.ok(meshes.every(mesh=>mesh.count===1));
  stream.dispose();
  assert.ok(meshes.every(mesh=>mesh.dead));
});
