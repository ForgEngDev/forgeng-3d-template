import type {InstancedMesh} from "forgeng";

// ForgeNG's surface modes below -0.5 draw a grid. These values keep the
// ordinary opaque/transparent materials while ordering paint & spill in depth.
export const roadPaintSurfaceMode=-.25;
export const streetSpillSurfaceMode=-.125;

export function setRoadPaintDepth(mesh:InstancedMesh,layer:string){
  if(layer!=="marks"&&layer!=="cityCrossings")return;
  const target=mesh as InstancedMesh & {setSurfaceMode?(mode:number):void;obalaSurfaceMode?:number};
  target.obalaSurfaceMode=roadPaintSurfaceMode;
  target.setSurfaceMode?.(roadPaintSurfaceMode);
}

export function setStreetSpillDepth(mesh:InstancedMesh){
  const target=mesh as InstancedMesh & {setSurfaceMode?(mode:number):void;obalaSurfaceMode?:number};
  target.obalaSurfaceMode=streetSpillSurfaceMode;
  target.setSurfaceMode?.(streetSpillSurfaceMode);
}
