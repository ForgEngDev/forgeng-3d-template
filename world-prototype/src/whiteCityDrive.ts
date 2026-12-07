import type {Road,V3} from "./contracts.ts";
import {roadSections,structureSpans} from "./highwayStructures.ts";
import {clamp,mix} from "./math.ts";
import type {MotorwayRoute} from "./motorwayNetwork.ts";
import {horizontal,locate,stations} from "./roadSampling.ts";
import type {Signal} from "./cityStreetFixtures.ts";
import {capeLaneOffset,capeTurn,type CapeLane,type CapeTurn} from "./capeRoadRules.ts";

export const whiteCityExit="ring-ramp-cape-sports-off";

// From the landward stadium ramp, past the station forecourt, to Crown Square.
const streets=[
  "sports-a1-land-approach","cape-sports-highway-access",
  "cape-sports-extension-2","cape-sports-extension-1",
  "cape-sports-drive-6","cape-sports-drive-5","cape-sports-drive-4","cape-sports-drive-3","cape-sports-drive-2","cape-sports-drive-1",
  "sports-district-access-section-1","sports-district-access",
  "cape-station-link-parking-shore","cape-station-link-parking-aisle",
  "cape-core-station-avenue-3","cape-core-station-avenue-2","cape-core-station-avenue-1","cape-core-station-avenue-0",
  "cape-core-3-1_4-1","cape-core-2-1_3-1","cape-core-1-1_2-1","cape-core-0-1_1-1","cape-core-crown-cross-2-3",
];

export function whiteCityBridge(ring:MotorwayRoute,exitStation:number){
  const bridge=[...ring.spans].reverse().find(({first,last})=>
    ring.stations[last]-ring.stations[first]>=400&&exitStation-ring.stations[last]>=0&&exitStation-ring.stations[last]<2200);
  if(bridge)return (ring.stations[bridge.first]+ring.stations[bridge.last])/2-148;
}

type Lane={length:number;width:number;point(d:number):V3;signal?:Signal};
export type WhiteCityLaneSegment={roadId:string;forward:boolean;side:CapeLane;start:number;end:number};
const heading=(a:V3,b:V3)=>{
  const distance=horizontal(a,b);
  return [(b[0]-a[0])/distance,(b[2]-a[2])/distance] as const;
};
function streetLane(road:Road,forward:boolean,surface:(x:number,z:number)=>number,surveyed:boolean,side:CapeLane,signal?:Signal):Lane{
  const sections=roadSections(road.points),knots=stations(road.points),length=knots.at(-1)!;
  const structures=structureSpans(road);
  return {length,width:road.width,signal,point(d){
    const at=clamp(forward?d:length-d,0,length),{index,f}=locate(knots,at);
    const a=sections[index],b=sections[index+1];
    const offset=capeLaneOffset(road,side,at,forward)*(forward?1:-1);
    const x=mix(a.p[0]+a.nx*offset,b.p[0]+b.nx*offset,f),z=mix(a.p[2]+a.nz*offset,b.p[2]+b.nz*offset,f);
    const span=structures.find(({a,b})=>index>=a&&index<b);
    const height=(p:V3,i:number)=>i===span?.a||i===span?.b?surface(p[0],p[2]):p[1];
    return [x,surveyed?mix(a.p[1],b.p[1],f)+.035:span?
      mix(height(a.p,index),height(b.p,index+1),f)+.035:surface(x,z)+.035,z];
  }};
}

function connect(points:V3[],a:V3,b:V3,from:ReturnType<typeof heading>,to:ReturnType<typeof heading>){
  const distance=horizontal(a,b);
  if(distance<.001)return;
  const handle=distance*.39;
  const c:V3=[a[0]+from[0]*handle,a[1],a[2]+from[1]*handle];
  const d:V3=[b[0]-to[0]*handle,b[1],b[2]-to[1]*handle];
  const count=Math.ceil(distance/.55);
  for(let i=1;i<=count;i++){
    const f=i/count,u=1-f;
    points.push(a.map((value,j)=>u**3*value+3*u*u*f*c[j]+3*u*f*f*d[j]+f**3*b[j]) as V3);
  }
}

export function whiteCityStreetPath(roads:Road[],exit:Road,nose:V3,before:V3,
  surface:(x:number,z:number)=>number,signals:Signal[]){
  const byId=new Map(roads.map(road=>[road.id,road])),route:{road:Road;forward:boolean;signal?:Signal}[]=[];
  let node=exit.to;
  for(const id of streets){
    const road=byId.get(id);
    if(!road)return;
    const forward=road.from===node;
    if(!forward&&(road.to!==node||road.oneWay))return;
    node=forward?road.to:road.from;
    const signal=signals.find(head=>head.roadId===id&&head.junction===node);
    route.push({road,forward,signal});
  }
  const turns=route.map(({road,forward},i):CapeTurn=>{
    const next=route[i+1];
    if(!next)return "through";
    const points=forward?road.points:[...road.points].reverse();
    const out=next.forward?next.road.points:[...next.road.points].reverse();
    return capeTurn(...heading(points.at(-2)!,points.at(-1)!),...heading(out[0],out[1]));
  });
  const sides=route.map(({road},i):CapeLane=>!road.boulevard||turns[i]==="right"?"right":"left");
  const lanes=route.map(({road,forward,signal},i)=>streetLane(road,forward,surface,road.id==="sports-a1-land-approach",sides[i],signal));
  const starts=lanes.map(()=>0),ends=lanes.map(lane=>lane.length);
  starts[0]=6;
  ends[ends.length-1]-=13;
  for(let i=1;i<lanes.length;i++){
    const a=lanes[i-1],b=lanes[i],p=a.point(a.length),q=b.point(0);
    const from=heading(a.point(a.length-1),p),to=heading(q,b.point(1));
    const aligned=from[0]*to[0]+from[1]*to[1]>.997;
    if(aligned&&horizontal(p,q)<.08)continue;
    const trim=aligned?Math.min(6,2+horizontal(p,q)):clamp(Math.max(a.width,b.width)*.62,5.5,12);
    ends[i-1]-=Math.min(a.length*.44,trim);
    starts[i]=Math.min(b.length*.44,trim);
  }
  const points=[nose];
  const stops:{index:number;signal:Signal;turn:CapeTurn}[]=[];
  const segments:(WhiteCityLaneSegment&{first:number;last:number;turn:CapeTurn})[]=[];
  let from=heading(before,nose);
  for(const [i,lane] of lanes.entries()){
    const start=starts[i],end=ends[i],first=lane.point(start);
    connect(points,points.at(-1)!,first,from,heading(first,lane.point(start+.5)));
    const firstIndex=points.length-1;
    const count=Math.ceil((end-start)/1.5);
    const signal=lane.signal,tip=lane.point(lane.length);
    const stop=signal?.stopStation!==undefined?lane.length-signal.stopStation-.35:signal?lane.length-
      (signal.origin[0]-tip[0])*Math.cos(signal.yaw)-
      (signal.origin[2]-tip[2])*Math.sin(signal.yaw)-.7:Infinity;
    for(let j=1;j<=count;j++){
      const d=mix(start,end,j/count),previous=mix(start,end,(j-1)/count);
      if(signal&&stop<end&&stop>=previous&&stop<d){
        const index=stop-previous<.005?points.length-1:points.push(lane.point(stop))-1;
        stops.push({index,signal,turn:turns[i]});
      }
      points.push(lane.point(d));
    }
    const {road,forward}=route[i];
    segments.push({roadId:road.id,forward,side:sides[i],start,end,first:firstIndex,last:points.length-1,turn:turns[i]});
    from=heading(lane.point(end-.5),points.at(-1)!);
  }
  return {points,stops,segments};
}
