import type {SiteModel} from './siteData.ts';
import type {Room,Vec3} from './buildingData.ts';
import type {RoomSwitch} from './roomLighting.ts';
import {isYTower} from './families.ts';

/** Y room bounds are wing-local millimetres; polygon coordinates are site-global. */
export function towerRoomPosition(model:SiteModel,r:Room):[number,number]{
 if(!r.polygon)return [(r.clear.x0+r.clear.x1-model.width)/2000,(r.clear.z0+r.clear.z1-model.depth)/2000];
 const wing=r.id.match(/:W(\d):/);
 if(!wing){
  // A hub's polygon includes the lift bank. Stand/light the circulation ring.
  const radius=(model.presetId==='large'?13000:model.presetId==='family'?12000:11000);
  return [radius*.68/1000,0];
 }
 const a=Number(wing[1])*Math.PI*2/3;
 const radius=model.presetId==='large'?13000:model.presetId==='family'?12000:11000;
 const u=radius*Math.sqrt(3)/2+(r.clear.x0+r.clear.x1)/2;
 const v=r.id.endsWith(':foyer')?1200:(r.clear.z0+r.clear.z1)/2;
 return [(u*Math.cos(a)-v*Math.sin(a))/1000,(u*Math.sin(a)+v*Math.cos(a))/1000];
}
export function towerLampPlan(model:SiteModel){
 return model.rooms.map(r=>{
  const level=Number(r.id.match(/^L(-?\d+):/)![1]);
  const [x,z]=towerRoomPosition(model,r),y=(model.groundElevation+(level+1)*4000-800)/1000-.08;
  const radius=Math.max(...(r.polygon??[]).map(([px,pz])=>Math.hypot((px-model.width/2)/1000-x,(pz-model.depth/2)/1000-z)),2);
  return {id:r.id,level,position:[x,y,z] as Vec3,range:Math.max(6,Math.hypot(radius,3.12)/.72),
   intensity:r.corridor?1.4:1.1,innerAngle:84,outerAngle:88,attenuation:[1,.035,.002] as Vec3};
 });
}
/** Exterior LOD keeps a cheap representation of the selected lit rooms while
 * their interiors are culled. No extra GPU lights or bloom are needed. */
export function towerLitWindows(model:SiteModel,ids:Set<string>){
 if(!isYTower(model)){
  const rooms=new Map(model.rooms.filter(r=>ids.has(r.id)).map(r=>[r.id,r]));
  const {frame,pitch}=model.profile!;
  return model.walls.flatMap(w=>{
   const r=rooms.get(w.rooms[0]);
   if(!w.exterior||!r)return [];
   const level=Number(r.id.match(/^L(-?\d+):/)![1]);
   if(level<=0)return [];
   const alongX=w.axis==='x',side=w.at>(alongX?r.z0:r.x0)?1:-1;
   const v=w.at+side*(frame/2+85),u=(w.start+w.end)/2;
   return [{id:'lit-window:'+w.id,kind:'frame' as const,variant:0,yaw:alongX?0:Math.PI/2,
    center:[((alongX?u:v)-model.width/2)/1000,(model.groundElevation+level*pitch+1650)/1000,((alongX?v:u)-model.depth/2)/1000] as Vec3,
    size:[Math.max(.3,(w.end-w.start)/1000-.5),2.6,.012] as Vec3}];
  }).slice(0,128);
 }
 const radius=model.presetId==='large'?13000:model.presetId==='family'?12000:11000;
 return model.rooms.filter(r=>ids.has(r.id)&&r.id.includes(':room')&&Math.max(Math.abs(r.z0),Math.abs(r.z1))>=radius/2-801).map(r=>{
  const wing=Number(r.id.match(/:W(\d):/)![1]),a=wing*Math.PI*2/3,level=Number(r.id.match(/^L(-?\d+):/)![1]);
  const u=radius*Math.sqrt(3)/2+(r.x0+r.x1)/2,v=(r.z0+r.z1<0?-1:1)*(radius/2+105);
  return {id:'lit-window:'+r.id,kind:'frame' as const,variant:0,yaw:a,
   center:[(u*Math.cos(a)-v*Math.sin(a))/1000,(model.groundElevation+level*4000+1650)/1000,(u*Math.sin(a)+v*Math.cos(a))/1000] as Vec3,
   size:[Math.max(.3,(r.x1-r.x0)/1000-.5),2.6,.012] as Vec3};
 });
}

/** Stable, bounded circuits. In an overview sample occupied floors over the
 * height; in a visit prioritize the current floor, then its neighbours. */
export function selectTowerLamps<T extends {id:string;level:number}>(lamps:T[],budget:number,focus:number|null):T[]{
 if(focus!==null)return [...lamps].sort((a,b)=>Math.abs(a.level-focus)-Math.abs(b.level-focus)||a.id.localeCompare(b.id)).slice(0,budget);
 const levels=[...new Set(lamps.filter(l=>l.level>=0).map(l=>l.level))].sort((a,b)=>a-b);
 const chosen=new Set(Array.from({length:Math.min(12,levels.length)},(_,i)=>levels[Math.round(i*(levels.length-1)/Math.max(1,Math.min(12,levels.length)-1))]));
 // Room windows rather than enclosed corridors communicate occupancy outside.
 const candidates=lamps.filter(l=>chosen.has(l.level)&&(/:room|:space/.test(l.id))&&!l.id.endsWith(':bath'));
 const ranks=new Map<number,number>();
 return candidates.map(l=>{const rank=ranks.get(l.level)??0;ranks.set(l.level,rank+1);return {l,rank};})
  .sort((a,b)=>a.rank-b.rank||a.l.level-b.l.level).slice(0,budget).map(({l})=>l);
}

export function insideTowerRoom(poly:[number,number][],x:number,z:number){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [ax,az]=poly[i],[bx,bz]=poly[j];
  if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
 }return inside;
}
const visitIndexes=new WeakMap<SiteModel,{levels:Map<number,Room[]>;neighbours:Map<string,Set<string>>}>();
export function towerVisitCircuits(model:SiteModel,position:Vec3,level:number):string[]{
 let index=visitIndexes.get(model);
 if(!index){
  index={levels:new Map(),neighbours:new Map()};
  for(const r of model.rooms){const n=Number(r.id.match(/^L(-?\d+):/)![1]);if(!index.levels.has(n))index.levels.set(n,[]);index.levels.get(n)!.push(r);}
  const links=[...(model.circulation??[])];
  if(!isYTower(model))for(const o of model.openings)if(o.type!=='window'&&o.connects.length===2&&!o.connects.includes('outside'))links.push([o.connects[0],o.connects[1]]);
  for(const [a,b] of links)for(const [from,to] of [[a,b],[b,a]]){if(!index.neighbours.has(from))index.neighbours.set(from,new Set());index.neighbours.get(from)!.add(to);}
  visitIndexes.set(model,index);
 }
 const rooms=index.levels.get(level)??[];
 const x=position[0]*1000+model.width/2,z=position[2]*1000+model.depth/2;
 const current=rooms.find(r=>r.polygon?insideTowerRoom(r.polygon,x,z):x>=r.clear.x0&&x<=r.clear.x1&&z>=r.clear.z0&&z<=r.clear.z1)??[...rooms].sort((a,b)=>{
  const pa=towerRoomPosition(model,a),pb=towerRoomPosition(model,b);
  return Math.hypot(pa[0]-position[0],pa[1]-position[2])-Math.hypot(pb[0]-position[0],pb[1]-position[2]);
 })[0];
 if(!current)return [];
 const neighbours=index.neighbours.get(current.id)??new Set();
 return [current.id,...rooms.filter(r=>neighbours.has(r.id)).sort((a,b)=>Number(b.corridor)-Number(a.corridor)||a.id.localeCompare(b.id)).map(r=>r.id)].slice(0,3);
}
export function towerSwitchPlan(model:SiteModel):RoomSwitch[]{
 const byLevel=new Map<number,typeof model.parts>();
 for(const p of model.parts)if((p.kind==='wall'||p.kind==='column'&&p.level===0)&&!p.shape&&p.level!==undefined){if(!byLevel.has(p.level))byLevel.set(p.level,[]);byLevel.get(p.level)!.push(p);}
 const result:RoomSwitch[]=[];
 for(const r of model.rooms){
  const level=Number(r.id.match(/^L(-?\d+):/)![1]),floorY=(model.groundElevation+level*4000)/1000;
  const lobby=level===0&&r.id.endsWith(':hall');
  const [cx,cz]=towerRoomPosition(model,r),polygon=(r.polygon??[]).map(([x,z])=>[(x-model.width/2)/1000,(z-model.depth/2)/1000] as [number,number]);
  let best:{distance:number;position:Vec3;normal:Vec3;yaw:number;id:string}|undefined;
  for(const p of byLevel.get(level)??[]){
   if(p.kind==='column'&&!lobby)continue;
   if(floorY+1.1<p.center[1]-p.size[1]/2+.06||floorY+1.1>p.center[1]+p.size[1]/2-.06)continue;
   const a=p.yaw??0,c=Math.cos(a),s=Math.sin(a),dx=cx-p.center[0],dz=cz-p.center[2];
   const local=[c*dx+s*dz,-s*dx+c*dz],half=[p.size[0]/2,p.size[2]/2];
   for(const axis of [0,1])for(const sign of [-1,1]){
    const other=1-axis;if(half[other]<.08)continue;
    const q=[0,0];q[axis]=sign*(half[axis]+.009);q[other]=Math.max(-half[other]+.065,Math.min(half[other]-.065,local[other]));
    const x=p.center[0]+c*q[0]-s*q[1],z=p.center[2]+s*q[0]+c*q[1];
    if(!insideTowerRoom(polygon,x,z))continue;
    const distance=Math.hypot(cx-x,cz-z);if(best&&distance>=best.distance)continue;
    best={distance,position:[x,floorY+1.1,z],normal:axis===0?[sign*c,0,sign*s]:[-sign*s,0,sign*c],yaw:a+(axis===0?Math.PI/2:0),id:p.id};
   }
  }
  if(best)result.push({id:'room-switch:'+r.id,roomId:r.id,name:r.name,level,floorY,wallId:best.id,position:best.position,normal:best.normal,yaw:best.yaw,axis:'x',polygon,
   bounds:{x0:Math.min(...polygon.map(p=>p[0])),x1:Math.max(...polygon.map(p=>p[0])),z0:Math.min(...polygon.map(p=>p[1])),z1:Math.max(...polygon.map(p=>p[1]))},group:level<0?'basement':level===0?'ground':'upper',cutawayHidden:false});
 }return result;
}
