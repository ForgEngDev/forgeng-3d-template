import type {PedestrianCrossing,Stop} from "./cityStreetFixtures.ts";
import type {V3} from "./contracts.ts";
import {clamp,mix,random,seedOf} from "./math.ts";

type WalkColor=(crossing:PedestrianCrossing,seconds:number)=>"stop"|"walk"|"clearance";
export interface CapeWalker {
  crossing:PedestrianCrossing;
  stage:"approach"|"waiting"|"crossing"|"depart";
  position:V3;
  /** Yaw in radians, with the model facing +Z at zero. */
  heading:number;
  gait:number;
  grip?:V3;
  seatBlend?:number;
  variant:number;
  walkMetres?:number;
  moving?:boolean;
  /** Actual ground movement speed (m/s) including lateral avoidance steering. */
  actualSpeed?:number;
  /** True when this pedestrian is a jogger moving at running speed (~2.5-3.0 m/s). */
  runner?:boolean;
  /** Optional world-space focus point (e.g. person being avoided or yielded to) for natural gaze. */
  lookTarget?:V3;
}

const sidewalkRun=4.5,curbSetback=.8;
type Track={points:V3[];stations:number[];length:number};
type Walker=CapeWalker&{track:Track;reverse:boolean;distance:number;speed:number};
type Corner={crossings:PedestrianCrossing[];rng:()=>number;interval:number;arrival:number;actor?:Walker};

function crossingTrack(crossing:PedestrianCrossing,ground?: (x:number,z:number)=>number):Track{
  const [a,b]=crossing.landings;
  const span=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/span,dz=(b[2]-a[2])/span;
  const points:V3[]=[],stations:number[]=[];
  const add=(along:number,across:number,lift:number)=>{
    const x=a[0]+dx*across+dz*along,z=a[2]+dz*across-dx*along;
    const base=ground?ground(x,z):mix(a[1],b[1],clamp(across/span,0,1))-.055;
    const last=points.at(-1);
    stations.push(last?stations.at(-1)!+Math.hypot(x-last[0],z-last[2]):0);
    points.push([x,base+lift,z]);
  };
  // Both sidewalks extend away from this junction. Walk behind the signal poles,
  // wait behind the curb, then use the centre of the painted zebra.
  for(const along of [sidewalkRun,3,1.45,0])add(along,-curbSetback,mix(.07,.15,clamp((along-1.45)/1.55,0,1)));
  add(0,.4,.025);
  const roadWidth=span-.8;
  const pieces=Math.ceil(roadWidth/3);
  for(let i=1;i<=pieces;i++)add(0,.4+roadWidth*i/pieces,.025);
  for(const along of [0,1.45,3,sidewalkRun])add(along,span+curbSetback,mix(.07,.15,clamp((along-1.45)/1.55,0,1)));
  return {points,stations,length:stations.at(-1)!};
}

function pose(walker:Walker){
  const {points,stations,length}=walker.track;
  const distance=walker.reverse?length-walker.distance:walker.distance;
  let i=1;
  while(i<points.length-1&&stations[i]<distance)i++;
  const a=points[i-1],b=points[i];
  const fraction=clamp((distance-stations[i-1])/(stations[i]-stations[i-1]),0,1);
  for(let axis=0;axis<3;axis++)walker.position[axis]=mix(a[axis],b[axis],fraction);
  // At the curb turn to face the crossing while waiting for WALK.
  const from=walker.stage==="waiting"?walker.crossing.landings[0]:a;
  const to=walker.stage==="waiting"?walker.crossing.landings[1]:b;
  const direction=walker.reverse?-1:1;
  walker.heading=Math.atan2(direction*(to[0]-from[0]),direction*(to[2]-from[2]));
  walker.gait=walker.stage==="waiting"?0:walker.distance*2*Math.PI/1.48;
}

export function capeCrossingWalkers(crossings:readonly PedestrianCrossing[],ground?:(x:number,z:number)=>number,
  stops:readonly Pick<Stop,"roadId">[]=[]){
  const groups=new Map<string,PedestrianCrossing[]>(),corners=new Map<string,Corner>();
  for(const crossing of crossings){
    const [a,b]=crossing.landings;
    if(Math.hypot(b[0]-a[0],b[2]-a[2])<1)continue;
    const group=groups.get(crossing.junction)??[];
    group.push(crossing);groups.set(crossing.junction,group);
  }
  const busRoads=new Set(stops.map(s=>s.roadId));
  for(const [junction,group] of groups){
    const rng=random(seedOf(junction,"foot traffic"));
    group.sort((a,b)=>a.roadId.localeCompare(b.roadId));
    const interval=group.some(c=>busRoads.has(c.roadId))?52+rng()*20:85+rng()*74;
    corners.set(junction,{crossings:group,rng,interval,arrival:rng()*interval});
  }
  const tracks=new WeakMap<PedestrianCrossing,Track>(),walkers:Walker[]=[];
  let previous:number|undefined,elapsed=0;
  function tick(seconds:number,color:WalkColor){
    previous??=seconds;
    // Pausing a tab suspends local activity. Do not replay a backlog of people
    // across the current signal when the player returns.
    const dt=clamp(seconds-previous,0,.25);
    previous=seconds;elapsed+=dt;
    walkers.length=0;
    for(const corner of corners.values()){
      let walker=corner.actor,travelTime=dt;
      if(!walker){
        if(elapsed<corner.arrival)continue;
        const {crossings,rng}=corner,crossing=crossings[Math.floor(rng()*crossings.length)];
        let track=tracks.get(crossing);
        if(!track){track=crossingTrack(crossing,ground);tracks.set(crossing,track);}
        walker={crossing,track,position:[0,0,0],heading:0,gait:0,variant:Math.floor(rng()*8),
          reverse:rng()<.5,stage:"approach",distance:0,speed:1.18+rng()*.34};
        corner.actor=walker;
        travelTime=Math.min(dt,elapsed-corner.arrival);
      }
      const farCurb=walker.track.length-sidewalkRun;
      let travel=travelTime*walker.speed;
      if(walker.stage==="approach"){
        const approach=Math.min(travel,sidewalkRun-walker.distance);
        walker.distance+=approach;travel-=approach;
        if(walker.distance>=sidewalkRun)walker.stage="waiting";
      }
      if(walker.stage==="waiting"&&color(walker.crossing,seconds)==="walk")walker.stage="crossing";
      if(walker.stage==="crossing"){
        const crossing=Math.min(travel,farCurb-walker.distance);
        walker.distance+=crossing;travel-=crossing;
        if(walker.distance>=farCurb)walker.stage="depart";
      }
      if(walker.stage==="depart"){
        walker.distance+=travel;
        if(walker.distance>=walker.track.length){
          corner.actor=undefined;
          corner.arrival=elapsed+corner.interval*(.68+corner.rng()*.68);
          continue;
        }
      }
      pose(walker);
      walkers.push(walker);
    }
  }
  return {tick,walkers:walkers as readonly CapeWalker[],capacity:corners.size,routes:[...groups.values()].flat().map(c=>crossingTrack(c,ground).points),
    waiting:(junction:string)=>corners.get(junction)?.actor?.stage==="waiting",
    occupied:(junction:string)=>corners.get(junction)?.actor?.stage==="crossing"};
}
