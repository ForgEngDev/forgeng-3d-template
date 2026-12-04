import type {StandardMesh} from "forgeng";

// Keep the values in sync with the instanced shader through this shared table.
export const treeRoughness={
  bark:.85129,
  "hornbeam-bark":.81129,
  canopy:.54129,
  crown:.68129,
  botanical:.59129,
  "fir-needles":.62129,
} as const;

export function applyTreeFinish(mesh:StandardMesh,role:string){
  if(!Object.hasOwn(treeRoughness,role))return;
  const material=mesh.getMaterial() as {setMetallic(n:number):void;setRoughness(n:number):void};
  material.setMetallic(0);
  material.setRoughness(treeRoughness[role as keyof typeof treeRoughness]);
}
