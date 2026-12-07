import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3} from "./contracts.ts";

export type SignFace =
  | {kind:"advance"|"exit"|"fork";destinations:string[];route:string;distance:number}
  | {kind:"motorway"}
  | {kind:"oneWay"|"noEntry"}
  | {kind:"yield"|"stopControl"|"priority"|"pedCrossing"}
  | {kind:"ledSpeed";value:number}
  | {kind:"countdown";distance:number}
  | {kind:"speed"|"endSpeed";value:number}
  | {kind:"tunnel";length:number;name?:string}
  | {kind:"station";label:string;detail?:string}
  | {kind:"remaining";distance:number}
  | {kind:"billboard";id:number}
  | {kind:"shopSign";id:number}
  | {kind:"citylight";id:number};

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
    case "stopControl":case "priority":case "pedCrossing":return [.84,.82];
    case "ledSpeed":return [1.32,1.32];
    case "tunnel":return [1.46,1.85];
    case "station":return [4.4,.92];
    case "billboard":return [5.8,2.85];
    case "shopSign":return [3.8,.76];
    case "citylight":return [1.26,1.88];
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

/** One shoulder-mounted portal across the carriageway, with an independent face above each lane. */
export function overheadRoadSign(crest:V3,dx:number,dz:number,foot:V3,shoulder:number,
  panels:{offset:number;face:SignFace;width?:number;height?:number}[],id:string):BuildingPart[]{
  const yaw=Math.atan2(dx,-dz),steel="#68767c",footing="#a19f96";
  const height=Math.max(...panels.map(panel=>panel.height??boardSize(panel.face)[1]));
  const bottom=Math.max(5.65,foot[1]+1.4-crest[1]),beam=bottom+height+.27;
  const near=Math.min(...panels.map(panel=>panel.offset-(panel.width??boardSize(panel.face)[0])*.5))-.18;
  const part=(suffix:string,center:V3,size:V3,tint:string):BuildingPart=>({id:id+"-"+suffix,kind:"frame",variant:0,center,size,yaw,tint});
  const point=(at:number,y:number,along=0):V3=>[crest[0]-dz*at+dx*along,crest[1]+y,crest[2]+dx*at+dz*along];
  const base=crest[1]+beam-foot[1];
  const parts=[
    part("footing",[foot[0],foot[1]+.17,foot[2]],[.78,.34,.82],footing),
    part("mast",[foot[0],foot[1]+(.34+base)/2,foot[2]],[.37,base-.34,.38],steel),
    part("crossbeam",point((near+shoulder)/2,beam,.39),[shoulder-near+.42,.29,.31],steel),
  ];
  for(const [i,panel] of panels.entries()){
    const [nominalW,nominalH]=boardSize(panel.face),w=panel.width??nominalW,h=panel.height??nominalH;
    const drop=beam-.145-(bottom+h);
    const depth=panel.face.kind==="ledSpeed"?.22:.105;
    for(const sign of [-1,1])parts.push(part("carrier-"+i+"-"+sign,
      point(panel.offset+sign*w*.29,bottom+h+drop*.5,.34),[.095,drop,.15],steel));
    const box:SignPanel={...part("face-"+i,point(panel.offset,bottom+h*.5,.34),[w,h,depth],"#243038"),signFace:panel.face};
    parts.push(box);
  }
  return parts;
}
