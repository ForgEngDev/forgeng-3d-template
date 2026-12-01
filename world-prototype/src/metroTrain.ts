import type {CanalReach} from "./urbanTransit.ts";
import type {V3} from "./contracts.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {partMatrix} from "../../src/scene/buildingData.ts";

/** A bidirectional two-car local service. Both bogies sample track chainage,
 * so car bodies follow the surveyed elevation and yaw through each joint. */
export function metroTrain(reaches:CanalReach[]){
  const chain=[0];
  for(const {track:[a,b]} of reaches)chain.push(chain.at(-1)!+Math.hypot(b[0]-a[0],b[2]-a[2]));
  const middle=Math.floor(reaches.length/2);
  const stops=[0,middle,reaches.length-1].map(i=>(chain[i]+chain[i+1])/2);
  const sequence=[stops[1],stops[2],stops[1],stops[0]];
  const durations=sequence.map((s,i)=>Math.abs(sequence[(i+1)%4]-s)/11);
  const dwell=8,period=4*dwell+durations.reduce((a,b)=>a+b,0);
  function position(seconds:number){
    let t=seconds%period;
    for(let i=0;i<4;i++){
      if(t<dwell)return sequence[i];
      t-=dwell;
      if(t<durations[i]){
        const f=t/durations[i],smooth=f*f*(3-2*f);
        return sequence[i]+(sequence[(i+1)%4]-sequence[i])*smooth;
      }
      t-=durations[i];
    }
    return sequence[0];
  }
  function point(distance:number):V3{
    const i=chain.findIndex((e,k)=>k>0&&e>=distance)-1,idx=i<0?reaches.length-1:i;
    const [a,b]=reaches[idx].track,t=(distance-chain[idx])/(chain[idx+1]-chain[idx]);
    return a.map((v,k)=>v+t*(b[k]-v)) as V3;
  }
  const pieces:{car:number;part:BuildingPart}[]=[];
  for(const car of [-1,1]){
    const box=(id:string,x:number,y:number,z:number,size:V3,tint:string)=>
      pieces.push({car,part:{id,kind:"frame",variant:0,center:[x,y,z],size,tint}});
    box("salon",0,1.83,0,[14.6,2.54,2.88],"#d5dace");
    box("skirt",0,.69,0,[14.1,.44,2.75],"#365e61");
    box("roof",0,3.18,0,[13.9,.21,2.8],"#818c88");
    for(const x of [-4.8,4.8])box("bogie",x,.28,0,[2.2,.48,2.0],"#343936");
    for(const side of [-1,1]){
      box("stripe",0,1.27,side*1.45,[14.5,.26,.05],"#36827f");
      for(let i=-3;i<=3;i++)box("window",i*1.98,2.17,side*1.455,[1.56,.9,.05],"#385866");
    }
    box("windscreen",car*7.31,2.11,0,[.045,1.05,2.45],"#344e58");
    for(const z of [-1,1])box("lamp",car*7.34,1.21,z,[.055,.17,.33],"#f0d899");
  }
  function matrices(seconds:number){
    const head=position(seconds);
    const frames=[-1,1].map(car=>{
      const m=head+car*7.6,a=point(m-4.8),b=point(m+4.8),dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
      return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2,c:dx/run,s:dz/run,grade:(b[1]-a[1])/run};
    });
    return pieces.map(({part,car})=>{
      const {x,y,z,c,s,grade}=frames[car===1?1:0],[u,v,w]=part.center;
      return partMatrix({...part,center:[x+c*u-s*w,y+v+grade*u,z+s*u+c*w],yaw:Math.atan2(s,c),shearYx:grade},0);
    });
  }
  const glass=pieces.map(({part})=>part.id==="window"||part.id==="windscreen");
  return {position,matrices,period,glass,colors:pieces.map(({part})=>part.tint!)};
}
