import type {SiteModel} from './siteData.ts';
import type {Vec3,Rect,PartGroup,BuildingPart,Wall} from './buildingData.ts';
import {isYTower} from './families.ts';
import {interiorLampPlan,roomLevel} from './interiorData.ts';
import {towerSwitchPlan,insideTowerRoom} from './superTallInterior.ts';

export interface RoomSwitch {
 id:string;roomId:string;name:string;level:number;floorY:number;wallId:string;
 position:Vec3;normal:Vec3;axis:'x'|'z';bounds:Rect;group:PartGroup;cutawayHidden:boolean;
 yaw?:number;polygon?:[number,number][];
}
export function roomSwitchPlan(model:SiteModel):RoomSwitch[]{
 if(isYTower(model))return towerSwitchPlan(model);
 const result:RoomSwitch[]=[];
 const rooms=new Map(model.rooms.map(r=>[r.id,r]));
 const wallsByRoom=new Map<string,Wall[]>();
 for(const w of model.walls)for(const id of w.rooms){
  if(!wallsByRoom.has(id))wallsByRoom.set(id,[]);
  wallsByRoom.get(id)!.push(w);
 }
 const solids=new Map<string,BuildingPart[]>(),liftFronts=new Map<number,BuildingPart[]>();
 for(const p of model.parts){
  if(p.kind!=='wall'||p.shape)continue;
  if(p.wallId){
   if(!solids.has(p.wallId))solids.set(p.wallId,[]);
   solids.get(p.wallId)!.push(p);
  }
  const level=p.id.match(/^L(-?\d+):lift\d+:front/)?.[1];
  if(level!==undefined){
   if(!liftFronts.has(Number(level)))liftFronts.set(Number(level),[]);
   liftFronts.get(Number(level))!.push(p);
  }
 }
 for(const lamp of interiorLampPlan(model)){
  const room=rooms.get(lamp.id)!;
  const level=roomLevel(room.id,model),floorY=(model.groundElevation+level*(model.profile?.pitch??3000))/1000;
  const walls=wallsByRoom.get(room.id)??[];
  const choices=walls.flatMap(w=>{
   const entry=w.openings.filter(o=>o.type==='door'||o.type==='passage');
   // The free edge of a single door is at its end; prefer that side of the frame.
   const offsets=entry.flatMap(o=>[o.offset+o.width+200,o.offset-200]);
   if(!offsets.length)offsets.push(w.axis==='x'?(room.clear.x0+room.clear.x1)/2:(room.clear.z0+room.clear.z1)/2);
   const preferred=offsets.map((along,i)=>({w,along,rank:(entry.length?0:100)+i+(w.exterior?10:0)}));
   const fallback=(solids.get(w.id)??[]).map(p=>({w,along:p.center[w.axis==='x'?0:2]*1000+(w.axis==='x'?model.width:model.depth)/2,rank:200}));
   return [...preferred,...fallback];
  }).sort((a,b)=>a.rank-b.rank);
  for(const {w,along} of choices){
   const low=w.axis==='x'?room.clear.x0:room.clear.z0,high=w.axis==='x'?room.clear.x1:room.clear.z1;
   if(along<low+65||along>high-65||along<w.start+65||along>w.end-65)continue;
   if(w.openings.some(o=>along>o.offset-90&&along<o.offset+o.width+90&&o.sill<1160&&o.sill+o.height>1040))continue;
   const sign=(w.axis==='x'?(room.z0+room.z1)/2:(room.x0+room.x1)/2)>w.at?1:-1;
   const across=w.at+sign*(w.thickness/2+9);
   const position:Vec3=[((w.axis==='x'?along:across)-model.width/2)/1000,floorY+1.10,((w.axis==='x'?across:along)-model.depth/2)/1000];
   const support=solids.get(w.id)?.find(p=>position[1]>p.center[1]-p.size[1]/2+.06&&position[1]<p.center[1]+p.size[1]/2-.06&&Math.abs(position[w.axis==='x'?0:2]-p.center[w.axis==='x'?0:2])<p.size[w.axis==='x'?0:2]/2-.05);
   if(!support)continue;
   result.push({id:'room-switch:'+room.id,roomId:room.id,name:room.name,level,floorY,wallId:w.id,position,normal:w.axis==='x'?[0,0,sign]:[sign,0,0],axis:w.axis,bounds:{x0:(room.clear.x0-model.width/2)/1000,x1:(room.clear.x1-model.width/2)/1000,z0:(room.clear.z0-model.depth/2)/1000,z1:(room.clear.z1-model.depth/2)/1000},group:level<0?'basement':level===0?'ground':'upper',cutawayHidden:!!support.cutawayHidden});
   break;
  }
  if(result.at(-1)?.roomId!==room.id){
   // Glass stair halls have no solid facade strip at switch height. Use the
   // corridor-facing solid of their lift shaft, outside the shaft itself.
   const support=liftFronts.get(level)?.find(p=>
    p.size[0]>.15&&floorY+1.10>p.center[1]-p.size[1]/2+.06&&floorY+1.10<p.center[1]+p.size[1]/2-.06&&
    p.center[0]*1000+model.width/2>room.clear.x0&&p.center[0]*1000+model.width/2<room.clear.x1&&
    p.center[2]*1000+model.depth/2>room.clear.z0&&p.center[2]*1000+model.depth/2<room.clear.z1);
   if(support)result.push({id:'room-switch:'+room.id,roomId:room.id,name:room.name,level,floorY,wallId:support.id,
    position:[support.center[0],floorY+1.10,support.center[2]-support.size[2]/2-.009],normal:[0,0,-1],axis:'x',
    bounds:{x0:(room.clear.x0-model.width/2)/1000,x1:(room.clear.x1-model.width/2)/1000,z0:(room.clear.z0-model.depth/2)/1000,z1:(room.clear.z1-model.depth/2)/1000},group:level<0?'basement':level===0?'ground':'upper',cutawayHidden:false});
  }
 }
 return result;
}
export interface RoomLightSnapshot {version:1;states:{roomId:string;on:boolean}[]}
export class RoomLightingController {
 private states=new Map<string,boolean>();private listeners=new Set<()=>void>();
 revision=0;definitions:RoomSwitch[]=[];
 constructor(definitions:RoomSwitch[]=[],on=false){this.reset(definitions,on);}
 reset(definitions:RoomSwitch[],on=false,roomIds=definitions.map(d=>d.roomId)){this.definitions=definitions;this.states=new Map(roomIds.map(id=>[id,on]));this.emit();}
 get count(){return this.states.size;}
 isOn(roomId:string){return this.states.get(roomId)??false;}
 set(roomId:string,on:boolean){if(!this.states.has(roomId)||typeof on!=='boolean')return false;if(this.states.get(roomId)!==on){this.states.set(roomId,on);this.emit();}return true;}
 toggle(roomId:string){return this.set(roomId,!this.isOn(roomId));}
 setAll(on:boolean){let changed=false;for(const [id,current] of this.states)if(current!==on){this.states.set(id,on);changed=true;}if(changed)this.emit();}
 get onCount(){return [...this.states.values()].filter(Boolean).length;}
 get anyOn(){return this.onCount>0;}
 subscribe(fn:()=>void){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
 private emit(){this.revision++;for(const fn of this.listeners)fn();}
 snapshot():RoomLightSnapshot{return {version:1,states:[...this.states].map(([roomId,on])=>({roomId,on}))};}
 restore(value:RoomLightSnapshot){
  if(value.version!==1||!Array.isArray(value.states))throw new Error('Nepodržan zapis sobne rasvete.');
  const seen=new Set<string>();
  for(const s of value.states){if(typeof s.roomId!=='string'||typeof s.on!=='boolean'||seen.has(s.roomId))throw new Error('Neispravno stanje sobne rasvete.');seen.add(s.roomId);}
  let changed=false;for(const s of value.states)if(this.states.has(s.roomId)&&this.states.get(s.roomId)!==s.on){this.states.set(s.roomId,s.on);changed=true;}if(changed)this.emit();
 }
}
/** Same room, same floor and facing the switch: never operate through a wall. */
export function nearbyRoomSwitch(definitions:RoomSwitch[],feet:Vec3,direction:Vec3):RoomSwitch|undefined{
 let nearest:RoomSwitch|undefined,distance=1.7;
 for(const s of definitions){
  const b=s.bounds;if(Math.abs(feet[1]-s.floorY)>.28||feet[0]<b.x0||feet[0]>b.x1||feet[2]<b.z0||feet[2]>b.z1)continue;
  if(s.polygon&&!insideTowerRoom(s.polygon,feet[0],feet[2]))continue;
  const delta=s.position.map((v,i)=>v-feet[i]-(i===1?1.62:0)) as Vec3,d=Math.hypot(...delta);
  if(d<distance&&delta.reduce((n,v,i)=>n+v*direction[i],0)/d>.5){nearest=s;distance=d;}
 }
 return nearest;
}
