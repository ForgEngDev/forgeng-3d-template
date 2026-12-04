import test from "node:test";
import assert from "node:assert/strict";
import {capeSignalControl} from "../src/capeSignalControl.ts";

function intersection(){
  const base={junction:"market",groups:2,offset:0};
  const main={...base,roadId:"avenue",group:0,turns:["through","right"]};
  const side={...base,roadId:"cross-street",group:1,turns:["through","left"]};
  const crossing={...base,roadId:main.roadId,landings:[[0,0,0],[19,0,0]]};
  const control=capeSignalControl({signals:[main,side],stops:[],pedestrianCrossings:[crossing]});
  return {control,main,side,crossing};
}

test("empty crossings leave the avenue green across the scheduled pedestrian slot",()=>{
  const {control,main,crossing}=intersection();
  control.setPedestrianDetector(()=>({waiting:false,crossing:false}));
  assert.equal(control.crossingColor(crossing,88),"stop");
  assert.equal(control.vehicleColor(main,16),"red");
  for(let step=0;step<900;step++){
    const now=step/5;
    control.update(now,request=>request(main,"through",1),()=>false);
    assert.equal(control.vehicleColor(main,now),"green");
    assert.equal(control.crossingColor(crossing,now),"stop");
  }
});

test("a curb call waits for the last vehicle and a slow pedestrian holds the junction through clearance",()=>{
  const {control,main,side,crossing}=intersection();
  const person={waiting:false,crossing:false};
  control.setPedestrianDetector(()=>person);
  let walkStart,greenAfter,clearanceAt,occupancyEnd;
  for(let step=0;step<=550;step++){
    const now=step/5;
    // A momentary call, continuous main-road traffic, and a car still
    // completing its turn after the change to red.
    person.waiting=step===60;
    if(walkStart!==undefined){
      occupancyEnd=walkStart+37;
      person.crossing=now>=walkStart+9&&now<occupancyEnd;
    }
    const occupied=now>=35&&now<43;
    control.update(now,request=>request(main,"through",0),()=>occupied);
    const pedestrians=control.crossingColor(crossing,now,occupied);
    const vehicles=control.vehicleColor(main,now);
    if(pedestrians==="walk")walkStart??=now;
    if(pedestrians==="clearance")clearanceAt??=now;
    if(walkStart!==undefined&&now>=walkStart&&vehicles==="green")greenAfter??=now;
    if(pedestrians!=="stop"||person.crossing){
      assert.equal(vehicles,"red");
      assert.equal(control.vehicleColor(side,now),"red");
    }
  }
  assert.ok(walkStart>=43&&walkStart<44);
  assert.ok(clearanceAt>=walkStart+10&&clearanceAt<walkStart+10.5);
  assert.ok(greenAfter>=occupancyEnd+1.99&&greenAfter<occupancyEnd+2.5);
});

test("sustained arrivals on both curbs and streets give pedestrians and each vehicle axis a turn",()=>{
  const {control,main,side,crossing}=intersection();
  const person={waiting:true,crossing:false};
  control.setPedestrianDetector(()=>person);
  const walks=[],greens=[[],[]];
  let wasWalking=false;
  for(let step=0;step<=1200;step++){
    const now=step/5;
    control.update(now,request=>{
      request(main,"through",0);
      request(side,"through",0);
    },()=>false);
    const walking=control.crossingColor(crossing,now)==="walk";
    if(walking&&!wasWalking)walks.push(now);
    wasWalking=walking;
    for(const [i,head] of [main,side].entries())
      if(control.vehicleColor(head,now)==="green")greens[i].push(now);
  }
  assert.ok(walks.length>=4);
  for(const [i,start] of walks.entries()){
    assert.ok(start-(walks[i-1]??0)<56,"curb demand remains serviceable under two full approaches");
    if(i)assert.ok(greens.some(times=>times.some(t=>t>walks[i-1]&&t<start)),"at least one vehicle green between walks");
  }
  for(const times of greens){
    assert.ok(times.some(t=>t<65)&&times.some(t=>t>180),"each approach keeps receiving green");
  }
});
