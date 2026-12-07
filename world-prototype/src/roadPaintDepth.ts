import type {InstancedMesh} from "forgeng";

// ForgeNG's surface modes below -0.5 draw a grid. This value keeps the
// ordinary opaque material while identifying paint in the camera passes.
export const roadPaintSurfaceMode=-.25;

export function setRoadPaintDepth(mesh:InstancedMesh,layer:string){
  if(layer!=="marks"&&layer!=="cityCrossings")return;
  const target=mesh as InstancedMesh & {setSurfaceMode?(mode:number):void;obalaSurfaceMode?:number};
  if(typeof target.setSurfaceMode==="function")target.setSurfaceMode(roadPaintSurfaceMode);
  else target.obalaSurfaceMode=roadPaintSurfaceMode;
}
