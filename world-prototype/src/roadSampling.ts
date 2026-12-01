import type {V3} from "./contracts.ts";
import {mix} from "./math.ts";

export const horizontal=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
export const interpolate=(a:V3,b:V3,f:number):V3=>[mix(a[0],b[0],f),mix(a[1],b[1],f),mix(a[2],b[2],f)];
export function stations(points:V3[]){
  let length=0;
  return points.map((point,i)=>i?(length+=horizontal(points[i-1],point)):0);
}
export function locate(knots:number[],d:number){
  let lo=0,hi=knots.length-1;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(knots[mid]<=d)lo=mid;else hi=mid;
  }
  return {index:lo,f:(d-knots[lo])/(knots[hi]-knots[lo])};
}
