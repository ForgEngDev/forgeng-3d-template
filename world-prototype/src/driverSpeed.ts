import {mix} from "./math.ts";

/** Drivers keep their preferred pace while signs, curves and traffic can slow them down. */
export function driverSpeedFactor(draw:number){
  if(draw<.16)return mix(.76,.94,draw/.16);
  if(draw<.69)return mix(.94,1.05,(draw-.16)/.53);
  if(draw<.94)return mix(1.05,1.18,(draw-.69)/.25);
  return mix(1.18,1.36,(draw-.94)/.06);
}
