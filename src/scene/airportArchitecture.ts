import type {PartKind,Vec3} from "./buildingData.ts";

export type AirportDimensions={apronHalf:number;back:number;apronStart:number;terminalWidth:number};
export type AirportBox=(id:string,u:number,v:number,lift:number,size:Vec3,tint:string,kind:PartKind)=>void;

export function airportDimensions(major:boolean,length=1050):AirportDimensions {
  if(!major)return {apronHalf:32,back:71,apronStart:32,terminalWidth:23};
  return length<=650?{apronHalf:40,back:87,apronStart:37,terminalWidth:35}:{apronHalf:58,back:113,apronStart:54,terminalWidth:54};
}

export function airportTerminal(box:AirportBox,d:AirportDimensions,major:boolean){
  const terminalDepth=major?19:12,front=d.back-6,centerV=front-terminalDepth/2;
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
}

export function airportHangar(box:AirportBox,d:AirportDimensions,major:boolean){
  const front=d.back-6;
  const hangU=-d.apronHalf+(major?13:7),hangW=major?22:12,hangH=major?8:5;
  box("hangar",hangU,front-8,hangH/2,[hangW,hangH,major?17:12],"#acb3ab","wall");
  box("hangar-door",hangU,front-(major?16.65:14.15),hangH*.44,[hangW-2,hangH*.86,.28],"#747d78","frame");
  box("hangar-coping",hangU,front-8,hangH+.1,[hangW+1,.45,major?18:13],"#c2c7bd","roofing");
}

export function airportControlTower(box:AirportBox,d:AirportDimensions){
  const terminalU=10,centerV=d.back-6-19/2;
  const u=terminalU+d.terminalWidth*.33,v=centerV+2;
  box("tower-shaft",u,v,8.9,[5.1,17.8,4.8],"#d1cfc0","column");
  box("tower-gallery",u,v,17.9,[8.1,.95,7.5],"#98998e","floor");
  box("tower-cab",u,v,20,[7.1,3.5,6.8],"#44616a","frame");
  box("tower-roof",u,v,22.05,[8.4,.65,7.8],"#dfded3","roofing");
  box("tower-aerial",u,v,24.5,[.15,5,.15],"#737971","frame");
}
