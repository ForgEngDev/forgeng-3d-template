import type {BuildingPart,PartKind} from "../../src/scene/buildingData.ts";
import type {V3} from "./contracts.ts";
import {airportDimensions,airportGradient,airportPoint,type IslandAirport} from "./islandAir.ts";

const digitBars=["abcdef","bc","abdeg","abcdg","bcfg","acdfg","acdefg","abc","abcdefg","abcdfg"];
const bars:Record<string,[number,number,number,number]>={
  a:[5.5,0,1.3,5],b:[2.75,2,5.5,1.15],c:[-2.75,2,5.5,1.15],d:[-5.5,0,1.3,5],
  e:[-2.75,-2,5.5,1.15],f:[2.75,-2,5.5,1.15],g:[0,0,1.3,5],
};

/** All paint follows the exact runway plane, including the reciprocal heading numerals. */
export function furnishAirport(a:IslandAirport) {
  const major=a.id==="airport",d=airportDimensions(major,a.length),parts:BuildingPart[]=[];
  const box=(id:string,u:number,v:number,lift:number,size:V3,tint:string,kind:PartKind="paving",follow=false,angle=0)=>{
    const center=airportPoint(a,u,v);center[1]+=lift;
    parts.push({id:a.id+"-"+id,kind,center,size,variant:0,tint,yaw:-a.yaw+angle,
      ...(follow?{slopeXZ:airportGradient(a,u)}:{})});
  };
  const surface=(id:string,u:number,v:number,rise:number,thickness:number,len:number,width:number,color:string)=>{
    const lo=u-len/2,hi=u+len/2;
    const bounds=[lo,...a.profile.map(p=>p[0]).filter(p=>p>lo+1e-5&&p<hi-1e-5),hi];
    for(let i=1;i<bounds.length;i++){
      const left=bounds[i-1],right=bounds[i];box(id,(left+right)/2,v,rise,[right-left,thickness,width],color,"paving",true);
    }
  };
  const paint=(id:string,u:number,v:number,len:number,width:number,color="#e0dfd5")=>
    surface(id,u,v,.215,.022,len,width,color);
  const slab=(id:string,u:number,v:number,len:number,width:number,color:string)=>
    surface(id,u,v,.067,.24,len,width,color);
  const l=a.length/2,w=a.width/2;
  slab("runway-surface",0,0,a.length,a.width,major?"#4b4e4d":"#555850");
  const strip=major?1.25:.85;
  for(const side of [-1,1]){
    paint("edge",0,side*(w-.65),a.length-4,.3);
    for(const end of [-1,1])for(let i=0;i<(major?4:2);i++){
      const v=side*(2.1+i*(major?2.7:2.25));paint("threshold",end*(l-12),v,14,strip);
    }
  }
  const degrees=(Math.atan2(Math.cos(a.yaw),Math.sin(a.yaw))*180/Math.PI+360)%360;
  for(const end of [-1,1]){
    const number=Math.round(((degrees+(end===1?180:0))%360)/10)%36 || 36;
    const heading=number.toString().padStart(2,"0");
    for(let i=0;i<2;i++)for(const b of digitBars[Number(heading[i])]){
      const [u,v,du,dv]=bars[b],dir=-end;
      paint("designation-"+heading,end*(l-37)+dir*u,dir*((i-.5)*6.8+v),du,dv);
    }
    if(major)for(const side of [-1,1])paint("aiming-point",end*(l-123),side*(w-4.6),24,3.6);
  }
  for(let u=0;u<l-61;u+=36){
    paint("centerline",u,0,18,.55);
    if(u)paint("centerline",-u,0,18,.55);
  }
  const taxi=-d.apronHalf*.67,taxiStart=w,taxiEnd=d.apronStart+1;
  slab("taxiway",taxi,(taxiStart+taxiEnd)/2,a.width*.69,taxiEnd-taxiStart,"#646660");
  const terminalDepth=major?19:12,front=d.back-6,centerV=front-terminalDepth/2;
  // Aircraft stands stop at the terminal's airside façade. The public entrance
  // and the path under the canopy are on the opposite side of the building.
  const airside=front-terminalDepth;
  slab("apron",0,(d.apronStart+airside)/2,2*d.apronHalf,airside-d.apronStart,"#9d9c92");
  slab("landside-footway",major?10:9,front+3.25,d.terminalWidth,6.5,"#c4bbaa");
  // Keep the holding line on the airfield side of the runway edge.
  for(const offset of [0,.9])paint("hold-short",taxi,w+6+offset,a.width*.58,.33,"#e9bd42");
  paint("taxi-center",taxi,(w+8+d.apronStart+9)/2,.32,d.apronStart+9-w-8,"#e9bd42");
  paint("apron-guidance",taxi/2,d.apronStart+9,-taxi,.3,"#e9bd42");
  const h=major?7.2:4.5,terminalU=major?10:9;
  box("terminal-foundation",terminalU,centerV,.23,[d.terminalWidth+1,1,terminalDepth+1],"#928e82","foundation");
  box("terminal",terminalU,centerV,h*.5+.35,[d.terminalWidth,h,terminalDepth],"#dfdbcd","wall");
  box("concourse-glass",terminalU,centerV-terminalDepth/2-.11,h*.51,[d.terminalWidth-2,h*.57,.24],"#47737a","frame");
  box("landside-canopy",terminalU,front+2,h*.70,[d.terminalWidth*.7,.38,5.6],"#d6d7cf","roofing");
  box("landside-glass",terminalU,front+.09,h*.38,[d.terminalWidth*.72,h*.62,.23],"#48656b","frame");
  for(let u=terminalU-d.terminalWidth/2+2;u<=terminalU+d.terminalWidth/2-2;u+=4.1)
    box("window-pier",u,centerV-terminalDepth/2-.32,h*.52,[.31,h*.65,.53],"#959b97","column");
  for(const side of [-1,1])
    box("canopy-support",terminalU+side*d.terminalWidth*.29,front+3.5,h*.33,[.43,h*.7,.43],"#8f918a","column");
  box("terminal-roof",terminalU,centerV,h+.57,[d.terminalWidth+2,.6,terminalDepth+2],"#787e76","roofing");
  const hangU=-d.apronHalf+(major?13:7),hangW=major?22:12,hangH=major?8:5;
  if(major)slab("hangar-threshold",hangU,airside+1.25,hangW,2.5,"#9d9c92");
  box("hangar",hangU,front-8,hangH/2,[hangW,hangH,major?17:12],"#acb3ab","wall");
  box("hangar-door",hangU,front-(major?16.65:14.15),hangH*.44,[hangW-2,hangH*.86,.28],"#747d78","frame");
  box("hangar-coping",hangU,front-8,hangH+.1,[hangW+1,.45,major?18:13],"#c2c7bd","roofing");
  if(major){
    const u=terminalU+d.terminalWidth*.33,v=centerV+2;
    box("tower-shaft",u,v,8.9,[5.1,17.8,4.8],"#d1cfc0","column");
    box("tower-gallery",u,v,17.9,[8.1,.95,7.5],"#98998e","floor");
    box("tower-cab",u,v,20,[7.1,3.5,6.8],"#44616a","frame");
    box("tower-roof",u,v,22.05,[8.4,.65,7.8],"#dfded3","roofing");
    box("tower-aerial",u,v,24.5,[.15,5,.15],"#737971","frame");
  }
  for(let u=-l+10;u<l;u+=major?55:70)for(const side of [-1,1]){
    box("edge-light-post",u,side*(w+1.2),.26,[.24,.52,.24],"#948743","frame",true);
    box("edge-light",u,side*(w+1.2),.58,[.34,.22,.34],"#f1ead1","frame",true);
  }
  return parts;
}
