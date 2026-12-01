import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3} from "./contracts.ts";

export type SignFace =
  | {kind:"advance"|"exit"|"fork";destinations:string[];route:string;distance:number}
  | {kind:"motorway"}
  | {kind:"oneWay"|"noEntry"}
  | {kind:"yield"}
  | {kind:"countdown";distance:number}
  | {kind:"speed"|"endSpeed";value:number}
  | {kind:"tunnel";length:number;name?:string}
  | {kind:"station";label:string;detail?:string}
  | {kind:"remaining";distance:number};

export type SignPanel=BuildingPart & {signFace:SignFace};
export function isSignPanel(part:BuildingPart):part is SignPanel{return "signFace" in part;}
export function boardSize(face:SignFace):[number,number]{
  switch(face.kind){
    case "oneWay":case "noEntry":return [.64,.64];
    case "speed":case "endSpeed":return [1.12,1.12];
    case "remaining":return [.90,.62];
    case "countdown":return [.58,1.65];
    case "motorway":return [1.26,1.56];
    case "yield":return [.90,.78];
    case "tunnel":return [1.46,1.85];
    case "station":return [4.4,.92];
    case "exit":return [3.6,1.08];
    case "fork":case "advance":return [Math.max(4.2,...face.destinations.map(s=>s.length*.27+1.5)),1.45+.52*face.destinations.length];
  }
}

export function roadSign(anchor:V3,dx:number,dz:number,face:SignFace,id:string,mount:"ground"|"bridge"|"tunnel"){
  const [w,h]=boardSize(face),yaw=Math.atan2(dx,-dz);
  const bottom=mount==="tunnel"?2.32:2.10;
  const parts:BuildingPart[]=[];
  const add=(offset:number,y:number,forward:number,size:V3,tint:string,suffix:string):BuildingPart=>({
    id:id+"-"+suffix,kind:"frame",variant:0,yaw,size,tint,
    center:[anchor[0]-dz*offset+dx*forward,anchor[1]+y,anchor[2]+dx*offset+dz*forward]});
  const center=mount==="bridge"?w/2+.10:0;
  if(mount==="bridge"){
    parts.push(add(0,(bottom+h/2)/2,.12,[.15,bottom+h/2,.15],"#829293","post"));
    parts.push(add(center/2,bottom+h/2,.14,[center+.18,.12,.12],"#829293","arm"));
  }else if(mount==="ground"){
    const offsets=w>3?[-w*.31,w*.31]:[0];
    for(const [i,x] of offsets.entries())parts.push(add(x,(bottom+h*.6)/2,.11,[.12,bottom+h*.6,.12],"#829293","post"+i));
  }else{
    parts.push(add(w*.36,bottom+h/2,.12,[w*.85,.09,.12],"#829293","bracket"));
  }
  const panel:SignPanel={...add(center,bottom+h/2,0,[w,h,.075],"#17488c","face"),signFace:face};
  parts.push(panel);
  return parts;
}
