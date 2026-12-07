import type {CapeWalker} from "./capeCrossingWalkers.ts";
import type {PedestrianCrossing} from "./cityStreetFixtures.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import type {Road,V3} from "./contracts.ts";
import {clamp,mix,random,seedOf} from "./math.ts";

type WalkColor = (crossing:PedestrianCrossing,seconds:number)=>"stop"|"walk"|"clearance";
type Leg = {from:V3;to:V3;length:number;end:number;crossing?:PedestrianCrossing};
type Loop = {legs:Leg[];length:number;walkers:Walker[]};
type Walker = CapeWalker & {station:number;leg:number;speed:number;walkMetres:number;moving:boolean};

const population=200, blocks=36, minimumGap=1.35;

/** Each block has two sidewalk lanes and two of the city's existing marked crossings. */
export function capePedestrians(roads:readonly Road[],crossings:readonly PedestrianCrossing[],seed:string){
  const crossingsByRoad=new Map<string,PedestrianCrossing[]>();
  for(const crossing of crossings){
    const pair=crossingsByRoad.get(crossing.roadId)??[];
    pair.push(crossing);
    crossingsByRoad.set(crossing.roadId,pair);
  }
  const centreRoad=roads.find(road=>road.id==="cape-core-crown-cross-2-3");
  if(!centreRoad)return;
  const [centreA,centreB]=centreRoad.points,centreX=(centreA[0]+centreB[0])/2,centreZ=(centreA[2]+centreB[2])/2;
  const candidates=roads.flatMap(road=>{
    const crossings=crossingsByRoad.get(road.id);
    const frontage=road.id==="cape-core-north-avenue-extension-outer-5";
    if(!road.id.startsWith("cape-core-")||!road.surveyedSidewalk||road.points.length!==2||
      !crossings||(crossings.length!==2&&!(frontage&&crossings.length===1))||road.boulevard?.taper||road.bridges?.length||road.tunnels?.length||
      road.pullout||road.driveway||road.driveways?.length)return [];
    const [a,b]=road.points;
    return [{road,crossings,rank:frontage?0:Math.hypot((a[0]+b[0])/2-centreX,(a[2]+b[2])/2-centreZ)}];
  }).sort((a,b)=>a.rank-b.rank||a.road.id.localeCompare(b.road.id)).slice(0,blocks);
  if(!candidates.length)return;

  const loops:Loop[]=[],walkers:Walker[]=[];
  for(const {road,crossings} of candidates){
    const [a,b]=road.points;
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
    const station=(p:V3)=>(p[0]-a[0])*dx+(p[2]-a[2])*dz;
    const ordered=crossings.slice().sort((x,y)=>station(x.landings[0])-station(y.landings[0]));
    for(const direction of [1,-1]){
      const points=(crossing:PedestrianCrossing,side:number,blockward:number):[V3,V3]=>{
        const [left,right]=crossing.landings;
        const middle=station(left);
        const courtSide=(left[2]-a[2])*dx-(left[0]-a[0])*dz;
        const landing=Math.sign(courtSide)===side?left:right;
        const setback=.52;
        // Walk between the inner curb fixtures and the building frontage.
        const lane=road.width/2+cityWalkWidth(road)*(direction===1?.66:.78);
        const run=middle+blockward*3.1;
        const zebraOffset=direction*.52;
        return [
          [landing[0]-dz*side*setback+dx*zebraOffset,landing[1],landing[2]+dx*side*setback+dz*zebraOffset],
          [a[0]+dx*run-dz*side*lane,mix(a[1],b[1],run/length)+.15,a[2]+dz*run+dx*side*lane],
        ];
      };
      const first=direction===1?ordered[0]:ordered.at(-1)!;
      const last=direction===1?ordered.at(-1)!:ordered[0];
      const [start,inbound]=points(first,1,direction);
      const [startExit,outbound]=points(first,-1,direction);
      const [finish,approach]=points(last,-1,-direction);
      const [finishExit,returnFrom]=points(last,1,-direction);
      const loop:Loop={legs:[],length:0,walkers:[]};
      const path=(points:V3[],crossing?:PedestrianCrossing)=>{
        for(let i=1;i<points.length;i++){
          const from=points[i-1],to=points[i],length=Math.hypot(to[0]-from[0],to[2]-from[2]);
          loop.length+=length;
          loop.legs.push({from,to,length,end:loop.length,crossing});
        }
      };
      if(first===last){
        // This block has a marked crossing only at one end. Return along the
        // same surveyed sidewalk instead of crossing at the unmarked junction.
        const far=station(start)<length/2?length-8:8;
        const corner=(side:number,along:number,offset:number):V3=>{
          const v=side*(road.width/2+cityWalkWidth(road)*.72+offset);
          return [a[0]+dx*along-dz*v,mix(a[1],b[1],along/length)+.15,a[2]+dz*along+dx*v];
        };
        path([start,startExit],first);
        path([startExit,corner(-1,far,-.35),corner(-1,far,.35),startExit]);
        path([startExit,start],first);
        path([start,corner(1,far,.35),corner(1,far,-.35),start]);
      }else{
        path([start,startExit],first);
        path([startExit,outbound,approach,finish]);
        path([finish,finishExit],last);
        path([finishExit,returnFrom,inbound,start]);
      }
      loops.push(loop);
    }
  }

  const pose=(walker:Walker,loop:Loop,dt:number)=>{
    const leg=loop.legs[walker.leg];
    const fraction=clamp(1-(leg.end-walker.station)/leg.length,0,1);
    for(let i=0;i<3;i++)walker.position[i]=mix(leg.from[i],leg.to[i],fraction);
    const facing=walker.stage==="waiting"?loop.legs[(walker.leg+1)%loop.legs.length]:leg;
    const heading=Math.atan2(facing.to[0]-facing.from[0],facing.to[2]-facing.from[2]);
    const turn=Math.atan2(Math.sin(heading-walker.heading),Math.cos(heading-walker.heading));
    walker.heading=dt?walker.heading+clamp(turn,-dt*7,dt*7):heading;
  };
  const rng=random(seedOf(seed,"central city pedestrians"));
  for(let i=0;i<population;i++){
    const loop=loops[i%loops.length];
    const count=Math.floor((population-1-i%loops.length)/loops.length)+1;
    let station=((Math.floor(i/loops.length)+.28+.32*rng())/count)*loop.length;
    let leg=loop.legs.findIndex(leg=>leg.end>station);
    if(loop.legs[leg].crossing){
      // Start on the adjacent sidewalk and wait for an actual WALK signal.
      station=loop.legs[leg].end+.8;
      leg++;
    }
    const crossing=loop.legs.slice(leg).find(leg=>leg.crossing)?.crossing??loop.legs[0].crossing!;
    const walker:Walker={station,leg,crossing,stage:"approach",position:[0,0,0],heading:0,gait:0,
      speed:1.16+.31*rng(),variant:seedOf(seed,"civilian "+i),walkMetres:rng()*1.65,moving:true};
    pose(walker,loop,0);
    loop.walkers.push(walker);
    walkers.push(walker);
  }

  const waiting=new Set<string>(),occupied=new Set<string>();
  let previous:number|undefined;
  function tick(seconds:number,color:WalkColor){
    const dt=clamp(seconds-(previous??seconds),0,.25);
    previous=seconds;
    waiting.clear();
    occupied.clear();
    for(const loop of loops){
      loop.walkers.sort((a,b)=>a.station-b.station);
      const first=loop.walkers[0].station;
      for(const [index,walker] of loop.walkers.entries()){
        const leader=loop.walkers[index+1]?.station??first+loop.length;
        let travel=Math.min(dt*walker.speed,Math.max(0,leader-walker.station-minimumGap));
        const leg=loop.legs[walker.leg];
        const remaining=leg.end-walker.station;
        const nextIndex=(walker.leg+1)%loop.legs.length,next=loop.legs[nextIndex];
        if(leg.crossing)walker.stage="crossing";
        else if(walker.stage!=="depart")walker.stage="approach";
        if(travel>=remaining){
          if(next.crossing&&color(next.crossing,seconds)!=="walk"){
            walker.stage="waiting";
            walker.crossing=next.crossing;
            waiting.add(next.crossing.junction);
            travel=remaining;
          }else{
            walker.leg=nextIndex;
            if(next.crossing){
              walker.stage="crossing";
              walker.crossing=next.crossing;
            }else walker.stage=leg.crossing?"depart":"approach";
          }
        }
        walker.station+=travel;
        if(walker.leg===0&&walker.station>=loop.length)walker.station-=loop.length;
        walker.walkMetres+=travel;
        if(dt)walker.moving=travel>1e-5;
        walker.gait=walker.walkMetres*2*Math.PI/1.65;
        if(walker.stage==="crossing")occupied.add(walker.crossing.junction);
        pose(walker,loop,dt);
      }
    }
  }
  return {tick,walkers:walkers as readonly Walker[],capacity:population,routes:loops.flatMap(loop=>loop.legs.map(leg=>[leg.from,leg.to])),
    waiting:(junction:string)=>waiting.has(junction),occupied:(junction:string)=>occupied.has(junction)};
}
