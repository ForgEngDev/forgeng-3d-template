import {partMatrix,type BuildingPart} from "../../src/scene/buildingData.ts";
import type {IslandRailLine} from "./islandRail.ts";
import type {V3} from "./contracts.ts";
import {railTimetable} from "./railTimetable.ts";
import {regionalRunningOffset} from "./regionalRailTrack.ts";

/** Multi-stop shuttle. Timings use capped acceleration and braking; each bogie
 * samples the same surveyed alignment as the running rails. */
export function islandRailService(line:IslandRailLine){
  const chain=[0],regional=line.kind==="regional";
  for(let i=1;i<line.points.length;i++){
    const a=line.points[i-1],b=line.points[i];chain.push(chain[i-1]+Math.hypot(a[0]-b[0],a[2]-b[2]));
  }
  const {period,motion,passingTime,nextStop}=railTimetable(line,chain);
  const position=(seconds:number)=>motion(seconds).metres;
  const firstStop=chain[line.stops[0]],lastStop=chain[line.stops.at(-1)!];
  const normals=regional&&line.structures&&!line.singleTrack?line.points.map((_,i)=>{
    const a=line.points[Math.max(0,i-1)],b=line.points[Math.min(i+1,line.points.length-1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],d=Math.hypot(dx,dz)||1;
    return [-dz/d,dx/d];
  }):undefined;
  function sample(m:number,increasing:boolean):V3{
    m=Math.max(0,Math.min(chain.at(-1)!,m));
    let lo=0,hi=chain.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(chain[mid]>m)hi=mid;else lo=mid;}
    const a=line.points[lo],b=line.points[hi],f=(m-chain[lo])/(chain[hi]-chain[lo]||1);
    const p:V3=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
    if(normals){
      const lateral=regionalRunningOffset(m,increasing,firstStop,lastStop);
      p[0]+=lateral*(normals[lo][0]*(1-f)+normals[hi][0]*f);
      p[2]+=lateral*(normals[lo][1]*(1-f)+normals[hi][1]*f);
    }
    return p;
  }
  const cars=regional?[-12.5,0,12.5]:[-7.3,7.3],length=regional?12.1:14.2;
  const parts:{car:number;part:BuildingPart}[]=[];
  for(let car=0;car<cars.length;car++){
    const box=(id:string,x:number,y:number,z:number,size:V3,tint:string,shearYx=0)=>parts.push({car,part:{id,center:[x,y,z],size,tint,kind:"frame",variant:0,shearYx}});
    const nose=regional?(car===0?-1:car===cars.length-1?1:0):0;
    const bodyLength=length-(nose?3.8:0),center=-nose*1.9;
    box("body",center,1.7,0,[bodyLength,2.45,2.77],"#deded1");
    box("roof",center,3.03,0,[bodyLength-.28,.24,2.62],regional?"#74817f":"#8a9188");
    box("fairing",center,.58,0,[bodyLength-.5,.37,2.59],regional?"#325167":"#2e6863");
    box("hvac",0,3.28,0,[3,.31,1.6],"#9caba6");
    if(regional&&line.structures&&car===1){
      box("pantograph-base",2.9,3.28,0,[1.52,.23,1.08],"#53605f");
      for(const side of [-.31,.31]){
        box("lower-arm",2.55,3.84,side,[1.36,.11,.09],"#445452",-.65);
        box("upper-arm",2.62,4.70,side,[1.50,.08,.075],"#52605c",.59);
      }
      box("collector-head",3.37,5.17,0,[.26,.12,1.70],"#384440");
    }
    for(const side of [-1,1]){
      box("bogie",side*length*.31,.25,0,[1.85,.44,1.98],"#303b3b");
      box("belt",center,1.25,side*1.39,[bodyLength,.33,.04],line.id==="works"?"#b57b26":line.id==="lower-terrace"?"#315bb1":line.singleTrack?"#227b79":regional?"#b5583c":"#188981");
      for(const x of [-.36,-.18,0,.18,.36])box("glazing",center+x*bodyLength,2.11,side*1.391,[bodyLength*.157,.83,.04],"#334d5a");
      if(nose||car!==(side<0?0:cars.length-1))continue;
      box("cab",side*(length/2+.01),2.05,0,[.04,.94,2.23],"#2d4351");
      for(const z of [-.94,.94])box("headlamp",side*(length/2+.04),1.22,z,[.045,.18,.29],"#ffdc99");
    }
  }
  function carFrames(seconds:number){
    const {metres:m,increasing}=motion(seconds);
    return cars.map(c=>{
      const a=sample(m+c-length*.31,increasing),b=sample(m+c+length*.31,increasing),dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz)||1;
      return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2,c:dx/run,s:dz/run,grade:(b[1]-a[1])/run};
    });
  }
  function matrices(seconds:number){
    const frames=carFrames(seconds);
    return parts.map(({car,part})=>{
      const f=frames[car],[u,v,w]=part.center;
      return partMatrix({...part,center:[f.x+f.c*u-f.s*w,f.y+v+u*f.grade,f.z+f.s*u+f.c*w],yaw:Math.atan2(f.s,f.c),shearYx:f.grade+(part.shearYx??0)},0);
    });
  }
  function cabMatrices(seconds:number){
    if(!regional)return [];
    const frames=carFrames(seconds);
    return [-1,1].map(sign=>{
      const f=frames[sign<0?0:frames.length-1];
      return new Float32Array([sign*f.c,sign*f.grade,sign*f.s,0,0,1,0,0,-sign*f.s,0,sign*f.c,0,f.x,f.y,f.z,1]);
    });
  }
  const glass=parts.map(({part})=>part.id==="glazing"||part.id==="cab");
  return {position,matrices,cabMatrices,period,passingTime,nextStop,motion,sample,glass,colors:parts.map(p=>p.part.tint!)};
}
