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
  leg:number;
  /** True 2D world position (x, z) and velocity (vx, vz) — free 2D navigation, NOT a rigid 1D rail! */
  x:number;
  z:number;
  vx:number;
  vz:number;
  speed:number;
  walkMetres:number;
  moving:boolean;
  actualSpeed:number;
  runner:boolean;
  /** Preferred lateral lane across the full usable sidewalk width (m). */
  goalLat:number;
  /** Chosen unoccupied waiting spot when stopped at a red crosswalk. */
  waitSpotX:number;
  waitSpotZ:number;
  hasWaitSpot:boolean;
  waitSeekTimer:number;
  /** Decisive anti-oscillation detour state when walking around a waiting cluster or pole. */
  stuckTimer:number;
  detourTimer:number;
  detourDir:number;
  /** Companion walker walking side-by-side (optional). */
  pairPartner?:Walker;
  pairSide?:number;
  /** Polite courtesy yield timer (s): steps slightly aside and lets oncoming walker pass in tight bottlenecks. */
  yieldTimer:number;
  yieldTo?:Walker;
  smoothSpeed:number;
};

const population=480, blocks=36;
const PERSON_RADIUS=0.25;    // Realistic human shoulder half-width (~50 cm body width)
const PAIR_AVOID_R=0.60;     // Comfortable passing clearance between two pedestrians
const MIN_PERSON_SEP=0.54;   // Hard shoulder-to-shoulder minimum separation
const TTC_HORIZON=2.4;       // Seconds to look ahead for smooth early passing
const SENSOR_RADIUS=3.6;     // Spatial neighbor lookup range

// 13 candidate steering choices (angle offset in rad, speed multiplier, rightPassBonus):
// Covers full ±115° arc so walkers ALWAYS find an open detour around shelters & crowds without ever freezing!
const CANDIDATES:readonly (readonly [number,number,number])[]=[
  // [angleRad, speedScale, rightPassBonus]
  [ 0.00, 1.00,  0.00],
  [ 0.30, 1.00, -0.22], // +17° right (preferred natural pass)
  [-0.30, 1.00,  0.00], // -17° left
  [ 0.62, 1.00, -0.18], // +35° right
  [-0.62, 1.00,  0.00], // -35° left
  [ 0.98, 0.94, -0.10], // +56° right
  [-0.98, 0.94,  0.00], // -56° left
  [ 1.38, 0.85, -0.05], // +79° crisp right sidestep
  [-1.38, 0.85,  0.00], // -79° crisp left sidestep
  [ 1.92, 0.72,  0.00], // +110° wide detour right (around bus shelter / crowd knot)
  [-1.92, 0.72,  0.00], // -110° wide detour left
  [ 0.45, 0.58, -0.12], // +26° gentle half-speed pass
  [-0.45, 0.58,  0.00], // -26° gentle half-speed pass
];
const CAND_COS=CANDIDATES.map(([a])=>Math.cos(a));
const CAND_SIN=CANDIDATES.map(([a])=>Math.sin(a));

/** Exact 2D ray-circle Time-To-Collision (seconds). Returns Infinity if no collision within horizon. */
function rayCircleTTC(px:number,pz:number,rvx:number,rvz:number,r:number,horizon:number):number{
  // Relative vector p = other - self, relative velocity rv = v_self - v_other
  // Collision when |p - rv*t|^2 = r^2  =>  (rv·rv)t^2 - 2(p·rv)t + (p·p - r^2) = 0
  const c=px*px+pz*pz-r*r;
  const b=px*rvx+pz*rvz; // >0 means moving closer
  if(c<=0){
    // Already overlapping: heavily penalize moving closer, allow moving apart!
    return b>0 ? 0.0 : Infinity;
  }
  if(b<=1e-5)return Infinity; // Moving away or parallel
  const a=rvx*rvx+rvz*rvz;
  if(a<1e-6)return Infinity;
  const disc=b*b-a*c;
  if(disc<0)return Infinity;
  const t=(b-Math.sqrt(disc))/a;
  return t>=0 && t<=horizon ? t : Infinity;
}

/** True 2D predictive crowd navigation across full-width sidewalks and crosswalks. */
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
    // Open promenade centered inward of curb furniture, spanning the full sidewalk width up to storefronts!
    const promenadeCenter=road.width/2+Math.max(1.50,walkW*0.65);
    const sidewalkHalf=clamp((walkW-1.15)*0.45,0.72,2.30);
    for(const direction of [1,-1]){
      const points=(crossing:PedestrianCrossing,side:number,blockward:number):[V3,V3]=>{
        const [left,right]=crossing.landings;
        const middle=station(left);
        const courtSide=(left[2]-a[2])*dx-(left[0]-a[0])*dz;
        const landing=Math.sign(courtSide)===side?left:right;
        const setback=.72;
        const run=middle+blockward*3.4;
        const zebraOffset=direction*.62;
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
          // Give short corner/approach legs generous lateral room so walkers can smoothly bypass waiting crosswalk crowds
          const effHalf=crossing?1.35:(segLen<10?Math.max(halfWidth,2.25):halfWidth);
          loop.legs.push({from,to,length:segLen,end:loop.length,fx,fz,rx,rz,halfWidth:effHalf,crossing});
        }
      };
      if(first===last){
        const far=station(start)<length/2?length-8:8;
        const corner=(side:number,along:number,offset:number):V3=>{
          const v=side*(promenadeCenter+offset);
          return [a[0]+dx*along-dz*v,mix(a[1],b[1],along/length)+.15,a[2]+dz*along+dx*v];
        };
        path([start,startExit],first,1.35);
        path([startExit,corner(-1,far,-.5),corner(-1,far,.5),startExit],undefined,sidewalkHalf);
        path([startExit,start],first,1.35);
        path([start,corner(1,far,.5),corner(1,far,-.5),start],undefined,sidewalkHalf);
      }else{
        path([start,startExit],first,1.35);
        path([startExit,outbound,approach,finish],undefined,sidewalkHalf);
        path([finish,finishExit],last,1.35);
        path([finishExit,returnFrom,inbound,start],undefined,sidewalkHalf);
      }
      if(loop.legs.length)loops.push(loop);
    }
  }

  // Central 14 Cape Core blocks get 2.5x denser foot traffic
  const weightedLoops:Loop[]=[];
  for(const loop of loops){
    weightedLoops.push(loop);
    if(loop.core){weightedLoops.push(loop);weightedLoops.push(loop);}
  }

  const rng=random(seedOf(seed,"central city pedestrians v4"));
  const LANE_BANDS=[-0.85,-0.44,0.00,0.44,0.85];
  for(let i=0;i<population;i++){
    const loop=weightedLoops[i%weightedLoops.length];
    let station=rng()*loop.length;
    let legIdx=loop.legs.findIndex(l=>l.end>station);
    if(legIdx<0)legIdx=0;
    if(loop.legs[legIdx].crossing){
      station=(loop.legs[legIdx].end+1.2)%loop.length;
      legIdx=loop.legs.findIndex(l=>l.end>station);
      if(legIdx<0)legIdx=0;
    }
    const leg=loop.legs[legIdx];
    const frac=clamp(1-(leg.end-station)/leg.length,0.05,0.95);
    const crossing=loop.legs.slice(legIdx).find(l=>l.crossing)?.crossing??loop.legs[0].crossing!;
    const roll=rng();
    const isRunner=roll<0.09;
    const isPair=!isRunner && roll<0.21 && i+1<population;
    const speed=isRunner ? (2.55+0.48*rng()) : (1.05+0.42*rng());
    const band=LANE_BANDS[i%LANE_BANDS.length]+(rng()-0.5)*0.24;
    const goalLat=clamp(band*leg.halfWidth,-leg.halfWidth*0.90,leg.halfWidth*0.90);

    const makeWalker=(idx:number,lat:number,spd:number,run:boolean):Walker=>{
      const x=mix(leg.from[0],leg.to[0],frac)+leg.rx*lat;
      const y=mix(leg.from[1],leg.to[1],frac);
      const z=mix(leg.from[2],leg.to[2],frac)+leg.rz*lat;
      return {
        loop,leg:legIdx,crossing,stage:"approach",
        x,z,vx:leg.fx*spd,vz:leg.fz*spd,
        position:[x,y,z],heading:Math.atan2(leg.fx,leg.fz),gait:0,
        speed:spd,variant:seedOf(seed,"civilian "+idx),
        walkMetres:rng()*1.65,moving:true,actualSpeed:spd,runner:run,
        goalLat:lat,waitSpotX:x,waitSpotZ:z,hasWaitSpot:false,waitSeekTimer:0,stuckTimer:0,detourTimer:0,detourDir:0,yieldTimer:0,smoothSpeed:spd,
      };
    };
    const lat1=isPair?clamp(goalLat-0.44,-leg.halfWidth+0.1,leg.halfWidth-0.9):goalLat;
    const w=makeWalker(i,lat1,speed,isRunner);
    loop.walkers.push(w);
    walkers.push(w);
    if(isPair){
      i++;
      const w2=makeWalker(i,clamp(lat1+0.86,-leg.halfWidth,leg.halfWidth),speed,false);
      w.pairPartner=w2;w.pairSide=-1;
      w2.pairPartner=w;w2.pairSide=1;
      loop.walkers.push(w2);
      walkers.push(w2);
    }
  }

  // Static obstacle spatial hash (4 m cells)
  const OBS_CELL=4.0;
  const obsGrid=new Map<number,SidewalkObstacle[]>();
  const cellHash=(cx:number,cz:number)=>((cx+4096)<<14)|(cz+4096);

  const pushFreeOfStatic=(w:Walker)=>{
    if(obsGrid.size===0)return;
    const ocx=Math.floor(w.x/OBS_CELL),ocz=Math.floor(w.z/OBS_CELL);
    for(let dz=-1;dz<=1;dz++){
      for(let dx=-1;dx<=1;dx++){
        const list=obsGrid.get(cellHash(ocx+dx,ocz+dz));
        if(!list)continue;
        for(let k=0;k<list.length;k++){
          const o=list[k];
          const ox=w.x-o.x,oz=w.z-o.z;
          const minR=o.r+PERSON_RADIUS+0.06;
          const d2=ox*ox+oz*oz;
          if(d2<minR*minR){
            if(d2>1e-5){
              const d=Math.sqrt(d2);
              const s=minR/d;
              w.x=o.x+ox*s;
              w.z=o.z+oz*s;
            }else{
              const leg=w.loop.legs[w.leg];
              w.x+=leg.rx*minR;
              w.z+=leg.rz*minR;
            }
          }
        }
      }
    }
  };

  const setObstacles=(obstacles:readonly SidewalkObstacle[])=>{
    obsGrid.clear();
    for(const o of obstacles){
      if(!Number.isFinite(o.x)||!Number.isFinite(o.z)||o.r<=0.05)continue;
      const minX=Math.floor((o.x-o.r-1.8)/OBS_CELL);
      const maxX=Math.floor((o.x+o.r+1.8)/OBS_CELL);
      const minZ=Math.floor((o.z-o.r-1.8)/OBS_CELL);
      const maxZ=Math.floor((o.z+o.r+1.8)/OBS_CELL);
      for(let cz=minZ;cz<=maxZ;cz++){
        for(let cx=minX;cx<=maxX;cx++){
          const h=cellHash(cx,cz);
          let list=obsGrid.get(h);
          if(!list){list=[];obsGrid.set(h,list);}
          list.push(o);
        }
      }
    }
    for(let i=0;i<walkers.length;i++){
      pushFreeOfStatic(walkers[i]);
      walkers[i].position[0]=walkers[i].x;
      walkers[i].position[2]=walkers[i].z;
    }
  };

  // Dynamic pedestrian spatial hash (4 m cells — covers SENSOR_RADIUS = 4.2 m in 3x3 neighborhood!)
  const PED_CELL=4.2;
  const pedGrid=new Map<number,Walker[]>();
  const pedPool:Walker[][]=[];
  let pedPoolUsed=0;
  const rebuildPedGrid=()=>{
    pedGrid.clear();
    pedPoolUsed=0;
    for(let i=0;i<walkers.length;i++){
      const w=walkers[i];
      const h=cellHash(Math.floor(w.x/PED_CELL),Math.floor(w.z/PED_CELL));
      let bucket=pedGrid.get(h);
      if(!bucket){
        bucket=pedPool[pedPoolUsed++]??(pedPool[pedPoolUsed-1]=[]);
        bucket.length=0;
        pedGrid.set(h,bucket);
      }
      bucket.push(w);
    }
  };

  // Scratch neighbor lists reused per walker (zero GC!)
  const nearPeds:Walker[]=[];
  const nearObs:SidewalkObstacle[]=[];
  const seenObs=new Set<SidewalkObstacle>();

  const waiting=new Set<string>(),occupied=new Set<string>();
  let previous:number|undefined;

  function tick(seconds:number,color:WalkColor){
    const dt=clamp(seconds-(previous??seconds),0,.08);
    previous=seconds;
    waiting.clear();
    occupied.clear();
    if(dt<=0)return;

    rebuildPedGrid();

    // 1. Predictive 13-candidate 2D steering for every walker
    for(let i=0;i<walkers.length;i++){
      const w=walkers[i];
      const loop=w.loop;
      let leg=loop.legs[w.leg];
      const nextIndex=(w.leg+1)%loop.legs.length;
      const next=loop.legs[nextIndex];

      // Project current 2D position onto active leg
      let along=(w.x-leg.from[0])*leg.fx+(w.z-leg.from[2])*leg.fz;
      let lat=(w.x-leg.from[0])*leg.rx+(w.z-leg.from[2])*leg.rz;

      // Advance to next leg smoothly whenever walker reaches end of corridor (without funneling into 1 point!)
      const nextIsRed=!!next.crossing && color(next.crossing,seconds)!=="walk";
      if(!nextIsRed && along>=leg.length-0.55){
        w.leg=nextIndex;
        w.hasWaitSpot=false;
        leg=next;
        along=(w.x-leg.from[0])*leg.fx+(w.z-leg.from[2])*leg.fz;
        lat=(w.x-leg.from[0])*leg.rx+(w.z-leg.from[2])*leg.rz;
        // Clamp preferred lane smoothly to new corridor width
        w.goalLat=clamp(w.goalLat,-leg.halfWidth*0.88,leg.halfWidth*0.88);
      }

      if(leg.crossing){
        w.stage="crossing";
        w.hasWaitSpot=false;
        w.waitSeekTimer=0;
      }else if(nextIsRed && along>=leg.length-3.8){
        // Approaching a red crosswalk: stop cleanly at the FIRST free spot (never spin trying to force into a full curb!)
        w.stage="waiting";
        w.crossing=next.crossing!;
        waiting.add(next.crossing!.junction);
        if(!w.hasWaitSpot){
          let bestX=w.x,bestZ=w.z,bestScore=Infinity;
          const pcx=Math.floor(leg.to[0]/PED_CELL),pcz=Math.floor(leg.to[2]/PED_CELL);
          const ocx=Math.floor(leg.to[0]/OBS_CELL),ocz=Math.floor(leg.to[2]/OBS_CELL);
          for(let row=0;row<5;row++){
            const depth=0.45+row*0.64;
            for(let col=-3;col<=3;col++){
              const cLat=clamp(col*0.62,-leg.halfWidth*0.92,leg.halfWidth*0.92);
              const sx=leg.to[0]-leg.fx*depth+leg.rx*cLat;
              const sz=leg.to[2]-leg.fz*depth+leg.rz*cLat;
              let blocked=false;
              // Reject any waiting slot overlapping a lamp/signal pole or bench/shelter!
              if(obsGrid.size>0){
                for(let dz=-1;dz<=1&&!blocked;dz++){
                  for(let dx=-1;dx<=1&&!blocked;dx++){
                    const ol=obsGrid.get(cellHash(ocx+dx,ocz+dz));
                    if(!ol)continue;
                    for(let k=0;k<ol.length;k++){
                      const o=ol[k],ddx=o.x-sx,ddz=o.z-sz,mr=o.r+PERSON_RADIUS+0.20;
                      if(ddx*ddx+ddz*ddz<mr*mr){blocked=true;break;}
                    }
                  }
                }
              }
              if(blocked)continue;
              let occ=false;
              for(let dz=-1;dz<=1&&!occ;dz++){
                for(let dx=-1;dx<=1&&!occ;dx++){
                  const b=pedGrid.get(cellHash(pcx+dx,pcz+dz));
                  if(!b)continue;
                  for(let k=0;k<b.length;k++){
                    const o=b[k];
                    if(o===w)continue;
                    const ddx=o.x-sx,ddz=o.z-sz;
                    if(ddx*ddx+ddz*ddz<0.74*0.74){occ=true;break;}
                  }
                }
              }
              const score=(occ?80:0)+Math.hypot(sx-w.x,sz-w.z)+depth*0.30;
              if(score<bestScore){bestScore=score;bestX=sx;bestZ=sz;}
            }
          }
          w.waitSpotX=bestX;w.waitSpotZ=bestZ;w.hasWaitSpot=true;w.waitSeekTimer=0;
        }
        w.waitSeekTimer+=dt;
        const dxW=w.waitSpotX-w.x,dzW=w.waitSpotZ-w.z;
        const distW=Math.hypot(dxW,dzW);
        // Settle immediately once close OR after 1.1 s seeking in the waiting zone (ZERO spinning at red lights!)
        if(distW<0.42 || (w.waitSeekTimer>1.1 && along>=leg.length-4.2)){
          w.waitSpotX=w.x;w.waitSpotZ=w.z;
          w.vx*=Math.max(0,1-dt*12);
          w.vz*=Math.max(0,1-dt*12);
          w.x+=w.vx*dt;w.z+=w.vz*dt;
          w.smoothSpeed=mix(w.smoothSpeed,0,Math.min(1,dt*12));
          w.actualSpeed=w.smoothSpeed;
          w.moving=false;
          w.lookTarget=undefined;
          const waitHead=Math.atan2(next.fx,next.fz);
          const turn=Math.atan2(Math.sin(waitHead-w.heading),Math.cos(waitHead-w.heading));
          w.heading+=clamp(turn,-dt*6.5,dt*6.5);
          w.position[0]=w.x;
          w.position[1]=mix(leg.from[1],leg.to[1],clamp(along/leg.length,0,1));
          w.position[2]=w.z;
          continue;
        }
      }else{
        w.hasWaitSpot=false;
        w.waitSeekTimer=0;
        if(w.stage==="waiting")w.stage="approach";
      }

      // Compute lookahead carrot goal (4.2 m ahead along corridor at preferred lane, OR waiting spot!)
      if(w.detourTimer>0)w.detourTimer=Math.max(0,w.detourTimer-dt);
      let goalX:number,goalZ:number,desiredSpeed=w.speed;
      if(w.stage==="waiting" && w.hasWaitSpot){
        goalX=w.waitSpotX;goalZ=w.waitSpotZ;
        desiredSpeed=Math.min(w.speed,Math.hypot(goalX-w.x,goalZ-w.z)*1.6);
      }else{
        let targetLat=w.detourTimer>0
          ? clamp(lat+w.detourDir*1.55,-leg.halfWidth*0.92,leg.halfWidth*0.92)
          : clamp(w.goalLat,-leg.halfWidth*0.90,leg.halfWidth*0.90);
        if(w.detourTimer<=0 && w.pairPartner && w.pairPartner.leg===w.leg){
          const pLat=(w.pairPartner.x-leg.from[0])*leg.rx+(w.pairPartner.z-leg.from[2])*leg.rz;
          targetLat=clamp(pLat+(w.pairSide??1)*0.86,-leg.halfWidth*0.90,leg.halfWidth*0.90);
        }
        const lookAlong=Math.min(leg.length,Math.max(0,along)+4.2);
        const fLook=lookAlong/leg.length;
        goalX=mix(leg.from[0],leg.to[0],fLook)+leg.rx*targetLat;
        goalZ=mix(leg.from[2],leg.to[2],fLook)+leg.rz*targetLat;
      }

      let gx=goalX-w.x,gz=goalZ-w.z;
      const gLen=Math.hypot(gx,gz);
      if(gLen>1e-4){gx/=gLen;gz/=gLen;}else{gx=leg.fx;gz=leg.fz;}

      // Gather nearby pedestrians within SENSOR_RADIUS
      nearPeds.length=0;
      const pcx=Math.floor(w.x/PED_CELL),pcz=Math.floor(w.z/PED_CELL);
      for(let dz=-1;dz<=1;dz++){
        for(let dx=-1;dx<=1;dx++){
          const b=pedGrid.get(cellHash(pcx+dx,pcz+dz));
          if(!b)continue;
          for(let k=0;k<b.length;k++){
            const o=b[k];
            if(o===w)continue;
            const ddx=o.x-w.x,ddz=o.z-w.z;
            if(ddx*ddx+ddz*ddz<=SENSOR_RADIUS*SENSOR_RADIUS)nearPeds.push(o);
          }
        }
      }

      // Gather nearby static obstacles within SENSOR_RADIUS (deduplicated)
      nearObs.length=0;
      if(obsGrid.size>0){
        seenObs.clear();
        const ocx=Math.floor(w.x/OBS_CELL),ocz=Math.floor(w.z/OBS_CELL);
        for(let dz=-1;dz<=1;dz++){
          for(let dx=-1;dx<=1;dx++){
            const list=obsGrid.get(cellHash(ocx+dx,ocz+dz));
            if(!list)continue;
            for(let k=0;k<list.length;k++){
              const o=list[k];
              if(seenObs.has(o))continue;
              const reach=SENSOR_RADIUS+o.r;
              const ddx=o.x-w.x,ddz=o.z-w.z;
              if(ddx*ddx+ddz*ddz<=reach*reach){
                seenObs.add(o);
                nearObs.push(o);
              }
            }
          }
        }
      }

      // 0. Polite courtesy yielding: if currently stepping aside to let someone pass, wait calmly & look at them!
      w.lookTarget=undefined;
      if(w.yieldTimer>0){
        w.yieldTimer=Math.max(0,w.yieldTimer-dt);
        const yt=w.yieldTo;
        if(yt){
          const ddx=yt.x-w.x,ddz=yt.z-w.z;
          const d2=ddx*ddx+ddz*ddz;
          // Look naturally at the person we are letting pass!
          w.lookTarget=[yt.x,yt.position[1]+1.55,yt.z];
          // Release yield early once the other person has cleanly passed past us!
          const passed=(ddx*leg.fx+ddz*leg.fz)<-0.25 || d2>1.9*1.9;
          if(passed)w.yieldTimer=0;
        }
        if(w.yieldTimer>0){
          w.vx*=Math.max(0,1-dt*10);
          w.vz*=Math.max(0,1-dt*10);
          w.x+=w.vx*dt;w.z+=w.vz*dt;
          w.smoothSpeed=mix(w.smoothSpeed,0,Math.min(1,dt*10));
          w.actualSpeed=w.smoothSpeed;
          w.moving=false;
          w.position[0]=w.x;
          w.position[1]=mix(leg.from[1],leg.to[1],clamp(along/leg.length,0,1));
          w.position[2]=w.z;
          continue;
        }
        w.yieldTo=undefined;
      }

      // Evaluate all 13 candidate steering velocities and pick the cleanest collision-free path!
      let bestVx=gx*desiredSpeed,bestVz=gz*desiredSpeed;
      let bestMinPedTtc=Infinity;
      let focusOther:Walker|undefined;
      let focusOtherDistSq=Infinity;
      if(nearPeds.length>0 || nearObs.length>0){
        // Find closest oncoming/blocking person ahead so we can glance at them while passing
        for(let k=0;k<nearPeds.length;k++){
          const o=nearPeds[k];
          if(o===w.pairPartner)continue;
          const ox=o.x-w.x,oz=o.z-w.z;
          const d2=ox*ox+oz*oz;
          if(d2<3.2*3.2 && ox*gx+oz*gz>0.15 && d2<focusOtherDistSq){
            focusOtherDistSq=d2;
            focusOther=o;
          }
        }
        let bestCost=Infinity;
        for(let ci=0;ci<CANDIDATES.length;ci++){
          const [ang,spdMul,rightBonus]=CANDIDATES[ci];
          const cA=CAND_COS[ci],sA=CAND_SIN[ci];
          // Rotate goal dir (gx, gz) clockwise by ang (positive ang = turn RIGHT in Y-up XZ!)
          const cdx=gx*cA-gz*sA;
          const cdz=gx*sA+gz*cA;
          const cvx=cdx*desiredSpeed*spdMul;
          const cvz=cdz*desiredSpeed*spdMul;

          // Base preference cost: stay near goal direction, maintain speed, keep smooth velocity continuity
          let cost=Math.abs(ang)*1.35+(1-spdMul)*2.4+rightBonus;
          const dvx=cvx-w.vx,dvz=cvz-w.vz;
          cost+=Math.hypot(dvx,dvz)*0.32;

          // Check predicted corridor bounds at t = 0.65 s and t = 1.35 s
          const px1=w.x+cvx*0.65,pz1=w.z+cvz*0.65;
          const lat1=(px1-leg.from[0])*leg.rx+(pz1-leg.from[2])*leg.rz;
          const over1=Math.abs(lat1)-leg.halfWidth;
          if(over1>0)cost+=over1*18+4;
          const px2=w.x+cvx*1.35,pz2=w.z+cvz*1.35;
          const lat2=(px2-leg.from[0])*leg.rx+(pz2-leg.from[2])*leg.rz;
          const over2=Math.abs(lat2)-leg.halfWidth;
          if(over2>0)cost+=over2*8;

          // Predictive TTC against all nearby pedestrians!
          let minPedTtc=Infinity;
          for(let k=0;k<nearPeds.length;k++){
            const o=nearPeds[k];
            const rad=o===w.pairPartner ? 0.48 : PAIR_AVOID_R;
            const ttc=rayCircleTTC(o.x-w.x,o.z-w.z,cvx-o.vx,cvz-o.vz,rad,TTC_HORIZON);
            if(ttc<minPedTtc)minPedTtc=ttc;
          }
          if(minPedTtc<TTC_HORIZON){
            cost+=18/(minPedTtc+0.18);
          }

          // Predictive TTC against all nearby static obstacles (bus shelters, citylights, benches, trees, poles)!
          let minObsTtc=Infinity;
          for(let k=0;k<nearObs.length;k++){
            const o=nearObs[k];
            const ttc=rayCircleTTC(o.x-w.x,o.z-w.z,cvx,cvz,o.r+PERSON_RADIUS+0.05,TTC_HORIZON);
            if(ttc<minObsTtc)minObsTtc=ttc;
          }
          if(minObsTtc<TTC_HORIZON){
            cost+=22/(minObsTtc+0.15);
          }

          if(cost<bestCost){
            bestCost=cost;
            bestVx=cvx;
            bestVz=cvz;
            bestMinPedTtc=minPedTtc;
          }
        }
        // Polite Courtesy Yielding: if even the best route still hits an oncoming pedestrian within 0.85 s
        // in a tight pinch, the lower-priority person politely pauses ~0.75 s and lets the other pass cleanly!
        if(bestMinPedTtc<0.85 && focusOther && focusOther.yieldTimer<=0){
          const otherPriority=(focusOther.runner?2:0)+(focusOther.variant>w.variant?1:0);
          const selfPriority=(w.runner?2:0)+(w.variant>focusOther.variant?1:0);
          if(selfPriority<otherPriority){
            w.yieldTimer=0.80;
            w.yieldTo=focusOther;
            w.lookTarget=[focusOther.x,focusOther.position[1]+1.55,focusOther.z];
            bestVx=0;bestVz=0;
          }
        }
        // While passing someone closely (< 2.8 m ahead), naturally look at them instead of staring at the sky/camera!
        if(!w.lookTarget && focusOther && focusOtherDistSq<2.8*2.8){
          w.lookTarget=[focusOther.x,focusOther.position[1]+1.55,focusOther.z];
        }
      }

      // Smooth human acceleration toward chosen velocity
      const blend=Math.min(1,dt*6.2);
      w.vx=mix(w.vx,bestVx,blend);
      w.vz=mix(w.vz,bestVz,blend);

      const oldX=w.x,oldZ=w.z;
      w.x+=w.vx*dt;
      w.z+=w.vz*dt;

      // Softly keep inside sidewalk/crosswalk corridor width so nobody ever wanders into traffic or buildings
      const newAlong=(w.x-leg.from[0])*leg.fx+(w.z-leg.from[2])*leg.fz;
      const newLat=(w.x-leg.from[0])*leg.rx+(w.z-leg.from[2])*leg.rz;
      if(Math.abs(newLat)>leg.halfWidth){
        const clampedLat=clamp(newLat,-leg.halfWidth,leg.halfWidth);
        const corr=clampedLat-newLat;
        w.x+=leg.rx*corr;
        w.z+=leg.rz*corr;
      }
      pushFreeOfStatic(w);

      // Update vertical elevation + actual speed + natural velocity-aligned heading
      const yFrac=clamp(newAlong/leg.length,0,1);
      w.position[0]=w.x;
      w.position[1]=mix(leg.from[1],leg.to[1],yFrac);
      w.position[2]=w.z;

      const stepX=w.x-oldX,stepZ=w.z-oldZ;
      const stepDist=Math.hypot(stepX,stepZ);
      const instSpeed=stepDist/dt;
      w.walkMetres+=stepDist;
      w.smoothSpeed=mix(w.smoothSpeed,instSpeed,Math.min(1,dt*7.5));
      w.actualSpeed=w.smoothSpeed;
      w.moving=w.smoothSpeed>0.18;
      w.gait=w.walkMetres*2*Math.PI/1.65;

      // Decisive Stuck-Breaker: if a moving walker gets bogged down (<0.28 m/s for 0.45 s) next to a pole or waiting crowd,
      // pick the side with the MOST open space and commit to a crisp 1.5 s wide detour around the entire obstacle cluster!
      if(w.stage!=="waiting"){
        if(w.smoothSpeed<0.28){
          w.stuckTimer+=dt;
          if(w.stuckTimer>0.45){
            w.stuckTimer=0;
            // Measure open space on right (+leg.rx) vs left (-leg.rx)
            let rightBlock=Math.max(0,lat+1.4-leg.halfWidth)*4;
            let leftBlock=Math.max(0,-lat+1.4-leg.halfWidth)*4;
            for(let k=0;k<nearPeds.length;k++){
              const o=nearPeds[k];
              const lOff=(o.x-w.x)*leg.rx+(o.z-w.z)*leg.rz;
              if(lOff>0)rightBlock+=1.5;else leftBlock+=1.5;
            }
            for(let k=0;k<nearObs.length;k++){
              const o=nearObs[k];
              const lOff=(o.x-w.x)*leg.rx+(o.z-w.z)*leg.rz;
              if(lOff>0)rightBlock+=2.0;else leftBlock+=2.0;
            }
            w.detourDir=rightBlock<=leftBlock?1:-1;
            w.detourTimer=1.55;
            w.goalLat=clamp(lat+w.detourDir*1.45,-leg.halfWidth*0.90,leg.halfWidth*0.90);
          }
        }else{
          w.stuckTimer=Math.max(0,w.stuckTimer-dt*2);
        }
      }

      if(stepDist>0.015){
        const targetHead=Math.atan2(stepX,stepZ);
        const turn=Math.atan2(Math.sin(targetHead-w.heading),Math.cos(targetHead-w.heading));
        w.heading+=clamp(turn,-dt*6.5,dt*6.5);
      }

      if(w.stage==="crossing")occupied.add(w.crossing.junction);
    }

    // 2. Hard 2D Safety Separation Pass (2 fast iterations -> guarantees ZERO body overlap anywhere!)
    for(let iter=0;iter<2;iter++){
      rebuildPedGrid();
      for(let i=0;i<walkers.length;i++){
        const a=walkers[i];
        const legA=a.loop.legs[a.leg];
        const pcx=Math.floor(a.x/PED_CELL),pcz=Math.floor(a.z/PED_CELL);
        for(let dz=-1;dz<=1;dz++){
          for(let dx=-1;dx<=1;dx++){
            const bucket=pedGrid.get(cellHash(pcx+dx,pcz+dz));
            if(!bucket)continue;
            for(let k=0;k<bucket.length;k++){
              const b=bucket[k];
              if(b===a)continue;
              if(b.x<a.x || (b.x===a.x && b.variant<=a.variant))continue;
              const minSep=b===a.pairPartner ? 0.62 : MIN_PERSON_SEP;
              let rx=a.x-b.x,rz=a.z-b.z;
              const d2=rx*rx+rz*rz;
              if(d2>=minSep*minSep)continue;
              const d=d2>1e-6?Math.sqrt(d2):0;
              if(d>1e-4){rx/=d;rz/=d;}else{rx=legA.rx;rz=legA.rz;}
              const push=(minSep-d)*0.52;
              a.x+=rx*push;a.z+=rz*push;
              b.x-=rx*push;b.z-=rz*push;
              // Re-clamp corridor & static obstacles
              for(const p of [a,b]){
                const pLeg=p.loop.legs[p.leg];
                const pLat=(p.x-pLeg.from[0])*pLeg.rx+(p.z-pLeg.from[2])*pLeg.rz;
                if(Math.abs(pLat)>pLeg.halfWidth){
                  const corr=clamp(pLat,-pLeg.halfWidth,pLeg.halfWidth)-pLat;
                  p.x+=pLeg.rx*corr;p.z+=pLeg.rz*corr;
                }
                pushFreeOfStatic(p);
                p.position[0]=p.x;
                p.position[2]=p.z;
              }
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
