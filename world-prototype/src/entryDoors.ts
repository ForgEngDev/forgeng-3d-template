import {partMatrix} from "../../src/scene/buildingData.ts";
import type {EntryHinge, WorldBuildingPart} from "./contracts.ts";

/** Reach full clearance before the player can touch the catalog door's swing.
 * Collision uses the same fully open leaf at the threshold. */
export function entryOpenFraction({pivot}:Pick<EntryHinge,"pivot">,eye:ArrayLike<number>,walking:boolean){
  if(!walking)return 0;
  return entryProximity(pivot,eye);
}

export function entryProximity(pivot:EntryHinge["pivot"],eye:ArrayLike<number>){
  const [x,y,z]=pivot;
  const distance=Math.hypot(eye[0]-x,eye[1]-y-1.5,eye[2]-z);
  const fraction=Math.max(0,Math.min(1,(4.3-distance)/2.1));
  return fraction*fraction*(3-2*fraction);
}

export function entryPose(p:WorldBuildingPart,open:number){
  const matrix=partMatrix(p,0),hinge=p.entryHinge;
  if(!hinge || open===1)return matrix;
  const a=hinge.closeAngle*(1-open),c=Math.cos(a),s=Math.sin(a);
  const [x,,z]=hinge.pivot,dx=p.center[0]-x,dz=p.center[2]-z;
  matrix[12]=x+c*dx-s*dz;matrix[14]=z+s*dx+c*dz;
  for(const i of [0,8]){
    const ax=matrix[i],az=matrix[i+2];
    matrix[i]=c*ax-s*az;matrix[i+2]=s*ax+c*az;
  }
  return matrix;
}

