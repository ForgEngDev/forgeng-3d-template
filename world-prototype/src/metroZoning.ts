import type {Road,XZ} from "./contracts.ts";
import type {Region} from "./region.ts";
import {corridorDistance} from "./woodland.ts";
import {metroTrack,type TransitBlock} from "./urbanTransit.ts";

/** Distances in metres from the original civic landmark on this scale of island. */
export const metroRadii={core:460,urban:2450};
export function metroCentre(region:Region):XZ|undefined{
  const site=region.sites.find(s=>s.frontStreet?.startsWith("cape-")&&region.models[s.model]?.family==="supertall");
  const p=site?.origin??region.settlements?.find(c=>c.id==="cape")?.focus;
  if(p)return [p[0],p[2]];
}
export function metroBand(centre:XZ,p:XZ):"core"|"urban"|"outer"{
  const d=Math.hypot(p[0]-centre[0],p[1]-centre[1]);
  return d<=metroRadii.core?"core":d<=metroRadii.urban?"urban":"outer";
}

/** Reserve the cross-track approach to the Cape interchange before building
 * its streetside lots. Take the bearing and crossing from the actual M1 span. */
export function terminalRailReserve(terminal:TransitBlock):XZ[]{
  const [a,b]=metroTrack(terminal),length=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const x=(b[0]-a[0])/length,z=(b[2]-a[2])/length;
  const at=(distance:number,lateral:number):XZ=>[a[0]+x*(length*.20+lateral)+z*distance,
    a[2]+z*(length*.20+lateral)-x*distance];
  return [at(-55,-13),at(230,-13),at(230,13),at(-55,13)];
}

/** Industrial land fronts the western estuary feeder of M2. Private gates still
 * open onto the block streets, never directly onto the interurban carriageway. */
export function employmentFrontier(roads:Road[],centre:XZ|undefined){
  const feeders=roads.filter(r=>r.id.startsWith("island-link-regional-bay")&&!r.tunnels?.length);
  const toFreight=corridorDistance(feeders,360);
  return (district:string,p:XZ)=>!!centre&&district==="east-estuary"&&feeders.length>0&&
    Math.hypot(p[0]-centre[0],p[1]-centre[1])>1650&&toFreight(...p)<325;
}
