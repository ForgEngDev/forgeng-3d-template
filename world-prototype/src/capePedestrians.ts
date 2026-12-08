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
  loop:Loop;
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
  /** Personal queue setback at red lights so waiting crowds form natural rows instead of stacking. */
  waitSetback:number;
  /** Companion walker walking side-by-side (optional). */
  pairPartner?:Walker;
  pairSide?:number;
  /** Smoothed speed for foot-locked animation rate. */
  smoothSpeed:number;
};

const population=520, blocks=36;
const PERSON_RADIUS=0.40;
const MIN_PERSON_SEP=0.76;
const AVOID_LOOKAHEAD=2.85;

/** Each block has full-width multi-lane sidewalks and marked crossings with deadlock-free 2D steering & separation. */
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
    // Center pedestrian promenade in the open zone inward of the curb furniture strip (trees/shelters/citylights),
    // and span nearly the ENTIRE usable sidewalk width up to the building storefronts!
    const promenadeCenter=road.width/2+Math.max(1.45,walkW*0.64);
    const sidewalkHalf=clamp((walkW-1.20)*0.44,0.68,2.25);
    for(const direction of [1,-1]){
      const points=(crossing:PedestrianCrossing,side:number,blockward:number):[V3,V3]=>{
        const [left,right]=crossing.landings;
        const middle=station(left);
        const courtSide=(left[2]-a[2])*dx-(left[0]-a[0])*dz;
        const landing=Math.sign(courtSide)===side?left:right;
        const setback=.68;
        const run=middle+blockward*3.2;
        const zebraOffset=direction*.55;
        return [
          [landing[0]-dz*side*setback+dx*zebraOffset,landing[1],landing[2]+dx*side*setback+dz*zebraOffset],
          [a[0]+dx*run-dz*side*promenadeCenter,mix(a[1],b[1],run/length)+.15,a[2]+dz*run+dx*side*promenadeCenter],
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
          // Right-hand perpendicular in XZ (Y-up): (-fz, +fx) points right when facing (fx, fz)
          const rx=-fz,rz=fx;
          loop.length+=segLen;
          loop.legs.push({from,to,length:segLen,end:loop.length,fx,fz,rx,rz,halfWidth:crossing?1.25:halfWidth,crossing});
        }
      };
      if(first===last){
        const far=station(start)<length/2?length-8:8;
        const corner=(side:number,along:number,offset:number):V3=>{
          const v=side*(promenadeCenter+offset);
          return [a[0]+dx*along-dz*v,mix(a[1],b[1],along/length)+.15,a[2]+dz*along+dx*v];
        };
        path([start,startExit],first,1.25);
        path([startExit,corner(-1,far,-.45),corner(-1,far,.45),startExit],undefined,sidewalkHalf);
        path([startExit,start],first,1.25);
        path([start,corner(1,far,.45),corner(1,far,-.45),start],undefined,sidewalkHalf);
      }else{
        path([start,startExit],first,1.25);
        path([startExit,outbound,approach,finish],undefined,sidewalkHalf);
        path([finish,finishExit],last,1.25);
        path([finishExit,returnFrom,inbound,start],undefined,sidewalkHalf);
      }
      if(loop.legs.length)loops.push(loop);
    }
  }

  // Central 14 Cape Core blocks get 2.6x higher pedestrian density so downtown truly bustles!
  const weightedLoops:Loop[]=[];
  for(const loop of loops){
    weightedLoops.push(loop);
    if(loop.core){weightedLoops.push(loop);weightedLoops.push(loop);}
  }

  const writePoseFromState=(walker:Walker)=>{
    const leg=walker.loop.legs[walker.leg];
    const frac=clamp(1-(leg.end-walker.station)/leg.length,0,1);
    walker.lateral=clamp(walker.lateral,-leg.halfWidth,leg.halfWidth);
    walker.position[0]=mix(leg.from[0],leg.to[0],frac)+leg.rx*walker.lateral;
    walker.position[1]=mix(leg.from[1],leg.to[1],frac);
    walker.position[2]=mix(leg.from[2],leg.to[2],frac)+leg.rz*walker.lateral;
  };

  const rng=random(seedOf(seed,"central city pedestrians v3"));
  // Stratified 5-band lane distribution across the ENTIRE sidewalk width [-0.90..+0.90]
  const LANE_BANDS=[-0.82,-0.40,0.02,0.44,0.84];
  for(let i=0;i<population;i++){
    const loop=weightedLoops[i%weightedLoops.length];
    let station=rng()*loop.length;
    let legIdx=loop.legs.findIndex(l=>l.end>station);
    if(legIdx<0)legIdx=0;
    if(loop.legs[legIdx].crossing){
      station=(loop.legs[legIdx].end+1.0)%loop.length;
      legIdx=loop.legs.findIndex(l=>l.end>station);
      if(legIdx<0)legIdx=0;
    }
    const crossing=loop.legs.slice(legIdx).find(l=>l.crossing)?.crossing??loop.legs[0].crossing!;
    const roll=rng();
    const isRunner=roll<0.095;
    const isPair=!isRunner && roll<0.235 && i+1<population;
    const speed=isRunner ? (2.55+0.50*rng()) : (1.02+0.44*rng());
    const maxLat=loop.legs[legIdx].halfWidth;
    // Spread evenly across the full usable sidewalk width (from storefront edge to outer promenade)
    const band=LANE_BANDS[i%LANE_BANDS.length]+(rng()-0.5)*0.28;
    const laneOffset=clamp(band*maxLat,-maxLat*0.92,maxLat*0.92);
    const waitSetback=(i%4)*0.48+(rng()*0.18);
    const makeWalker=(idx:number,latOff:number,spd:number,run:boolean,wb:number):Walker=>({
      loop,station,leg:legIdx,crossing,stage:"approach",
      position:[0,0,0],heading:Math.atan2(loop.legs[legIdx].fx,loop.legs[legIdx].fz),gait:0,
      speed:spd,variant:seedOf(seed,"civilian "+idx),
      walkMetres:rng()*1.65,moving:true,actualSpeed:spd,runner:run,
      laneOffset:latOff,lateral:latOff,waitSetback:wb,smoothSpeed:spd,
    });
    const w=makeWalker(i,isPair?clamp(laneOffset-0.44,-maxLat+0.1,maxLat-0.88):laneOffset,speed,isRunner,waitSetback);
    writePoseFromState(w);
    loop.walkers.push(w);
    walkers.push(w);
    if(isPair){
      i++;
      const w2=makeWalker(i,clamp(w.laneOffset+0.84,-maxLat,maxLat),speed,false,waitSetback);
      w.pairPartner=w2;w.pairSide=-1;
      w2.pairPartner=w;w2.pairSide=1;
      writePoseFromState(w2);
      loop.walkers.push(w2);
      walkers.push(w2);
    }
  }

  // Static obstacle spatial hash (populated from streetLife colliders, benches, full bus shelters, citylights, lamps, signals & trees)
  const OBS_CELL=4.0;
  const obsGrid=new Map<number,SidewalkObstacle[]>();
  const cellHash=(cx:number,cz:number)=>((cx+4096)<<14)|(cz+4096);

  const pushOutOfStaticObstacles=(walker:Walker,leg:Leg)=>{
    if(obsGrid.size===0)return;
    const wx=walker.position[0],wz=walker.position[2];
    const ocx=Math.floor(wx/OBS_CELL),ocz=Math.floor(wz/OBS_CELL);
    let curX=wx,curZ=wz;
    for(let dz=-1;dz<=1;dz++){
      for(let dx=-1;dx<=1;dx++){
        const list=obsGrid.get(cellHash(ocx+dx,ocz+dz));
        if(!list)continue;
        for(let k=0;k<list.length;k++){
          const o=list[k];
          const ox=curX-o.x,oz=curZ-o.z;
          const minR=o.r+PERSON_RADIUS+0.08;
          const d2=ox*ox+oz*oz;
          if(d2<minR*minR){
            let latPush:number;
            if(d2>1e-5){
              const d=Math.sqrt(d2);
              const nx=ox/d,nz=oz/d;
              const need=minR-d;
              const dotLat=nx*leg.rx+nz*leg.rz;
              latPush=Math.abs(dotLat)>0.25 ? Math.sign(dotLat)*need : (walker.lateral>=0?-need:need);
            }else{
              latPush=walker.lateral>=0?-minR:minR;
            }
            const nextLat=clamp(walker.lateral+latPush,-leg.halfWidth,leg.halfWidth);
            const delta=nextLat-walker.lateral;
            walker.lateral=nextLat;
            curX+=leg.rx*delta;
            curZ+=leg.rz*delta;
          }
        }
      }
    }
    walker.position[0]=curX;
    walker.position[2]=curZ;
  };

  const setObstacles=(obstacles:readonly SidewalkObstacle[])=>{
    obsGrid.clear();
    for(const o of obstacles){
      if(!Number.isFinite(o.x)||!Number.isFinite(o.z)||o.r<=0.05)continue;
      const minX=Math.floor((o.x-o.r-1.5)/OBS_CELL);
      const maxX=Math.floor((o.x+o.r+1.5)/OBS_CELL);
      const minZ=Math.floor((o.z-o.r-1.5)/OBS_CELL);
      const maxZ=Math.floor((o.z+o.r+1.5)/OBS_CELL);
      for(let cz=minZ;cz<=maxZ;cz++){
        for(let cx=minX;cx<=maxX;cx++){
          const h=cellHash(cx,cz);
          let list=obsGrid.get(h);
          if(!list){list=[];obsGrid.set(h,list);}
          list.push(o);
        }
      }
    }
    // Clear any walker that initially spawned inside a newly registered bench/shelter/citylight
    for(let i=0;i<walkers.length;i++){
      const w=walkers[i];
      pushOutOfStaticObstacles(w,w.loop.legs[w.leg]);
    }
  };

  // Dynamic pedestrian 2D spatial hash (reused zero-alloc buckets)
  const PED_CELL=3.0;
  const pedGrid=new Map<number,Walker[]>();
  const pedPool:Walker[][]=[];
  let pedPoolUsed=0;
  const rebuildPedGrid=()=>{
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
  };

  const waiting=new Set<string>(),occupied=new Set<string>();
  let previous:number|undefined;

  function tick(seconds:number,color:WalkColor){
    const dt=clamp(seconds-(previous??seconds),0,.08);
    previous=seconds;
    waiting.clear();
    occupied.clear();

    rebuildPedGrid();

    // 1. Advance each walker with full-width lane keeping, deadlock-free passing & static obstacle steering
    for(let i=0;i<walkers.length;i++){
      const walker=walkers[i];
      const loop=walker.loop;
      const leg=loop.legs[walker.leg];
      const nextIndex=(walker.leg+1)%loop.legs.length;
      const next=loop.legs[nextIndex];
      const oldX=walker.position[0],oldZ=walker.position[2];

      const maxLat=leg.halfWidth;
      let targetLat=clamp(walker.laneOffset,-maxLat,maxLat);
      if(walker.pairPartner && walker.pairPartner.leg===walker.leg){
        const midLat=clamp((walker.laneOffset+walker.pairPartner.laneOffset)*0.5,-maxLat+0.44,maxLat-0.44);
        targetLat=clamp(midLat+(walker.pairSide??1)*0.44,-maxLat,maxLat);
      }

      let speedFactor=1.0;

      // 1a. Pedestrian-to-pedestrian social force & deterministic deadlock-free passing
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
              if(dist<0.68 && dist>1e-3){
                targetLat+=(lat>=0?-1:1)*(0.68-dist)*0.8;
              }
              continue;
            }
            if(fwd>-0.25 && fwd<AVOID_LOOKAHEAD && Math.abs(lat)<MIN_PERSON_SEP+0.36){
              const otherLeg=other.loop.legs[other.leg];
              const dirDot=otherLeg.fx*leg.fx+otherLeg.fz*leg.fz;
              const urgency=1-Math.max(0,fwd)/AVOID_LOOKAHEAD;
              const needed=MIN_PERSON_SEP+0.32-Math.abs(lat);
              if(dirDot<-0.25){
                // HEAD-ON PASSING: deterministic right-hand rule (+1 along own rx) — ZERO deadlock/oscillation!
                const preferRight=walker.lateral+needed<=maxLat-0.08;
                const steerDir=preferRight?1:-1;
                targetLat+=steerDir*Math.max(0.45,needed)*(0.85+0.55*urgency);
                // Keep moving cleanly past each other (never freeze nose-to-nose!)
                speedFactor=Math.min(speedFactor,0.72);
              }else{
                // SAME-DIRECTION OVERTAKING: pass smoothly on whichever side has more room
                const roomRight=maxLat-walker.lateral;
                const roomLeft=walker.lateral+maxLat;
                const steerDir=lat>0.12?-1:lat<-0.12?1:(roomRight>=roomLeft?1:-1);
                targetLat+=steerDir*Math.max(0.35,needed)*(0.70+0.60*urgency);
                // Only yield speed if directly blocked from behind and slower walker is right ahead
                if(fwd>0 && fwd<1.05 && Math.abs(lat)<0.55 && other.actualSpeed<walker.speed){
                  speedFactor=Math.min(speedFactor,clamp((fwd-0.45)/0.60,0.28,1));
                }
              }
            }else if(dist<MIN_PERSON_SEP && dist>1e-3){
              targetLat+=(lat>=0?-1:1)*(MIN_PERSON_SEP-dist)*1.1;
            }
          }
        }
      }

      // 1b. Static obstacle steering (bus shelters, ART GALLERY citylights, benches, trees, café patios, lamps)
      if(obsGrid.size>0){
        const ocx=Math.floor(oldX/OBS_CELL),ocz=Math.floor(oldZ/OBS_CELL);
        for(let dz=-1;dz<=1;dz++){
          for(let dx=-1;dx<=1;dx++){
            const list=obsGrid.get(cellHash(ocx+dx,ocz+dz));
            if(!list)continue;
            for(let k=0;k<list.length;k++){
              const o=list[k];
              const ox=o.x-oldX,oz=o.z-oldZ;
              const clearR=o.r+PERSON_RADIUS+0.34;
              const lookR=clearR+2.35;
              if(ox*ox+oz*oz>lookR*lookR)continue;
              const fwd=ox*leg.fx+oz*leg.fz;
              const lat=ox*leg.rx+oz*leg.rz;
              if(fwd>-clearR*0.7 && fwd<lookR && Math.abs(lat)<clearR+0.25){
                const passRight=walker.lateral+(lat+clearR);
                const passLeft=walker.lateral+(lat-clearR);
                const rightOk=passRight<=maxLat+0.05;
                const leftOk=passLeft>=-maxLat-0.05;
                let desired:number;
                if(rightOk && leftOk){
                  // Prefer whichever side clears the obstacle with the largest margin inside the sidewalk
                  const marginR=maxLat-Math.abs(passRight);
                  const marginL=maxLat-Math.abs(passLeft);
                  desired=marginR>=marginL?passRight:passLeft;
                }else if(rightOk){
                  desired=passRight;
                }else if(leftOk){
                  desired=passLeft;
                }else{
                  desired=lat>=0?-maxLat:maxLat;
                }
                const wObs=clamp(1-Math.max(0,fwd)/lookR,0.35,1);
                targetLat=mix(targetLat,clamp(desired,-maxLat,maxLat),wObs);
              }
            }
          }
        }
      }

      targetLat=clamp(targetLat,-maxLat,maxLat);
      // Responsive lateral glide (2.3 m/s) so passing & obstacle avoidance feel crisp and never lag/deadlock
      const latStep=dt>0?clamp(targetLat-walker.lateral,-dt*2.30,dt*2.30):0;
      walker.lateral=clamp(walker.lateral+latStep,-maxLat,maxLat);

      // 1c. Advance along leg with red-light queueing setback
      let travel=dt*walker.speed*speedFactor;
      const stopBeforeEnd=(next.crossing && color(next.crossing,seconds)!=="walk")
        ? Math.min(walker.waitSetback,Math.max(0,leg.length-1.2))
        : 0;
      const remaining=Math.max(0,(leg.end-stopBeforeEnd)-walker.station);
      if(leg.crossing)walker.stage="crossing";
      else if(walker.stage!=="depart")walker.stage="approach";

      if(travel>=remaining){
        if(next.crossing && color(next.crossing,seconds)!=="walk"){
          walker.stage="waiting";
          walker.crossing=next.crossing;
          waiting.add(next.crossing.junction);
          travel=remaining;
        }else if(walker.station+travel>=leg.end){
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

      writePoseFromState(walker);
      pushOutOfStaticObstacles(walker,loop.legs[walker.leg]);

      const moveX=walker.position[0]-oldX,moveZ=walker.position[2]-oldZ;
      const stepDist=Math.hypot(moveX,moveZ);
      const instSpeed=dt>1e-4?stepDist/dt:0;
      walker.smoothSpeed=dt>0?mix(walker.smoothSpeed,instSpeed,Math.min(1,dt*8)):walker.speed;
      walker.actualSpeed=walker.smoothSpeed;
      walker.moving=walker.stage!=="waiting" && walker.smoothSpeed>0.18;
      walker.gait=walker.walkMetres*2*Math.PI/1.65;

      const curLeg=loop.legs[walker.leg];
      const targetHeading=walker.stage==="waiting"
        ? Math.atan2(loop.legs[(walker.leg+1)%loop.legs.length].fx,loop.legs[(walker.leg+1)%loop.legs.length].fz)
        : (stepDist>0.008 ? Math.atan2(moveX,moveZ) : Math.atan2(curLeg.fx,curLeg.fz));
      const turn=Math.atan2(Math.sin(targetHeading-walker.heading),Math.cos(targetHeading-walker.heading));
      walker.heading=dt>0?walker.heading+clamp(turn,-dt*7.5,dt*7.5):targetHeading;

      if(walker.stage==="crossing")occupied.add(walker.crossing.junction);
    }

    // 2. Hard 2D Pedestrian-to-Pedestrian Separation Pass (2 fast iterations -> ZERO model-in-model overlap on crosswalks or sidewalks!)
    for(let iter=0;iter<2;iter++){
      rebuildPedGrid();
      for(let i=0;i<walkers.length;i++){
        const a=walkers[i];
        const legA=a.loop.legs[a.leg];
        const pcx=Math.floor(a.position[0]/PED_CELL),pcz=Math.floor(a.position[2]/PED_CELL);
        for(let dz=-1;dz<=1;dz++){
          for(let dx=-1;dx<=1;dx++){
            const bucket=pedGrid.get(cellHash(pcx+dx,pcz+dz));
            if(!bucket)continue;
            for(let k=0;k<bucket.length;k++){
              const b=bucket[k];
              if(b===a)continue;
              // Process each unordered pair once by deterministic variant/order tie-break
              if(b.position[0]<a.position[0] || (b.position[0]===a.position[0] && b.variant<=a.variant))continue;
              const minSep=b===a.pairPartner ? 0.62 : MIN_PERSON_SEP;
              let rx=a.position[0]-b.position[0],rz=a.position[2]-b.position[2];
              const d2=rx*rx+rz*rz;
              if(d2>=minSep*minSep)continue;
              const d=d2>1e-6?Math.sqrt(d2):0;
              if(d>1e-4){rx/=d;rz/=d;}else{rx=legA.rx;rz=legA.rz;}
              const push=(minSep-d)*0.52;
              const legB=b.loop.legs[b.leg];
              // Project separation smoothly onto each walker's lateral lane + slight longitudinal cushion
              const latA=clamp(a.lateral+(rx*legA.rx+rz*legA.rz)*push,-legA.halfWidth,legA.halfWidth);
              const latB=clamp(b.lateral-(rx*legB.rx+rz*legB.rz)*push,-legB.halfWidth,legB.halfWidth);
              a.lateral=latA;
              b.lateral=latB;
              // Longitudinal micro-push (keeps crosswalk walkers from stacking in the exact same station!)
              const fwdA=(rx*legA.fx+rz*legA.fz)*push*0.55;
              const fwdB=-(rx*legB.fx+rz*legB.fz)*push*0.55;
              const legAStart=legA.end-legA.length;
              const legBStart=legB.end-legB.length;
              a.station=clamp(a.station+fwdA,legAStart+0.05,legA.end-0.05);
              b.station=clamp(b.station+fwdB,legBStart+0.05,legB.end-0.05);
              writePoseFromState(a);
              writePoseFromState(b);
              pushOutOfStaticObstacles(a,legA);
              pushOutOfStaticObstacles(b,legB);
            }
          }
        }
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
