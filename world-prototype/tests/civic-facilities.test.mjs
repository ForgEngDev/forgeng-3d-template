import {test} from "node:test";
import assert from "node:assert/strict";
import plan from "../civic-cape-block-plan.json" with {type:"json"};
import {DEFAULTS} from "../src/contracts.ts";
import {capeGroundCirculation,civicFacilities,applyCivicFacilities,CivicLiftTravel,civicFacilityFloor} from "../src/civicFacilities.ts";
import {islandRailFloor,railGuardBlocks} from "../src/islandRailStation.ts";
import {islandRailMeshes} from "../src/islandRailMesh.ts";
import {offset,xz} from "../src/islandRailAlignment.ts";
import {CollisionWorld,circleContact,heightAt} from "../../src/scene/physics.ts";
import {regionalTrackOffset,viaductSoffitDepth} from "../src/regionalRailTrack.ts";
import {civicFloor} from "../src/civicInfrastructure.ts";
import {capeParking} from "../src/capeStationParking.ts";

function fixture(){
  const station={id:"cape",name:"Cape Station",point:[6276.26,32.897,265.35],
    platform:plan.stationInterface.platformXYZ,access:plan.stationInterface.streetEntranceXYZ,
    direction:[.160004,-.987116],side:1,doubleTrack:true,metro:true,
    footings:[[6278.38,8.15,280.69],[6283.12,15.52,251.47],[6283.21,8.52,272.45],[6285.1,9.6,260.806]]};
  const rail={lines:[],stations:[station]};
  const world={settings:DEFAULTS,region:{islandRail:rail,furniture:[]}};
  return {world,rail,station};
}

test("the public lifts land on supported, unobstructed thresholds",()=>{
  const {world,rail,station}=fixture();
  applyCivicFacilities(world);
  const facility=civicFacilities(world);
  const count=world.region.furniture.length;
  world.region.furniture.push({id:"cape-civic-garden-column",center:[6111,37,259]});
  applyCivicFacilities(world);
  assert.equal(world.region.furniture.length,count);
  assert.equal(station.civicHall,true);
  const obstacles=new CollisionWorld(facility.parts);
  for(const lift of facility.lifts)for(const stop of lift.stops){
    const [x,y,z]=stop.point;
    assert.equal(civicFacilityFloor(facility,x,z,y),y,lift.name);
    assert.equal(railGuardBlocks(rail,x,z,y,.23),false,lift.name);
    assert.ok(!obstacles.query(x,z,.23,y+.24,y+1.78).some(p=>
      heightAt(p,x,z)>y+.24&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.23)),lift.name);
  }
  const [fromStreet,near,far]=facility.lifts;
  const onPlatform=(u)=>offset(xz(station.point),station.direction,u,2.8);
  const raised=(p)=>[p[0],station.platform[1],p[1]];
  const paths=[
    [station.access,fromStreet.stops[0].point],
    [fromStreet.stops[1].point,raised(onPlatform(14)),raised(onPlatform(-19)),near.stops[0].point],
    [near.stops[1].point,far.stops[1].point],
  ];
  for(const path of paths)for(let i=1;i<path.length;i++)for(let j=1;j<=100;j++){
    const [x,y,z]=path[i-1].map((v,k)=>v+(path[i][k]-v)*j/100);
    const floor=civicFacilityFloor(facility,x,z,y)??islandRailFloor(rail,x,z,y);
    assert.ok(Math.abs(floor-y)<.04,`walkable transfer at ${x}, ${z}`);
    assert.equal(railGuardBlocks(rail,x,z,y,.23),false,`platform railing at ${x}, ${z}`);
    assert.ok(!obstacles.query(x,z,.23,y+.24,y+1.78).some(p=>
      heightAt(p,x,z)>y+.24&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.23)),`obstruction at ${x}, ${z}`);
  }
});

test("a public lift calls, carries the rider and releases them at the other landing",()=>{
  const {world}=fixture();
  const lift=civicFacilities(world).lifts.find(l=>l.id==="cape-near");
  const travel=new CivicLiftTravel([lift]);
  const [bottom,top]=lift.stops.map(s=>s.point);
  assert.match(travel.action(top),/^Pozovi/);
  assert.ok(travel.activate(top));
  assert.equal(travel.active,true);
  assert.equal(travel.activate(bottom),false);
  for(let i=0;i<100;i++)assert.equal(travel.update(.1),undefined);
  assert.equal(travel.active,false);
  assert.equal(travel.height(lift.id),top[1]);
  assert.ok(travel.activate(top));
  let position;
  for(let i=0;i<100;i++)position=travel.update(.1)??position;
  assert.deepEqual(position,bottom);
  assert.equal(travel.height(lift.id),bottom[1]);
  travel.activate(bottom);
  travel.cancelRider();
  for(let i=0;i<100;i++)assert.equal(travel.update(.1),undefined);
  assert.equal(travel.height(lift.id),top[1]);
});

test("Cape's station entrance and hall connect at walking grade to both platforms",()=>{
  const {world,rail,station}=fixture();
  applyCivicFacilities(world);
  const facility=civicFacilities(world), obstacles=new CollisionWorld(facility.parts);
  const lifts=["cape-street-far","cape-street"].map(id=>facility.lifts.find(l=>l.id===id));
  const [west,east]=lifts.map(l=>l.stops[0].point);
  const rough=[...capeParking.walk,[6244.60,16.98,267.57],[6254.60,16.98,268.87],
    [6266.42,16.98,270.41],[6270.88,16.98,270.98],[6270.55,16.459,252.77],west,east];
  for(let i=1;i<rough.length;i++)for(let j=0;j<=100;j++){
    const [x,y,z]=rough[i-1].map((v,k)=>v+(rough[i][k]-v)*j/100);
    const floor=civicFacilityFloor(facility,x,z,y)??civicFloor(x,z,y);
    assert.ok(Math.abs(floor-y)<.12,`paved route at ${x}, ${z}`);
    const obstruction=obstacles.query(x,z,.23,y+.24,y+1.78).find(p=>
      heightAt(p,x,z)>y+.24&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.23));
    assert.ok(!obstruction,`${obstruction?.id} blocks the route at ${x}, ${z}`);
  }
  const travel=new CivicLiftTravel(lifts);
  for(const [lift,v] of [[lifts[0],-7.60],[lifts[1],3.7]]){
    assert.ok(travel.activate(lift.stops[0].point));
    let landed;
    for(let i=0;i<150;i++)landed=travel.update(.1)??landed;
    assert.deepEqual(landed,lift.stops[1].point);
    const y=landed[1],u=lift.id==="cape-street-far"?11.5:14;
    const [x,z]=offset(xz(station.point),station.direction,u,v);
    assert.equal(islandRailFloor(rail,x,z,y),y);
    for(let i=0;i<=30;i++){
      const a=landed[0]+(x-landed[0])*i/30,b=landed[2]+(z-landed[2])*i/30;
      assert.equal(railGuardBlocks(rail,a,b,y,.23),false);
    }
  }
});

test("the concourse opening remains free of the old platform column",()=>{
  const {world,rail,station}=fixture();
  const [x,z]=offset(xz(station.point),station.direction,14.8,-8.85);
  const underPlatform=()=>islandRailMeshes(rail,{surface:()=>8}).concrete;
  const formerPier=({positions,indices})=>{
    for(let i=0;i<indices.length;i+=3){
      const triangle=indices.slice(i,i+3).map(v=>positions.slice(v*3,v*3+3));
      if(triangle.every(([vx,,vz])=>Math.hypot(vx-x,vz-z)<1) &&
        Math.min(...triangle.map(v=>v[1]))<19&&Math.max(...triangle.map(v=>v[1]))>22)return true;
    }
    return false;
  };
  assert.equal(formerPier(underPlatform()),true);
  applyCivicFacilities(world);
  assert.equal(formerPier(underPlatform()),false);
});

test("Cape has a level door to Platform 2 and an accessible passage to Platform 1",()=>{
  const {world,rail,station}=fixture(),level=16.98;
  station.groundPlatforms=true;
  station.platform=[station.platform[0],level,station.platform[2]];
  station.point[1]=level-1.02;
  const at=(u,v,y=level)=>{
    const [x,z]=offset(xz(station.point),station.direction,u,v);
    return [x,y,z];
  };
  const {mainEntrance,passage}=capeGroundCirculation,far=-2*regionalTrackOffset;
  station.access=at(mainEntrance,far-4.86);
  applyCivicFacilities(world);
  const facility=civicFacilities(world),obstacles=new CollisionWorld(facility.parts);
  const [west,east]=facility.lifts;
  assert.deepEqual(facility.lifts.map(l=>l.id),["cape-platform-2","cape-platform-1"]);
  assert.equal(islandRailFloor(rail,station.access[0],station.access[2],level),level);
  assert.equal(facility.passageCuts.length,1);
  const lower=west.stops[0].point[1],{roof}=facility.passageCuts[0];
  assert.ok(roof-lower>2.4 && roof<station.point[1]-viaductSoffitDepth);
  assert.ok(!facility.parts.some(p=>p.id.includes("bridge-balustrade")));
  assert.ok(!facility.parts.some(p=>/forecourt-(edge|retaining-wall)/.test(p.id)),
    "the old raised entrance deck walls do not divide the plaza");
  const fromDoor=at(mainEntrance,far-3.4),westBoarding=at(mainEntrance,far-2.5);
  const paths=[
    [...capeParking.walk,
      [6244.60,level,267.57],[6254.60,level,268.87],[6266.42,level,270.41],fromDoor,westBoarding],
    [westBoarding,at(passage,far-2.5),west.stops[1].point],
    [west.stops[0].point,east.stops[0].point],
    [east.stops[1].point,at(passage,3.7),at(mainEntrance,2.5)],
  ];
  for(const path of paths)for(let i=1;i<path.length;i++)for(let j=0;j<=70;j++){
    const [x,y,z]=path[i-1].map((v,k)=>v+(path[i][k]-v)*j/70);
    const floor=civicFacilityFloor(facility,x,z,y)??civicFloor(x,z,y)??islandRailFloor(rail,x,z,y);
    assert.ok(Math.abs(floor-y)<.12,`continuous floor at ${x}, ${z}`);
    assert.equal(railGuardBlocks(rail,x,z,y,.23),false,`open approach at ${x}, ${z}`);
    const obstruction=obstacles.query(x,z,.23,y+.24,y+1.78).find(p=>
      heightAt(p,x,z)>y+.24&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.23));
    assert.ok(!obstruction,`${obstruction?.id} blocks the route at ${x}, ${z}`);
  }
  const travel=new CivicLiftTravel([west,east]);
  const use=(position,exit)=>{
    assert.ok(travel.activate(position));
    let arrived;
    while(travel.active)arrived=travel.update(.1)??arrived;
    assert.deepEqual(arrived,exit);
  };
  use(west.stops[1].point,undefined);
  use(west.stops[1].point,west.stops[0].point);
  use(east.stops[0].point,east.stops[1].point);
});
