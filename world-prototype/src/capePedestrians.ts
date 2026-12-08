import type {CapeWalker} from "./capeCrossingWalkers.ts";
import type {PedestrianCrossing} from "./cityStreetFixtures.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import type {Road,V3} from "./contracts.ts";
import {clamp,mix,random,seedOf} from "./math.ts";

export interface SidewalkObstacle {
  x:number;
  z:number;
  r:number;
}

type WalkColor = (crossing:PedestrianCrossing,seconds:number)=>"stop"|"walk"|"clearance";
type Leg = {
  from:V3;
  to:V3;
  length:number;
  end:number;
  /** Unit forward direction (fx, fz) and right-hand normal (rx, rz). */
  fx:number;
  fz:number;
  rx:number;
  rz:number;
  /** Usable lateral half-width around the leg centerline (m). */
  halfWidth:number;
  crossing?:PedestrianCrossing;
};
type Loop = {legs:Leg[];length:number;walkers:Walker[];core:boolean};
type Walker = CapeWalker & {
  station:number;
  leg:number;
  speed:number;
  walkMetres:number;
  moving:boolean;
  actualSpeed:number;
  runner:boolean;
  /** Preferred lateral offset along sidewalk right-normal (m). */
  laneOffset:number;
  /** Current smoothed lateral offset (m). */
  lateral:number;
  /** Companion walker walking side-by-side (optional). */
  pairPartner?:Walker;
  pairSide?:number;
  /** Smoothed speed for animation rate stability. */
  smoothSpeed:number;
};

const population=520, blocks=36, minimumGap=1.05;
const PERSON_RADIUS=0.40;
const PERSON_SEPARATION=0.86;
const AVOID_LOOKAHEAD=2.35;

/** Each block has wide multi-lane sidewalk corridors and marked crossings with 2D steering avoidance. */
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
  for(let cIdx=0;cIdx<candidates.length;cIdx++){
    const {road,crossings}=candidates[cIdx];
    const isCore=cIdx<14;
    const [a,b]=road.points;
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
    const station=(p:V3)=>(p[0]-a[0])*dx+(p[2]-a[2])*dz;
    const ordered=crossings.slice().sort((x,y)=>station(x.landings[0])-station(y.landings[0]));
    const walkW=cityWalkWidth(road);
    // Usable sidewalk corridor centered at 0.56*walkW from curb (keeps safe clearance from both curb & storefronts)
    const sidewalkHalf=clamp((walkW-1.55)*0.45,0.55,1.85);
    for(const direction of [1,-1]){
      const points=(crossing:PedestrianCrossing,side:number,blockward:number):[V3,V3]=>{
        const [left,right]=crossing.landings;
        const middle=station(left);
        const courtSide=(left[2]-a[2])*dx-(left[0]-a[0])*dz;
        const landing=Math.sign(courtSide)===side?left:right;
        const setback=.62;
        const lane=road.width/2+walkW*0.58;
        const run=middle+blockward*3.1;
        const zebraOffset=direction*.55;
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
      const loop:Loop={legs:[],length:0,walkers:[],core:isCore};
      const path=(pts:V3[],crossing?:PedestrianCrossing,halfWidth=sidewalkHalf)=>{
        for(let i=1;i<pts.length;i++){
          const from=pts[i-1],to=pts[i],segLen=Math.hypot(to[0]-from[0],to[2]-from[2]);
          if(segLen<1e-4)continue;
          const fx=(to[0]-from[0])/segLen,fz=(to[2]-from[2])/segLen;
          // Right-hand perpendicular in XZ (Y-up): (+fz, -fx) points right when facing (fx, fz)
          const rx=-fz,rz=fx;
          loop.length+=segLen;
          loop.legs.push({from,to,length:segLen,end:loop.length,fx,fz,rx,rz,halfWidth:crossing?1.15:halfWidth,crossing});
        }
      };
      if(first===last){
        const far=station(start)<length/2?length-8:8;
        const corner=(side:number,along:number,offset:number):V3=>{
          const v=side*(road.width/2+walkW*.58+offset);
          return [a[0]+dx*along-dz*v,mix(a[1],b[1],along/length)+.15,a[2]+dz*along+dx*v];
        };
        path([start,startExit],first,1.15);
        path([startExit,corner(-1,far,-.45),corner(-1,far,.45),startExit],undefined,sidewalkHalf);
        path([startExit,start],first,1.15);
        path([start,corner(1,far,.45),corner(1,far,-.45),start],undefined,sidewalkHalf);
      }else{
        path([start,startExit],first,1.15);
        path([startExit,outbound,approach,finish],undefined,sidewalkHalf);
        path([finish,finishExit],last,1.15);
        path([finishExit,returnFrom,inbound,start],undefined,sidewalkHalf);
      }
      if(loop.legs.length)loops.push(loop);
    }
  }

  // Build weighted loop table: central 14 Cape Core boulevard blocks get 2.6x more pedestrians!
  const weightedLoops:Loop[]=[];
  for(const loop of loops){
    weightedLoops.push(loop);
    if(loop.core){weightedLoops.push(loop);weightedLoops.push(loop);}
  }

  const placeInitial=(walker:Walker,loop:Loop)=>{
    const leg=loop.legs[walker.leg];
    const fraction=clamp(1-(leg.end-walker.station)/leg.length,0,1);
    const lat=clamp(walker.lateral,-leg.halfWidth,leg.halfWidth);
    walker.lateral=lat;
    walker.position[0]=mix(leg.from[0],leg.to[0],fraction)+leg.rx*lat;
    walker.position[1]=mix(leg.from[1],leg.to[1],fraction);
    walker.position[2]=mix(leg.from[2],leg.to[2],fraction)+leg.rz*lat;
    walker.heading=Math.atan2(leg.fx,leg.fz);
  };

  const rng=random(seedOf(seed,"central city pedestrians v2"));
  for(let i=0;i<population;i++){
    const loop=weightedLoops[i%weightedLoops.length];
    let station=rng()*loop.length;
    let leg=loop.legs.findIndex(l=>l.end>station);
    if(leg<0)leg=0;
    if(loop.legs[leg].crossing){
      station=(loop.legs[leg].end+0.9)%loop.length;
      leg=loop.legs.findIndex(l=>l.end>station);
      if(leg<0)leg=0;
    }
    const crossing=loop.legs.slice(leg).find(l=>l.crossing)?.crossing??loop.legs[0].crossing!;
    const roll=rng();
    const isRunner=roll<0.095;
    const isPair=!isRunner && roll<0.235 && i+1<population;
    // Match real Kimodo speeds: walkers 1.02–1.46 m/s, runners 2.55–3.05 m/s
    const speed=isRunner ? (2.55+0.50*rng()) : (1.02+0.44*rng());
    const legHalf=loop.legs[leg].halfWidth;
    // Spread across full usable sidewalk width with mild European right-hand flow bias
    const laneNorm=isPair ? (rng()*0.8-0.3) : (rng()*1.75-0.75);
    const laneOffset=clamp(laneNorm*legHalf*0.52,-legHalf*0.92,legHalf*0.92);
    const makeWalker=(idx:number,latOff:number,spd:number,run:boolean):Walker=>({
      station,leg,crossing,stage:"approach",
      position:[0,0,0],heading:0,gait:0,
      speed:spd,variant:seedOf(seed,"civilian "+idx),
      walkMetres:rng()*1.65,moving:true,actualSpeed:spd,runner:run,
      laneOffset:latOff,lateral:latOff,smoothSpeed:spd,
    });
    const w=makeWalker(i,isPair?clamp(laneOffset-0.42,-legHalf,legHalf):laneOffset,speed,isRunner);
    placeInitial(w,loop);
    loop.walkers.push(w);
    walkers.push(w);
    if(isPair){
      i++;
      const w2=makeWalker(i,clamp(laneOffset+0.42,-legHalf,legHalf),speed,false);
      w.pairPartner=w2;w.pairSide=-1;
      w2.pairPartner=w;w2.pairSide=1;
      placeInitial(w2,loop);
      loop.walkers.push(w2);
      walkers.push(w2);
    }
  }

  // Static obstacle spatial hash (populated by renderer.ts from streetLife colliders, benches, lamps, stops, trees)
  const OBS_CELL=4.0;
  const obsGrid=new Map<number,SidewalkObstacle[]>();
  const cellHash=(cx:number,cz:number)=>((cx+4096)<<14)|(cz+4096);
  const setObstacles=(obstacles:readonly SidewalkObstacle[])=>{
    obsGrid.clear();
    for(const o of obstacles){
      if(!Number.isFinite(o.x)||!Number.isFinite(o.z)||o.r<=0.05)continue;
      const minX=Math.floor((o.x-o.r-1.2)/OBS_CELL);
      const maxX=Math.floor((o.x+o.r+1.2)/OBS_CELL);
      const minZ=Math.floor((o.z-o.r-1.2)/OBS_CELL);
      const maxZ=Math.floor((o.z+o.r+1.2)/OBS_CELL);
      for(let cz=minZ;cz<=maxZ;cz++){
        for(let cx=minX;cx<=maxX;cx++){
          const h=cellHash(cx,cz);
          let list=obsGrid.get(h);
          if(!list){list=[];obsGrid.set(h,list);}
          list.push(o);
        }
      }
    }
  };

  // Dynamic pedestrian 2D spatial hash (reused zero-alloc buckets)
  const PED_CELL=3.0;
  const pedGrid=new Map<number,Walker[]>();
  const pedPool:Walker[][]=[];
  let pedPoolUsed=0;

  const waiting=new Set<string>(),occupied=new Set<string>();
  let previous:number|undefined;

  function tick(seconds:number,color:WalkColor){
    const dt=clamp(seconds-(previous??seconds),0,.08);
    previous=seconds;
    waiting.clear();
    occupied.clear();

    // 1. Rebuild dynamic pedestrian spatial grid from current world positions
    pedGrid.clear();
    pedPoolUsed=0;
    for(let i=0;i<walkers.length;i++){
      const w=walkers[i];
      const cx=Math.floor(w.position[0]/PED_CELL);
      const cz=Math.floor(w.position[2]/PED_CELL);
      const h=cellHash(cx,cz);
      let bucket=pedGrid.get(h);
      if(!bucket){
        bucket=pedPool[pedPoolUsed++]??(pedPool[pedPoolUsed-1]=[]);
        bucket.length=0;
        pedGrid.set(h,bucket);
      }
      bucket.push(w);
    }

    // 2. Step each loop with multi-lane overtaking, pedestrian avoidance, and obstacle steering
    for(let lIdx=0;lIdx<loops.length;lIdx++){
      const loop=loops[lIdx];
      const lw=loop.walkers;
      for(let wi=0;wi<lw.length;wi++){
        const walker=lw[wi];
        const leg=loop.legs[walker.leg];
        const nextIndex=(walker.leg+1)%loop.legs.length;
        const next=loop.legs[nextIndex];
        const oldX=walker.position[0],oldZ=walker.position[2];

        // Compute desired lateral position on this leg
        const maxLat=leg.halfWidth;
        let targetLat=clamp(walker.laneOffset,-maxLat,maxLat);
        // Keep side-by-side walking partners aligned
        if(walker.pairPartner && walker.pairPartner.leg===walker.leg){
          const partner=walker.pairPartner;
          const midLat=clamp((walker.laneOffset+partner.laneOffset)*0.5,-maxLat+0.42,maxLat-0.42);
          targetLat=clamp(midLat+(walker.pairSide??1)*0.42,-maxLat,maxLat);
        }

        let speedFactor=1.0;

        // 2a. Pedestrian-to-pedestrian social force & smooth overtaking
        const pcx=Math.floor(oldX/PED_CELL),pcz=Math.floor(oldZ/PED_CELL);
        for(let dz=-1;dz<=1;dz++){
          for(let dx=-1;dx<=1;dx++){
            const bucket=pedGrid.get(cellHash(pcx+dx,pcz+dz));
            if(!bucket)continue;
            for(let k=0;k<bucket.length;k++){
              const other=bucket[k];
              if(other===walker)continue;
              const ox=other.position[0]-oldX,oz=other.position[2]-oldZ;
              const d2=ox*ox+oz*oz;
              if(d2>AVOID_LOOKAHEAD*AVOID_LOOKAHEAD)continue;
              const isPartner=other===walker.pairPartner;
              const dist=Math.sqrt(d2);
              const fwd=ox*leg.fx+oz*leg.fz;
              const lat=ox*leg.rx+oz*leg.rz;
              if(isPartner){
                // Maintain cozy side-by-side shoulder gap (~0.75-0.95 m)
                if(dist<0.68 && dist>1e-3){
                  const push=(0.68-dist)*0.8;
                  targetLat+=lat>=0?-push:push;
                }
                continue;
              }
              if(fwd>-0.35 && fwd<AVOID_LOOKAHEAD && Math.abs(lat)<PERSON_SEPARATION+0.35){
                // Other person is ahead in our path: steer laterally around them!
                const urgency=1-fwd/AVOID_LOOKAHEAD;
                // Prefer passing to our right (+rx) unless right is closer to edge or other is already on our right
                let steerDir=lat>=0?-1:1;
                if(Math.abs(lat)<0.18){
                  steerDir=(walker.lateral+0.9<=maxLat)?1:-1;
                }
                const needed=(PERSON_SEPARATION+0.24-Math.abs(lat));
                if(needed>0){
                  targetLat+=steerDir*needed*(0.65+0.65*urgency);
                }
                // If tightly blocked very close ahead, slow down smoothly instead of clipping through!
                if(fwd>0 && fwd<minimumGap && Math.abs(lat)<0.62){
                  speedFactor=Math.min(speedFactor,clamp((fwd-0.55)/(minimumGap-0.55),0.08,1));
                }
              }else if(dist<PERSON_SEPARATION && dist>1e-3){
                // Direct personal-space lateral repulsion
                const overlap=PERSON_SEPARATION-dist;
                targetLat+=(lat>=0?-1:1)*overlap*0.9;
              }
            }
          }
        }

        // 2b. Static sidewalk obstacle avoidance (benches, lamps, bus shelters, bins, café tables, trees)
        if(obsGrid.size>0 && !leg.crossing){
          const ocx=Math.floor(oldX/OBS_CELL),ocz=Math.floor(oldZ/OBS_CELL);
          for(let dz=-1;dz<=1;dz++){
            for(let dx=-1;dx<=1;dx++){
              const list=obsGrid.get(cellHash(ocx+dx,ocz+dz));
              if(!list)continue;
              for(let k=0;k<list.length;k++){
                const o=list[k];
                const ox=o.x-oldX,oz=o.z-oldZ;
                const clearR=o.r+PERSON_RADIUS+0.26;
                const lookR=clearR+1.65;
                if(ox*ox+oz*oz>lookR*lookR)continue;
                const fwd=ox*leg.fx+oz*leg.fz;
                const lat=ox*leg.rx+oz*leg.rz;
                if(fwd>-clearR*0.6 && fwd<lookR && Math.abs(lat)<clearR+0.25){
                  // Pick whichever side around the obstacle fits best inside the sidewalk corridor
                  const passRight=walker.lateral+(lat+clearR);
                  const passLeft=walker.lateral+(lat-clearR);
                  const rightOk=passRight<=maxLat+0.15;
                  const leftOk=passLeft>=-maxLat-0.15;
                  let desired:number;
                  if(rightOk && leftOk){
                    desired=Math.abs(passRight-walker.lateral)<=Math.abs(passLeft-walker.lateral)?passRight:passLeft;
                  }else if(rightOk){
                    desired=passRight;
                  }else if(leftOk){
                    desired=passLeft;
                  }else{
                    desired=lat>=0?-maxLat:maxLat;
                  }
                  const wObs=clamp(1-Math.max(0,fwd)/lookR,0.25,1);
                  targetLat=mix(targetLat,clamp(desired,-maxLat,maxLat),wObs);
                }
              }
            }
          }
        }

        targetLat=clamp(targetLat,-maxLat,maxLat);
        // Smooth lateral transition (never snaps sideways!)
        const latStep=dt>0?clamp(targetLat-walker.lateral,-dt*1.55,dt*1.55):0;
        walker.lateral=clamp(walker.lateral+latStep,-maxLat,maxLat);

        // 2c. Advance along leg with traffic-signal compliance at crosswalks
        let travel=dt*walker.speed*speedFactor;
        const remaining=leg.end-walker.station;
        if(leg.crossing)walker.stage="crossing";
        else if(walker.stage!=="depart")walker.stage="approach";

        if(travel>=remaining){
          if(next.crossing && color(next.crossing,seconds)!=="walk"){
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
        if(walker.leg===0 && walker.station>=loop.length)walker.station-=loop.length;
        walker.walkMetres+=travel;

        // 2d. Compute final 3D position + exact 2D ground speed & natural curved heading
        const curLeg=loop.legs[walker.leg];
        const frac=clamp(1-(curLeg.end-walker.station)/curLeg.length,0,1);
        const curLat=clamp(walker.lateral,-curLeg.halfWidth,curLeg.halfWidth);
        walker.lateral=curLat;
        const newX=mix(curLeg.from[0],curLeg.to[0],frac)+curLeg.rx*curLat;
        const newY=mix(curLeg.from[1],curLeg.to[1],frac);
        const newZ=mix(curLeg.from[2],curLeg.to[2],frac)+curLeg.rz*curLat;

        // Hard safety clamp against overlapping static obstacles on sidewalks
        let finalX=newX,finalZ=newZ;
        if(obsGrid.size>0 && !curLeg.crossing){
          const ocx=Math.floor(finalX/OBS_CELL),ocz=Math.floor(finalZ/OBS_CELL);
          const list=obsGrid.get(cellHash(ocx,ocz));
          if(list){
            for(let k=0;k<list.length;k++){
              const o=list[k];
              const dx=finalX-o.x,dz=finalZ-o.z;
              const minR=o.r+PERSON_RADIUS;
              const d2=dx*dx+dz*dz;
              if(d2<minR*minR && d2>1e-5){
                const d=Math.sqrt(d2);
                const push=(minR-d);
                // Project push along sidewalk right-normal so walker stays on the sidewalk
                const latPush=((dx/d)*curLeg.rx+(dz/d)*curLeg.rz)*push;
                const clampedLat=clamp(walker.lateral+latPush,-curLeg.halfWidth,curLeg.halfWidth);
                const delta=clampedLat-walker.lateral;
                walker.lateral=clampedLat;
                finalX+=curLeg.rx*delta;
                finalZ+=curLeg.rz*delta;
              }
            }
          }
        }

        walker.position[0]=finalX;
        walker.position[1]=newY;
        walker.position[2]=finalZ;

        const moveX=finalX-oldX,moveZ=finalZ-oldZ;
        const stepDist=Math.hypot(moveX,moveZ);
        const instSpeed=dt>1e-4?stepDist/dt:0;
        walker.smoothSpeed=dt>0?mix(walker.smoothSpeed,instSpeed,Math.min(1,dt*8)):walker.speed;
        walker.actualSpeed=walker.smoothSpeed;
        walker.moving=walker.stage!=="waiting" && walker.smoothSpeed>0.18;
        walker.gait=walker.walkMetres*2*Math.PI/1.65;

        const targetHeading=walker.stage==="waiting"
          ? Math.atan2(loop.legs[(walker.leg+1)%loop.legs.length].fx,loop.legs[(walker.leg+1)%loop.legs.length].fz)
          : (stepDist>0.008 ? Math.atan2(moveX,moveZ) : Math.atan2(curLeg.fx,curLeg.fz));
        const turn=Math.atan2(Math.sin(targetHeading-walker.heading),Math.cos(targetHeading-walker.heading));
        walker.heading=dt>0?walker.heading+clamp(turn,-dt*6.5,dt*6.5):targetHeading;

        if(walker.stage==="crossing")occupied.add(walker.crossing.junction);
      }
    }
  }

  return {
    tick,
    setObstacles,
    walkers:walkers as readonly Walker[],
    capacity:population,
    routes:loops.flatMap(loop=>loop.legs.map(leg=>[leg.from,leg.to])),
    waiting:(junction:string)=>waiting.has(junction),
    occupied:(junction:string)=>occupied.has(junction),
  };
}
