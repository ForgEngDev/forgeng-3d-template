import type {SiteModel} from './siteData.ts';
import type {Vec3} from './buildingData.ts';

export const CEILING_BOUNCE_TAG=-48;
/** The pinned spot-light ABI has a legacy matrix lane. Shadows use the
 * separate shadow-matrix buffer; this opt-in lane carries a room polygon.
 * Six XZ vertices, vertex count, ceiling elevation, gain, signature. */
export function ceilingBouncePlan(model:SiteModel,lamps:{id:string;position:Vec3}[]):Map<string,Float32Array>{
 const rooms=new Map(model.rooms.map(r=>[r.id,r]));
 return new Map(lamps.flatMap(l=>{
  const r=rooms.get(l.id);if(!r)return [];
  const p=r.polygon??[[r.clear.x0,r.clear.z0],[r.clear.x1,r.clear.z0],[r.clear.x1,r.clear.z1],[r.clear.x0,r.clear.z1]];
  if(p.length<3||p.length>6)return [];
  const data=new Float32Array(16);
  p.forEach(([x,z],i)=>{data[2*i]=(x-model.width/2)/1000;data[2*i+1]=(z-model.depth/2)/1000;});
  data[12]=p.length;data[13]=l.position[1]+.08;data[14]=.18;data[15]=CEILING_BOUNCE_TAG;
  return [[l.id,data] as const];
 }));
}
