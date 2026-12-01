import type {V3,XZ} from "./contracts.ts";
import type {IslandRail,RailStation} from "./islandRail.ts";
import {horizontal,offset,unit,xz} from "./islandRailAlignment.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";
import {capeGroundCirculation,civicPlatformOpenings} from "./civicFacilities.ts";
import {mix,segment} from "./math.ts";

export const branchApproachWidth=2.45;
export const sharedPlatformEdge=(s:RailStation)=>s.transfer?s.transfer.spacing-regionalTrackOffset-1.72:5.35;

export interface PassengerSlab {a:XZ;b:XZ;width:number;top:number}
interface PassengerRamp {a:V3;b:V3;width:number}
interface GuardRun {a:V3;b:V3}
export function stationCirculation(s:RailStation){
  const p=xz(s.point),dir=s.direction,at=(u:number,v:number)=>offset(p,dir,u,s.side*v);
  const slabs:PassengerSlab[]=[],add=(a:XZ,b:XZ,width:number,top:number)=>slabs.push({a,b,width,top});
  const ramps:PassengerRamp[]=[];
  const guards:GuardRun[]=[];
  function guard(u:number,v:number,y:number,endU:number,endV:number,endY=y){
    const a=at(u,v),b=at(endU,endV);
    guards.push({a:[a[0],y,a[1]],b:[b[0],endY,b[1]]});
  }
  if(s.approach)for(let i=2;i<s.approach.length-1;i++)for(const side of [-1,1]){
    const a=s.approach[i-1],b=s.approach[i],axis=unit(xz(a),xz(b)),width=side*(branchApproachWidth/2-.045);
    const p=offset(xz(a),axis,0,width),q=offset(xz(b),axis,0,width);
    guards.push({a:[p[0],a[1],p[1]],b:[q[0],b[1],q[1]]});
  }
  const enter=s.access[1],exit=s.platform[1],rise=exit-enter,flights=Math.max(1,Math.ceil(Math.abs(rise)/2.75));
  const link=s.platformLink,rear=5.29;
  if(s.groundPlatforms){
    const {mainEntrance,passage}=capeGroundCirculation;
    const far=(distance:number)=>-2*regionalTrackOffset-distance;
    add(at(-20,3.5),at(20,3.5),3.7,exit);
    add(at(-20,far(3.5)),at(20,far(3.5)),3.7,exit);
    for(const u of [-19.94,19.94]){
      guard(u,1.70,exit,u,rear);
      guard(u,far(1.70),exit,u,far(rear));
    }
    const liftOpening=1.51,entranceOpening=2.62;
    guard(-19.94,rear,exit,passage-liftOpening,rear);
    guard(passage+liftOpening,rear,exit,19.94,rear);
    // Leave the full rear doorway open. The guard beside the hall is inside
    // the quay edge so it stays outside the original masonry and flooring.
    const hallRear=far(4.22);
    guard(-19.94,far(rear),exit,-19.08,hallRear);
    guard(-19.08,hallRear,exit,mainEntrance-entranceOpening,hallRear);
    guard(mainEntrance+entranceOpening,hallRear,exit,8.48,hallRear);
    guard(8.48,hallRear,exit,passage-liftOpening,far(rear));
    guard(passage+liftOpening,far(rear),exit,19.94,far(rear));
    return {slabs,guards,ramps};
  }
  if(s.streetHall){
    const width=2.8,front=-8,stationSide=10.25,landingSide=7.75,start=rise>1.2?-21:front;
    const end=start+Math.max(5,Math.abs(rise)/.05);
    const rampStart=at(start,landingSide),rampEnd=at(end,landingSide);
    add(at(-20,3.5),at(20,3.5),3.7,exit);
    add(at(front,9.75),at(front,14.3),8.45,enter);
    add(at(front,14.18),at(front,17.12),3.35,enter);
    if(Math.abs(rise)<.025){
      add(at(front,10.35),at(front,3.55),width,exit);
    }else{
      if(start!==front)add(at(front,stationSide),at(start,stationSide),width,enter);
      add(at(start,stationSide+.30),at(start,landingSide-.35),width,enter);
      ramps.push({a:[rampStart[0],enter,rampStart[1]],b:[rampEnd[0],exit,rampEnd[1]],width});
      add(at(end,landingSide+.35),at(end,3.55),width,exit);
      guard(start,landingSide-width/2,enter,end-width/2,landingSide-width/2,exit);
      guard(start+width/2,landingSide+width/2,enter,end,landingSide+width/2,exit);
    }
    const opening=Math.abs(rise)<.025?front:end;
    guard(-19.94,rear,exit,opening-1.42,rear);
    guard(opening+1.42,rear,exit,19.94,rear);
    for(const u of [-19.94,19.94])guard(u,1.70,exit,u,rear);
    return {slabs,guards,ramps};
  }
  if(s.parentStation&&link){
    add(at(-20,3.5),at(20,3.5),3.7,exit);
    for(const end of [-19.94,19.94])guard(end,1.70,exit,end,rear);
    guard(-19.94,rear,exit,link.along-1.36,rear);
    guard(link.along+1.36,rear,exit,19.94,rear);
    return {slabs,guards,ramps};
  }
  if(link){
    const a=at(link.along,4.95),b=xz(link.end);
    add(a,b,2.72,exit);
    const axis=unit(a,b);
    for(const side of [-1,1]){
      const p=offset(a,axis,-.06,side*1.32),q=offset(b,axis,.06,side*1.32);
      guards.push({a:[p[0],exit,p[1]],b:[q[0],exit,q[1]]});
    }
  }
  const inset=s.id==="north-gate"?.36:0;
  const w=1.55,reach=5.2,inner=6.95-inset,outer=8.64-inset;
  // Two parallel flights share a half-landing. Their slope and tread pitch
  // are identical in the drawn geometry and the walker’s floor query.
  // Approach the open end of the first flight squarely, outside its side
  // handrail. A diagonal straight to the first tread cuts across that rail.
  const entranceCorner=at(-reach-1.05,outer+1.85);
  if(s.id==="cape"&&s.civicHall){
    // The original staircase remains an alternate exit. Join from the east
    // end of the concourse so this old strip cannot overlay its floor.
    const turn=at(5.25,outer+1.85);
    add(at(10.7,5.75),turn,w,enter-.035);
    add(turn,entranceCorner,w,enter-.035);
  }else add(xz(s.access),entranceCorner,w,enter);
  add(entranceCorner,at(-reach-1.05,outer),w,enter);
  add(at(-reach-1.5,outer),at(-reach+.02,outer),w,enter);
  for(let i=0;i<flights;i++){
    const parity=i%2,v=parity?inner:outer,sign=parity?-1:1;
    const y=enter+rise*i/flights,next=enter+rise*(i+1)/flights;
    const steps=Math.max(1,Math.ceil(Math.abs(next-y)/.172));
    const u=-reach*sign;
    for(let j=0;j<steps;j++){
      add(at(u+sign*2*reach*j/steps,v),at(u+sign*2*reach*(j+1)/steps,v),w,y+(next-y)*(j+1)/steps);
    }
    const end=reach*sign;
    add(at(end+sign*.7,inner-w/2),at(end+sign*.7,outer+w/2),1.45,next);
    // Stay inside the slab edge. Both sides of each flight need protection
    // where the returning flight drops below it partway through the climb.
    for(const edge of [-1,1])guard(u,v+edge*(w/2-.04),y,end,v+edge*(w/2-.04),next);
    const back=end+sign*1.375,outerEdge=outer+w/2-.04,innerEdge=inner-w/2+.04;
    guard(back,innerEdge,next,back,outerEdge);
    guard(end,outerEdge,next,back,outerEdge);
    // At the upper landing this side leads to the footbridge.
    if(i<flights-1)guard(end,innerEdge,next,back,innerEdge);
  }
  const last=flights%2?1:-1;
  const bridge=last*(reach+.7);
  add(at(bridge,inner),at(bridge,3.6),1.45,exit);
  add(at(-20,3.5),at(20,3.5),3.7,exit);
  const opening=.70;
  function backGuard(a:number,b:number,v:number,doors:number[]){
    let left=Math.min(a,b),right=Math.max(a,b);
    for(const u of doors){
      if(u+1.36<=left||u-1.36>=right)continue;
      if(left<u-1.36)guard(left,v,exit,u-1.36,v);
      left=u+1.36;
    }
    if(left<right)guard(left,v,exit,right,v);
  }
  for(const side of [-1,1]){
    guard(bridge+side*opening,rear,exit,bridge+side*opening,inner-w/2+.04);
    guard(side*19.94,1.70,exit,side*19.94,rear);
    backGuard(side*19.94,bridge+side*opening,rear,s.civicHall?civicPlatformOpenings.near:
      link?[link.along,14]:s.transfer||s.approach?[14]:[]);
  }
  if(s.doubleTrack){
    const far=(v:number)=>-2*regionalTrackOffset-v;
    const edge=sharedPlatformEdge(s),middle=(1.65+edge)/2;
    add(at(-20,far(middle)),at(20,far(middle)),edge-1.65,exit);
    if(!s.transfer)backGuard(-19.94,19.94,far(rear),s.civicHall?civicPlatformOpenings.far:[]);
    if(s.transfer){
      guard(-19.94,4.29,exit,-19.94,rear);
      guard(-19.94,far(4.29),exit,-19.94,far(edge-.06));
    }
    guard(19.94,far(1.70),exit,19.94,far(edge-.06));
    if(!s.transfer)guard(-19.94,far(1.70),exit,-19.94,far(rear));
    // Both flights stay on their own platform. The bridge crosses above the
    // contact wires and has a clear turning landing at each head of stairs.
    const head=exit+6.35,width=1.48,stairStart=-18.2,stairEnd=-4.4,landing=stairEnd+.77;
    for(const v of [4.26,far(4.26)]){
      const count=38;
      for(let k=0;k<count;k++){
        const start=stairStart+(stairEnd-stairStart)*k/count,end=stairStart+(stairEnd-stairStart)*(k+1)/count;
        add(at(start,v),at(end,v),width,exit+(head-exit)*(k+1)/count);
      }
      for(const edge of [-1,1])guard(stairStart,v+edge*.70,exit,stairEnd,v+edge*.70,head);
      const outer=v+(v>0?.72:-.72);
      guard(stairEnd,outer,head,landing+.70,outer);
    }
    const back=far(4.26)-.74,front=4.26+.74;
    add(at(landing,back),at(landing,front),1.54,head);
    guard(landing+.70,back,head,landing+.70,front);
    guard(landing-.70,far(4.26)+.7,head,landing-.70,4.26-.7);
  }
  return {slabs,guards,ramps};
}
export function stationSlabs(s:RailStation):PassengerSlab[]{return stationCirculation(s).slabs;}

interface FloorEntry {slabs:PassengerSlab[];guards:GuardRun[];ramps:PassengerRamp[];x:number;z:number;approach?:V3[]}
const floors=new WeakMap<IslandRail,FloorEntry[]>();
function floorEntries(rail:IslandRail){
  let entries=floors.get(rail);
  if(!entries){entries=rail.stations.map(s=>({...stationCirculation(s),x:s.point[0],z:s.point[2],approach:s.approach}));floors.set(rail,entries);}
  return entries;
}
export function islandRailFloor(rail:IslandRail|undefined,x:number,z:number,feet:number):number|undefined{
  if(!rail)return;
  let highest:number|undefined;
  for(const s of rail.stations)if(s.approach){
    const a=s.approach[0],b=s.approach.at(-1)!;
    if(x<Math.min(a[0],b[0])-2||x>Math.max(a[0],b[0])+2||z<Math.min(a[2],b[2])-2||z>Math.max(a[2],b[2])+2)continue;
    const q=segment(x,z,a,b),y=mix(a[1],b[1],q.t);
    if(q.distance<=branchApproachWidth/2&&y<=feet+.35&&y>=feet-.78)highest=Math.max(highest??-Infinity,y);
  }
  for(const e of floorEntries(rail)){
    if(Math.abs(e.x-x)>30||Math.abs(e.z-z)>30)continue;
    for(const ramp of e.ramps){
      const q=segment(x,z,ramp.a,ramp.b),y=mix(ramp.a[1],ramp.b[1],q.t);
      if(q.distance<=ramp.width/2&&y<=feet+.35&&y>=feet-.78)highest=Math.max(highest??-Infinity,y);
    }
    for(const v of e.slabs){
      if(v.top>feet+.35||v.top<feet-.78)continue;
      const dx=v.b[0]-v.a[0],dz=v.b[1]-v.a[1],len=horizontal(v.a,v.b)||1;
      const u=((x-v.a[0])*dx+(z-v.a[1])*dz)/len,off=((z-v.a[1])*dx-(x-v.a[0])*dz)/len;
      if(u>=-.035&&u<=len+.035&&Math.abs(off)<=v.width/2+.025)highest=Math.max(highest??-Infinity,v.top);
    }
  }
  return highest;
}
export function railGuardBlocks(rail:IslandRail|undefined,x:number,z:number,feet:number,radius:number){
  if(!rail)return false;
  for(const e of floorEntries(rail)){
    if(Math.abs(x-e.x)>30||Math.abs(z-e.z)>30){
      const a=e.approach?.[0],b=e.approach?.at(-1);
      if(!a||!b||segment(x,z,a,b).distance>2)continue;
    }
    for(const {a,b} of e.guards){
      const dx=b[0]-a[0],dz=b[2]-a[2],len2=dx*dx+dz*dz;
      const f=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(len2||1)));
      const base=a[1]+(b[1]-a[1])*f;
      if(feet>base+1.12||feet+1.6<base)continue;
      if((x-a[0]-f*dx)**2+(z-a[2]-f*dz)**2<=(radius+.043)**2)return true;
    }
  }
  return false;
}

export function stationWell(s:RailStation){
  const p=xz(s.point);
  return [[-7.15,5.65],[7.15,5.65],[7.15,9.65],[-7.15,9.65]].map(([u,v])=>offset(p,s.direction,u,s.side*v));
}
