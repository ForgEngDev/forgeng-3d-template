import type {Road} from "./contracts.ts";
import {clamp,seedOf} from "./math.ts";

export function pulloutWidth(road:Road,station:number,side:number){
  const bay=road.pullout;
  return bay&&bay.side===side?bay.width*clamp(Math.min(
    (station-bay.start)/bay.taper,(bay.end-station)/bay.taper),0,1):0;
}

/** Reserve parallel curb bays on local streets with room beyond crossings. */
export function planCapeParking(roads:Road[],busStreets:ReadonlySet<string>){
  for(const road of roads){
    if(!/^cape-core-(?:\d|crown-|west-cross)/.test(road.id)||road.width!==7.2||
      !road.surveyedSidewalk||road.boulevard||road.maxGrade>.078||road.points.length!==2||
      road.pullout||road.driveway||road.driveways?.length||busStreets.has(road.id))continue;
    const [a,b]=road.points,length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const taper=3.2,count=Math.min(6,Math.floor((length-44-2*taper)/6));
    if(count<3)continue;
    const half=count*3+taper;
    const start=length/2-half,end=length/2+half;
    const side=seedOf(road.id,"curb parking")%2?1:-1;
    road.pullout={parking:true,side,start,end,width:1.55,taper};
  }
}
