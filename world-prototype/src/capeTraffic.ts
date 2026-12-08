import type {TurnSignal} from "./turnSignals.ts";
import {roadCurvature,type WheelMotion} from "./wheelMotion.ts";
import {capeCoreLocal} from "./capeCoreStreets.ts";
import {capeDistrictCircuit} from "./capeDistrictCircuits.ts";
import {planCapeJunctions,signalColor,type Signal,type Stop} from "./cityStreetFixtures.ts";
import {CAPE_WALK_LIFT,cityApproachCrossing} from "./cityPavement.ts";
import {capeLaneAllows,capeLaneLayout,capeLaneOffset,capeSolidApproach,capeStopBeforeCrossing,capeTurn,
  type CapeControl,type CapeLane,type CapeLaneVehicles,type CapeTurn} from "./capeRoadRules.ts";
import type {Road,V3,World} from "./contracts.ts";
import {clamp,mix,random,seedOf} from "./math.ts";
import {driverSpeedFactor} from "./driverSpeed.ts";
import {roadSections} from "./highwayStructures.ts";
import {locate,stations} from "./roadSampling.ts";
import type {Region} from "./region.ts";
import {Terrain} from "./terrain.ts";
import {planCapeParking} from "./capeSidewalk.ts";
import {coordinateCitySignals} from "./signalCoordination.ts";
import {capeSignalControl,type SignalRequest} from "./capeSignalControl.ts";
import {capeCrossingWalkers} from "./capeCrossingWalkers.ts";
import {capePedestrians} from "./capePedestrians.ts";
import {playerCrossingDetector} from "./crossingPlayer.ts";
import {conflictWindow,sweepMovement,type ConflictWindow,type MovementSweep} from "./capeMovementConflicts.ts";

export const vehicleTrafficLength={
  bus:10.5,taxi:4.55,police:4.72,sedan:4.55,wagon:4.72,
  van:5.30,ambulance:5.30,boxTruck:6.91,fireEngine:6.91,scooter:1.96,
};
export type TrafficVehicleKind=keyof typeof vehicleTrafficLength;

const serviceVehicles=["van","scooter","boxTruck","ambulance","fireEngine"] as const;
type Link={id:string;road:Road;from:string;to:string;a:V3;b:V3;dx:number;dz:number;run:number;
  entryX:number;entryZ:number;sample?:(station:number,offset:number)=>V3};
type Call={lane:string;at:number;stop:Stop};
type Route={name:string;lanes:string[];bus?:boolean;calls:Call[]};
export interface CapeTrafficPlan {routes:Route[]; responsive?:boolean; denseFleet?:boolean}

const key=(road:Road,start:boolean)=>road.id+(start?">":"<");
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const xz=(p:V3):[number,number]=>[p[0],p[2]];
function link(road:Road,start:boolean):Link{
  const points=start?road.points:[...road.points].reverse(),a=points[0],b=points.at(-1)!;
  const entry=points[1],before=points.at(-2)!;
  const first=run(a,entry),last=run(before,b);
  const base={id:key(road,start),road,from:start?road.from:road.to,to:start?road.to:road.from,a,b,
    dx:(b[0]-before[0])/last,dz:(b[2]-before[2])/last,entryX:(entry[0]-a[0])/first,entryZ:(entry[2]-a[2])/first};
  if(points.length===2)return {...base,run:first};
  const knots=stations(points),sections=roadSections(points),length=knots.at(-1)!;
  return {...base,run:length,sample:(station,offset)=>{
    const {index,f}=locate(knots,clamp(station,0,length));
    const a=sections[index],b=sections[index+1];
    return [mix(a.p[0]+a.nx*offset,b.p[0]+b.nx*offset,f),mix(a.p[1],b.p[1],f),
      mix(a.p[2]+a.nz*offset,b.p[2]+b.nz*offset,f)];
  }};
}
function links(roads:Road[]){
  const result=new Map<string,Link>();
  for(const r of roads){
    const curved=r.id.startsWith("cape-waterfront-avenue-")||r.id.startsWith("cape-waterfront-park-edge");
    if((!curved&&r.points.length!==2)||r.points.length<2||run(r.points[0],r.points.at(-1)!)<=24)continue;
    for(const start of r.oneWay?[true]:[true,false]){
      const l=link(r,start);result.set(l.id,l);
    }
  }
  return result;
}
const onLink=(l:Link,at:number,offset:number):V3=>l.sample?.(at,offset)??
  [l.a[0]+l.dx*at-l.dz*offset,mix(l.a[1],l.b[1],at/l.run),l.a[2]+l.dz*at+l.dx*offset];

// Palm Avenue and Parkside Drive meet at the coast and reconnect along
// the north avenue extension. Both directions use the surveyed streets.
function waterfrontCircuits(network:Map<string,Link>):Route[]{
  const roadIds=[
    "cape-waterfront-avenue-0>","cape-waterfront-avenue-1>",
    "cape-waterfront-park-edge-homes<","cape-waterfront-park-edge<",
    "cape-core-north-avenue-extension-outer-6<","cape-core-north-avenue-extension-outer-5<",
    "cape-core-north-avenue-extension-outer-4<","cape-core-north-avenue-extension-outer-3-east<",
    "cape-core-north-avenue-extension-outer-3<","cape-core-north-avenue-extension-outer-2<",
    "cape-core-north-avenue-extension-outer-1<","cape-core-north-avenue-extension-outer-0<",
  ];
  const reverse=roadIds.slice().reverse().map(id=>id.slice(0,-1)+(id.endsWith(">")?"<":">"));
  return [roadIds,reverse].flatMap((ids,index)=>{
    const chain=ids.map(id=>network.get(id));
    if(chain.some((road,i)=>!road||road.to!==chain[(i+1)%chain.length]?.from))return [];
    return [{name:index?"Palm Avenue ↺":"Palm Avenue ↻",lanes:ids,calls:[]}];
  });
}

export function applyCapeTraffic(world:World){
  const region=world.region;
  if(!region?.capeCorePreview||region.streetFixtures?.capeApproaches)return;
  const t=new Terrain(world.settings,world.earthworks).enableCache();
  const fixtures=region.streetFixtures??={signals:[],stops:[]};
  const controls=planCapeJunctions(region.roads,(x,z)=>t.surface(x,z));
  const junctions=new Set(controls.capeApproaches.map(a=>a.junction));
  fixtures.signals=[...fixtures.signals.filter(s=>!junctions.has(s.junction)),...controls.signals];
  fixtures.capeApproaches=controls.capeApproaches;
  fixtures.pedestrianCrossings=controls.pedestrianCrossings;
  fixtures.signs=controls.signs;
  coordinateCitySignals(region.roads,fixtures);
  const poles=[...controls.signals,...controls.signs,...controls.pedestrianCrossings.flatMap(c=>c.ends)];
  region.trees=region.trees.filter(([x,z])=>!poles.some(s=>Math.hypot(s.origin[0]-x,s.origin[2]-z)<1.55));
  if(region.capeTraffic)return;
  const roads=region.roads.filter(r=>r.id.startsWith("cape-core-"));
  const network=links(roads),nodes=new Map<string,[number,number]>(),out=new Map<string,Link[]>();
  for(const l of network.values()){
    nodes.set(l.from,capeCoreLocal(xz(l.a)));
    const list=out.get(l.from)??[];list.push(l);out.set(l.from,list);
  }
  const nodeAt=(u:number,v:number)=>[...nodes].find(([,p])=>Math.hypot(p[0]-u,p[1]-v)<.05)?.[0];
  function line(start:string,end:string){
    const target=nodes.get(end),origin=nodes.get(start);
    if(!target||!origin)return;
    const axis=Math.abs(origin[0]-target[0])<.05?1:0;
    const path:Link[]=[];
    for(let node=start;node!==end;){
      const origin=nodes.get(node)!;if(path.length>=20)return;
      const next=out.get(node)?.find(l=>{
        const p=nodes.get(l.to)!;
        return Math.abs(p[1-axis]-target[1-axis])<.05&&
          Math.abs(p[axis]-target[axis])<Math.abs(origin[axis]-target[axis])-.05;
      });
      if(!next)return;
      path.push(next);node=next.to;
    }
    return path;
  }
  function circuit(u:number,v:number,U:number,V:number){
    const corners=[nodeAt(u,v),nodeAt(U,v),nodeAt(U,V),nodeAt(u,V)];
    if(corners.some(p=>!p))return;
    const paths=corners.map((p,i)=>line(p!,corners[(i+1)%4]!));
    if(paths.some(p=>!p?.length))return;
    return paths as Link[][];
  }
  const surveys=[
    {name:"C1",bus:true,box:[-501.7,-263.2,-111.7,263.2]},
    {name:"C2",bus:true,box:[-111.7,-263.2,106,263.2]},
    {name:"Trg",bus:false,box:[-371.7,-177.2,-241.7,177.2]},
    {name:"Zapad",bus:false,box:[-501.7,-177.2,-371.7,177.2]},
    {name:"Sever",bus:false,box:[-501.7,-263.2,-111.7,-91.2]},
    {name:"Jug",bus:false,box:[-501.7,91.2,0,263.2]},
    {name:"Istok",bus:false,box:[0,-91.2,300,91.2]},
    {name:"Poslovni kvart",bus:false,box:[-241.7,-177.2,0,177.2]},
    {name:"Glavna ulica",bus:false,box:[-241.7,0,203,91.2]},
    {name:"Centar",bus:false,box:[-501.7,-91.2,106,91.2]},
    {name:"Krunski trg",bus:false,box:[-371.7,-91.2,-241.7,91.2]},
    {name:"Unutrašnji centar",bus:false,box:[-111.7,-177.2,106,177.2]},
  ] as const;
  const routes:Route[]=[],usedStops=new Map<string,Call>();
  for(const {name,bus,box} of surveys){
    const layout=capeDistrictCircuit(name,line)??circuit(box[0],box[1],box[2],box[3]);if(!layout)continue;
    const reversed=[...layout].reverse().map(side=>[...side].reverse().map(l=>network.get(key(l.road,l.from!==l.road.from))));
    const variants=reversed.every(side=>side.every(l=>l!==undefined))?[layout,reversed as Link[][]]:[layout];
    for(const [direction,sides] of variants.entries()){
      const calls:Call[]=[];
      if(bus)for(const side of sides){
        const candidates=[...side].sort((a,b)=>rank(a)-rank(b));
        function rank(l:Link){
          return (l.road.boulevard?0:2)+Math.abs(l.a[1]-l.b[1])/l.run*12-Math.min(l.run,150)/200;
        }
        const l=candidates[0];
        let call=usedStops.get(l.id);
        if(!call){
          const at=l.run*.50,curb=onLink(l,at,l.road.width/2+1.70);
          const origin:V3=[curb[0],t.surface(curb[0],curb[2])+CAPE_WALK_LIFT,curb[2]];
          call={lane:l.id,at,stop:{origin,yaw:Math.atan2(l.dz,l.dx),roadId:l.road.id}};
          usedStops.set(l.id,call);
        }
        calls.push(call);
      }
      routes.push({name:name+(direction?"↺":"↻"),bus,calls,lanes:sides.flat().map(l=>l.id)});
    }
  }
  if(!routes.length)return;
  const stops=[...usedStops.values()].map(c=>c.stop);
  planCapeParking(roads,new Set([...fixtures.stops,...stops].map(stop=>stop.roadId)));
  fixtures.stops.push(...stops);
  region.trees=region.trees.filter(p=>!stops.some(s=>{
      const dx=p[0]-s.origin[0],dz=p[1]-s.origin[2],c=Math.cos(s.yaw),q=Math.sin(s.yaw);
      return Math.abs(dx*c+dz*q)<3.8&&Math.abs(dz*c-dx*q)<1.7;
    }));
  region.capeTraffic={routes,responsive:true,denseFleet:true};
}

type Lane=Link&{side:CapeLane;start:number;end:number;length:number;signal?:Signal;control?:CapeControl;
  leftHold?:number;cars:Set<Car>};
type Leg={right:Lane;left?:Lane;turn:CapeTurn;turnLane:CapeLane};
type Movement={length:number;points:V3[];stations:number[];leftHold?:number};
type Trip={name:string;legs:Leg[];calls:Map<string,number>;bus?:boolean};
type LaneChange={target:Lane;start:number;end:number};
type Car={kind:TrafficVehicleKind;trip:Trip;edge:number;d:number;speed:number;wheelDistance:number;turning:boolean;dwell:number;
  braking:boolean;served:boolean;pace:number;reserved:boolean;stopsServed:number;crossings:number;paint:string;
  response:number;readyTime:number;acceleration:number;speedFactor?:number;lane:Lane;change?:LaneChange;stopSince?:number;stagingLeft?:boolean;
  lateralBias:number;driftPhase:number;driftFreq:number;stopGap:number;stopLineBias:number};
const lengthOf=(kind:TrafficVehicleKind)=>vehicleTrafficLength[kind];
const standstillGap=2.35;
const zebraHalfDepth=1.45;
const bodyWidth=(kind:TrafficVehicleKind)=>kind==="scooter"?.8:
  kind==="bus"||kind==="boxTruck"||kind==="fireEngine"?2.55:
  kind==="van"||kind==="ambulance"?2.15:1.98;
const bodySampleHalf=(kind:TrafficVehicleKind)=>kind==="scooter"?.65:kind==="bus"?3.12:Math.max(1.37,lengthOf(kind)*.3);
function wantSpeed(car:Car,lane:Lane){
  const limit=lane.road.boulevard?12.3:9.5;
  if(car.kind==="bus")return 8.3;
  if(car.kind==="boxTruck")return 9.2;
  return car.speedFactor===undefined?Math.min(limit,car.pace):limit*car.speedFactor;
}
const paintColors=["#f0ece3","#9fabae","#485259","#263336","#59303e","#a43738","#6d4130",
  "#30675e","#537b95","#314963","#c9b78f","#838271","#b47146","#706280"];

function laneOffset(lane:Lane,at:number){
  const forward=lane.from===lane.road.from;
  return capeLaneOffset(lane.road,lane.side,forward?at:lane.run-at,forward);
}
const onLane=(lane:Lane,at:number)=>onLink(lane,at,laneOffset(lane,at));

function movement(a:Lane,b:Lane,leftHold?:number):Movement{
  const entry=onLane(a,a.end),p=leftHold===undefined?entry:onLane(a,a.end+leftHold),q=onLane(b,b.start);
  const u=q[0]-p[0],v=q[2]-p[2],cross=a.dx*b.entryZ-a.dz*b.entryX;
  let inHandle=run(p,q)/3,outHandle=inHandle;
  if(Math.abs(cross)>.25){
    // Meet the lane tangents on undivided streets to keep the rear clear of
    // oncoming traffic. At divided avenues the inside curb projects farther
    // into the turn, so a long vehicle needs the existing wider sweep.
    const rightHandle=a.road.boulevard||b.road.boulevard?1.18:.97;
    const handleRatio=cross>0?rightHandle:.61;
    inHandle=Math.max(2,handleRatio*(u*b.entryZ-v*b.entryX)/cross);
    outHandle=Math.max(2,handleRatio*(a.dx*v-a.dz*u)/cross);
  }
  const c:V3=[p[0]+a.dx*inHandle,p[1],p[2]+a.dz*inHandle];
  const d:V3=[q[0]-b.entryX*outHandle,q[1],q[2]-b.entryZ*outHandle];
  const points:V3[]=leftHold===undefined?[]:[entry],stations=[0];
  const steps=Math.abs(cross)>.25?48:28;
  for(let i=0;i<=steps;i++){
    const f=i/steps,k=1-f;
    const point=p.map((v,j)=>v*k*k*k+3*c[j]*k*k*f+3*d[j]*k*f*f+q[j]*f*f*f) as V3;
    if(points.length)stations.push(stations.at(-1)!+run(points.at(-1)!,point));
    points.push(point);
  }
  return {points,stations,length:stations.at(-1)!,leftHold};
}
function turnPoint(path:Movement,d:number):V3{
  d=clamp(d,0,path.length);
  const at=path.stations.findIndex((s,i)=>i>0&&s>=d);
  const a=path.points[at-1],b=path.points[at],f=(d-path.stations[at-1])/(path.stations[at]-path.stations[at-1]);
  return a.map((n,k)=>mix(n,b[k],f)) as V3;
}

export function capeTrafficService(region:Region,roadSurface:(x:number,z:number)=>number,
  junctionBlocked?:(junction:string)=>boolean,otherVehicles?:CapeLaneVehicles,
  otherSignalRequests?:(request:SignalRequest)=>void,seed="cape core"){
  if(!region.capeTraffic)return;
  const signals=region.capeTraffic.responsive&&region.streetFixtures?capeSignalControl(region.streetFixtures):undefined;
  const crossings=region.streetFixtures?.pedestrianCrossings??[];
  let pedestrians=signals&&crossings.length
    ?capePedestrians(region.roads,crossings,seed)??capeCrossingWalkers(crossings,undefined,region.streetFixtures?.stops)
    :undefined;
  const player=playerCrossingDetector(crossings);
  if(pedestrians)signals!.setPedestrianDetector(node=>({
    waiting:!!pedestrians?.waiting(node)||player.waiting(node),
    crossing:!!pedestrians?.occupied(node)||player.occupied(node),
  }));
  const vehicleColor=signals?.vehicleColor??signalColor;
  const network=links(region.roads),laneMap=new Map<string,Lane>();
  const roadsAt=new Map<string,Parameters<typeof cityApproachCrossing>[1]>();
  for(const road of region.roads)for(const start of [true,false]){
    const node=start?road.from:road.to;
    const a=start?road.points[0]:road.points.at(-1),b=start?road.points[1]:road.points.at(-2);
    if(!a||!b)continue;
    const length=run(a,b);
    if(length<.1)continue;
    const list=roadsAt.get(node)??[];
    list.push({road,dx:(b[0]-a[0])/length,dz:(b[2]-a[2])/length,length});roadsAt.set(node,list);
  }
  const heads=new Map(region.streetFixtures?.signals.map(s=>[s.roadId+"/"+s.junction,s]));
  const approaches=new Map(region.streetFixtures?.capeApproaches?.map(a=>[a.roadId+"/"+a.junction,a]));
  const lane=(id:string,side:CapeLane)=>{
    const laneId=id+"/"+side,saved=laneMap.get(laneId);if(saved)return saved;
    const l=network.get(id)!;
    function trim(node:string){
      const arms=roadsAt.get(node)!;
      const own=arms.find(a=>a.road===l.road)!;
      const crossing=cityApproachCrossing(own,arms);
      if(crossing!==undefined)return crossing+capeStopBeforeCrossing;
      const need=Math.max(7.5,...arms.map(a=>a.road.width/2+3.7));
      return Math.min(l.run*.32,need);
    }
    const start=trim(l.from),end=l.run-trim(l.to);
    const approach=l.road.id+"/"+l.to;
    const control=approaches.get(approach)?.control,signal=heads.get(approach);
    const opposing=control==="priority"&&!signal&&!l.road.boulevard&&roadsAt.get(l.to)?.some(a=>
      !a.road.boulevard&&a.dx*l.dx+a.dz*l.dz>.99&&approaches.get(a.road.id+"/"+l.to)?.control==="priority");
    const result:Lane={...l,side,start,end,length:end-start,signal,
      control,leftHold:opposing?l.run-end-.8:undefined,cars:new Set()};
    laneMap.set(laneId,result);return result;
  };
  const divided=(l:Lane,node:string)=>capeLaneLayout(l.road,node===l.road.from).divider!==undefined;
  const waterfront=waterfrontCircuits(network);
  const routes:Trip[]=[...region.capeTraffic.routes,...waterfront].filter(route=>route.lanes.length>1&&route.lanes.every(id=>network.has(id)))
    .map(({name,lanes:ids,calls,bus})=>{
      const lanes=ids.map(id=>lane(id,"right"));
      const legs:Leg[]=lanes.map((right,i)=>{
        const next=lanes[(i+1)%lanes.length];
        const left=right.road.boulevard?lane(right.id,"left"):undefined;
        const turn=capeTurn(right.dx,right.dz,next.entryX,next.entryZ);
        return {right,left,turn,turnLane:turn==="left"?"left":"right"};
      });
      for(const [i,leg] of legs.entries())if(leg.turn==="through"){
        let distance=0;
        for(let hop=1;hop<=2;hop++){
          const ahead=legs[(i+hop)%legs.length];
          if(!divided(ahead.right,ahead.right.from)||!divided(ahead.right,ahead.right.to))break;
          distance+=ahead.right.length;
          if(distance>105)break;
          if(ahead.turn==="through")continue;
          if(ahead.turn==="left")leg.turnLane="left";
          break;
        }
      }
      return {name,legs,bus,calls:new Map(calls.map(c=>[c.lane,c.at-lane(c.lane,"right").start]))};
  });
  const cars:Car[]=[],reserved=new Map<string,Set<Car>>();
  const rng=random(seedOf(seed,"traffic")),colors=random(seedOf(seed,"car paint"));
  const choices=random(seedOf(seed,"driver choices"));
  const varyDrivers=region.capeTraffic.denseFleet===true;
  const departures=new Map<Lane,{trip:Trip;edge:number;turn:CapeTurn;out:Lane}[]>();
  if(varyDrivers)for(const trip of routes)for(const [edge,leg] of trip.legs.entries()){
    const out=trip.legs[(edge+1)%trip.legs.length].right;
    const options=departures.get(leg.right)??[];
    if(!options.some(option=>option.out===out))options.push({trip,edge,turn:leg.turn,out});
    departures.set(leg.right,options);
  }
  const current=(c:Car)=>c.lane;
  const leg=(c:Car)=>c.trip.legs[c.edge];
  const inbound=new Map<string,Lane[]>();
  for(const lane of laneMap.values()){
    const lanes=inbound.get(lane.to)??[];
    lanes.push(lane);inbound.set(lane.to,lanes);
  }
  function indexLanes(){
    for(const lane of laneMap.values())lane.cars.clear();
    for(const car of cars){
      if(car.turning)continue;
      car.lane.cars.add(car);
      car.change?.target.cars.add(car);
    }
  }
  const vehiclesOnLane:CapeLaneVehicles=(roadId,forward,side)=>{
    const lane=laneMap.get(roadId+(forward?">":"<")+"/"+side);
    if(!lane)return [];
    return Array.from(lane.cars,car=>({station:lane.start+car.d,speed:car.speed,length:lengthOf(car.kind)}));
  };
  const otherLaneVehicles=(lane:Lane)=>otherVehicles?.(lane.road.id,lane.from===lane.road.from,lane.side)??[];
  const busStop=(c:Car)=>c.kind==="bus"&&!c.served?c.trip.calls.get(c.lane.id):undefined;
  function next(c:Car){
    const l=current(c),{turn}=leg(c),b=c.trip.legs[(c.edge+1)%c.trip.legs.length];
    if(!b.left||!divided(b.right,b.right.from))return b.right;
    if(turn==="left"||(turn==="through"&&l.side==="left"))return b.left;
    return b.right;
  }
  function chooseDeparture(car:Car){
    if(!varyDrivers||car.kind==="bus")return;
    const approach=leg(car),lane=car.lane,options=departures.get(approach.right);
    if(!options||options.length<2)return;
    const leftTrim=lane.side==="left"?14:0;
    const canChange=lane.length>capeSolidApproach+leftTrim+Math.max(31,car.speed*2+10);
    const candidates=options.filter(option=>!divided(lane,lane.to)||canChange||capeLaneAllows(lane.side,option.turn));
    if(!candidates.length)return;
    const weight=(turn:CapeTurn)=>turn==="through"?2.4:1;
    let draw=choices()*candidates.reduce((sum,option)=>sum+weight(option.turn),0);
    for(const option of candidates){
      draw-=weight(option.turn);
      if(draw>=0)continue;
      car.trip=option.trip;car.edge=option.edge;
      break;
    }
  }
  const movements=new Map<string,Movement>();
  const oncomingSweeps=new Map<Lane,Set<MovementSweep>>();
  const leftRefuges=new Map<Lane,Map<TrafficVehicleKind,number|undefined>>();
  function leftHoldFor(car:Car){
    const lane=car.lane,limit=lane.leftHold;
    if(limit===undefined||leg(car).turn!=="left")return;
    const minimum=capeStopBeforeCrossing+zebraHalfDepth+.35+lengthOf(car.kind)/2;
    if(limit<=minimum)return;
    const cache=leftRefuges.get(lane)??new Map<TrafficVehicleKind,number|undefined>();
    if(cache.has(car.kind))return cache.get(car.kind);
    let opposing=oncomingSweeps.get(lane);
    if(!opposing){
      opposing=new Set();
      const samples=varyDrivers?[...new Map(cars.map(other=>[other.kind,other])).values()]:cars;
      const itineraries=varyDrivers?routes:undefined;
      const swept=new Set<string>();
      for(const other of samples)for(const trip of itineraries??[other.trip])for(const [edge,approach] of trip.legs.entries()){
        const incoming=approach.right;
        if(incoming.to!==lane.to||incoming.control!=="priority"||approach.turn==="left"||
          incoming.dx*lane.dx+incoming.dz*lane.dz>=-.99)continue;
        const out=trip.legs[(edge+1)%trip.legs.length].right;
        const id=other.kind+"/"+incoming.id+"/"+out.id;
        if(swept.has(id))continue;
        swept.add(id);
        opposing.add(sweep({...other,trip,edge,lane:incoming}));
      }
      oncomingSweeps.set(lane,opposing);
    }
    // Choose a straight waiting pocket that clears the zebra and the rear swing of
    // every opposing vehicle on this route, including its longest scheduled bus.
    const entry=sweepMovement(limit,lengthOf(car.kind),bodyWidth(car.kind),bodySampleHalf(car.kind),
      d=>onLane(lane,lane.end+d));
    let lastClear=0;
    for(const foot of entry.footprints){
      const sample={...entry,footprints:[foot]};
      if([...opposing].some(path=>conflictWindow(sample,path)))break;
      lastClear=foot.station;
    }
    const hold=lastClear>minimum?lastClear:undefined;
    cache.set(car.kind,hold);leftRefuges.set(lane,cache);
    return hold;
  }
  function path(c:Car){
    const a=current(c),b=next(c),hold=leftHoldFor(c),id=a.id+a.side+"/"+b.id+b.side+(hold===undefined?"":"/"+hold);
    let turn=movements.get(id);
    if(!turn){turn=movement(a,b,hold);movements.set(id,turn);}
    return turn;
  }
  function onMovement(car:Car,turn:Movement,d:number,staging=false):V3{
    const l=car.lane;
    if(d<0||staging)return onLane(l,l.end+d);
    const target=next(car);
    return d<=turn.length?turnPoint(turn,d):onLane(target,target.start+d-turn.length);
  }
  const sweeps=new WeakMap<Movement,Map<string,MovementSweep>>();
  function sweep(car:Car,staging=false){
    const turn=path(car),length=lengthOf(car.kind),width=bodyWidth(car.kind);
    const key=length+"/"+width+(staging?"/entry":"");
    const variants=sweeps.get(turn)??new Map<string,MovementSweep>();
    let result=variants.get(key);
    if(!result){
      result=sweepMovement(staging?turn.leftHold!:turn.length,length,width,bodySampleHalf(car.kind),
        d=>onMovement(car,turn,d,staging));
      variants.set(key,result);sweeps.set(turn,variants);
    }
    return result;
  }
  const conflicts=new WeakMap<MovementSweep,WeakMap<MovementSweep,ConflictWindow|null>>();
  function remainingConflict(car:Car,other:Car,staging=false,otherStaging=other.stagingLeft){
    const a=sweep(car,staging),b=sweep(other,otherStaging);
    const pairs=conflicts.get(a)??new WeakMap<MovementSweep,ConflictWindow|null>();
    let window=pairs.get(b);
    if(window===undefined){
      const merge=!staging&&!otherStaging&&next(car)===next(other)&&sideStreet(car.lane);
      window=conflictWindow(a,b,merge)??null;
      pairs.set(b,window);conflicts.set(a,pairs);
    }
    const aProgress=car.turning?car.d:0,bProgress=other.turning?other.d:0;
    return window&&aProgress<=window.last&&bProgress<=window.otherLast?window:undefined;
  }
  const stopAt=(car:Car,lane:Lane)=>Math.max(0,lane.length-lengthOf(car.kind)/2-.35+car.stopLineBias);
  function spawn(trip:Trip,kind:TrafficVehicleKind,phase:number,additional=false,byDistance=false){
    let start=Math.floor(phase*trip.legs.length),station:number|undefined;
    if(byDistance){
      station=phase*trip.legs.reduce((sum,leg)=>sum+leg.right.length,0);
      start=0;
      while(start<trip.legs.length-1&&station>=trip.legs[start].right.length)station-=trip.legs[start++].right.length;
    }
    for(let offset=0;offset<trip.legs.length;offset++){
      const edge=(start+offset)%trip.legs.length;
      const {right,left,turnLane}=trip.legs[edge];
      const d=offset===0&&station!==undefined?clamp(station,4,right.length-4):
        right.length*(additional ? .22+rng()*.55 : .31+rng()*.34);
      const served=d>(trip.calls.get(right.id)??Infinity);
      const lane=turnLane==="left"&&left&&(kind!=="bus"||served||!trip.calls.has(right.id))?left:right;
      if(cars.some(c=>current(c)===lane&&Math.abs(c.d-d)<11.5))continue;
      const maxBias=kind==="scooter"?.42:kind==="bus"||kind==="boxTruck"?.14:.26;
      const lateralBias=(rng()*2-1)*maxBias;
      const driftPhase=rng()*Math.PI*2;
      const driftFreq=.085+rng()*.075;
      const stopGap=standstillGap+(rng()-.38)*1.55;
      const stopLineBias=(rng()-.78)*.85;
      cars.push({kind,trip,edge,lane,d,speed:4,wheelDistance:d,turning:false,dwell:0,braking:false,served,pace:9+rng()*4,
        reserved:false,stopsServed:0,crossings:0,speedFactor:varyDrivers?driverSpeedFactor(choices()):undefined,
        paint:paintColors[Math.floor(colors()*paintColors.length)],
        response:.32+rng()*1.07,readyTime:0,acceleration:kind==="bus"?1.25+rng()*.28:1.4+rng()*.83,
        lateralBias,driftPhase,driftFreq,stopGap,stopLineBias});return;
    }
  }
  const loops=new Set(waterfront.map(route=>route.name));
  const cityRoutes=routes.filter(trip=>!loops.has(trip.name));
  routes.filter(trip=>loops.has(trip.name)).forEach((trip,i)=>{
    for(let j=0;j<7;j++)spawn(trip,j%4===0?"wagon":"sedan",(j+.17+.41*i)/7,false,true);
  });
  cityRoutes.forEach((trip,i)=>{
    if(trip.bus){spawn(trip,"bus",.14);spawn(trip,"bus",.645);}
    const count=trip.bus?4:6;
    for(let j=0;j<count;j++){
      const regular=(i+j*3)%7===0?"taxi":(i+j)%4===0?"wagon":"sedan";
      const kind=j===0?serviceVehicles[i%serviceVehicles.length]:regular;
      spawn(trip,kind,(j+.2+i*.31)/count%1);
    }
    if([1,5,10,15].includes(i))spawn(trip,"police",.35+i*.025);
  });
  if(region.capeTraffic.responsive)cityRoutes.forEach((trip,i)=>{
    const count=Math.round(trip.legs.length/4);
    for(let j=0;j<count;j++){
      const kind=(i+j)%7===0?"taxi":j%3===0?"wagon":"sedan";
      spawn(trip,kind,(j+.46+(i%7)*.069)/count,true);
    }
  });
  if(region.capeTraffic.denseFleet)cityRoutes.forEach((trip,i)=>{
    if(trip.bus)spawn(trip,"bus",.36);
    const kind=i%5===0?"boxTruck":i%3===0?"van":i%2===0?"scooter":"wagon";
    spawn(trip,kind,(i*.37+.09)%1,true);
  });
  indexLanes();
  function release(car:Car){
    const node=current(car).to,traffic=reserved.get(node)!;
    traffic.delete(car);if(!traffic.size)reserved.delete(node);
    car.reserved=false;
  }
  function lanePathsConflict(car:Car,other:Car){
    const a=current(car),b=next(car),p=current(other),q=next(other);
    const turn=leg(car).turn,otherTurn=leg(other).turn;
    if(b===q)return a!==p||turn!=="through"||otherTurn!=="through";
    if(a.road===p.road&&a.from===p.from&&a!==p&&b.road===q.road&&b!==q)
      return turn!=="through"||otherTurn!=="through";
    return a.dx*p.dx+a.dz*p.dz>=-.95||turn==="left"||otherTurn==="left";
  }
  const sideStreet=(lane:Lane)=>lane.control==="stop"||lane.control==="yield";
  function conflictOnEntry(car:Car,other:Car,stagingLeft=false){
    if(sideStreet(car.lane)||sideStreet(other.lane)||car.lane.signal?.turns&&other.lane.signal?.turns)
      return Boolean(remainingConflict(car,other,stagingLeft));
    const opposing=car.lane.dx*other.lane.dx+car.lane.dz*other.lane.dz<-.99;
    if(opposing&&(stagingLeft&&leg(other).turn!=="left"||other.stagingLeft&&leg(car).turn!=="left"))return false;
    if(opposing&&(leg(car).turn==="left"||leg(other).turn==="left"))
      return Boolean(remainingConflict(car,other,false,false));
    if(opposing&&(leg(car).turn==="right"||leg(other).turn==="right"))return Boolean(remainingConflict(car,other));
    return lanePathsConflict(car,other);
  }
  function canShare(car:Car,other:Car,stagingLeft=false){
    if(car.lane!==other.lane){
      if(!conflictOnEntry(car,other,stagingLeft))return true;
      const side=sideStreet(car.lane)?car:other,main=side===car?other:car;
      if(stagingLeft||!sideStreet(side.lane)||main.lane.control!=="priority"||main.turning||
        main.stagingLeft||!downstreamClear(side))return false;
      const conflict=remainingConflict(side,main);
      return !!conflict&&priorityGapClear(side,main,conflict);
    }
    // A left-turn refuge has room for one driver waiting for opposing traffic.
    if(other.stagingLeft)return false;
    if(stagingLeft)return other.turning&&!remainingConflict(car,other,true);
    if(path(car)!==path(other))return other.turning&&!remainingConflict(car,other);
    const advance=other.turning?car.lane.length+other.d:other.d;
    return advance-car.d>(lengthOf(car.kind)+lengthOf(other.kind))/2+3.5+
      Math.max(0,car.speed*.6-other.speed*.25);
  }
  function downstreamClear(car:Car,precedingSpace=0){
    const lane=next(car);
    const size=lengthOf(car.kind);
    // The outgoing lane starts beyond the zebra. Reserve enough room for the
    // entire arriving body to clear the stripes, even if the queue never moves.
    const exitBuffer=sideStreet(car.lane)
      ?standstillGap+Math.max(0,size/2+zebraHalfDepth+.35-capeStopBeforeCrossing)
      :6;
    const room=size/2+exitBuffer+precedingSpace;
    for(const other of lane.cars)if(other!==car&&other.d-lengthOf(other.kind)/2<=room)return false;
    return otherLaneVehicles(lane).every(other=>other.station-lane.start-other.length/2>room);
  }
  function mustYield(car:Car,seconds:number){
    const a=current(car);
    if(a.signal?.turns)return false;
    const turn=leg(car).turn;
    for(const p of inbound.get(a.to)??[])for(const other of p.cars){
      if(other===car||other.change||!legalLane(other)||busStop(other)!==undefined)continue;
      const priority=sideStreet(a)&&p.control==="priority";
      const earlierStop=a.control==="stop"&&p.control==="stop"&&other.stopSince!==undefined&&other.stopSince<car.stopSince!;
      const wideRight=turn==="right"&&leg(other).turn==="through"&&a.control==="priority"&&p.control==="priority"&&
        a.dx*p.dx+a.dz*p.dz<-.99;
      const opposing=a.control!=="stop"&&p.control!=="stop"&&!(a.control==="priority"&&p.control==="yield")&&
        turn==="left"&&leg(other).turn!=="left"&&a.dx*p.dx+a.dz*p.dz<-.95;
      if(!priority&&!earlierStop&&!opposing&&!wideRight)continue;
      if(p.signal&&vehicleColor(p.signal,seconds,leg(other).turn)!=="green")continue;
      if(!downstreamClear(other))continue;
      // A following vehicle may have a different, conflicting turn. It can
      // approach the junction only after any stopped leader has a usable exit.
      if([...p.cars].some(ahead=>ahead.d>other.d&&(!priority||
        ahead.speed<.12&&!ahead.reserved&&!downstreamClear(ahead))))continue;
      // The apparent head of a through queue cannot reach the intersection while
      // a left turn from that same lane waits inside it for the oncoming driver.
      const owners=reserved.get(a.to);
      if(owners&&[...owners].some(owner=>owner!==other&&owner.lane===p&&owner.stagingLeft))continue;
      if(priority){
        const overlap=remainingConflict(car,other);
        if(overlap&&!priorityGapClear(car,other,overlap))return true;
        continue;
      }
      let distance=Math.max(0,stopAt(other,p)-other.d);
      let clearAt:number;
      if(sideStreet(a)||wideRight||opposing&&a.control==="priority"){
        const overlap=remainingConflict(car,other);
        if(!overlap)continue;
        clearAt=overlap.last;
        if(opposing&&a.control==="priority")
          distance=Math.max(0,p.length-other.d+overlap.otherFirst);
      }else{
        if(!lanePathsConflict(car,other))continue;
        clearAt=path(car).length+lengthOf(car.kind)/2;
      }
      const arrival=distance/Math.max(other.speed,wantSpeed(other,p)*.8);
      if(arrival<=clearanceTime(car,clearAt))return true;
    }
    return false;
  }
  const legalLane=(car:Car)=>!divided(car.lane,car.lane.to)||capeLaneAllows(car.lane.side,leg(car).turn);
  const endOfMerge=(lane:Lane,stop:number|undefined)=>
    Math.min(lane.length-capeSolidApproach,stop===undefined?Infinity:stop-1);
  function crossingSpeed(car:Car){
    const target=next(car);
    return leg(car).turn==="through"?Math.min(wantSpeed(car,car.lane),wantSpeed(car,target)):
      car.kind==="bus"||car.kind==="boxTruck"?4.8:5.7;
  }
  function travelTime(distance:number,start:number,pace:number,acceleration:number){
    if(distance<=0)return 0;
    const accelerating=(pace-start)/acceleration,run=accelerating*(start+pace)/2;
    return distance<run?(Math.sqrt(start*start+2*acceleration*distance)-start)/acceleration:
      accelerating+(distance-run)/Math.max(.01,pace);
  }
  function priorityGapClear(car:Car,other:Car,overlap:ConflictWindow){
    const run=other.turning?0:Math.max(0,other.lane.length-other.d),cruise=Math.max(other.speed,wantSpeed(other,other.lane));
    const arrival=travelTime(run,other.speed,cruise,other.acceleration);
    const pace=Math.max(crossingSpeed(other),Math.sqrt(Math.max(0,other.speed**2-5.1*run)));
    const entrySpeed=Math.min(Math.sqrt(other.speed**2+2*other.acceleration*run),pace);
    const reaches=(station:number)=>arrival+travelTime(station-(other.turning?other.d:0),entrySpeed,pace,1.85);
    if(!overlap.merge)return clearanceTime(car,overlap.last)<reaches(overlap.otherFirst);
    // During a merge the contact point moves down the common path. Check the
    // rear clears each position before the priority vehicle can get there.
    if(overlap.merge.some(p=>(!car.turning||p.clear>=car.d)&&clearanceTime(car,p.clear)>=reaches(p.station)))return false;
    const closing=Math.max(0,pace-crossingSpeed(car));
    const followingRoom=(lengthOf(car.kind)+lengthOf(other.kind))/2+standstillGap+pace*.5+closing**2/(2*car.acceleration);
    return clearanceTime(car,path(car).length+followingRoom)<reaches(path(other).length);
  }
  // A priority driver can keep approaching a usable gap. Keep the actual body
  // outside every uncleared contact if the admitted vehicle slows unexpectedly.
  function priorityMovementLimit(car:Car){
    let room=Infinity,pace=Infinity;
    if(car.reserved&&car.lane.control==="priority")for(const side of reserved.get(car.lane.to)??[]){
      if(!sideStreet(side.lane))continue;
      const overlap=remainingConflict(side,car);
      if(!overlap)continue;
      const first=overlap.merge?.find(p=>!side.turning||p.clear>=side.d)?.station??overlap.otherFirst;
      const distance=Math.max(0,(car.turning?0:car.lane.length)+first-car.d);
      room=Math.min(room,distance);
      if(!downstreamClear(side)||!priorityGapClear(side,car,overlap))pace=Math.min(pace,Math.sqrt(5.1*distance));
    }
    return {room,pace};
  }
  function clearanceTime(car:Car,station:number){
    const pace=crossingSpeed(car),start=Math.min(car.speed,pace);
    const acceleration=car.turning?1.85:Math.min(1.85,car.acceleration);
    const distance=Math.max(0,(car.turning?0:car.lane.length)-car.d+station);
    const restart=car.speed<.12&&!car.turning?Math.max(0,car.response-(sideStreet(car.lane)?car.readyTime:0)):0;
    return restart+travelTime(distance,start,pace,acceleration)+.65;
  }
  function tryLaneChange(car:Car,target:Lane,end:number){
    if(car.d<5||car.d>end-1e-6)return;
    const distance=Math.min(end-car.d,Math.max(7,car.speed*1.65));
    if(distance<6.9)return;
    const size=lengthOf(car.kind),duration=1.65;
    const tooClose=(delta:number,length:number,speed:number,gap=3)=>Math.abs(delta)+1e-6<
      (size+length)/2+gap+Math.max(0,Math.sign(delta)*(car.speed-speed))*duration;
    if(car.d<size+12)for(const other of reserved.get(target.from)??[])if(other!==car&&next(other)===target)return;
    for(const other of target.cars){
      if(other===car)continue;
      // A merging follower already tracks our rear bumper in both lanes, whether
      // it is joining us or leaving our lane. It needs the leader to move first.
      const followingMerge=other.d<car.d&&(other.lane===car.lane&&other.change?.target===target||
        other.lane===target&&other.change?.target===car.lane);
      if(tooClose(other.d-car.d,lengthOf(other.kind),other.speed,followingMerge?standstillGap:3))return;
    }
    if(otherLaneVehicles(target).some(other=>tooClose(other.station-target.start-car.d,other.length,other.speed)))return;
    car.change={target,start:car.d,end:car.d+distance};
    target.cars.add(car);
  }
  function slowerAhead(car:Car,lane:Lane,lookAhead:number){
    const pace=wantSpeed(car,lane);
    for(const ahead of lane.cars)if(ahead.d>car.d&&ahead.d-car.d<lookAhead&&
      Math.min(ahead.speed+1.6,wantSpeed(ahead,lane))<pace-1.1)return true;
    return otherLaneVehicles(lane).some(ahead=>{
      const gap=ahead.station-lane.start-car.d;
      return gap>0&&gap<lookAhead&&ahead.speed<pace-1.6;
    });
  }
  function laneChoice(car:Car,approach:Leg,stop:number|undefined,mergeEnd:number){
    if(!approach.left||stop!==undefined||approach.turn==="right")return approach.right;
    if(approach.turnLane==="left"&&divided(car.lane,car.lane.to))return approach.left;
    if(car.kind==="bus"||car.lane.road.boulevard?.taper||approach.turn!=="through")return approach.right;
    const room=mergeEnd-car.d;
    if(car.lane.side==="left")
      return slowerAhead(car,approach.right,24)?approach.left:approach.right;
    if(room>Math.max(15,car.speed*1.65+3)&&slowerAhead(car,approach.right,Math.min(34,room-3))&&
      !slowerAhead(car,approach.left,34))return approach.left;
    return approach.right;
  }
  let last:number|undefined,carry=0;
  const step=1/50;
  function detectTraffic(request:SignalRequest){
    for(const car of cars){
      const lane=car.lane,head=lane.signal;
      if(!head?.turns||car.turning||car.change||!legalLane(car)||busStop(car)!==undefined)continue;
      const distance=stopAt(car,lane)-car.d;
      const eta=Math.max(0,distance)/Math.max(3,car.speed);
      request(head,leg(car).turn,eta);
    }
    otherSignalRequests?.(request);
  }
  function advance(seconds:number){
    signals?.update(seconds,detectTraffic,node=>junctionOccupied(node)||!!junctionBlocked?.(node));
    for(const car of cars){
      const l=current(car),size=lengthOf(car.kind),previousSpeed=car.speed;
      if(car.turning){
        const turn=path(car),target=next(car);
        const owners=reserved.get(l.to)!;
        if(car.stagingLeft&&!junctionBlocked?.(l.to)&&downstreamClear(car)&&!mustYield(car,seconds)){
          let clear=true;
          for(const other of owners){if(other!==car&&conflictOnEntry(car,other)){clear=false;break;}}
          if(clear)car.stagingLeft=false;
        }
        const holdRoom=car.stagingLeft?Math.max(0,turn.leftHold!-car.d):Infinity;
        const guard=priorityMovementLimit(car);
        const desired=Math.min(crossingSpeed(car),Math.sqrt(5.1*holdRoom),guard.pace);
        car.speed=clamp(desired,Math.max(0,car.speed-3.5*step),car.speed+1.85*step);
        let free=guard.room;
        for(const other of owners)if(other.turning&&other.lane===l&&other.d>car.d&&next(other)===target)
          free=Math.min(free,other.d-car.d-(size+lengthOf(other.kind))/2-standstillGap);
        for(const other of target.cars)
          free=Math.min(free,turn.length+other.d-car.d-(size+lengthOf(other.kind))/2-standstillGap);
        for(const other of otherLaneVehicles(target))
          free=Math.min(free,turn.length+other.station-target.start-car.d-(size+other.length)/2-standstillGap);
        const advance=Math.min(car.speed*step,holdRoom,Math.max(0,free));
        car.wheelDistance+=Math.min(advance,turn.length-car.d);
        car.d+=advance;
        if(advance+1e-6<car.speed*step)car.speed=advance/step;
        car.braking=car.speed<.12||previousSpeed-car.speed>.65*step;
        if(car.d<turn.length)continue;
        release(car);car.turning=false;car.stagingLeft=false;car.crossings++;
        car.edge=(car.edge+1)%car.trip.legs.length;car.lane=target;car.d=0;car.served=false;car.stopSince=undefined;
        chooseDeparture(car);
        target.cars.add(car);
        continue;
      }
      if(car.dwell>0){car.dwell=Math.max(0,car.dwell-step);car.speed=0;car.readyTime=0;car.braking=true;continue;}
      const stop=busStop(car),approach=leg(car);
      const stopLine=stopAt(car,l);
      const green=!l.signal||vehicleColor(l.signal,seconds,approach.turn)==="green";
      if(car.reserved&&!green&&stopLine-car.d>=car.speed*car.speed/(2*3.5))release(car);
      const mandatory=stop!==undefined?l.side==="left":!legalLane(car);
      const mergeEnd=endOfMerge(l,stop);
      if(!car.change&&!car.reserved){
        const target=laneChoice(car,approach,stop,mergeEnd);
        if(target!==l)tryLaneChange(car,target,mergeEnd);
      }
      // A driver returning to the curb yields space earlier. Two drivers who need
      // to exchange lanes must not both stop door-to-door at the last dashed line.
      const mergeStagger=l.side==="left"?Math.min(14,Math.max(0,(mergeEnd-14)/2)):0;
      const mergeLimit=mandatory&&!car.change?mergeEnd-7-mergeStagger:Infinity;
      const traffic=reserved.get(l.to);
      let lead=Infinity,followPace=Infinity;
      const follow=(d:number,length:number,speed:number)=>{
        const clearance=d-(length+size)/2-car.stopGap;
        const room=clearance-car.d-.50*car.speed;
        lead=Math.min(lead,clearance);
        followPace=Math.min(followPace,Math.sqrt(Math.max(0,speed*speed+5.1*room)));
      };
      const scanLane=(lane:Lane)=>{
        for(const other of lane.cars)if(other.d>car.d)follow(other.d,lengthOf(other.kind),other.speed);
        for(const other of otherLaneVehicles(lane)){
          const d=other.station-lane.start;
          if(d>car.d)follow(d,other.length,other.speed);
        }
      };
      scanLane(l);
      if(car.change)scanLane(car.change.target);
      if(traffic)for(const other of traffic)if(other.turning&&other.lane===l&&path(car)===path(other))
        follow(l.length+other.d,lengthOf(other.kind),other.speed);
      const ready=stopLine-car.d<Math.max(4,car.speed*car.speed/5.1+4);
      if(!car.reserved&&sideStreet(l)&&stopLine-car.d<.14&&car.speed===0)car.stopSince??=seconds;
      const stopped=l.control!=="stop"||(car.stopSince!==undefined&&seconds-car.stopSince>=.45);
      if(!car.reserved&&!car.change&&legalLane(car)&&green&&ready&&stopped&&stop===undefined){
        const pocket=leftHoldFor(car)!==undefined;
        let hasTrafficConflict=false;
        if(pocket&&traffic){
          for(const other of traffic){if(!canShare(car,other)){hasTrafficConflict=true;break;}}
        }
        const staging=pocket&&(hasTrafficConflict||mustYield(car,seconds));
        let followsThrough=false,conflict=false,precedingSpace=0;
        if(traffic)for(const other of traffic){
          if(!canShare(car,other,staging)){conflict=true;break;}
          if(next(other)===next(car))precedingSpace+=lengthOf(other.kind)+standstillGap;
          if(other.lane===l){
            if(other.speed>3)followsThrough=true;
          }
        }
        if(!conflict&&(lead>stopLine+.25||followsThrough)&&
          !junctionBlocked?.(l.to)&&downstreamClear(car,precedingSpace)&&(pocket||!mustYield(car,seconds))){
          const owners=traffic??new Set<Car>();
          owners.add(car);reserved.set(l.to,owners);car.reserved=true;car.stagingLeft=staging;
        }
      }
      const guard=priorityMovementLimit(car);
      const allowed=car.reserved?Infinity:stopLine;
      const targetStop=Math.max(car.d,Math.min(allowed,stop??Infinity,mergeLimit));
      const limit=Math.max(car.d,Math.min(targetStop,lead,car.d+guard.room));
      let desired=Math.min(wantSpeed(car,l),followPace,guard.pace,Math.sqrt(5.1*(targetStop-car.d)));
      if(car.reserved)desired=Math.min(desired,Math.sqrt(crossingSpeed(car)**2+5.1*(l.length-car.d)));
      if(car.speed<.12){
        // A stopped driver watches the main road while waiting. Only the final
        // response to an opening remains once the driver has had time to look.
        const prepared=car.stopSince===undefined?0:Math.max(0,car.response-.25);
        car.readyTime=desired>.70?car.readyTime+step:Math.min(car.readyTime+step,prepared);
        if(car.readyTime<car.response)desired=0;
      }else car.readyTime=0;
      car.speed=clamp(desired,Math.max(0,car.speed-3.5*step),car.speed+car.acceleration*step);
      const advance=Math.min(limit-car.d,car.speed*step);
      car.wheelDistance+=advance;
      car.d+=advance;
      if(advance+1e-6<car.speed*step)car.speed=0;
      if(car.change&&car.d>=car.change.end){
        l.cars.delete(car);car.lane=car.change.target;car.change=undefined;
      }
      if(stop!==undefined&&car.lane.side==="right"&&car.speed<.7){
        const aligned=car.d>=stop-.035;
        const heldAtStop=car.speed<.12&&car.d>=stop-.15;
        if(aligned||heldAtStop){
          const boardedAt=Math.max(car.d,Math.min(stop,limit));
          car.wheelDistance+=boardedAt-car.d;car.d=boardedAt;car.dwell=7.5;car.served=true;car.stopsServed++;
        }
      }
      car.braking=car.speed<.12||previousSpeed-car.speed>.65*step;
      if(car.reserved&&car.d>=l.length-.035){
        car.turning=true;car.d=Math.max(0,car.d-l.length);
        l.cars.delete(car);
      }
    }
  }
  function tick(now:number,walkingEye?:ArrayLike<number>,walkingTarget?:ArrayLike<number>){
    if(crossings.length&&signals){
      player.update(walkingEye,walkingTarget,crossing=>signals.crossingColor(crossing,now)==="walk");
      pedestrians?.tick(now,(crossing,time)=>signals.crossingColor(crossing,time));
    }
    last??=now;
    carry+=clamp(now-last,0,.25);last=now;
    indexLanes();
    while(carry+1e-8>=step){carry-=step;advance(now-carry);}
  }
  function laneDrift(car:Car,l:Lane,d:number){
    const entry=clamp(d/4.5,0,1),exit=clamp((l.length-d)/5.5,0,1);
    const envelope=entry*entry*(3-2*entry)*exit*exit*(3-2*exit);
    const wander=Math.sin(car.wheelDistance*car.driftFreq+car.driftPhase)*(car.kind==="bus"||car.kind==="boxTruck"?.045:.085);
    return (car.lateralBias+wander)*envelope;
  }
  function point(car:Car,d:number):V3{
    const l=current(car);
    if(!car.turning&&d<=l.length){
      const change=car.change,at=l.start+d;
      if(!change)return onLink(l,at,laneOffset(l,at)+laneDrift(car,l,d));
      const f=clamp((d-change.start)/(change.end-change.start),0,1);
      const drift=laneDrift(car,l,d)*(1-Math.sin(f*Math.PI));
      return onLink(l,at,mix(laneOffset(l,at),laneOffset(change.target,at),f*f*(3-2*f))+drift);
    }
    const turn=path(car);
    if(!car.turning)return turnPoint(turn,d-l.length);
    return onMovement(car,turn,d,car.stagingLeft);
  }
  function matrix(car:Car,out?:Float32Array){
    const half=bodySampleHalf(car.kind);
    const p=point(car,car.d),a=point(car,car.d-half),b=point(car,car.d+half);
    a[1]=roadSurface(a[0],a[2]);b[1]=roadSurface(b[0],b[2]);
    const planar=run(a,b)||1,c=(b[0]-a[0])/planar,s=(b[2]-a[2])/planar,g=(b[1]-a[1])/planar;
    const scale=1/Math.hypot(1,g),y=g*scale;
    const m=out??new Float32Array(16);
    m[0]=c*scale;m[1]=y;m[2]=s*scale;m[3]=0;
    m[4]=-c*y;m[5]=scale;m[6]=-s*y;m[7]=0;
    m[8]=-s;m[9]=0;m[10]=c;m[11]=0;
    m[12]=p[0];m[13]=(a[1]+b[1])/2+.055;m[14]=p[2];m[15]=1;
    return m;
  }
  function turnSignal(car:Car):TurnSignal|undefined{
    if(car.change)return car.change.target.side;
    const {turn}=leg(car);
    if(turn!=="through"&&(car.turning||car.lane.length-car.d<=Math.max(14,car.speed*2)))return turn;
  }
  function wheelMotion(car:Car):WheelMotion{
    const d=car.d,span=car.kind==="bus"?2.8:car.kind==="scooter"?0.9:1.5;
    return {distance:car.wheelDistance,curvature:roadCurvature(point(car,d-span),point(car,d),point(car,d+span))};
  }
  const junctionOccupied=(junction:string)=>Boolean(reserved.get(junction)?.size)||cars.some(car=>
    !car.turning&&car.lane.from===junction&&car.d+capeStopBeforeCrossing<lengthOf(car.kind)/2+zebraHalfDepth);
  return {cars,routes,tick,matrix,wheelMotion,turnSignal,junctionOccupied,vehiclesOnLane,signals,
    get pedestrians(){return pedestrians;},
    setPedestrianObstacles(obstacles:readonly {x:number;z:number;r:number}[]){
      const p=pedestrians as {setObstacles?:(o:readonly {x:number;z:number;r:number}[])=>void}|undefined;
      p?.setObstacles?.(obstacles);
    },
    disablePedestrians(){pedestrians=undefined;}};
}
