import type {Room,Vec3} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';
import {isDomestic,isUrban,isAuxiliary} from './families.ts';
import {towerLampPlan} from './superTallInterior.ts';
export type InteriorFloor='floor'|'wetFloor'|'utilityFloor';
export function roomFloor(room:Room):InteriorFloor {
 if(/bathroom|kupatilo|vešernica|toalet/i.test(room.id+' '+room.name))return 'wetFloor';
 if(/^(B:|B\d+:|L-\d+:)|tehnička|ostava|garaž|parking|radni|skladi|spremište|hangar|šupa|nadstrešnica/i.test(room.id+' '+room.name))return 'utilityFloor';
 return 'floor';
}
export function roomLevel(id:string,model:SiteModel):number {
 if(id.startsWith('A:'))return model.floorCount??2;
 if(id.startsWith('B:'))return -1;
 return Number(id.match(/^L(-?\d+):/)?.[1]??0);
}
export function interiorLampPlan(model:SiteModel){
 if(model.family==='supertall')return towerLampPlan(model);
 if(!isDomestic(model.family??'')&&!isUrban(model.family??'')&&!isAuxiliary(model.family??''))return [];
 return model.rooms.filter(r=>!r.id.startsWith('wing:')&&!r.id.startsWith('A:')).map(r=>{
  const level=roomLevel(r.id,model),pitch=(model.profile?.pitch??3000)/1000;
  // The foyer centre is a stair void; its lamp belongs over the landing.
  let x=r.id.endsWith(':foyer')?r.clear.x1-450:(r.clear.x0+r.clear.x1)/2;
  let z=r.id.endsWith(':foyer')?r.clear.z0+200:(r.clear.z0+r.clear.z1)/2;
  if((isUrban(model.family??'')||isAuxiliary(model.family??''))&&(r.id.includes(':core')||r.id.endsWith(':hall'))){
   // Keep the fixture over solid circulation space, outside lift/stair voids.
   const holes=[...(model.stairOpenings??[]),...(model.shafts??[])];
   const candidates=[.5,.2,.8,.1,.9].flatMap(u=>[.5,.2,.8,.1,.9].map(v=>[r.clear.x0+u*(r.clear.x1-r.clear.x0),r.clear.z0+v*(r.clear.z1-r.clear.z0)]));
   const spot=candidates.find(([cx,cz])=>holes.every(h=>cx<h.x0-170||cx>h.x1+170||cz<h.z0-170||cz>h.z1+170));
   if(spot)[x,z]=spot;
  }
  const y=model.groundElevation/1000+(level+1)*pitch-(model.profile?.frame??350)/1000;
  const width=(r.clear.x1-r.clear.x0)/1000,depth=(r.clear.z1-r.clear.z0)/1000;
  const radius=Math.max(...[r.clear.x0,r.clear.x1].flatMap(cx=>[r.clear.z0,r.clear.z1].map(cz=>Math.hypot(cx-x,cz-z)/1000)));
  const height=pitch-(model.profile?.frame??350)/1000-.08;
  // Keep every floor corner inside the unfaded range; no auxiliary room lights.
  const range=Math.max(4,Math.hypot(radius,height)/.72);
  const innerAngle=Math.max(76,Math.min(84,Math.atan2(radius,.55)*180/Math.PI));
  const intensity=Math.min(4,2.1+Math.sqrt(width*depth)*.16);
  return {id:r.id,level,position:[(x-model.width/2)/1000,y-.08,(z-model.depth/2)/1000] as Vec3,range,intensity,innerAngle,outerAngle:88,attenuation:[1,.08,.012] as Vec3};
 });
}
export function interiorFloorZones(model:SiteModel){
 return model.rooms.filter(r=>(isUrban(model.family??'')||isAuxiliary(model.family??''))||roomFloor(r)!=='floor').map(r=>({role:roomFloor(r),y:(model.groundElevation+roomLevel(r.id,model)*(model.profile?.pitch??3000))/1000,
  x0:(((isUrban(model.family??'')||isAuxiliary(model.family??''))?r.clear.x0:r.x0)-model.width/2)/1000,x1:(((isUrban(model.family??'')||isAuxiliary(model.family??''))?r.clear.x1:r.x1)-model.width/2)/1000,z0:(((isUrban(model.family??'')||isAuxiliary(model.family??''))?r.clear.z0:r.z0)-model.depth/2)/1000,z1:(((isUrban(model.family??'')||isAuxiliary(model.family??''))?r.clear.z1:r.z1)-model.depth/2)/1000}));
}
export function clipPolygon(poly:Vec3[],axis:0|2,bound:number,positive:boolean):Vec3[]{
 const out:Vec3[]=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=(a[axis]-bound)*(positive?1:-1),db=(b[axis]-bound)*(positive?1:-1);
  if(da>=0)out.push(a);
  if((da>0&&db<0)||(da<0&&db>0)){const t=da/(da-db);out.push(a.map((v,k)=>v+(b[k]-v)*t) as Vec3);}
 }return out;
}
/** Partition, rather than overlay, top-face triangles along room boundaries. */
export function floorPolygons(poly:Vec3[],zones:ReturnType<typeof interiorFloorZones>,outside:InteriorFloor|'terrace'='floor'):{role:InteriorFloor|'terrace';poly:Vec3[]}[]{
 let remaining=[poly];const done:{role:InteriorFloor;poly:Vec3[]}[]=[];
 for(const z of zones){const next:Vec3[][]=[];
  for(let inside of remaining){
   for(const [axis,bound,positive] of [[0,z.x0,true],[0,z.x1,false],[2,z.z0,true],[2,z.z1,false]] as const){
    const outside=clipPolygon(inside,axis,bound,!positive);if(outside.length>=3)next.push(outside);
    inside=clipPolygon(inside,axis,bound,positive);if(inside.length<3)break;
   }
   if(inside.length>=3)done.push({role:z.role,poly:inside});
  }remaining=next;
 }return [...done,...remaining.map(poly=>({role:outside,poly}))];
}
