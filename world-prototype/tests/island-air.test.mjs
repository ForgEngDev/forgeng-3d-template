import assert from "node:assert/strict";
import test from "node:test";
import {cachedRegionalWorld as generateRegionalWorld} from "./worldFixture.mjs";
import {Terrain} from "../src/terrain.ts";
import {airportClearance,airportDevelopmentClearance,airportDimensions,airportPoint,airportRoadConflict} from "../src/islandAir.ts";
import {metroBand,metroCentre} from "../src/metroZoning.ts";
import {airportAircraftMatrix,airportFlightPose,airportParkedAircraft,airportShuttleModel} from "../src/islandAirService.ts";

test("both island airports have surveyed runway surfaces, reciprocal paint and landside road junctions",()=>{
  const w=generateRegionalWorld({}),r=w.region,network=r.airports;
  const t=new Terrain(w.settings,w.earthworks).enableCache(),[a,b]=network.airports;
  assert.equal(a.id,"airport");assert.equal(b.id,"airfield");assert.ok(a.length>b.length);
  assert.equal(metroBand(metroCentre(r),[b.center[0],b.center[2]]),"outer");
  assert.ok(!r.sites.some(s=>airportDevelopmentClearance([b],s.origin[0],s.origin[2])),
    "runway and approach land remain free of city addresses after outer neighborhoods are built");
  assert.notEqual(a.settlement,b.settlement);assert.equal(network.routes.length,1);
  for(const field of network.airports){
    const access=r.roads.find(p=>p.id===field.accessRoadId),join=r.roads.filter(p=>p!==access &&
      [p.from,p.to].includes(access.from));
    assert.equal(join.length,2);
    assert.ok(join.every(p=>[p.points[0],p.points.at(-1)].some(q=>q.every((n,i)=>n===access.points[0][i]))));
    assert.deepEqual(access.points.at(-1),field.terminal);
    assert.ok(access.maxGrade<=.081);
    for(let u=-field.length/2;u<=field.length/2;u+=6)for(const v of [-field.width/2,0,field.width/2]){
      const [x,y,z]=airportPoint(field,u,v);
      assert.ok(Math.abs(t.surface(x,z)-y)<.13,"pavement supported across full strip");
      assert.ok(Math.abs(t.base(x,z)-y)<2.65,"small cuts and fills");
      assert.ok(y>t.waterLevel(x,z)+1.5);
      assert.ok(airportClearance(network.airports,x,z,0));
    }
    const designations=new Set(r.furniture.filter(p=>p.id.startsWith(field.id+"-designation-")).map(p=>p.id));
    assert.equal(designations.size,2);
    assert.ok(r.furniture.some(p=>p.id===field.id+"-hangar"));
  }
  const {flight}=network.routes[0];
  assert.ok(flight && flight.run>network.routes[0].distance);
  const start=airportFlightPose(network,0),end=airportFlightPose(network,flight.duration);
  const cruise=airportFlightPose(network,flight.duration*.5);
  assert.ok(airportClearance([a],start.position[0],start.position[2]));
  assert.ok(airportClearance([b],end.position[0],end.position[2]));
  assert.ok(cruise.position[1]-t.surface(cruise.position[0],cruise.position[2])>45);
  assert.ok(Math.hypot(...start.position.map((v,i)=>v-airportFlightPose(network,2*(flight.duration+16)).position[i]))<.001);
  for(let i=1;i<flight.points.length;i++){
    const p=flight.points[i],q=flight.points[i-1];
    const close=airportClearance(network.airports,p[0],p[2]);
    for(const f of [0,.5]){
      const [x,y,z]=p.map((v,k)=>v+(q[k]-v)*f);
      assert.ok(y-t.surface(x,z)>(close?-.015:5),"flight clears the hillside between stations");
    }
  }
  assert.equal(airportParkedAircraft(network.airports).length,3);
  assert.equal(airportFlightPose({airports:[],routes:[]},4),undefined);
});

test("the island twin has coloured, indexed exterior geometry with wheels at the contact origin",()=>{
  const model=airportShuttleModel(),n=model.positions.length/3;
  assert.ok(n>350);assert.ok(model.indices.every(i=>i>=0&&i<n));
  assert.equal(model.normals.length,3*n);assert.equal(model.uvs.length,2*n);assert.equal(model.colors.length,4*n);
  for(const list of [model.positions,model.normals,model.uvs,model.colors])assert.ok(list.every(Number.isFinite));
  assert.ok(Math.max(...model.positions.filter((v,i)=>i%3===2))>7);
  assert.ok(Math.abs(Math.min(...model.positions.filter((v,i)=>i%3===1)))<1e-6);
  const local=Float32Array.from([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  const matrix=airportAircraftMatrix(local,{position:[100,30,-40],yaw:Math.PI/2,pitch:0,bank:0});
  assert.ok(Math.abs(matrix[0])<1e-6);assert.equal(matrix[2],1);assert.deepEqual([...matrix.slice(12)],[100,30,-40,1]);
});

test("a road cannot skip the airfield between two survey points or clip it with a shoulder",()=>{
  const field={id:"airfield",accessRoadId:"airfield-access",center:[160,12,-85],length:480,width:18,
    yaw:.71,gradient:[0,0],profile:[[-240,12],[240,12]]};
  const road=(a,b,id="street")=>({id,width:6,points:[airportPoint(field,...a),airportPoint(field,...b)]});
  assert.ok(airportRoadConflict(field,road([12,-470],[12,370])));
  assert.ok(airportRoadConflict(field,road([286,-60],[286,70])));
  assert.equal(airportRoadConflict(field,road([290,-60],[290,70])),false);
  const back=airportDimensions(false).back;
  const end=[0,back+.5],outside=[0,back+80];
  assert.equal(airportRoadConflict(field,road(outside,end,field.accessRoadId)),false);
  assert.ok(airportRoadConflict(field,road(outside,end)));
  assert.ok(airportRoadConflict(field,road(outside,[0,25],field.accessRoadId)));
  for(const sign of [-1,1]){
    const [x,,z]=airportPoint(field,sign*540,64),[outX,,outZ]=airportPoint(field,sign*540,140);
    assert.equal(airportDevelopmentClearance([field],x,z),true);
    assert.equal(airportDevelopmentClearance([field],outX,outZ),false);
  }
});
