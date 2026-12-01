import {capeCorePoint} from "./capeCoreStreets.ts";
import type {Road,V3,World} from "./contracts.ts";
import {split} from "./islandRing.ts";
import {grade} from "./math.ts";
import {motorwayCrossfall,motorwaySection} from "./motorwayFormation.ts";
import {furnishMotorway,motorwayRoute,type MotorwayRoute} from "./motorwayNetwork.ts";
import {Terrain} from "./terrain.ts";

type End={point:V3;tangent:V3;node:string};
const lead=90,segments=20,prefix="ring-ramp-cape-waterfront-";
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const direction=(a:V3,b:V3):V3=>{
  const d=distance(a,b);
  return [(b[0]-a[0])/d,(b[1]-a[1])/d,(b[2]-a[2])/d];
};

function arm(a:End,b:End,startHandle:number,endHandle:number){
  const points:V3[]=[],count=Math.ceil(distance(a.point,b.point)/1.9);
  const controls=[a.point,a.point.map((v,i)=>v+startHandle*a.tangent[i]),
    b.point.map((v,i)=>v-endHandle*b.tangent[i]),b.point];
  for(let i=1;i<=count;i++){
    const t=i/count,s=1-t;
    points.push(a.point.map((_,j)=>s**3*controls[0][j]+3*s*s*t*controls[1][j]+3*s*t*t*controls[2][j]+t**3*controls[3][j]) as V3);
  }
  return points;
}

function selectMouth(route:MotorwayRoute,u:number,v:number,bridge:boolean){
  const aim=capeCorePoint(u,v,0);
  return [...route.offsets].flatMap(([host,start])=>{
    let station=start;
    return host.points.flatMap((p,index)=>{
      if(index)station+=distance(p,host.points[index-1]);
      if(!index||index===host.points.length-1||route.frame(station).bridge!==bridge)return [];
      if(!bridge&&route.frame(station-lead-13).elevated)return [];
      return distance(p,aim)<55?[{host,index,station,score:distance(p,aim)}]:[];
    });
  }).sort((a,b)=>a.score-b.score)[0];
}

export function addCapeWaterfrontRamps(world:World,arrival:End,departure:End,carriageway:number){
  const region=world.region!,route=motorwayRoute(region.roads);
  if(!route)return;
  const off=selectMouth(route,-63,-1230,true),on=selectMouth(route,254,-1109,false);
  if(!off||!on)return;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  function ramp(mouth:NonNullable<typeof off>,terminal:End,entering:boolean):Road{
    const id=prefix+(entering?"off":"on"),node=id+"-nose";
    const points=Array.from({length:segments+1},(_,i):V3=>{
      const f=route!.frame(mouth.station+(entering?1:-1)*lead*i/segments);
      const profile=motorwaySection(f.halfWidth),centre=(profile.median+profile.edgeLine)/2;
      const offset=centre+18.2*(i/segments)**2;
      return [f.p[0]-f.dz*offset,f.p[1]+motorwayCrossfall(offset),f.p[2]+f.dx*offset];
    });
    const tangent=direction(points.at(-2)!,points.at(-1)!);
    const start={point:points.at(-1)!,tangent,node};
    const joinDirection=terminal.tangent.map(v=>entering?v:-v) as V3;
    const approach:End={...terminal,tangent:joinDirection,
      point:terminal.point.map((v,i)=>v-joinDirection[i]*.85) as V3};
    if(entering){
      // Swing away from the main bridge and its service walk before following the shore.
      const heading=33*Math.PI/180;
      const middle:End={point:capeCorePoint(106,-1093,6.6),
        tangent:direction(capeCorePoint(0,0,0),capeCorePoint(Math.cos(heading),Math.sin(heading),0)),node};
      points.push(...arm(start,middle,71,31),...arm(middle,approach,18,25),terminal.point);
    }else{
      points.push(...arm(start,approach,25,33),terminal.point);
      points.reverse();
    }
    const road:Road={id,from:entering?node:terminal.node,to:entering?terminal.node:node,width:carriageway,oneWay:true,
      motorwayRamp:{side:1,entering,lanes:2,throughJoin:true,bridgeMouth:entering,destination:{code:"A1",label:"CAPE WATERFRONT"}},
      points,maxGrade:Math.max(...points.slice(1).map((p,i)=>grade(points[i],p)))};
    if(entering){
      const dry=points.findIndex(([x,y,z],i)=>i>segments&&terrain.surface(x,z)>=Math.max(y-2.15,terrain.waterLevel(x,z)+.8));
      road.bridges=[[0,dry>0?dry:segments+32]];
    }
    return road;
  }
  const incoming=ramp(off,arrival,true),outgoing=ramp(on,departure,false);
  const embedded={node:incoming.from,index:off.index};
  const [before,after]=split(on.host,new Map([[on.index,outgoing.to]]));
  if(off.host===on.host){
    const part=off.index<on.index?before:after;
    part.motorwayJunctions=[...(part.motorwayJunctions??[]),{...embedded,index:off.index<on.index?off.index:off.index-on.index}];
  }else off.host.motorwayJunctions=[...(off.host.motorwayJunctions??[]),embedded];
  after.id=on.host.id+"-waterfront-1";
  region.roads.splice(region.roads.indexOf(on.host),1,before,after);
  for(const road of [incoming,outgoing]){
    region.roads.push(road);
    const first=road.bridges?.[0][1]??0;
    // Leave the A1 crown in charge of the last overlapping stations of the merge.
    const points=road.points.slice(first,road.motorwayRamp!.entering?undefined:-8);
    world.earthworks.push({id:road.id,kind:"road",points,halfWidth:carriageway/2+.85,pavementHalfWidth:carriageway/2+.4,
      pavementPriority:carriageway/2+.5,blend:8,surfaceStep:1,operation:"cut-fill"});
  }
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  region.furniture.push(...furnishMotorway(region.roads,region.settlements??[],ground,region.regionalRoutes).filter(p=>p.id.includes(prefix)));
}

