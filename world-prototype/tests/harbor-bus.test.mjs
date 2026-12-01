import test from "node:test";
import assert from "node:assert/strict";
import {planHarborBus,harborBusService,harborBusModel} from "../src/harborBus.ts";
import {WorldCamera} from "../src/camera.ts";
import {ferryPose} from "../src/bayFerry.ts";

test("the harbor bus serves the station, square and port using a continuous street circuit",()=>{
  const roads=[];
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    const add=(k,l)=>roads.push({id:`cape-${i}-${j}-${k}-${l}`,from:i+","+j,to:k+","+l,
      width:10,points:[[i*80,0,j*80],[k*80,0,l*80]]});
    if(i<3)add(i+1,j);
    if(j<2)add(i,j+1);
  }
  const anchors=[[40,0,0],[240,0,40],[120,0,160]];
  const route=planHarborBus(roads,...anchors);
  assert.equal(route.stops.length,3);
  route.stops.forEach((s,i)=>{
    assert.ok(roads.some(r=>r.id===s.roadId));
    assert.ok(Math.hypot(s.curb[0]-anchors[i][0],s.curb[2]-anchors[i][2])<7);
  });
  const bus=harborBusService(route);
  assert.ok(bus.length>600);
  assert.equal(bus.position(0),bus.position(8));
  assert.ok(Math.abs(bus.position(26)-bus.position(0))>15);
  assert.ok(Math.abs(bus.position(26+bus.period)-bus.position(26))<1e-6);
  assert.ok(bus.matrix(bus.position(26)).every(Number.isFinite));
  const roadSurface=(x,z)=>12+x*.045-z*.028;
  const graded=harborBusService(route,roadSurface),pose=graded.matrix(bus.position(0));
  assert.ok(Math.abs(pose[13]-.08-roadSurface(pose[12],pose[14]))<.005);
  assert.ok(Math.abs(pose[1]-(pose[0]*.045-pose[2]*.028))<.0001);
  const model=harborBusModel();
  assert.equal(model.colors.length,model.positions.length/3*4);
  assert.ok(model.indices.every(i=>i>=0 && i<model.positions.length/3));
});

test("the quay only permits boarding a docked boat and allows disembarking on the other pier",()=>{
  const terminal=(z,side)=>({quay:[0,1.65,z],berth:[0,0,z+side*14],access:[[0,2,z-side*15]]});
  const ferry={water:0,terminals:[terminal(0,1),terminal(900,-1)]};
  const camera=new WorldCamera({aspect:1.5,setFOV(){},setClipping(){}});
  camera.world={region:{ferry,sites:[]},parcels:[],roads:[],buildings:[],fences:[]};
  camera.terrain={surface:()=>-5,waterLevel:()=>0,landscape:{inFord:()=>false}};
  assert.equal(camera.focusHarbor("quay"),true);
  const {half}=ferryPose(ferry,0);
  assert.equal(camera.ferryAction(half),"Čekanje broda");
  camera.useFerry(half);assert.equal(camera.ridingFerry,false);
  camera.useFerry(0);assert.equal(camera.ridingFerry,true);
  assert.equal(camera.ferryAction(30),"Plovidba");
  camera.useFerry(30);assert.equal(camera.ridingFerry,true);
  camera.useFerry(half);assert.equal(camera.ridingFerry,false);
  assert.equal(camera.walking,true);
  assert.ok(camera.position[1]>895);
  assert.ok(camera.walkingHeight(...camera.position)>=1.65);
});
