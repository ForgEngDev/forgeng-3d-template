import assert from "node:assert/strict";
import test from "node:test";
import {ObalaVehicleAdapter} from "../src/vehicleAdapter.ts";
import {vehicleLampState} from "../src/vehicleLampState.ts";

test("city and motorway vehicles can share opaque meshes with independent glass, paint and signals",async()=>{
  const pose=x=>Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,x,0,0,1);
  const geometry={positions:Float32Array.of(0,0,0)};
  const asset={defaultPaint:"#fff4e8",body:{details:geometry,paint:geometry,glass:geometry},
    wheels:[{radius:.4,rotating:geometry,caliper:geometry,mounts:[{pivot:[1,0,1],steers:true},{pivot:[-1,0,1],steers:false}]}]};
  const noop=()=>{};
  const api={getVehicleAsset:()=>asset,createVehicleMaterials:()=>({apply:noop,setBrakeLights:noop,setTurnSignals:noop,setLights:noop})};
  const registrations=[];
  const adapter=new ObalaVehicleAdapter(api,{getEngine:()=>({getDevice:()=>({})})},
    async(_geometry,matrices,_colors,_castShadows,_deferred,capacity=matrices?.length??0)=>{
      const positions=Array(capacity),colors=Array(capacity);
      const mesh={positions,colors,setInstanceMatrix(index,matrix){
        assert.ok(index<capacity);positions[index]=matrix[12];
      },setInstanceColor(index,...color){
        assert.ok(index<capacity);colors[index]=color;
      },setTransparent:noop,setAlphaCutoff:noop,getMaterial:()=>({setAlbedo:noop,setRoughness:noop})};
      registrations.push(capacity);
      return {mesh,count:0};
    });
  const motorway=await adapter.createModelBatch("sedan",11,{capacity:4,glassCapacity:2,trafficLights:true,animateWheels:true});
  const city={...motorway,glass:await adapter.createGlassBatch(motorway.asset,[pose(20),pose(30)])};
  assert.deepEqual(registrations,[4,4,2,8,4,2]);
  const red=[1,0,0,1],blue=[0,0,1,1];
  adapter.writeDynamicSlot(city,0,pose(20),red);
  adapter.writeDynamicSlot(motorway,2,pose(100),blue,undefined,true,"right",0);
  adapter.setInstancePose(motorway,2,pose(110),undefined,undefined,0);
  adapter.setInstancePose(city,0,pose(25));
  adapter.setTrafficLamps(city,0,false,"left");
  assert.equal(motorway.glass.mesh.positions[0],110);
  assert.equal(city.glass.mesh.positions[0],25);
  assert.equal(motorway.details.mesh.positions[0],25);
  assert.equal(motorway.details.mesh.positions[2],110);
  assert.deepEqual([motorway.paint.mesh.colors[0],motorway.paint.mesh.colors[2]],[red,blue]);
  assert.equal(motorway.details.mesh.colors[0][3],vehicleLampState(false,"left"));
  assert.equal(motorway.details.mesh.colors[2][3],vehicleLampState(true,"right"));
  assert.equal(motorway.wheels[0].rotating.mesh.positions[0],26);
  assert.equal(motorway.wheels[0].rotating.mesh.positions[4],111);
});
