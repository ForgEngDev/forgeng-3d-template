import type {SiteModel} from './siteData.ts';
import type {BuildingPart,Vec3} from './buildingData.ts';
import {isYTower} from './families.ts';
export interface LiftDefinition {id:string;name:string;center:[number,number];yaw:number;width:number;depth:number;doorWidth:number;first:number;last:number;ground:number;pitch:number;landingOffset:number}
export interface LiftState {id:string;y:number;level:number;target:number;door:number;phase:'closed'|'opening'|'open'|'closing'|'moving';queue:number[];hold:number;velocity:number}
export function prepareLifts(model:SiteModel):LiftDefinition[]{
 const first=-(model.settings.basementFloors??(model.settings.basement?1:0)),last=(model.floorCount??2)-1,ground=model.groundElevation/1000,pitch=(model.profile?.pitch??3000)/1000;
 let defs:LiftDefinition[]=[];
 if(isYTower(model)){
  const radius=11+['compact','family','large'].indexOf(model.presetId),face=radius*Math.sqrt(3)/2*.42,front=face-.62;
  defs=Array.from({length:6},(_,i)=>{const a=i*Math.PI/3,r=front-.9;return {id:'lift'+i,name:'Centralni lift '+(i+1),center:[r*Math.cos(a),r*Math.sin(a)],yaw:a-Math.PI/2,width:1.65,depth:1.8,doorWidth:1.18,first,last,ground,pitch,landingOffset:.58};});
 }else defs=(model.shafts??[]).map((r,i)=>({id:'lift'+i,name:'Lift '+(i+1),center:[(r.x0+r.x1-model.width)/2000,(r.z0+150+(r.z1-r.z0-300)/2-model.depth/2)/1000],yaw:Math.PI,width:(r.x1-r.x0-360)/1000,depth:(r.z1-r.z0-360)/1000,doorWidth:1.08,first,last,ground,pitch,landingOffset:.105}));
 const obsolete=(p:BuildingPart)=>/L-?\d+:lift\d+:(door-left|door-right|cabin-floor)$/.test(p.id)||/L-?\d+:shaft\d+:doors$/.test(p.id);
 model.parts=model.parts.filter(p=>!obsolete(p));for(const s of model.storeys)s.model.parts=s.model.parts.filter(p=>!obsolete(p));return defs;
}
export function liftLocal(d:LiftDefinition,x:number,z:number):[number,number]{const c=Math.cos(d.yaw),s=Math.sin(d.yaw);return [d.center[0]+c*x-s*z,d.center[1]+s*x+c*z];}
export function liftCoordinates(d:LiftDefinition,x:number,z:number):[number,number]{const c=Math.cos(d.yaw),s=Math.sin(d.yaw),dx=x-d.center[0],dz=z-d.center[1];return [c*dx+s*dz,-s*dx+c*dz];}
export function liftDoorObstructed(d:LiftDefinition,s:LiftState,position:Vec3,radius=.23,height=1.78):boolean {
 const [x,y,z]=position,[u,v]=liftCoordinates(d,x,z);
 return y<s.y+2.18&&y+height>s.y&&Math.abs(u)<d.doorWidth/2+radius&&v>d.depth/2-radius&&v<d.depth/2+d.landingOffset+radius;
}
export class LiftController {
 private cachedPose='';private partCache=new Map<number|null,BuildingPart[]>();private modelRevision=0;
 states:LiftState[]=[];
 blocked:(d:LiftDefinition,s:LiftState)=>boolean=()=>false;
 definitions:LiftDefinition[]=[];
 constructor(definitions:LiftDefinition[]){this.reset(definitions);}
 reset(defs:LiftDefinition[]){this.modelRevision++;this.partCache.clear();this.definitions=defs;this.states=defs.map(d=>({id:d.id,y:d.ground,level:0,target:0,door:0,phase:'closed',queue:[],hold:0,velocity:0}));}
 get renderKey(){return this.modelRevision+'|'+this.states.map(s=>[s.id,s.y,s.level,s.door,s.phase==='moving'].join(',')).join('|');}
 request(id:string,level:number){const d=this.definitions.find(d=>d.id===id),s=this.states.find(s=>s.id===id);if(!d||!s||!Number.isInteger(level)||level<d.first||level>d.last)throw new Error('Neispravna stanica lifta.');if(level===s.level&&s.phase!=='moving'){s.phase='opening';s.hold=0;}else if(!s.queue.includes(level)&&!(s.phase==='moving'&&s.target===level))s.queue.push(level);}
 update(dt:number){if(!Number.isFinite(dt)||dt<0)throw new Error('Neispravno vreme lifta.');for(const s of this.states){const d=this.definitions.find(d=>d.id===s.id)!;let remaining=dt;while(remaining>0){const h=Math.min(remaining,1/60);remaining-=h;
  if(s.phase==='opening'){s.door=Math.min(1,s.door+h/1.1);if(s.door===1){s.phase='open';s.hold=0;}}
  else if(s.phase==='open'){s.hold+=h;if(s.hold>3&&!this.blocked(d,s))s.phase='closing';}
  else if(s.phase==='closing'){if(this.blocked(d,s)){s.phase='opening';continue;}s.door=Math.max(0,s.door-h/1.1);if(s.door===0)s.phase='closed';}
  else if(s.phase==='closed'&&s.queue.length){s.target=s.queue.shift()!;if(s.target===s.level)s.phase='opening';else{s.phase='moving';s.velocity=0;}}
  else if(s.phase==='moving'){
   const goal=d.ground+s.target*d.pitch,delta=goal-s.y,desired=Math.min(12,Math.sqrt(2*2*Math.abs(delta)));s.velocity=Math.min(desired,s.velocity+2*h);
   const movement=Math.min(Math.abs(delta),Math.max(.03,s.velocity)*h);s.y+=Math.sign(delta)*movement;
   if(Math.abs(goal-s.y)<.001){s.y=goal;s.level=s.target;s.velocity=0;s.phase='opening';}
  }
 }}}
 snapshot(){return {version:1,states:this.states.map(s=>({...s,queue:[...s.queue]}))};}
 restore(snapshot:ReturnType<LiftController['snapshot']>){
  if(snapshot.version!==1||!Array.isArray(snapshot.states)||snapshot.states.length!==this.definitions.length)throw new Error('Neispravan zapis liftova.');
  const seen=new Set<string>();
  for(const s of snapshot.states){const d=this.definitions.find(d=>d.id===s.id),validFloor=(n:number)=>!!d&&Number.isInteger(n)&&n>=d.first&&n<=d.last;
   if(!d||seen.has(s.id)||!validFloor(s.level)||!validFloor(s.target)||!Array.isArray(s.queue)||!s.queue.every(validFloor)||!['closed','opening','open','closing','moving'].includes(s.phase)||![s.y,s.door,s.velocity,s.hold].every(Number.isFinite)||s.door<0||s.door>1||s.velocity<0||s.velocity>12||s.hold<0||s.y<d.ground+d.first*d.pitch-.001||s.y>d.ground+d.last*d.pitch+.001||(s.phase==='moving'&&s.door!==0)||(s.phase!=='moving'&&Math.abs(s.y-d.ground-s.level*d.pitch)>.001)||(s.phase==='closed'&&s.door!==0)||(s.phase==='open'&&s.door!==1))throw new Error('Neispravno stanje lifta.');
   seen.add(s.id);
  }
  this.states=snapshot.states.map(s=>({...s,queue:[...s.queue]}));
 }
 /** Cached geometry is read-only to callers; animation/state remains authoritative. */
 parts(level:number|null=null):BuildingPart[]{const pose=this.renderKey;if(pose!==this.cachedPose){this.cachedPose=pose;this.partCache.clear();}const cached=this.partCache.get(level);if(cached)return cached;const out:BuildingPart[]=[];
 for(const d of this.definitions){const s=this.states.find(s=>s.id===d.id)!;
  const add=(id:string,x:number,y:number,z:number,size:Vec3,kind:BuildingPart['kind']='frame',n?:number)=>{const [wx,wz]=liftLocal(d,x,z);out.push({id:d.id+':'+id,kind,center:[wx,y,wz],size,yaw:d.yaw,variant:0,level:n,tint:kind==='floor'?'#c8c2b2':'#9aaeb9',group:n===undefined?'upper':n<0?'basement':n===0?'ground':'upper'});};
  const current=Math.round((s.y-d.ground)/d.pitch);
  if(level===null||Math.abs(current-level)<=1){
   add('cabin-floor',0,s.y-.075,0,[d.width,.15,d.depth],'floor',current);
   add('cabin-roof',0,s.y+2.42,0,[d.width,.08,d.depth],'ceiling',current);
   for(const side of [-1,1])add('cabin-side'+side,side*(d.width/2-.035),s.y+1.2,0,[.07,2.4,d.depth],'frame',current);
   add('cabin-back',0,s.y+1.2,-d.depth/2+.035,[d.width-.14,2.4,.07],'frame',current);
   for(const side of [-1,1]){
    const sideWidth=(d.width-.14-d.doorWidth)/2;
    if(sideWidth>0)add('cabin-jamb'+side,side*(d.doorWidth/2+sideWidth/2),s.y+1.2,d.depth/2-.035,[sideWidth,2.4,.07],'frame',current);
    add('cabin-door'+side,side*d.doorWidth/4+side*s.door*d.doorWidth/2,s.y+1.09,d.depth/2-.01,[d.doorWidth/2-.01,2.18,.045],'frame',current);
   }
  }
  for(let n=d.first;n<=d.last;n++)if(level===null||Math.abs(level-n)<=1){const amount=n===s.level&&s.phase!=='moving'?s.door:0,y=d.ground+n*d.pitch;
   for(const side of [-1,1])add('landing-door'+n+':'+side,side*d.doorWidth/4+side*amount*d.doorWidth/2,y+1.09,d.depth/2+d.landingOffset,[d.doorWidth/2-.01,2.18,.045],'frame',n);
   add('threshold'+n,0,y-.06,d.depth/2+d.landingOffset/2,[d.doorWidth,.12,d.landingOffset+.03],'floor',n);
  }
 }if(this.partCache.size>=4)this.partCache.clear();this.partCache.set(level,out);return out;}
}
