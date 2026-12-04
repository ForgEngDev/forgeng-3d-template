import type {Road,XZ} from "./contracts.ts";

export type CapeTurn="left"|"through"|"right";
export type CapeLane="left"|"right";
export type CapeControl="signal"|"stop"|"yield"|"priority";
export type CapeLaneVehicle={station:number;speed:number;length:number};
export type CapeLaneVehicles=(roadId:string,forward:boolean,lane:CapeLane)=>CapeLaneVehicle[];
export const capeStopBeforeCrossing=3;
export const capeSolidApproach=10;

export function capeTurn(ax:number,az:number,bx:number,bz:number):CapeTurn{
  if(ax*bx+az*bz>.9)return "through";
  return ax*bz-az*bx>0?"right":"left";
}

export function capeLaneLayout(road:Road,outboundFromStart:boolean){
  if(!road.boulevard||(!outboundFromStart&&road.boulevard.taper))return {
    inner:0,outer:(!outboundFromStart?road.boulevard?.taper?.endWidth??road.width:road.width)/2,divider:undefined,
  };
  const inner=road.boulevard.medianWidth/2,outer=road.width/2;
  return {inner,outer,divider:(inner+outer)/2};
}

export function capeLaneAllows(lane:CapeLane,turn:CapeTurn){
  return turn==="through"||turn===lane;
}

export function capeLaneOffset(road:Road,lane:CapeLane,station:number,outboundFromStart:boolean){
  const taper=road.boulevard?.taper;
  if(taper){
    const f=Math.max(0,Math.min(1,(station-taper.start)/(taper.end-taper.start)));
    const edge=(road.width+(taper.endWidth-road.width)*f)/2;
    const full=capeLaneLayout(road,true);
    const center=lane==="right"?(full.divider!+full.outer)/2:(full.inner+full.divider!)/2;
    return edge*.41+(center-road.width*.205)*(1-f);
  }
  const {inner,outer,divider}=capeLaneLayout(road,outboundFromStart);
  if(divider===undefined)return outer*.41;
  return lane==="left"?(inner+divider)/2:(divider+outer)/2;
}

// Convex pieces in driver coordinates. Positive x points forward, positive z points right.
export function capeArrow(turns:readonly CapeTurn[]):XZ[][]{
  if(!turns.length)return [];
  const parts:XZ[][]=[[[-1.42,-.10],[-.10,-.10],[-.10,.10],[-1.42,.10]]];
  if(turns.includes("through"))parts.push(
    [[-.10,-.10],[.94,-.10],[.94,.10],[-.10,.10]],
    [[.94,-.35],[1.55,0],[.94,.35]]);
  else parts.push([[-.10,-.10],[.21,-.10],[.21,.10],[-.10,.10]]);
  for(const [turn,side] of [["left",-1],["right",1]] as const)if(turns.includes(turn))parts.push(
    [[-.10,side*.10],[.21,side*.10],[.58,side*.52],[.35,side*.52]],
    [[.35,side*.52],[.58,side*.52],[.58,side*.66],[.35,side*.66]],
    [[.15,side*.66],[.78,side*.66],[.465,side*1.16]]);
  return parts;
}
