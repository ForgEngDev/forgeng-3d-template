import type {Road,V3,XZ} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import {localPoint} from "./townPlan.ts";
import {seedOf} from "./math.ts";
import {corridorDistance} from "./woodland.ts";
import {CAPE_WALK_LIFT,cityApproachCrossing,isCityStreet} from "./cityPavement.ts";
import {capeLaneLayout,capeStopBeforeCrossing,capeTurn,type CapeControl,type CapeTurn} from "./capeRoadRules.ts";

export interface Stop {origin:V3;yaw:number;roadId:string}
type Cycle={junction:string;groups:number;offset:number};
export interface Signal extends Stop,Cycle {group:number;turns?:CapeTurn[];stopStation?:number;coordinated?:boolean}
export interface PedestrianCrossing extends Cycle {roadId:string;ends:[Stop,Stop];landings:[V3,V3]}
export type CapeSign=Stop&{kind:Exclude<CapeControl,"signal">|"crossing"};
export interface CapeApproach {roadId:string;junction:string;crossing:number;control:CapeControl;turns:CapeTurn[]}
export interface CityStreetFixtures {
  signals:Signal[];stops:Stop[];
  capeApproaches?:CapeApproach[];
  pedestrianCrossings?:PedestrianCrossing[];
  signs?:CapeSign[];
}
type Arm={road:Road;p:V3;dx:number;dz:number;length:number;reverse:boolean};

// Right-hand traffic. Each head faces the approaching driver; the pole
// stands on the near-side curb, ahead of the pedestrian crossing.
function arm(road:Road,reverse:boolean):Arm{
  const p=reverse?road.points.at(-1)!:road.points[0],next=reverse?road.points.at(-2)!:road.points[1];
  const x=next[0]-p[0],z=next[2]-p[2],length=Math.hypot(x,z);
  return {road,p,dx:x/length,dz:z/length,length,reverse};
}
function offset(a:Arm,along:number,side:number):XZ{
  return [a.p[0]+a.dx*along-a.dz*side,a.p[2]+a.dz*along+a.dx*side];
}
export type SignalColor="red"|"amber"|"green";
const capeGroupSeconds=44,capePedestrianSeconds=32;
export const signalCycle=(head:Signal)=>head.turns?capeGroupSeconds*head.groups+capePedestrianSeconds:22*head.groups;
export function signalGreenWindow(head:Signal,turn:CapeTurn){
  if(head.turns&&!head.turns.includes(turn))return;
  const start=head.group*(head.turns?capeGroupSeconds:22);
  if(!head.turns)return [start,start+17] as const;
  return turn==="left"?[start,start+(head.coordinated?6:8)] as const:
    [start+(head.coordinated?14:16),start+(head.coordinated?36:31)] as const;
}
function capeClock(cycle:Cycle,seconds:number){
  const duration=capeGroupSeconds*cycle.groups+capePedestrianSeconds;
  return ((seconds+cycle.offset)%duration+duration)%duration;
}
export function pedestrianSignal(crossing:PedestrianCrossing,seconds:number,occupied=false):"stop"|"walk"|"clearance"{
  const elapsed=capeClock(crossing,seconds)-capeGroupSeconds*crossing.groups;
  return elapsed<0||elapsed>=28?"stop":elapsed>=10?"clearance":occupied?"stop":"walk";
}
export function signalColor(head:Signal,seconds:number,turn:CapeTurn="through"):SignalColor{
  const window=signalGreenWindow(head,turn);
  if(!window)return "red";
  const [start,end]=window,cycle=signalCycle(head);
  const clock=((seconds+head.offset)%cycle+cycle)%cycle;
  return clock<start?"red":clock<end?"green":clock<end+3?"amber":"red";
}
function phases(arms:Arm[]){
  const ordered=[...arms].sort((a,b)=>b.road.width-a.road.width || a.road.id.localeCompare(b.road.id));
  const groups=new Map<Arm,number>();
  let count=0;
  for(const a of ordered){
    if(groups.has(a))continue;
    groups.set(a,count);
    let best:Arm|undefined,minDot=-.80;
    for(const b of ordered){
      const dot=a.dx*b.dx+a.dz*b.dz;
      if(!groups.has(b)&&dot<minDot){minDot=dot;best=b;}
    }
    if(best)groups.set(best,count);
    count++;
  }
  return {groups,count};
}

function mainStreet(arms:Arm[],groups:Map<Arm,number>){
  const axes=new Map<number,Arm[]>();
  for(const a of arms){
    const group=groups.get(a)!;
    const axis=axes.get(group)??[];
    axis.push(a);axes.set(group,axis);
  }
  const ranked=Array.from(axes,([group,axis])=>({
    group,
    width:axis.reduce((sum,a)=>sum+a.road.width,0)/axis.length,
    continuity:axis.length,
    eastWest:Math.max(...axis.map(a=>Math.abs(a.dx))),
  }));
  ranked.sort((a,b)=>b.width-a.width||b.continuity-a.continuity||b.eastWest-a.eastWest||a.group-b.group);
  return ranked[0].group;
}

export function planCapeJunctions(roads:Road[],ground:(x:number,z:number)=>number){
  const signals:Signal[]=[],capeApproaches:CapeApproach[]=[],pedestrianCrossings:PedestrianCrossing[]=[],signs:CapeSign[]=[];
  const approaches=new Map<string,Arm[]>();
  const junctions=new Set(roads.filter(r=>r.id.startsWith("cape-core-")).flatMap(r=>[r.from,r.to]));
  for(const road of roads)for(const reverse of [false,true]){
    const node=reverse?road.to:road.from;
    if(!junctions.has(node)||road.points.length<2)continue;
    const a=arm(road,reverse);
    if(a.length<.1)continue;
    const list=approaches.get(node)??[];
    list.push(a);
    approaches.set(node,list);
  }
  for(const [junction,arms] of approaches){
    if(arms.length<3||!arms.every(a=>isCityStreet(a.road.id)&&a.road.points.length===2))continue;
    const crossings=arms.map(a=>cityApproachCrossing(a,arms));
    if(crossings.some(crossing=>crossing===undefined))continue;
    const divided=(a:Arm)=>capeLaneLayout(a.road,!a.reverse).divider!==undefined;
    const signalized=arms.some(divided);
    const {groups,count}=phases(arms);
    const main=mainStreet(arms,groups);
    const mainAxis=arms.find(a=>groups.get(a)===main)!;
    const cycle={junction,groups:count,offset:seedOf(junction,"cape traffic")%67};
    for(const [i,a] of arms.entries()){
      const crossing=crossings[i]!,roadId=a.road.id,yaw=Math.atan2(a.dz,a.dx);
      const edge=capeLaneLayout(a.road,!a.reverse).outer;
      const site=(station:number,side:number,direction=yaw,lift=CAPE_WALK_LIFT):Stop=>{
        const [x,z]=offset(a,station,side);
        return {origin:[x,ground(x,z)+lift,z],yaw:direction,roadId};
      };
      if(signalized){
        const ends:[Stop,Stop]=[
          site(crossing-1.08,-edge-.75,yaw+Math.PI/2,.055),
          site(crossing+1.08,edge+.75,yaw-Math.PI/2,.055),
        ];
        const landings:[V3,V3]=[site(crossing,-edge-.40,yaw,.055).origin,site(crossing,edge+.40,yaw,.055).origin];
        pedestrianCrossings.push({...cycle,roadId,ends,landings});
      }
      if(a.road.oneWay&&!a.reverse)continue;
      const turns=[...new Set(arms.filter(b=>b!==a&&!(b.road.oneWay&&b.reverse))
        .map(b=>capeTurn(-a.dx,-a.dz,b.dx,b.dz)))];
      if(!turns.length)continue;
      const merging=arms.length===3&&Math.abs(a.dx*mainAxis.dx+a.dz*mainAxis.dz)>.45;
      const control=signalized?"signal":groups.get(a)===main?"priority":merging?"yield":"stop";
      capeApproaches.push({roadId,junction,crossing,control,turns});
      if(control==="signal")signals.push({...site(crossing+4.35,-edge-1.22),...cycle,group:groups.get(a)!,turns,
        stopStation:crossing+capeStopBeforeCrossing});
      else{
        signs.push({...site(crossing+4.35,-edge-1.05),kind:control});
        signs.push({...site(crossing+.85,-edge-.8,yaw,.055),kind:"crossing"});
      }
    }
  }
  return {signals,capeApproaches,pedestrianCrossings,signs};
}

export function planCityStreetFixtures(region:Region,t:Terrain):CityStreetFixtures{
  const fixtures:CityStreetFixtures={signals:[],stops:[]};
  const toEntry=corridorDistance(region.walks.map(points=>({points,width:0})),2);
  const toAsphalt=corridorDistance(region.roads,2);
  for(const city of region.settlements??[])if(isCityStreet(city.id+"-")){
    const wards=[city,...(city.neighborhoods??[]).filter(n=>n.id!==city.id)];
    for(const ward of wards){
      const prefix=ward.id+"-",nested=wards.filter(w=>w.id.startsWith(prefix)).map(w=>w.id+"-");
      const street=(id:string)=>id.startsWith(prefix)&&!nested.some(child=>id.startsWith(child));
      const {signals,stops}=districtStreetFixtures(region,t,ward.focus,street,toEntry,toAsphalt);
      fixtures.signals.push(...signals);fixtures.stops.push(...stops);
    }
  }
  return fixtures;
}
function districtStreetFixtures(region:Region,t:Terrain,focus:V3,street:(id:string)=>boolean,
  toEntry:(x:number,z:number)=>number,toAsphalt:(x:number,z:number)=>number):CityStreetFixtures{
  const signals:Signal[]=[],stops:Stop[]=[];
  const roads=region.roads.filter(r=>street(r.id)),nodes=new Map<string,Arm[]>();
  const streetNodes=new Set(roads.flatMap(r=>[r.from,r.to]));
  const avenues=roads.filter(r=>r.width>=10);
  const trees=region.trees;
  // Same stations as the standard avenue luminaires. Reserve enough space
  // even when a luminaire is omitted because of an entrance.
  const poles:XZ[]=[];
  for(const road of avenues){
    const a=arm(road,false);
    for(let s=20;s<a.length-8;s+=28)poles.push(offset(a,s,road.width/2+.8));
  }
  for(const road of region.roads)for(const reverse of [false,true]){
    const id=reverse?road.to:road.from;if(!streetNodes.has(id))continue;
    const list=nodes.get(id)??[];
    list.push(arm(road,reverse));nodes.set(id,list);
  }
  for(const [junction,arms] of nodes){
    if(arms.length<3||arms.some(a=>!street(a.road.id))||!arms.some(a=>a.road.width>=10))continue;
    const {groups,count}=phases(arms),delay=seedOf(junction,"signal")%22;
    const heads:Signal[]=[];
    for(const a of arms){
      const crossing=cityApproachCrossing(a,arms);if(crossing===undefined)continue;
      for(const before of [3.3,4.1,5.2,6.3]){
        const station=crossing+before;
        if(station>a.length*.47)break;
        const p=offset(a,station,-(a.road.width/2+.76));
        if(toAsphalt(...p)<=.35||toEntry(...p)<=.9||trees.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<1.2)||
          poles.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<.9))continue;
        heads.push({origin:[p[0],t.surface(...p)+CAPE_WALK_LIFT,p[1]],yaw:Math.atan2(a.dz,a.dx),
          junction,roadId:a.road.id,group:groups.get(a)!,groups:count,offset:delay});break;
      }
    }
    if(heads.length===arms.length)signals.push(...heads);
  }
  // Pair stops on opposite boarding curbs of the same high street and space
  // successive pairs along the corridor. Both directions get a boarding area.
  const main=avenues.filter(r=>r.width>=13).sort((a,b)=>midDistance(a)-midDistance(b));
  function midDistance(r:Road){
    const [a,b]=r.points;
    return Math.hypot((a[0]+b[0])/2-focus[0],(a[2]+b[2])/2-focus[2]);
  }
  for(const road of main){
    const pair:Stop[]=[];
    for(const reverse of [false,true]){
      const a=arm(road,reverse);
      for(const fraction of [.44,.60,.34,.73,.53,.28,.66,.39,.48]){
        const along=fraction*a.length;
        if(along<16||along>a.length-16)continue;
        const p=offset(a,along,a.road.width/2+1.55);
        if(stops.some(s=>Math.hypot(s.origin[0]-p[0],s.origin[2]-p[1])<102))continue;
        const nearFootprint=(q:XZ,gap:number)=>{
          const dx=q[0]-p[0],dz=q[1]-p[1];
          return Math.abs(a.dx*dx+a.dz*dz)<3.25+gap && Math.abs(a.dx*dz-a.dz*dx)<.91+gap;
        };
        if(trees.some(q=>nearFootprint(q,1))||poles.some(q=>nearFootprint(q,.3)))continue;
        const base=t.surface(...p);
        const footprint=[-2.85,0,2.85].flatMap(u=>[-.86,.86].map(v=>offset(a,along+u,road.width/2+1.55+v)));
        if(footprint.some(q=>toAsphalt(...q)<=.35||toEntry(...q)<=1.5||Math.abs(t.surface(...q)-base)>.20||
          region.sites.some(s=>{
            const [x,z]=localPoint(s,...q),m=region.models[s.model];
            return Math.abs(x)<m.width/2+.6 && Math.abs(z)<m.depth/2+.6;
          })))continue;
        pair.push({origin:[p[0],base+CAPE_WALK_LIFT,p[1]],yaw:Math.atan2(a.dz,a.dx),roadId:road.id});break;
      }
    }
    if(pair.length===2)stops.push(...pair);
  }
  return {signals,stops};
}
