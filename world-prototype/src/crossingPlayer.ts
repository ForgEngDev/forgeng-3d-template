import type {PedestrianCrossing} from "./cityStreetFixtures.ts";

/** A person looking across the street makes one call per visit to a landing. */
export function playerCrossingDetector(crossings:readonly PedestrianCrossing[]){
  let visited:PedestrianCrossing|undefined,visitedSide=-1,served=false;
  let waiting:string|undefined,occupied:string|undefined,previousOccupancy:string|undefined;
  function update(eye:ArrayLike<number>|undefined,target:ArrayLike<number>|undefined,
    walk:(crossing:PedestrianCrossing)=>boolean){
    waiting=occupied=undefined;
    let landing:PedestrianCrossing|undefined,side=-1,best=Infinity,facing=false;
    if(eye&&target){
      const lookX=target[0]-eye[0],lookZ=target[2]-eye[2],lookLength=Math.hypot(lookX,lookZ);
      for(const crossing of crossings){
        const [a,b]=crossing.landings;
        const dx=b[0]-a[0],dz=b[2]-a[2],px=eye[0]-a[0],pz=eye[2]-a[2];
        if(Math.abs(px)>Math.abs(dx)+2.2||Math.abs(pz)>Math.abs(dz)+2.2)continue;
        const length=Math.hypot(dx,dz);
        if(length<1)continue;
        const station=(px*dx+pz*dz)/length,lateral=(px*dz-pz*dx)/length;
        const floor=a[1]+(b[1]-a[1])*Math.min(1,Math.max(0,station/length));
        if(eye[1]-floor<.45||eye[1]-floor>2.8||Math.abs(lateral)>1.45)continue;
        if(station>.44&&station<length-.44){occupied=crossing.junction;continue;}
        const end=station<length/2?0:1;
        const distance=Math.hypot(end?station-length:station,lateral);
        if(distance>2.15||distance>=best)continue;
        landing=crossing;side=end;best=distance;
        facing=(end?-1:1)*(lookX*dx+lookZ*dz)>.55*lookLength*length;
      }
    }
    const justExited=occupied===undefined&&previousOccupancy!==undefined&&previousOccupancy===landing?.junction;
    if(landing!==visited||side!==visitedSide){
      visited=landing;visitedSide=side;served=justExited;
    }
    if(landing&&!occupied){
      if(walk(landing))served=true;
      if(facing&&!served)waiting=landing.junction;
    }
    previousOccupancy=occupied;
  }
  return {update,waiting:(id:string)=>waiting===id,occupied:(id:string)=>occupied===id};
}
