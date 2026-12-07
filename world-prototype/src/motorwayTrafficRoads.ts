import type {Road,V3} from "./contracts.ts";
import {roadSections,structureSpans} from "./highwayStructures.ts";
import {clamp,mix,smooth} from "./math.ts";
import {motorwayCrossfall,motorwaySection} from "./motorwayFormation.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import {capeSportsDeckLayout} from "./capeSportsDeck.ts";
import {capeSeawardRamp} from "./capeSportsRoads.ts";
import {capeWaterfrontMotorwayRamp} from "./capeParkMotorwayLink.ts";
import {horizontal,interpolate,locate,stations} from "./roadSampling.ts";
import {whiteCityBridge,whiteCityExit,whiteCityStreetPath,type WhiteCityLaneSegment} from "./whiteCityDrive.ts";
import type {Signal} from "./cityStreetFixtures.ts";
import type {CapeTurn} from "./capeRoadRules.ts";

export const kmh=(value:number)=>value/3.6;
export const wrap=(d:number,length:number)=>((d%length)+length)%length;

export interface TrafficPath {
  length:number;
  point(d:number,lateral?:number):V3;
  speed(d:number):number;
}
export interface TrafficLine extends TrafficPath {
  code:"A1"|"A4";
  direction:number;
  closed:boolean;
  openRoadSpeed(d:number):number;
  exits:TrafficRamp[];
}
interface Connection {line:TrafficLine;d:number;lane:number;length:number}
export interface TrafficRamp extends TrafficPath {
  road:Road;
  from?:Connection;
  to?:Connection;
  gate:number;
}
export interface TrafficStreet extends TrafficPath {
  entry:TrafficRamp;
  stops:{d:number;signal:Signal;turn:CapeTurn}[];
  segments:(WhiteCityLaneSegment&{first:number;last:number;turn:CapeTurn})[];
}

// Work backwards from each bend, portal and junction at a comfortable
// deceleration. Squared speeds interpolate consistently with braking distance.
function speedProfile(length:number,closed:boolean,point:(d:number)=>V3,limit:(d:number)=>number,spacing:number){
  const count=Math.ceil(length/spacing),step=length/count;
  const safe=Array.from({length:count+1},(_,i)=>{
    const d=i*step,span=spacing*1.5;
    const a=point(closed?d-span:Math.max(0,d-span)),b=point(d),c=point(closed?d+span:Math.min(length,d+span));
    const cross=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
    const curvature=2*cross/Math.max(.001,horizontal(a,b)*horizontal(b,c)*horizontal(a,c));
    return Math.min(limit(d)**2,2.45/Math.max(curvature,1e-9));
  });
  for(let pass=0;pass<(closed?2:1);pass++){
    if(closed)safe[count]=safe[0]=Math.min(safe[0],safe[count]);
    for(let i=count-1;i>=0;i--)safe[i]=Math.min(safe[i],safe[i+1]+4.2*step);
  }
  return (d:number)=>{
    const index=clamp(d/step,0,count),i=Math.min(Math.floor(index),count-1);
    return Math.sqrt(mix(safe[i],safe[i+1],index-i));
  };
}

function laneOffset(half:number,lane:number){
  const {median,laneDivider,travelCenter}=motorwaySection(half);
  return mix(travelCenter,(median+laneDivider)/2,lane);
}

function bayCollector(roads:Road[],node:string,off:boolean,ramp:V3[],surface:(x:number,z:number)=>number){
  const order=off?ramp:[...ramp].reverse();
  const tip=order.at(-1)!,before=order[Math.max(0,order.length-3)],run=horizontal(tip,before);
  const dx=(tip[0]-before[0])/run,dz=(tip[2]-before[2])/run;
  const candidates=roads.flatMap(road=>{
    const starts=road.from===node;
    if(road.motorway||road.motorwayRamp||!starts&&road.to!==node||road.oneWay&&starts!==off)return [];
    const points=starts?road.points:[...road.points].reverse(),knots=stations(points);
    if(knots.at(-1)!<26)return [];
    const [a,b]=points,length=knots[1];
    const score=((b[0]-a[0])*dx+(b[2]-a[2])*dz)/length;
    return score>0?[{road,points,knots,score,starts}]:[];
  }).sort((a,b)=>b.score-a.score);
  const collector=candidates[0];
  if(!collector)return ramp;
  const {road,points,knots,starts}=collector,sections=roadSections(points),spans=structureSpans(road);
  const offset=(off?1:-1)*road.width*.24;
  function point(d:number):V3{
    const {index,f}=locate(knots,d),a=sections[index],b=sections[index+1];
    const x=mix(a.p[0]+a.nx*offset,b.p[0]+b.nx*offset,f),z=mix(a.p[2]+a.nz*offset,b.p[2]+b.nz*offset,f);
    const segment=starts?index:points.length-2-index;
    const span=spans.find(({a,b})=>segment>=a&&segment<b);
    const ia=starts?segment:segment+1,ib=starts?segment+1:segment;
    const grade=(p:V3,i:number)=>i===span?.a||i===span?.b?surface(p[0],p[2]):p[1];
    const y=span?mix(grade(a.p,ia),grade(b.p,ib),f):surface(x,z);
    return [x,y+.035,z];
  }
  const totalLen=knots.at(-1)!;
  const turn=Math.min(24,Math.max(12,totalLen*.25),Math.max(6,totalLen-10));
  const end=point(turn),next=point(Math.min(totalLen,turn+3)),heading=horizontal(end,next)||1;
  const chord=horizontal(tip,end);
  const handle=Math.max(4,Math.min(11,chord*.40));
  const approach:V3=[tip[0]+dx*handle,tip[1],tip[2]+dz*handle];
  const departure:V3=[end[0]-(next[0]-end[0])*handle/heading,end[1],end[2]-(next[2]-end[2])*handle/heading];
  const tail:V3[]=[];
  for(let i=1;i<=12;i++){
    const f=i/12,u=1-f;
    const x=u**3*tip[0]+3*u*u*f*approach[0]+3*u*f*f*departure[0]+f**3*end[0];
    const z=u**3*tip[2]+3*u*u*f*approach[2]+3*u*f*f*departure[2]+f**3*end[2];
    tail.push([x,mix(tip[1],end[1],f),z]);
  }
  const limit=Math.min(220,totalLen-8);
  for(let d=turn+2;d<limit;d+=2)tail.push(point(d));
  if(limit>turn)tail.push(point(limit));
  return off?[...ramp,...tail]:[...tail.reverse(),...ramp];
}

export function motorwayTrafficRoads(roads:Road[],surface:(x:number,z:number)=>number,signals:Signal[]=[]){
  const ring=motorwayRoute(roads);
  if(!ring)return;
  const trunks=roads.filter(road=>road.motorwayCode);
  const lines:TrafficLine[]=[],ramps:TrafficRamp[]=[];
  const coast=capeSportsDeckLayout(roads);
  const trunkEnds=new Map<string,{line:TrafficLine;d:number}[]>();
  function addLine(code:TrafficLine["code"],length:number,direction:number,point:TrafficPath["point"],tunnel:(d:number)=>boolean){
    const closed=code==="A1";
    const limit=(d:number)=>[-35,-15,0,25,50,75,90].some(offset=>tunnel(d+offset))?kmh(80):kmh(130);
    const speed=speedProfile(length,closed,d=>point(d,0),limit,12);
    const openRoadSpeed=speedProfile(length,closed,d=>point(d,0),d=>limit(d)===kmh(80)?kmh(80):kmh(180),12);
    const line:TrafficLine={code,length,direction,closed,point,speed,openRoadSpeed,exits:[]};
    lines.push(line);
    return line;
  }
  for(const direction of [1,-1]){
    const station=(d:number)=>direction*(d-(direction===1?0:ring.length));
    addLine("A1",ring.length,direction,(d,lane=0)=>{
      const {p,dx,dz,halfWidth}=ring.frame(station(d));
      const off=direction*laneOffset(halfWidth,lane);
      return [p[0]-dz*off,p[1]+motorwayCrossfall(off)+.035,p[2]+dx*off];
    },d=>{const f=ring.frame(station(d));return f.elevated&&!f.bridge;});
  }
  for(const trunk of trunks){
    const sections=roadSections(trunk.points),knots=stations(trunk.points),length=knots.at(-1)!;
    const tunnels=trunk.tunnels??[];
    for(const direction of [1,-1]){
      const station=(d:number)=>direction===1?d:length-d;
      const line=addLine("A4",length,direction,(d,lane=0)=>{
        const {index,f}=locate(knots,clamp(station(d),0,length)),off=direction*laneOffset(trunk.width/2,lane);
        const a=sections[index],b=sections[index+1];
        return [mix(a.p[0]+a.nx*off,b.p[0]+b.nx*off,f),mix(a.p[1],b.p[1],f)+motorwayCrossfall(off)+.035,
          mix(a.p[2]+a.nz*off,b.p[2]+b.nz*off,f)];
      },d=>tunnels.some(([a,b])=>station(d)>=knots[a]&&station(d)<=knots[b]));
      for(const [node,d] of [[trunk.from,direction===1?0:length],[trunk.to,direction===1?length:0]] as const){
        const ends=trunkEnds.get(node)??[];
        ends.push({line,d});trunkEnds.set(node,ends);
      }
    }
  }
  for(const {road,station,side} of ring.exits){
    const arm=road.motorwayRamp;
    if(!arm)continue;
    const off=arm.entering,main=lines.find(line=>line.code==="A1"&&line.direction===side);
    if(!main)continue;
    const mainD=wrap(side===1?station:ring.length-station,ring.length);
    const localNode=off?road.to:road.from;
    const trunk=trunkEnds.get(localNode)?.find(({d})=>off?d===0:d>0);
    const coastal=coast?.sections.get(road);
    const sections=coastal??roadSections(road.points);
    const terminal=off?sections.at(-1)!.p:sections[0].p;
    const draped=!!arm.destination&&!coastal&&!capeSeawardRamp(road)&&!capeWaterfrontMotorwayRamp(road);
    const offset=arm.lanes===2?road.width/4:0;
    const surveyed=sections.map(({p,nx,nz},i):V3=>{
      const x=p[0]+nx*offset,z=p[2]+nz*offset;
      const fade=smooth((horizontal(p,terminal)-6)/18);
      const nose=off?i:sections.length-1-i;
      const crown=arm.throughJoin?-.025*offset*clamp((42-nose)/21,0,1):0;
      const y=draped&&fade<1?mix(surface(x,z),p[1],fade):p[1];
      return [x,y+crown+.035,z];
    });
    const nose=off?surveyed[0]:surveyed.at(-1)!;
    const mainPoint=main.point(mainD);
    const join=horizontal(nose,mainPoint)<.35?0:Math.min(130,(arm.mergeLength??205)*.55);
    const ringEnd:Connection={line:main,d:wrap(mainD+(off?-join:join),main.length),lane:0,length:join};
    let trunkEnd:Connection|undefined;
    if(trunk){
      const end=off?surveyed.at(-1)!:surveyed[0];
      const lane=horizontal(end,trunk.line.point(trunk.d,0))<=horizontal(end,trunk.line.point(trunk.d,1))?0:1;
      const target=trunk.line.point(trunk.d,lane);
      // The two ramp ends share the actual A4 lane centres. Use the same
      // grade and crossfall on both sides of the seam.
      if(off)surveyed[surveyed.length-1]=target;else surveyed[0]=target;
      trunkEnd={...trunk,lane,length:0};
    }
    const joinPoints:V3[]=[];
    // Follow the pavement in station order while moving across the paved
    // shoulder. The ramp's surveyed point owns the far end of the taper.
    const delta:V3=[nose[0]-mainPoint[0],nose[1]-mainPoint[1],nose[2]-mainPoint[2]];
    const mainAhead=main.point(mainD+2),heading=Math.atan2(mainAhead[2]-mainPoint[2],mainAhead[0]-mainPoint[0]);
    const count=Math.ceil(join/3);
    for(let i=0;i<count;i++){
      const f=i/count,d=(off?-1:1)*join*(1-f),p=main.point(mainD+d);
      const next=main.point(mainD+d+2),yaw=Math.atan2(next[2]-p[2],next[0]-p[0])-heading;
      const t=smooth(f),c=Math.cos(yaw),s=Math.sin(yaw);
      joinPoints.push([p[0]+(delta[0]*c-delta[2]*s)*t,p[1]+delta[1]*t,p[2]+(delta[0]*s+delta[2]*c)*t]);
    }
    if(!join){if(off)surveyed[0]=mainPoint;else surveyed[surveyed.length-1]=mainPoint;}
    const approach=!trunk&&road.id!==whiteCityExit?bayCollector(roads,localNode,off,surveyed,surface):surveyed;
    const points=off?[...joinPoints,...approach]:[...approach,...joinPoints.reverse()];
    const knots=stations(points),length=knots.at(-1)!;
    if(length<1||knots.some((d,i)=>i>0&&d-knots[i-1]<.00001))continue;
    const point=(d:number)=>{
      const {index,f}=locate(knots,clamp(d,0,length));
      return interpolate(points[index],points[index+1],f);
    };
    const first=off?joinPoints.length:approach.length-surveyed.length,last=first+surveyed.length-1;
    const bores=(road.tunnels??[]).map(([a,b])=>[knots[first+a],knots[first+b]]);
    const rampLimit=(d:number)=>{
      if(bores.some(([a,b])=>d>=a-45&&d<=b+20))return kmh(50);
      if(!trunk){
        const fromTerminal=off?knots[last]-d:d-knots[first];
        if(fromTerminal< -14)return kmh(40);
        if(fromTerminal<15)return kmh(25);
      }
      if(off?d<knots[first]:d>knots[last])return kmh(115);
      return kmh(trunk?95:70);
    };
    const ramp:TrafficRamp={road,point,length,speed:speedProfile(length,false,point,rampLimit,4),
      from:off?ringEnd:trunkEnd,to:off?trunkEnd:ringEnd,gate:off?length:knots[last]};
    ramps.push(ramp);
    ramp.from?.line.exits.push(ramp);
  }
  const exit=ramps.find(ramp=>ramp.road.id===whiteCityExit&&ramp.from?.line.direction===1);
  const start=exit?.from&&whiteCityBridge(ring,exit.from.d);
  const street=exit&&start!==undefined&&whiteCityStreetPath(roads,exit.road,exit.point(exit.length),exit.point(exit.length-1),surface,signals);
  let city:{start:number;path:TrafficStreet}|undefined;
  if(exit&&start!==undefined&&street){
    const {points,stops,segments}=street;
    const knots=stations(points),length=knots.at(-1)!;
    const point=(d:number)=>{
      if(d<0)return exit.point(exit.length+d);
      const {index,f}=locate(knots,clamp(d,0,length));
      return interpolate(points[index],points[index+1],f);
    };
    const speed=speedProfile(length,false,point,d=>d>=length-.001?0:kmh(50),2);
    city={start,path:{entry:exit,length,point,speed,
      stops:stops.map(({index,signal,turn})=>({d:knots[index],signal,turn})),
      segments:segments.map(segment=>({...segment,first:knots[segment.first],last:knots[segment.last]})),
    }};
  }
  return {lines,ramps,city};
}
