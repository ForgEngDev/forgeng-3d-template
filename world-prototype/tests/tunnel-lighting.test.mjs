import test from "node:test";
import assert from "node:assert/strict";
import {highwayStructures} from "../src/highwayStructures.ts";
import {packSurface} from "../src/surfacePatches.ts";
import {terrainInShadowWindow} from "../src/sunlight.ts";
import {fixtureHeads, lampLength, lampPitch, liningTexel, TunnelIllumination} from "../src/tunnelLighting.ts";
import {motorwayTexturePitch} from "../src/motorwayPaintLayout.ts";

const road={id:"ring-bore",motorway:true,from:"a",to:"b",width:18,
  points:Array.from({length:33},(_,i)=>[10*i,8,0]),tunnels:[[3,26]],bridges:[]};
const meshes=highwayStructures([road],{surface:()=>20});
const heads=fixtureHeads(packSurface(meshes.lights,[]));

test("fixtures remain in phase with the painted asphalt when the bore starts between texture repeats",()=>{
  const leg=(from,to,x,z,dx,dz,n)=>({id:"ring-"+from,from,to,motorway:true,width:21.8,
    points:Array.from({length:n+1},(_,i)=>[x+i*dx,8,z+i*dz])});
  const roads=[leg("ring-km0","east",0,0,10,0,21),leg("east","south",210,0,0,10,26),
    leg("south","west",210,260,-10,0,21),leg("west","ring-km0",0,260,0,-10,26)];
  roads[1].tunnels=[[4,21]];
  const fixtures=fixtureHeads(packSurface(highwayStructures(roads,{surface:()=>20}).lights,[]));
  const pitch=motorwayTexturePitch(940);
  assert.ok(fixtures.length>=18);
  for(const [,y,z] of fixtures){
    const phase=(210+z-lampLength/2)/pitch;
    assert.ok(Math.abs(phase-Math.round(phase))<.00001);
    assert.ok(y>14&&y<15);
  }
});

test("covered concrete retains a distinct material, usable wall UVs and one head per fixture",()=>{
  for(const part of [meshes.coveredDivider,meshes.divider,meshes.lining])assert.ok(part.indices.length>0);
  for(const side of [-1,1]){
    const offsets=meshes.coveredDivider.positions.filter((_,i)=>i%3===2).map(z=>side*z);
    assert.ok(offsets.some(z=>Math.abs(z-9)<1e-6),"emergency walk starts at the asphalt edge");
    assert.ok(offsets.some(z=>Math.abs(z-10.10)<1e-6),"emergency walk reaches the wall over the excavation");
  }
  const {uvs,indices}=meshes.lining;
  for(let i=0;i<indices.length;i+=3){
    const [a,b,c]=indices.slice(i,i+3).map(k=>[uvs[k*2],uvs[k*2+1]]);
    assert.ok(Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))>1e-7);
  }
  const left=heads.filter(p=>p[2]<0).sort((a,b)=>a[0]-b[0]);
  assert.ok(left.length>=10);
  assert.equal(left.length*2,heads.length);
  for(let i=1;i<left.length;i++)assert.ok(Math.abs(left[i][0]-left[i-1][0]-lampPitch)<.001);
  for(const v of [.12,.88]){
    assert.ok(liningTexel(1.35,v).bounce>1.3*liningTexel(11.85,v).bounce);
    assert.ok(liningTexel(1.35,v).skyVisibility<.2);
  }
});

test("real tunnel lights follow the car, go dark above the hillside and release on regeneration",()=>{
  const pool=[],removed=[];
  const scene={add:{spotLight(config){
    const lamp={config,setEnabled(v){this.on=v;},setPosition(...v){this.position=v;},
      setAttenuation(){},setIntensity(v){this.intensity=v;},setShadowParticipation(){}};
    pool.push(lamp);return lamp;
  }},getRenderApi:()=>({unregisterLight:light=>removed.push(light)})};
  const lamps=new TunnelIllumination(scene,heads);
  lamps.update([86,9,0],true);
  assert.equal(lamps.activeLights,6);
  assert.equal(new Set(pool.map(l=>l.position.join(","))).size,6);
  lamps.update([86,30,0],true);
  assert.ok(pool.every(l=>!l.on));
  lamps.update([160,9,0],true);
  assert.ok(pool.every(l=>l.on));
  // Cross both portals in either direction. A recycled slot must never
  // move a lit pool to the other end of the selection radius.
  for(const sign of [1,-1]){
    let previous=new Map();
    for(let n=0;n<=600;n++){
      const x=sign===1?-100+n:400-n;
      lamps.update([x,9,2],true);
      const next=new Map(pool.filter(l=>l.on).map(l=>[l.position.join(","),l.intensity]));
      if(n)for(const key of new Set([...previous.keys(),...next.keys()])){
        assert.ok(Math.abs((next.get(key)??0)-(previous.get(key)??0))<.68,"per-metre light step at "+x);
      }
      previous=next;
    }
  }
  lamps.update([160,9,0],false);
  assert.ok(pool.every(l=>!l.on));
  lamps.destroy();
  assert.equal(removed.length,6);
});

test("off-screen hills can shadow the current receiver in the sun's direction",()=>{
  const intersects=(x)=>terrainInShadowWindow(x,100,0,10,[0,0,0],30,[.7,-.7,0]);
  assert.equal(intersects(-100),true);
  assert.equal(intersects(100),false);
});
