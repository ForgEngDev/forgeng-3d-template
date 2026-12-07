import assert from "node:assert/strict";
import test from "node:test";
import {TurnSignalBlink} from "../src/turnSignals.ts";
import {motorwayTrafficService} from "../src/motorwayTraffic.ts";
import {roadCurvature,steerAngle,wheelMatrix} from "../src/wheelMotion.ts";
import {motorwayRoute} from "../src/motorwayNetwork.ts";
import {cityVehicleModel} from "../src/cityVehicleModel.ts";
import {WorldCamera} from "../src/camera.ts";
import {testCamera} from "./testCamera.mjs";

const chain=(x,z,dx,dz)=>Array.from({length:211},(_,i)=>[x+20*i*dx,8,z+20*i*dz]);
const main=(id,from,to,points,extra={})=>({id,from,to,points,width:21.8,maxGrade:0,motorway:true,...extra});
const ramp=(off,points)=>({id:`ring-ramp-south-peninsula-positive-${off?"off":"on"}`,
  from:off?"exit":"collector-on",to:off?"collector-off":"merge",points,width:3.75,maxGrade:0,
  motorwayRamp:{side:1,entering:off,destination:{code:"M2",label:"BAY AVENUE"}}});
const roads=[
  main("eastbound","ring-km0","east",chain(0,0,1,0),{motorwayJunctions:[{node:"exit",index:90},{node:"merge",index:130}],tunnels:[[170,195]]}),
  main("southbound","east","south",chain(4200,0,0,1)),
  main("westbound","south","west",chain(4200,4200,-1,0)),
  main("northbound","west","ring-km0",chain(0,4200,0,-1)),
  ramp(true,[[1800,7.75,9.9],[1850,7.75,11],[1900,7.75,22],[1950,7.75,75],[2000,7.75,85]]),
  ramp(false,[[2150,7.75,80],[2270,7.75,47],[2400,7.75,13],[2500,7.75,11],[2600,7.75,9.9]]),
  {id:"bay-exit",from:"collector-off",to:"bay-south",points:[[2000,7.75,85],[2075,7.75,150]],width:9,maxGrade:0},
  {id:"bay-entry",from:"collector-on",to:"bay-north",points:[[2150,7.75,80],[2070,7.75,105]],width:9,maxGrade:0},
];

test("motorway fleet observes both carriageways, metres per second and the signed tunnel speed",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"traffic speed");
  assert.equal(traffic.lines.length,2);
  const [out,back]=traffic.lines;
  assert.ok(out.point(600)[2]>out.point(600,1)[2]);
  assert.ok(back.point(back.length-600)[2]<back.point(back.length-600,1)[2]);
  assert.ok(out.point(600)[1]<out.point(600,1)[1]);
  const trucks=traffic.cars.filter(car=>car.kind==="truck");
  assert.ok(trucks.length>0&&trucks.every(car=>car.lane===0&&car.cruise*3.6<=90));
  const speeds=traffic.cars.filter(car=>car.kind!=="truck").map(car=>car.cruise*3.6);
  assert.ok(speeds.some(speed=>speed<117));
  assert.ok(speeds.some(speed=>speed>=126&&speed<=135));
  assert.ok(speeds.some(speed=>speed>140));
  assert.ok(speeds.some(speed=>speed>154));
  assert.ok(speeds.every(speed=>speed>=98.8&&speed<=177));
  assert.ok(Math.abs(out.openRoadSpeed(3650)*3.6-80)<.001);
  assert.ok(trucks.every(car=>traffic.matrix(car,"tractor").every(Number.isFinite)&&traffic.matrix(car,"trailer").every(Number.isFinite)));
  assert.ok(Math.abs(out.speed(3650)*3.6-80)<.001);
  traffic.cars.length=0;
  const rider=traffic.ride("scenic",600,1);
  const x=traffic.point(rider)[0];
  for(let i=0;i<60;i++)traffic.tick(1/60);
  assert.ok(Math.abs(traffic.point(rider)[0]-x-130/3.6)<3.0);
  assert.ok(Math.abs(rider.speed*3.6-130)<.001);
  for(const kind of ["tractor","trailer"]){
    const mesh=cityVehicleModel(kind);
    assert.ok(mesh.indices.length>0&&mesh.positions.every(Number.isFinite));
  }
});

test("open collector ends do not create or remove autonomous cars",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"open collector ends");
  const fleet=[...traffic.cars];
  const off=traffic.ramps.find(ramp=>ramp.from&&!ramp.to);
  assert.ok(off);
  const chosen=fleet.find(car=>car.path===off.from.line&&car.lane===off.from.lane);
  chosen.d=off.from.d-600;chosen.exitAfter=0;chosen.speed=22;
  for(let i=0;i<1800;i++){
    traffic.tick(.075,i*.075);
    assert.ok(traffic.cars.every(car=>car.active&&traffic.lines.includes(car.path)));
  }
  assert.deepEqual(traffic.cars,fleet);
});

test("an entering vehicle waits for a blocked lane, then merges and accelerates",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"traffic merge");
  traffic.cars.length=0;
  const rider=traffic.ride("entry"),ramp=rider.path;
  const blockedStation=ramp.to.d-(ramp.length-ramp.gate)+8;
  const truck=traffic.ride("scenic",blockedStation,1);
  truck.kind="truck";truck.cruise=truck.speed=0;
  rider.d=ramp.gate-80;rider.speed=11;
  for(let i=0;i<240;i++)traffic.tick(.075);
  assert.equal(rider.path,ramp);
  assert.ok(rider.d<=ramp.gate+.001&&rider.speed<.1);
  assert.equal(traffic.turnSignal(rider),"left");
  traffic.release(truck);
  for(let i=0;i<150;i++)traffic.tick(.075);
  assert.equal(rider.path,ramp.to.line);
  assert.ok(rider.speed>15);
  assert.equal(rider.lane,0);
  assert.equal(traffic.turnSignal(rider),undefined);
});

test("switching the A1 camera follows the same interpolated rider without restarting the drive",()=>{
  const terrain={surface:()=>7.75};
  const traffic=motorwayTrafficService(roads,terrain.surface,"A1 camera");
  traffic.cars.length=0;
  const camera=testCamera([0,0,0],[0,0,-1]);
  const controller=new WorldCamera(camera);
  controller.terrain=terrain;
  controller.motorway=motorwayRoute(roads);
  controller.departure={start:600,direction:1};
  controller.motorwayTraffic=traffic;

  assert.ok(controller.focusRoadView("drive"));
  const rider=controller.motorwayRider;
  assert.ok(rider);
  assert.equal(controller.motorwayChase,false);
  controller.toggleMotorwayCamera();
  traffic.tick(.061);
  controller.update(.061);

  assert.equal(controller.motorwayRider,rider);
  assert.equal(controller.motorwayChase,true);
  const [x,y,z]=traffic.point(rider,-6.5);
  assert.ok(Math.hypot(camera.position[0]-x,camera.position[1]-y-2.75,camera.position[2]-z)<.001);
  assert.ok(camera.target[0]>traffic.pose(rider).point[0]);
  controller.toggleMotorwayCamera();
  controller.update(0);
  assert.equal(controller.motorwayRider,rider);
  assert.ok(Math.abs(camera.position[0]-traffic.pose(rider).point[0])<.001);
  controller.focus(0,0);
  assert.equal(controller.motorwayChase,false);
  assert.ok(!traffic.cars.includes(rider));
});

test("a faster car uses the passing lane and moves right after clearing a truck",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"traffic passing");
  traffic.cars.length=0;
  const rider=traffic.ride("scenic",390,1),truck=traffic.ride("scenic",500,1);
  truck.kind="truck";truck.speed=truck.cruise=86/3.6;
  let passed=false;
  for(let i=0;i<410;i++){
    traffic.tick(.075);
    if(Math.abs(rider.d-truck.d)<11){
      assert.ok(Math.abs(traffic.point(rider)[2]-traffic.point(truck)[2])>2.8);
      passed=true;
    }
  }
  assert.ok(passed&&rider.d>truck.d+20);
  assert.equal(rider.lane,0);
  assert.equal(truck.lane,0);
});

test("the passenger ride waits for the fast car on the left before passing a slow right lane",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"slow right lane");
  traffic.cars.length=0;
  const rider=traffic.ride("scenic",390,1),truck=traffic.ride("scenic",500,1),fast=traffic.ride("scenic",650,1);
  rider.speed=42/3.6;
  truck.d=425;truck.kind="truck";truck.speed=truck.cruise=35/3.6;
  fast.d=373;fast.lane=1;fast.speed=fast.cruise=130/3.6;
  traffic.tick(.075);
  assert.equal(rider.change,undefined);
  traffic.release(fast);
  traffic.tick(.075);
  assert.equal(rider.change?.to,1);
  let alongside=false;
  for(let i=0;i<400;i++){
    traffic.tick(.075);
    if(Math.abs(rider.d-truck.d)<11){
      alongside=true;
      assert.ok(Math.abs(traffic.point(rider)[2]-traffic.point(truck)[2])>2.8);
    }
  }
  assert.ok(alongside&&rider.d>truck.d+20);
  assert.equal(rider.lane,0);
  assert.equal(Math.round(rider.speed*3.6),130);
});

test("the exit ride decelerates and follows its own ramp to the collector",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"traffic exit");
  traffic.cars.length=0;
  const rider=traffic.ride("exit");
  const ramp=rider.exit;
  const seam=ramp.from.line.point(ramp.from.d);
  assert.deepEqual(ramp.point(0),seam);
  let seenOnRamp=false;
  for(let i=0;i<1200;i++){
    const before=traffic.point(rider);
    traffic.tick(.075);
    const after=traffic.point(rider);
    assert.ok(Math.hypot(after[0]-before[0],after[2]-before[2])<3);
    if(rider.path===ramp)seenOnRamp=true;
  }
  assert.ok(seenOnRamp);
  assert.equal(rider.speed,0);
  assert.equal(rider.active,false);
  assert.ok(traffic.point(rider)[2]>115);
});

test("tyres roll around their axle while steering keeps the mount fixed",()=>{
  const body=new Float32Array([0,0,1,0,0,1,0,0,-1,0,0,0,27,4,-12,1]);
  const out=new Float32Array(16),pivot=[1.4,.35,.8];
  const curvature=roadCurvature([0,0,0],[1,0,0],[2,0,1]);
  const inside=steerAngle(curvature*.3,2.7,.8),outside=steerAngle(curvature*.3,2.7,-.8);
  assert.ok(inside>outside&&outside>0);
  assert.ok(steerAngle(-curvature,2.7,.8)<0);
  wheelMatrix(out,body,pivot,inside,0);
  const position=out.slice(12,15),axle=out.slice(8,11),forward=out.slice(0,3);
  assert.ok(axle[2]<0);
  wheelMatrix(out,body,pivot,inside,-Math.PI/2);
  assert.deepEqual(out.slice(12,15),position);
  assert.deepEqual(out.slice(8,11),axle);
  assert.notDeepEqual(out.slice(0,3),forward);
  assert.ok(Math.abs(out[1]+1)<1e-6);
});

test("road wheel distance follows motion and the steering reverses during a lane change",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"moving tyres");
  traffic.cars.length=0;
  const rider=traffic.ride("scenic",390,1),truck=traffic.ride("scenic",460,1);
  truck.kind="truck";truck.speed=truck.cruise=65/3.6;
  let previous=traffic.wheelMotion(rider).distance,min=0,max=0;
  for(let i=0;i<200;i++){
    traffic.tick(.075);
    const {distance,curvature}=traffic.wheelMotion(rider);
    assert.ok(distance>=previous&&distance-previous<4);
    if(rider.change){min=Math.min(min,curvature);max=Math.max(max,curvature);}
    previous=distance;
  }
  assert.ok(previous>500&&min<-.0002&&max>.0002);
  assert.equal(traffic.wheelMotion(truck,"trailer").curvature,0);
});

test("motorway signals follow the intended lane change and exit, with an independent blink phase",()=>{
  const traffic=motorwayTrafficService(roads,()=>7.75,"turn signals");
  traffic.cars.length=0;
  const rider=traffic.ride("exit"),ramp=rider.exit;
  const blink=new TurnSignalBlink();
  const status=time=>blink.visible(rider,traffic.turnSignal(rider),time);
  rider.change={to:1,time:.3};
  assert.equal(status(5),"left");
  assert.equal(status(5.2),"left");
  assert.equal(status(5.44),undefined);
  assert.equal(status(5.77),"left");
  assert.equal(blink.visible({}, "left", 5.44),"left");
  rider.lane=1;rider.change={to:0,time:.2};
  assert.equal(status(5.80),"right");
  rider.lane=ramp.from.lane;rider.change=undefined;
  rider.d=ramp.from.d-100;
  assert.equal(status(6),undefined);
  rider.d=ramp.from.d-12;
  assert.equal(status(6.01),"right");
  rider.path=ramp;rider.d=18;
  assert.equal(status(6.06),"right");
  rider.d=40;
  assert.equal(status(6.1),undefined);
});
