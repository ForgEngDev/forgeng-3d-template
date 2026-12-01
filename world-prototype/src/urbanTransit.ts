import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3,XZ} from "./contracts.ts";
import {channelInvert,type Drainage,type Spill} from "./canalDrainage.ts";

export interface CanalReach {outline:XZ[]; level:number; flow?:number; spill?:Spill; track:[V3,V3]; bridges:[V3,V3,number][]}
export interface Transit {reaches:CanalReach[]; station:V3;drainage?:Drainage}
export interface TransitBlock {corners:{point:V3}[]; streets:{width:number}[]}
function mix(a:V3,b:V3,t:number):V3{return a.map((v,k)=>v+(b[k]-v)*t) as V3;}
const raised=(p:V3,h:number):V3=>[p[0],p[1]+h,p[2]];
export function metroTrack(block:TransitBlock):[V3,V3]{
  const [nw,ne,se,sw]=block.corners.map(n=>n.point);
  return [raised(mix(nw,sw,.64),7.65),raised(mix(ne,se,.64),7.65)];
}
export function buildTransit(blocks:TransitBlock[],parts:BuildingPart[],ground?:(x:number,z:number)=>number):Transit{
  const reaches:CanalReach[]=[];
  let station:V3=[0,0,0],previousLevel:number|undefined;
  const stationIndex=Math.floor(blocks.length/2);
  const survey=blocks.map(block=>{
    const [nw,ne,se,sw]=block.corners.map(q=>q.point);
    const at=(u:number,v:number)=>mix(mix(nw,sw,v),mix(ne,se,v),u);
    const onGround=(p:V3):V3=>[p[0],ground?ground(p[0],p[2]):p[1],p[2]];
    const length=Math.hypot(ne[0]-nw[0],ne[2]-nw[2]);
    const sections=Math.max(1,Math.ceil(length/8));
    const edges=[.25,.46].map(v=>Array.from({length:sections+1},(_,i)=>onGround(at(i/sections,v))));
    return {block,nw,ne,se,sw,at,onGround,length,edges,level:Math.min(...edges.flat().map(p=>p[1]))-2.25};
  });
  const crest=survey.reduce((best,r,i)=>r.level>survey[best].level?i:best,0);
  // Follow both sides of the local drainage divide; keep a positive drop at
  // each weir even if a road embankment lifts the next bank downstream.
  for(const step of [-1,1])for(let i=crest+step;i>=0&&i<survey.length;i+=step)
    survey[i].level=Math.min(survey[i].level,survey[i-step].level-.06);
  for(const [index,{block,nw,ne,se,sw,at,onGround,length,edges,level}] of survey.entries()){
    const span=(name:string,a:V3,b:V3,width:number,height:number,tint:string)=>{
      const dx=b[0]-a[0],dz=b[2]-a[2],distance=Math.hypot(dx,dz);
      parts.push({id:"metro-"+index+"-"+name,kind:"paving",variant:0,center:mix(a,b,.5),
        size:[distance,height,width],yaw:Math.atan2(dz,dx),shearYx:(b[1]-a[1])/distance,tint});
    };
    const banks=[at(0,.25),at(1,.25),at(1,.46),at(0,.46)];
    // The rail deck follows the street alignment. The quay walls and piers
    // meet the actual ground between those streets, including hollows in a block.
    const track=metroTrack(block);
    const reach:CanalReach={outline:banks.map(p=>[p[0],p[2]]),level,flow:index<crest?-1:1,track,bridges:[[nw,sw,block.streets[3].width],[ne,se,block.streets[1].width]]};
    reaches.push(reach);
    channelInvert(parts,"metro-"+index+"-basin-invert",{outline:reach.outline,up:level,down:level},1.05);
    for(const edge of edges)for(let i=1;i<edge.length;i++){
      const a=edge[i-1],b=edge[i];
      const depth=Math.max(a[1],b[1])-level+1;
      span("quay",raised(a,.18-depth/2),raised(b,.18-depth/2),.9,depth,"#928e80");
    }
    // Each stilling basin spills through a notch below its road crossing.
    for(const u of index===blocks.length-1?[0,1]:[0]){
      const a=at(u,.25),b=at(u,.46),bed=Math.min(level,previousLevel??level)-.6;
      const top=index===0||u===1?Math.max(a[1],b[1]):Math.max(level,previousLevel??level)+.22;
      const roadWidth=block.streets[u===0?3:1].width;
      const across=Math.hypot(b[0]-a[0],b[2]-a[2]),half=Math.min(.22,1.2/across);
      const left=mix(a,b,.5-half),right=mix(a,b,.5+half);
      const gate=(p:V3,q:V3,lo:number,hi:number)=>span("gate",[p[0],(lo+hi)/2,p[2]],[q[0],(lo+hi)/2,q[2]],.65,hi-lo,"#737d75");
      gate(a,left,bed,top);gate(right,b,bed,top);
      const terminal=index===0&&u===0||u===1;
      if(terminal){
        if(top>level+.8)gate(left,right,level+.8,top);
        // A screened intake carries the terminal basin into the buried collector.
        for(let k=0;k<=8;k++){const p=mix(left,right,k/8);
          parts.push({id:"metro-drain-screen",kind:"column",variant:0,center:[p[0],level+.12,p[2]],size:[.09,1.37,.09],tint:"#394546"});
        }
      }else if(previousLevel!==undefined){
        const up=Math.max(previousLevel,level),down=Math.min(previousLevel,level);
        gate(left,right,bed,up-.10);
        const dir=level<previousLevel?1:-1;
        const vx=dir*(ne[0]-nw[0])/length,vz=dir*(ne[2]-nw[2])/length;
        const run=Math.max(roadWidth/2+3,(up-down)*2.7);
        const toe=(p:V3):V3=>[p[0]+vx*run,down+.015,p[2]+vz*run];
        const p=toe(left),q=toe(right);
        reach.spill={outline:[[left[0],left[2]],[p[0],p[2]],[q[0],q[2]],[right[0],right[2]]],up,down:down+.015};
        const mid=mix(left,right,.5),end=toe(mid);
        span("spillway-bed",[mid[0],up-.20,mid[2]],raised(end,-.20),2*half*across,.28,"#98988e");
        for(const edge of [left,right])span("spillway-cheek",[edge[0],up+.08,edge[2]],raised(toe(edge),.08),.25,.56,"#a4a49b");
      }
      span("road-bridge",raised(a,-.54),raised(b,-.54),roadWidth,.86,"#928c7e");
    }
    previousLevel=level;
    const hasPlatform=index===0||index===stationIndex||index===blocks.length-1;
    const beam=(label:string,u:number,end:number,v:number,h:number,width:number,depth:number,tint:string)=>
      span(label,raised(at(u,v),h),raised(at(end,v),h),width,depth,tint);
    beam("viaduct",0,1,.64,6.65,6.8,1.25,"#a09d91");
    const cross=Math.hypot(sw[0]-nw[0],sw[2]-nw[2]),farCross=Math.hypot(se[0]-ne[0],se[2]-ne[2]);
    // Use the same lateral offsets on both sides of every shared street.
    for(const side of [-1,1]){
      for(const [label,offset,h,width,depth,color] of [
        ["rail",.7175,7.65,.115,.19,"#748189"],["parapet",3.25,7.55,.24,.65,"#929794"]
      ] as const){
        if(hasPlatform && label==="parapet" && side===1)continue;
        span(label,raised(at(0,.64+side*offset/cross),h),raised(at(1,.64+side*offset/farCross),h),width,depth,color);
      }
    }
    const sleepers=Math.ceil(length/.85);
    for(let k=0;k<sleepers;k++){
      const u=(k+.5)/sleepers,v=1.16/((1-u)*cross+u*farCross);
      span("sleeper-"+k,raised(at(u,.64-v),7.42),raised(at(u,.64+v),7.42),.24,.23,"#7c7467");
    }
    for(const u of [.20,.50,.80]){
      const p=at(u,.64);
      const foot=onGround(p)[1]-.15,top=p[1]+6.05;
      if(top>foot)parts.push({id:"metro-pier",kind:"column",variant:0,center:[p[0],(foot+top)/2,p[2]],size:[1.6,top-foot,2.2],tint:"#a7a398"});
    }
    if(hasPlatform){
      if(index===stationIndex)station=onGround(at(.5,.67));
      beam("platform",.16,.84,.64+3.04/cross,8.21,3.1,.46,"#c4bcaa");
      beam("canopy",.25,.74,.64+3.25/cross,11.48,4.3,.38,"#527777");
      for(const u of [.29,.5,.70]){
        const p=at(u,.64+4.2/cross);
        parts.push({id:"metro-canopy-post",kind:"column",variant:0,center:raised(p,9.93),size:[.22,3.1,.22],tint:"#586561"});
      }
      // A parallel flight climbs from the park to the outer platform edge.
      const v=.64+5.58/cross;
      const start=.37,end=start+16/length,foot=onGround(at(start,v))[1],top=at(end,v)[1]+8.44;
      const steps=Math.max(1,Math.ceil((top-foot)/.18));
      for(let k=0;k<steps;k++){
        const a=at(start+(end-start)*k/steps,v),b=at(start+(end-start)*(k+1)/steps,v);
        const tread=foot+(top-foot)*(k+1)/steps;
        const base=Math.min(tread-.1,onGround(a)[1]-.12,onGround(b)[1]-.12);
        const h=(base+tread)/2;
        span("step-"+k,[a[0],h,a[2]],[b[0],h,b[2]],2.3,tread-base,"#b1ac9c");
      }
    }
  }
  return {reaches,station};
}
