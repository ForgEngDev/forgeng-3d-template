import assert from "node:assert/strict";
import test from "node:test";
import {motorwayFenceMaterial} from "../src/motorwayFenceMaterial.ts";
import {protectionMeshes} from "../src/motorwayProtection.ts";
import {pavementDetailWidth,subpixelPavement} from "../src/surfacePatches.ts";
import {capeParkFence} from "../src/capeCentralPark.ts";
import {fenceDistance} from "../src/fences.ts";
import {protectionSolids} from "../src/motorwayProtection.ts";

test("the park's wire fence stays inside the park and leaves both pedestrian entrances open",()=>{
  const boundary=[[0,100],[0,0],[100,0],[100,100]];
  const walks=[{width:4.2,points:[[-1,0,46],[40,0,53]]},{width:3.6,points:[[57,0,102],[50,0,70]]}];
  const terrain={surface:(x,z)=>x*.06+z*.02};
  const runs=capeParkFence({boundary,walks},terrain);
  assert.equal(runs.length,6);
  const rails=runs.flatMap(({posts})=>posts.slice(1).map((b,i)=>[posts[i].p,b.p]));
  for(const [a,b] of rails){
    for(const [x,y,z] of [a,b]){
      assert.ok(x>0&&x<100&&z>0&&z<100);
      assert.equal(y,terrain.surface(x,z));
    }
    for(const {width,points:[[x,,z],[ex,,ez]]} of walks){
      for(const [px,,pz] of [a,b])assert.ok(fenceDistance(px,pz,[x,z],[ex,ez])>width/2);
    }
  }
  const solids=protectionSolids(runs);
  assert.equal(solids.length,rails.length);
  assert.ok(solids.every(solid=>solid.id.startsWith("Cape Central Park/fence/")));
  assert.equal(protectionMeshes(runs).fence.indices.length,rails.length*6);
});

test("a two-lane road crossing leaves the entire carriageway clear of the park fence",()=>{
  const park={boundary:[[0,100],[0,0],[100,0],[100,100]],walks:[]};
  const road={points:[[34,0,-6],[42,0,18],[50,0,106]],width:8.1};
  const runs=capeParkFence(park,{surface:()=>0},[road]);
  assert.equal(runs.length,6);
  const [a,b]=[road.points[0],road.points[1]].map(([x,,z])=>[x,z]);
  for(const run of runs){
    for(let i=1;i<run.posts.length;i++){
      const [x,,z]=run.posts[i-1].p,[xx,,zz]=run.posts[i].p;
      if(z>19||zz>19)continue;
      for(const f of [0,.25,.5,.75,1])assert.ok(fenceDistance(x+(xx-x)*f,z+(zz-z)*f,a,b)>road.width/2);
    }
  }
});

test("the fence has an opaque upright at each bay end, visible when looking along its mesh",()=>{
  const run=stations=>({kind:"fence",posts:stations.map(s=>({p:[s,0,4],station:s,nx:0,nz:1}))});
  const {fence,steel}=protectionMeshes([run([0,4.7,9]),run([15,18.25,24]),run([24,27])]);
  assert.equal(fence.indices.length,5*6,"only one double-sided wire surface per span");
  const columns=new Map();
  for(let i=0;i<steel.positions.length;i+=3){
    const [x,y,z]=steel.positions.slice(i,i+3),station=Math.round(x);
    const points=columns.get(station)??[];points.push([x,y,z]);columns.set(station,points);
  }
  assert.deepEqual([...columns.keys()],[0,3,6,9,15,18,21,24,27]);
  for(const [s,points] of columns){
    assert.equal(points.length,columns.get(0).length,"the shared terminal appears only once");
    for(const [axis,center] of [[0,s],[2,4]]){
      const positions=points.map(p=>p[axis]-center);
      assert.ok(Math.abs(Math.max(...positions)-.039)<1e-8);
      assert.ok(Math.abs(Math.min(...positions)+.039)<1e-8);
    }
    assert.ok(points.some(p=>p[1]>1.85)&&points.some(p=>p[1]<0));
  }
  assert.equal(subpixelPavement(pavementDetailWidth("boundaryFence"),350,540,true),false,
    "a fine wire pattern still occupies nearly three pixels vertically");
});

test("wire coverage stays porous and the fence uses the depth-tested cutout pass",()=>{
  globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
  const levels=[];
  const view={};
  const finish=motorwayFenceMaterial({
    createTexture:()=>({createView:()=>view,destroy(){}}),createSampler:()=>({}),
    queue:{writeTexture({mipLevel},bytes){levels[mipLevel]=bytes;}},
  });
  let baseOpacity=0,cutoff=0,refresh=false;
  finish.apply({
    setColor(r,g,b,a){baseOpacity=a;},
    setAlphaCutoff(value){cutoff=value;},
    refreshMaterialBindings(){refresh=true;},
    getMaterial:()=>({setAlbedoTexture(v){assert.equal(v,view);},setTextureSampler(){},setMetallic(){},setRoughness(){}}),
  });
  assert.equal(baseOpacity,1);
  assert.ok(refresh&&cutoff>0&&cutoff<.5,"The fence uses a cutout that keeps the individual wires");
  let reference;
  for(const bytes of levels){
    const alpha=bytes.filter((_,i)=>i%4===3),mean=alpha.reduce((sum,a)=>sum+a,0)/alpha.length;
    if(reference===undefined){reference=mean;assert.ok(alpha.includes(0)&&alpha.includes(255));}
    assert.ok(Math.abs(mean-reference)<=1,"mip coverage is the area average of the fine wires");
    assert.ok(mean/255>.12&&mean/255<.25,"mesh under minification remains porous and visible");
  }
  assert.ok(levels.at(-1)[3]/255<cutoff,"Subpixel wires cannot turn into an opaque panel in the coarsest mip");
  finish.destroy();
});
