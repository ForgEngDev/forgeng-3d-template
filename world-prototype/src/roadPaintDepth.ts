import type {InstancedMesh} from "forgeng";

// ForgeNG's surface modes below -0.5 draw a grid. This value keeps the
// ordinary opaque material while identifying paint in the camera passes.
export const roadPaintSurfaceMode=-.25;

export function setRoadPaintDepth(mesh:InstancedMesh,layer:string){
  if(layer!=="marks"&&layer!=="cityCrossings")return;
  (mesh as InstancedMesh & {setSurfaceMode(mode:number):void}).setSurfaceMode(roadPaintSurfaceMode);
}
