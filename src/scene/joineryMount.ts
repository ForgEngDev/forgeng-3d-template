import type {SiteModel} from './siteData.ts';
import type {BuildingPart} from './buildingData.ts';

/** Seat exterior joinery in the reveal. The sash plane is common
 * to windows and balcony doors; the frame ends before the inward hinge.
 * All positions come from the wall/room geometry, never the camera. */
export function seatDomesticJoinery(model:SiteModel){
 const exteriorWalls=new Map(model.walls.filter(w=>w.exterior).map(w=>[w.id,w]));
 const rooms=new Map(model.rooms.map(r=>[r.id,r]));
 const frames=new Map<string,BuildingPart[]>();
 for(const p of model.parts)if(p.kind==='frame'&&p.openingId&&!p.id.startsWith('entry:portal-')){
  if(!frames.has(p.openingId))frames.set(p.openingId,[]);
  frames.get(p.openingId)!.push(p);
 }
 for(const o of model.openings){
  if(o.type==='passage')continue;
  const w=exteriorWalls.get(o.wallId);if(!w)continue;
  const r=rooms.get(w.rooms[0]);if(!r)continue;
  const axis=w.axis==='x'?2:0,mid=axis===2?(r.z0+r.z1)/2:(r.x0+r.x1)/2;
  const sign=mid>w.at?1:-1;
  const entrance=o.type==='door'&&!o.glazed&&o.connects.includes('outside')&&(o.level??0)===0;
  const leafDepth=o.type==='window'?50:entrance?70:40;
  o.mountOffset=sign*(w.thickness/2-40);
  const depth=Math.min(80,w.thickness-80),back=o.mountOffset-sign*(leafDepth/2+4);
  const center=(w.at+back-sign*depth/2-(axis===2?model.depth:model.width)/2)/1000;
  for(const p of frames.get(o.id)??[]){
   p.size[axis]=depth/1000;p.center[axis]=center;
  }
 }
}
