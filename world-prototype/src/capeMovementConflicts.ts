import type {V3} from "./contracts.ts";

type Footprint={station:number;x:number;z:number;dx:number;dz:number;reachX:number;reachZ:number};
export type MovementSweep={footprints:Footprint[];halfLength:number;halfWidth:number};
export type ConflictWindow={last:number;otherFirst:number;otherLast:number;merge?:{station:number;clear:number}[]};

const sampleSpacing=.75;

export function sweepMovement(length:number,bodyLength:number,bodyWidth:number,wheelbaseHalf:number,
  position:(station:number)=>V3):MovementSweep{
  const count=Math.max(1,Math.ceil(length/sampleSpacing));
  const halfLength=bodyLength/2+.38,halfWidth=bodyWidth/2+.18;
  const footprints:Footprint[]=[];
  for(let i=0;i<=count;i++){
    const station=length*i/count;
    const [x,,z]=position(station),front=position(station+wheelbaseHalf),back=position(station-wheelbaseHalf);
    const u=front[0]-back[0],v=front[2]-back[2],span=Math.hypot(u,v)||1;
    const dx=u/span,dz=v/span;
    footprints.push({station,x,z,dx,dz,reachX:Math.abs(dx)*halfLength+Math.abs(dz)*halfWidth,
      reachZ:Math.abs(dz)*halfLength+Math.abs(dx)*halfWidth});
  }
  return {footprints,halfLength,halfWidth};
}

export function conflictWindow(a:MovementSweep,b:MovementSweep,merging=false):ConflictWindow|undefined{
  const al=a.halfLength,aw=a.halfWidth,bl=b.halfLength,bw=b.halfWidth;
  let last=-Infinity,otherFirst=Infinity,otherLast=-Infinity;
  const clearAt=merging?new Map<number,number>():undefined;
  for(const p of a.footprints)for(const q of b.footprints){
    const dx=q.x-p.x,dz=q.z-p.z;
    if(Math.abs(dx)>p.reachX+q.reachX||Math.abs(dz)>p.reachZ+q.reachZ)continue;
    const dot=Math.abs(p.dx*q.dx+p.dz*q.dz),cross=Math.abs(p.dx*q.dz-p.dz*q.dx);
    if(Math.abs(dx*p.dx+dz*p.dz)>al+dot*bl+cross*bw||
      Math.abs(dx*p.dz-dz*p.dx)>aw+cross*bl+dot*bw||
      Math.abs(dx*q.dx+dz*q.dz)>bl+dot*al+cross*aw||
      Math.abs(dx*q.dz-dz*q.dx)>bw+cross*al+dot*aw)continue;
    last=Math.max(last,p.station);otherFirst=Math.min(otherFirst,q.station);otherLast=Math.max(otherLast,q.station);
    if(clearAt)clearAt.set(q.station,p.station);
  }
  if(last===-Infinity)return undefined;
  // Keep the contact interval conservative between successive samples.
  const merge=clearAt&&[...clearAt].sort(([a],[b])=>a-b).map(([station,clear])=>({
    station:Math.max(0,station-sampleSpacing),clear:clear+sampleSpacing,
  }));
  return {last:last+sampleSpacing,otherFirst:Math.max(0,otherFirst-sampleSpacing),otherLast:otherLast+sampleSpacing,merge};
}
