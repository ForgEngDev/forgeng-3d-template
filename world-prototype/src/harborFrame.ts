import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";

/** Both stages use the same waterfront, heading and portrait framing. */
export function harborFrame(region:Region,terrain?:Terrain){
  const ferry=region.ferry!;
  const [a,b]=ferry.terminals.map(t=>t.quay);
  const centers=(region.settlements??[]).filter(s=>s.id==="cape" || s.id==="terraces")
    .map(({id,center,focus,halfWidth,halfDepth})=>({id,center,focus,halfWidth,halfDepth}));
  const x=centers.reduce((v,s)=>v+s.center[0],a[0]+b[0])/(centers.length+2);
  const z=centers.reduce((v,s)=>v+s.center[2],a[2]+b[2])/(centers.length+2);
  let yaw=Math.atan2(a[2]-b[2],b[0]-a[0]);
  const dx=1500*Math.sin(yaw),dz=1500*Math.cos(yaw);
  if(terrain && terrain.surface(x+dx,z+dz)>terrain.surface(x-dx,z-dz))yaw+=Math.PI;
  return {a,b,centers,x,z,y:ferry.water+45,yaw};
}
export type HarborFrame=ReturnType<typeof harborFrame>;

