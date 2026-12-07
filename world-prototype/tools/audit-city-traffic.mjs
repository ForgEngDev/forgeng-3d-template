import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {gunzipSync} from "node:zlib";
import {Unpackr} from "msgpackr";
import {capeTrafficService,vehicleTrafficLength} from "../src/capeTraffic.ts";
import {signalColor} from "../src/cityStreetFixtures.ts";
import {VERSION} from "../src/contracts.ts";
import {motorwayTrafficService} from "../src/motorwayTraffic.ts";
import {Terrain} from "../src/terrain.ts";

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  warmup:{type:"string",default:"60"},seconds:{type:"string",default:"630"},"ride-city":{type:"boolean"},help:{type:"boolean"},
}});
const usage="node tools/audit-city-traffic.mjs <island-plan.bin> [--warmup 60] [--seconds 630] [--ride-city]";
if(values.help){console.log(usage);process.exit(0);}
const warmup=Number(values.warmup),duration=Number(values.seconds);
if(positionals.length!==1||!Number.isSafeInteger(warmup)||warmup<0||!Number.isSafeInteger(duration)||duration<1){
  throw Error(usage);
}
const plan=readFileSync(positionals[0]);
const {world,signedZeros,format}=new Unpackr().unpack(gunzipSync(plan));
assert.equal(format,1,"Unsupported island plan format");
for(const [owner,key] of signedZeros??[])owner[key]=-0;
const {region,settings}=world;
const terrain=new Terrain(settings,world.earthworks).enableCache();
const ground=(x,z)=>terrain.surface(x,z);
let traffic;
const motorway=motorwayTrafficService(region.roads,ground,settings.seed,region.streetFixtures.signals,
  node=>traffic?.junctionOccupied(node)??false,(road,forward,side)=>traffic?.vehiclesOnLane(road,forward,side)??[],
  (head,now,turn)=>(traffic?.signals?.vehicleColor??signalColor)(head,now,turn));
traffic=capeTrafficService(region,ground,motorway?.junctionOccupied,motorway?.vehiclesOnLane,motorway?.signalRequests);
assert.ok(traffic?.signals&&motorway,"A Cape traffic plan and motorway connection are required");
const rider=values["ride-city"]?motorway.ride("city"):undefined;
if(values["ride-city"])assert.ok(rider,"Could not enter the city from the motorway");

const heads=Map.groupBy(region.streetFixtures.signals.filter(h=>h.turns),h=>h.junction);
const roads=new Map(region.roads.map(road=>[road.id,road]));
const routes=new Map(traffic.routes.map(route=>[route.name,{
  planned:new Set(route.legs.map(leg=>leg.right.id)),observed:new Set(),passages:0,
}]));
const nodes=new Map(),vehicles=new Map(),walkerStages=new WeakMap(),pedWaits=new Map();
const allStopTimes=[],allPedWaits=[],longestStops=[];
const progression={approaches:0,greenAt25m:0,entered:0,enteredWithoutStopping:0};
const priorityTurns=new Map(["right","left"].map(turn=>[turn,{completed:0,lineWaitSamples:0,insideWaitSamples:0}]));
const sideApproaches=new Map(["stop","yield"].flatMap(control=>["left","right","through"].map(turn=>
  [control+"/"+turn,{completed:0,stoppedAtLine:0,stoppedInQueue:0}])));
const hz=10,dt=1/hz;
let busServices=0,pedCalls=0,pedDepartures=0,pedCompleted=0,occupiedChecks=0;
const round=x=>Math.round(x*10)/10;
function distribution(times){
  const sorted=[...times].sort((a,b)=>a-b);
  const at=q=>sorted.length?round(sorted[Math.max(0,Math.ceil(q*sorted.length)-1)]):null;
  return {count:times.length,p50:at(.5),p90:at(.9),p95:at(.95),max:at(1)};
}
function node(id){
  if(!nodes.has(id))nodes.set(id,{junction:id,stoppedVehicleSeconds:0,stopSecondsByState:{},
    lanes:new Map(),stopTimes:[],unfinishedStops:0,pedestrianCalls:0,pedestrianCompletions:0});
  return nodes.get(id);
}
function finishStop(vehicle){
  if(!vehicle.stop)return;
  const {seconds,node:n,at,laneId,signalSeconds,lastScene}=vehicle.stop;
  allStopTimes.push(seconds);
  n.stopTimes.push(seconds);
  if(longestStops.length<10||seconds>longestStops.at(-1).seconds){
    longestStops.push({seconds:round(seconds),junction:n.junction,lane:laneId,
      vehicle:vehicle.description,startedAt:round(at),signalSeconds:Object.fromEntries(
        Object.entries(signalSeconds).map(([key,value])=>[key,round(value)])),lastScene});
    longestStops.sort((a,b)=>b.seconds-a.seconds);
    longestStops.length=Math.min(10,longestStops.length);
  }
  vehicle.stop=undefined;
}
function observeStop(vehicle,junction,laneId,stopped,state,queues,now){
  if(vehicle.stop&&(!stopped||vehicle.stop.node.junction!==junction))finishStop(vehicle);
  if(!stopped)return;
  const n=node(junction);
  vehicle.stop??={node:n,seconds:0,at:now-dt,laneId,signalSeconds:{}};
  const signalSeconds=vehicle.stop.signalSeconds;
  signalSeconds[state]=(signalSeconds[state]??0)+dt;
  vehicle.stop.seconds+=dt;
  n.stoppedVehicleSeconds+=dt;
  n.stopSecondsByState[state]=(n.stopSecondsByState[state]??0)+dt;
  if(state==="inside")return;
  const queue=(queues.get(laneId)??0)+1;
  queues.set(laneId,queue);
  n.lanes.set(laneId,Math.max(n.lanes.get(laneId)??0,queue));
}
function nearbyCars(road,forward,side){
  const nearby=[];
  for(const car of traffic.cars){
    const lane=car.lane;
    if(car.turning||lane.road.id!==road||(lane.from===lane.road.from)!==forward||
      lane.side!==side&&car.change?.target.side!==side)continue;
    nearby.push({fleet:"cape",station:round(lane.start+car.d),speed:round(car.speed),
      turn:car.trip.legs[car.edge].turn,side:lane.side,changingTo:car.change?.target.side});
  }
  for(const car of motorway.vehiclesOnLane(road,forward,side))
    nearby.push({fleet:"motorway",station:round(car.station),speed:round(car.speed)});
  return nearby.sort((a,b)=>b.station-a.station);
}
// Only count consecutive signalized through movements aligned along one road.
// A green indication on approach and a stop-free passage measure different things.
function observeProgression(car,vehicle,turn,state){
  if(car.turning){
    if(vehicle.arrival){
      progression.entered++;
      if(!vehicle.arrival.stopped)progression.enteredWithoutStopping++;
      vehicle.arrival=undefined;
    }
    return;
  }
  if(!car.lane.signal?.turns||turn!=="through"||car.lane.length-car.d>25||!car.crossings)return;
  const {legs}=car.trip,upstream=legs[(car.edge+legs.length-1)%legs.length];
  if(upstream.turn!=="through"||!upstream.right.signal?.turns||
    car.lane.dx*upstream.right.dx+car.lane.dz*upstream.right.dz<.95)return;
  if(!vehicle.arrival){
    if(vehicle.within25)return;
    progression.approaches++;
    if(state==="green")progression.greenAt25m++;
    vehicle.arrival={stopped:false};
  }
  if(car.speed<.12)vehicle.arrival.stopped=true;
}
function observeCars(now,record){
  const queues=new Map();
  for(const car of traffic.cars){
    const {lane}=car,route=routes.get(car.trip.name);
    const vehicle=vehicles.get(car)??{crossings:car.crossings,served:car.stopsServed,
      description:{fleet:"cape",kind:car.kind,route:car.trip.name}};
    vehicles.set(car,vehicle);
    if(record){
      route.observed.add(lane.id);
      route.passages+=car.crossings-vehicle.crossings;
      busServices+=car.stopsServed-vehicle.served;
      const turn=car.trip.legs[car.edge].turn;
      const state=car.turning?"inside":lane.signal?traffic.signals.vehicleColor(lane.signal,now,turn):lane.control??"uncontrolled";
      if(car.crossings>vehicle.crossings){
        const {legs}=car.trip,previous=legs[(car.edge+legs.length-1)%legs.length];
        if(previous.right.control==="priority"&&priorityTurns.has(previous.turn))
          priorityTurns.get(previous.turn).completed++;
        const side=sideApproaches.get(previous.right.control+"/"+previous.turn);
        if(side)side.completed++;
      }
      if(lane.control==="priority"&&car.speed<.12&&car.dwell===0&&priorityTurns.has(turn)){
        const counters=priorityTurns.get(turn);
        if(car.turning)counters.insideWaitSamples++;
        else if(Math.abs(lane.length-car.d-vehicleTrafficLength[car.kind]/2-.35)<1)counters.lineWaitSamples++;
      }
      if(!car.turning&&car.speed<.12&&car.dwell===0){
        const side=sideApproaches.get(lane.control+"/"+turn);
        if(side){
          const toLine=lane.length-car.d-vehicleTrafficLength[car.kind]/2-.35;
          if(Math.abs(toLine)<1)side.stoppedAtLine++;
          else if(toLine>=1)side.stoppedInQueue++;
        }
      }
      observeProgression(car,vehicle,turn,state);
      observeStop(vehicle,lane.to,lane.id+"/"+lane.side,car.speed<.12&&car.dwell===0,state,queues,now);
      if(vehicle.stop?.seconds>=60&&Number.isInteger(now)&&now%10===0){
        vehicle.stop.lastScene={at:now,turn,station:round(lane.start+car.d),distanceToEnd:round(lane.length-car.d),
          reserved:car.reserved,changingLanes:Boolean(car.change),stagingLeft:Boolean(car.stagingLeft),
          vehiclesHere:nearbyCars(lane.road.id,lane.from===lane.road.from,lane.side),
          adjacentLane:lane.road.boulevard?nearbyCars(lane.road.id,lane.from===lane.road.from,
            lane.side==="right"?"left":"right"):undefined};
      }
    }
    vehicle.within25=!car.turning&&lane.length-car.d<=25;
    vehicle.crossings=car.crossings;vehicle.served=car.stopsServed;
  }
  for(const car of motorway.cars){
    const vehicle=vehicles.get(car)??{description:{fleet:"motorway",kind:car.kind,rider:Boolean(car.ride)}};
    vehicles.set(car,vehicle);
    if(!record)continue;
    // Include incoming A1 traffic while it shares a city approach with the local fleet.
    const link=car.active&&car.path.segments?.find(segment=>car.d>=segment.first&&car.d<=segment.last);
    if(!link||car.speed>=.12){finishStop(vehicle);continue;}
    const road=roads.get(link.roadId),junction=link.forward?road.to:road.from;
    const head=car.path.stops.find(stop=>stop.signal.junction===junction);
    const state=head?traffic.signals.vehicleColor(head.signal,now,head.turn):"uncontrolled";
    const laneId=road.id+(link.forward?">":"<")+"/"+link.side;
    observeStop(vehicle,junction,laneId,true,state,queues,now);
    if(vehicle.stop?.seconds>=60&&Number.isInteger(now)&&now%10===0){
      const station=link.start+(link.end-link.start)*(car.d-link.first)/(link.last-link.first);
      vehicle.stop.lastScene={at:now,station:round(station),distanceToEnd:round(link.last-car.d),
        turn:head?.turn,nextSignalDistance:head?round(head.d-car.d):undefined,
        vehiclesHere:nearbyCars(road.id,link.forward,link.side)};
    }
  }
}
function observeWalkers(now,record){
  for(const walker of traffic.pedestrians?.walkers??[]){
    const {stage,crossing}=walker,prior=walkerStages.get(walker),junction=crossing.junction;
    if(stage==="crossing"){
      assert.ok(heads.get(junction).every(head=>head.turns.every(turn=>
        traffic.signals.vehicleColor(head,now,turn)==="red")), `Vehicle signal open across an occupied zebra at ${junction} at ${now}s`);
      assert.ok(!traffic.junctionOccupied(junction)&&!motorway.junctionOccupied(junction),
        `Vehicle reservation or body at occupied crossing at ${junction} at ${now}s`);
      if(record)occupiedChecks++;
    }
    if(record){
      if(stage==="waiting"){
        if(prior!=="waiting"){pedCalls++;node(junction).pedestrianCalls++;}
        pedWaits.set(walker,(pedWaits.get(walker)??0)+dt);
      }else if(stage==="crossing"&&prior!=="crossing"){
        pedDepartures++;
        allPedWaits.push(pedWaits.get(walker)??0);
        pedWaits.delete(walker);
      }else if(stage==="depart"&&prior==="crossing"){
        pedCompleted++;node(junction).pedestrianCompletions++;
      }
    }
    walkerStages.set(walker,stage);
  }
}
// Match the scene's order. The motorway takes an elapsed delta and an absolute
// signal clock; the Cape service takes only the absolute clock and substeps internally.
for(let frame=0;frame<=(warmup+duration)*hz;frame++){
  const now=frame/hz,record=frame>warmup*hz;
  motorway.tick(frame?dt:0,now);
  traffic.tick(now);
  observeCars(now,record);
  observeWalkers(now,record);
}
let unfinishedStops=0;
for(const vehicle of vehicles.values()){
  if(!vehicle.stop)continue;
  unfinishedStops++;vehicle.stop.node.unfinishedStops++;finishStop(vehicle);
}
for(const elapsed of pedWaits.values())allPedWaits.push(elapsed);
const junctions=[...nodes.values()].sort((a,b)=>b.stoppedVehicleSeconds-a.stoppedVehicleSeconds||a.junction.localeCompare(b.junction));
const routeCoverage=[...routes].map(([route,{planned,observed,passages}])=>({
  route,passages,plannedApproaches:planned.size,observedApproaches:observed.size,
  unvisited:[...planned].filter(id=>!observed.has(id)),
}));
console.log(JSON.stringify({
  runtimeVersion:VERSION,planVersion:world.version,planSha256:createHash("sha256").update(plan).digest("hex"),
  seed:settings.seed,cityRide:Boolean(rider),warmupSeconds:warmup,observedSeconds:duration,sampleSeconds:dt,
  scope:"All Cape circuit vehicles and motorway entrants on shared city approaches; bus dwell excluded. Queues count stopped vehicles per directed lane. Durations are clipped to the observation interval, including unfinished waits.",
  capeVehicles:traffic.cars.length,motorwayVehicles:motorway.cars.length,
  capePassages:routeCoverage.reduce((sum,r)=>sum+r.passages,0),busServices,
  stoppedVehicleSeconds:round(junctions.reduce((sum,n)=>sum+n.stoppedVehicleSeconds,0)),unfinishedStops,
  stopDurationSeconds:distribution(allStopTimes),longestStops,
  consecutiveSignalThroughMovements:progression,
  priorityTurns:Object.fromEntries([...priorityTurns].map(([turn,counters])=>[turn,{
    completed:counters.completed,stoppedAtEntryLineVehicleSeconds:round(counters.lineWaitSamples*dt),
    stoppedInsideJunctionVehicleSeconds:round(counters.insideWaitSamples*dt),
  }])),
  sideApproaches:Object.fromEntries([...sideApproaches].map(([approach,counters])=>[approach,{
    completed:counters.completed,stoppedAtLineVehicleSeconds:round(counters.stoppedAtLine*dt),
    stoppedUpstreamVehicleSeconds:round(counters.stoppedInQueue*dt),
  }])),
  pedestrians:{calls:pedCalls,departures:pedDepartures,completed:pedCompleted,unfinishedWaits:pedWaits.size,
    curbWaitSeconds:distribution(allPedWaits),occupiedSamplesChecked:occupiedChecks},
  routeCoverage,
  junctions:junctions.map(n=>({
    junction:n.junction,stoppedVehicleSeconds:round(n.stoppedVehicleSeconds),
    stopSecondsByState:Object.fromEntries(Object.entries(n.stopSecondsByState).map(([k,v])=>[k,round(v)])),
    stopDurationSeconds:distribution(n.stopTimes),unfinishedStops:n.unfinishedStops,
    peakStoppedByLane:Object.fromEntries([...n.lanes].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))),
    pedestrianCalls:n.pedestrianCalls,pedestrianCompletions:n.pedestrianCompletions,
  })),
},null,2));
