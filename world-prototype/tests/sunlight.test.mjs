import test from "node:test";
import assert from "node:assert/strict";
import {daylight,ISLAND_LIGHT_CENTER,ISLAND_SHADOW_EXTENT,streetShadows,streetShadowView,SUN_MAP_SIZE,SunShadowWindow,terrainInShadowWindow} from "../src/sunlight.ts";

// The SDK's entry point references WebGPU enum constants at import time.
// Its directional projection itself runs entirely on the CPU.
for(const name of ["GPUTextureUsage","GPUBufferUsage","GPUShaderStage","GPUColorWrite","GPUMapMode"])
  globalThis[name]??={};
const {DirectionalLight}=await import("../../src/vendor/forgeng/forge.esm.js");
function light(){
  return DirectionalLight.fromConfig({direction:daylight.day.direction,autoExtent:false,
    autoUpdateTarget:false,shadowMapSize:SUN_MAP_SIZE});
}

test("walking translates the real light matrix only by whole shadow texels",()=>{
  const sun=light(),crop=new SunShadowWindow(),eye=[3550,31,791];
  const set=()=>crop.update(sun,true,eye,[0,0,0],10000,1.6);
  assert.equal(set(),true);
  assert.equal(2*sun.getShadowExtent()/SUN_MAP_SIZE,.140625);
  assert.equal(set(),false);
  const before=[...sun.lightMatrix];
  eye[0]+=.001;assert.equal(set(),false);
  eye[0]+=28;eye[2]+=19;
  assert.equal(set(),true);
  const after=sun.lightMatrix;
  for(const axis of [12,13]){
    const change=(after[axis]-before[axis])*SUN_MAP_SIZE/2;
    assert.ok(Math.abs(change-Math.round(change))<.02,"a static receiver preserves light-space sample phase");
  }
  assert.equal(set(),false);
});
test("zoom hysteresis and a fixed overview cover the island in all three light directions",()=>{
  for(const preset of Object.values(daylight)){
    const sun=light(),crop=new SunShadowWindow(),focus=[900,80,-300];
    sun.setDirection(...preset.direction);
    const set=(distance)=>crop.update(sun,false,[0,0,0],focus,distance,1.5);
    set(113);const initial=sun.shadowExtent;
    set(116);set(110);assert.equal(sun.shadowExtent,initial);
    set(20000);assert.equal(sun.shadowExtent,ISLAND_SHADOW_EXTENT);
    focus[0]+=1000;assert.equal(set(20000),false);
    for(const dx of [-4096,4096])for(const dz of [-4096,4096])for(const y of [-100,900]){
      const x=ISLAND_LIGHT_CENTER[0]+dx,z=ISLAND_LIGHT_CENTER[2]+dz,m=sun.lightMatrix;
      for(const k of [0,1])assert.ok(Math.abs(m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12])<=1);
    }
  }
});

test("street cascades keep distant receivers and their upstream casters as the camera moves",()=>{
  const sun=light(),crop=new SunShadowWindow(),focus=[900,30,-300];
  assert.equal(streetShadowView(true,5000,false),true);
  assert.equal(streetShadowView(false,195,false),false);
  assert.equal(streetShadowView(false,195,true),true);
  assert.equal(streetShadowView(false,250,true),false);
  crop.update(sun,true,focus,[0,0,0],5000,.5,48,true);
  assert.ok(sun.shadowExtent>=streetShadows.far);
  // A portal on an uphill bank can cast into the far cascade while its
  // geometry is behind the driver and outside the local shadow square.
  const dir=daylight.dusk.direction,reach=streetShadows.upstream;
  const x=focus[0]+streetShadows.far-dir[0]*reach;
  const y=focus[1]-dir[1]*reach,z=focus[2]-dir[2]*reach;
  assert.ok(Math.abs(x-focus[0])>sun.shadowExtent);
  assert.ok(terrainInShadowWindow(x,y,z,4,focus,sun.shadowExtent,dir));
  assert.equal(terrainInShadowWindow(x+sun.shadowExtent,y,z,4,focus,sun.shadowExtent,dir),false);
});
