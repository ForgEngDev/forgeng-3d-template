import {partMatrix,type BuildingPart,type Vec3} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';
export interface Solid {id:string;points:[number,number][];bottom:number;top:number;slopeX?:number;slopeZ?:number;origin?:[number,number];lift?:string}
export const heightAt=(s:Solid,x:number,z:number,top=true)=>(top?s.top:s.bottom)+(s.slopeX??0)*(x-(s.origin?.[0]??0))+(s.slopeZ??0)*(z-(s.origin?.[1]??0));
export function matrixSolid(id:string,m:ArrayLike<number>,points=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]):Solid {
 const det=m[0]*m[10]-m[8]*m[2],gx=Math.abs(det)>1e-10?(m[1]*m[10]-m[9]*m[2])/det:0,gz=Math.abs(det)>1e-10?(m[9]*m[0]-m[1]*m[8])/det:0;
 return {id,points:points.map(([x,z])=>[m[12]+m[0]*x+m[8]*z,m[14]+m[2]*x+m[10]*z]),bottom:m[13]-m[5]/2,top:m[13]+m[5]/2,slopeX:gx,slopeZ:gz,origin:[m[12],m[14]]};
}
export function partSolids(p:BuildingPart):Solid[]{
 const m=partMatrix(p,0),point=(i:number,r:number)=>[r*Math.cos(Math.PI/6+i*Math.PI/3),r*Math.sin(Math.PI/6+i*Math.PI/3)];
 if(p.shape==='roundColumn'||p.shape==='dome')return [matrixSolid(p.id,m,Array.from({length:32},(_,i)=>[.5*Math.cos(i*Math.PI/16),.5*Math.sin(i*Math.PI/16)]))];
 if(p.shape==='hexRing')return Array.from({length:6},(_,i)=>matrixSolid(p.id+':'+i,m,[point(i,.5),point(i+1,.5),point(i+1,.21),point(i,.21)]));
 if(p.shape?.startsWith('hex'))return [matrixSolid(p.id,m,Array.from({length:6},(_,i)=>point(i,.5)))];
 if(p.shape==='triFloor')return [matrixSolid(p.id,m,[[-1/3,-1/3],[2/3,-1/3],[-1/3,2/3]])];
 if(p.shape==='arch'||p.shape==='vault')return Array.from({length:48},(_,i)=>{
  const x0=-.5+i/48,x1=x0+1/48,r=2*Math.max(Math.abs(x0),Math.abs(x1)),near=2*Math.max(0,x0,-x1);
  const inner=p.shape==='arch'?.78:.94,base=m[13]-m[5]/2;
  const s=matrixSolid(p.id+':'+i,m,[[x0,-.5],[x1,-.5],[x1,.5],[x0,.5]]);
  s.bottom=base+m[5]*Math.sqrt(Math.max(0,inner*inner-r*r));
  s.top=base+m[5]*Math.sqrt(Math.max(0,1-near*near));
  return s;
 });
 // Triangular gable walls use conservative thin slices with their actual slope.
 if(['gable','ramp','rampReverse'].includes(p.shape??''))return Array.from({length:32},(_,i)=>{
  const x0=-.5+i/32,x1=x0+1/32,peak=(x:number)=>p.shape==='gable'?1-Math.abs(x)*2:p.shape==='ramp'?x+.5:.5-x;
  const s=matrixSolid(p.id+':'+i,m,[[x0,-.5],[x1,-.5],[x1,.5],[x0,.5]]);s.top=s.bottom+p.size[1]*Math.max(peak(x0),peak(x1));return s;
 });
 return [matrixSolid(p.id,m)];
}
function circleContactInto(points:[number,number][],x:number,z:number,r:number,out:[number,number]):boolean {
 let inside=true,area=0,nearest=Infinity,nx=0,nz=0;
 const n=points.length;
 for(let i=0;i<n;i++){const a=points[i],b=points[(i+1)%n];area+=a[0]*b[1]-a[1]*b[0];}
 const sign=area>=0?1:-1;
 for(let i=0;i<n;i++){
  const a=points[i],b=points[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<1e-10)continue;
  if(sign*(dx*(z-a[1])-dz*(x-a[0]))<0)inside=false;
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(length*length))),qx=a[0]+dx*t,qz=a[1]+dz*t,d=Math.hypot(x-qx,z-qz);
  if(d<nearest){nearest=d;nx=d>1e-8?(x-qx)/d:-sign*dz/length;nz=d>1e-8?(z-qz)/d:sign*dx/length;}
 }
 if(inside){out[0]=-nx*(nearest+r+.0001);out[1]=-nz*(nearest+r+.0001);return true;}
 if(nearest<r){out[0]=nx*(r-nearest+.0001);out[1]=nz*(r-nearest+.0001);return true;}
 return false;
}
export function circleContact(points:[number,number][],x:number,z:number,r:number):[number,number]|null {
 const out:[number,number]=[0,0];
 return circleContactInto(points,x,z,r,out)?out:null;
}

interface IndexedSolid {
 solid:Solid;
 order:number;
 stamp:number;
 keys2d:number[];
 keys3d:number[];
}

const cellKey=(cx:number,cz:number)=>(cx+32768)*65536+(cz+32768);
const volKey=(cx:number,cz:number,cy:number)=>((cx+4096)*8192+(cz+4096))*256+(cy+64);

function removeFromBucket(map:Map<number,IndexedSolid[]>,key:number,entry:IndexedSolid){
 const list=map.get(key);
 if(!list)return;
 const idx=list.indexOf(entry);
 if(idx<0)return;
 const last=list.length-1;
 if(idx!==last)list[idx]=list[last];
 list.pop();
 if(!list.length)map.delete(key);
}

/** Zero-allocation spatial-hash collision world with O(k) incremental group add/remove. */
export class CollisionWorld {
 private cells=new Map<number,IndexedSolid[]>();
 private volumes=new Map<number,IndexedSolid[]>();
 private groups=new Map<string,IndexedSolid[]>();
 private scratchEntries:IndexedSolid[]=[];
 private queryStamp=0;
 count=0;
 constructor(parts:BuildingPart[]=[]){this.reset(parts);}
 reset(parts:BuildingPart[]){
  this.cells.clear();this.volumes.clear();this.groups.clear();
  this.count=0;this.queryStamp=0;
  for(const p of parts)for(const s of partSolids(p))this.add(s);
 }
 private indexSolid(s:Solid):IndexedSolid{
  const pts=s.points;
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,bottom=Infinity,top=-Infinity;
  for(let i=0;i<pts.length;i++){
   const px=pts[i][0],pz=pts[i][1];
   if(px<minX)minX=px;if(px>maxX)maxX=px;
   if(pz<minZ)minZ=pz;if(pz>maxZ)maxZ=pz;
   const b=heightAt(s,px,pz,false),t=heightAt(s,px,pz,true);
   if(b<bottom)bottom=b;if(t>top)top=t;
  }
  const keys2d:number[]=[],keys3d:number[]=[];
  const entry:IndexedSolid={solid:s,order:this.count++,stamp:0,keys2d,keys3d};
  const x0=Math.floor(minX/8),x1=Math.floor(maxX/8),z0=Math.floor(minZ/8),z1=Math.floor(maxZ/8);
  const y0=Math.floor(bottom/4),y1=Math.floor(top/4);
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
   const k=cellKey(x,z);
   keys2d.push(k);
   let cell=this.cells.get(k);
   if(!cell){cell=[];this.cells.set(k,cell);}
   cell.push(entry);
   for(let y=y0;y<=y1;y++){
    const vk=volKey(x,z,y);
    keys3d.push(vk);
    let vol=this.volumes.get(vk);
    if(!vol){vol=[];this.volumes.set(vk,vol);}
    vol.push(entry);
   }
  }
  return entry;
 }
 add(s:Solid){
  this.indexSolid(s);
 }
 addGroup(tag:string,solids:Solid[]){
  if(this.groups.has(tag))this.removeGroup(tag);
  if(!solids.length)return;
  const entries:IndexedSolid[]=[];
  for(let i=0;i<solids.length;i++)entries.push(this.indexSolid(solids[i]));
  this.groups.set(tag,entries);
 }
 hasGroup(tag:string){return this.groups.has(tag);}
 removeGroup(tag:string){
  const entries=this.groups.get(tag);
  if(!entries)return;
  this.groups.delete(tag);
  for(let i=0;i<entries.length;i++){
   const e=entries[i];
   for(let j=0;j<e.keys2d.length;j++)removeFromBucket(this.cells,e.keys2d[j],e);
   for(let j=0;j<e.keys3d.length;j++)removeFromBucket(this.volumes,e.keys3d[j],e);
  }
 }
 /** Zero-allocation query filling `out` with deduplicated solids in insertion order. */
 queryInto(x:number,z:number,r=.4,minY=-Infinity,maxY=Infinity,out:Solid[]=[]):Solid[]{
  out.length=0;
  const scratch=this.scratchEntries;
  scratch.length=0;
  let stamp=++this.queryStamp;
  if(stamp>=0x7fffffff){
   for(const list of this.cells.values())for(let i=0;i<list.length;i++)list[i].stamp=0;
   stamp=this.queryStamp=1;
  }
  const bounded=Number.isFinite(minY)&&Number.isFinite(maxY);
  const x0=Math.floor((x-r)/8),x1=Math.floor((x+r)/8);
  const z0=Math.floor((z-r)/8),z1=Math.floor((z+r)/8);
  const y0=bounded?Math.floor(minY/4):0,y1=bounded?Math.floor(maxY/4):0;
  for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
   if(bounded){
    for(let y=y0;y<=y1;y++){
     const list=this.volumes.get(volKey(i,j,y));
     if(!list)continue;
     for(let k=0;k<list.length;k++){
      const e=list[k];
      if(e.stamp!==stamp){e.stamp=stamp;scratch.push(e);}
     }
    }
   }else{
    const list=this.cells.get(cellKey(i,j));
    if(!list)continue;
    for(let k=0;k<list.length;k++){
     const e=list[k];
     if(e.stamp!==stamp){e.stamp=stamp;scratch.push(e);}
    }
   }
  }
  // In-place insertion sort preserves exact legacy contact resolution order with zero allocations.
  for(let i=1;i<scratch.length;i++){
   const cur=scratch[i],ord=cur.order;
   let j=i-1;
   while(j>=0&&scratch[j].order>ord){scratch[j+1]=scratch[j];j--;}
   scratch[j+1]=cur;
  }
  for(let i=0;i<scratch.length;i++)out.push(scratch[i].solid);
  return out;
 }
 query(x:number,z:number,r=.4,minY=-Infinity,maxY=Infinity):Solid[]{
  return this.queryInto(x,z,r,minY,maxY,[]);
 }
}
export class Walker {
 position:Vec3=[0,0,0];velocityY=0;grounded=false;supportLift:string|undefined;
 readonly radius=.23;height=1.78;readonly step=.24;
 world:CollisionWorld;
 private stepSolids:Solid[]=[];
 private pushScratch:[number,number]=[0,0];
 constructor(world:CollisionWorld){this.world=world;}
 spawn(position:Vec3){this.position=[...position];this.velocityY=0;this.grounded=true;this.supportLift=undefined;}
 intersects(s:Solid){const [x,y,z]=this.position;return heightAt(s,x,z)>y+.03&&heightAt(s,x,z,false)<y+this.height&&circleContactInto(s.points,x,z,this.radius,this.pushScratch);}
 update(dt:number,dx:number,dz:number,jump:boolean,dynamic:Solid[]=[],groundAt?:(x:number,z:number)=>number){
  if(jump&&this.grounded){this.velocityY=4.4;this.grounded=false;}
  const steps=Math.max(1,Math.ceil(Math.max(dt*60,Math.hypot(dx,dz)/.08))),h=Math.min(dt,.2)/steps;
  const solids=this.stepSolids,push=this.pushScratch;
  for(let i=0;i<steps;i++){
   let [x,y,z]=this.position;x+=dx/steps;z+=dz/steps;
   const sweptY=y+(this.velocityY-12*h)*h;
   this.world.queryInto(x,z,.4,Math.min(y,sweptY)-.025,Math.max(y,sweptY)+this.height+.025,solids);
   for(let d=0;d<dynamic.length;d++)solids.push(dynamic[d]);
   const count=solids.length;
   for(let pass=0;pass<3;pass++)for(let si=0;si<count;si++){
    const s=solids[si];
    if(heightAt(s,x,z)<=y+(this.grounded?this.step:.015)||heightAt(s,x,z,false)>=y+this.height-.01)continue;
    if(circleContactInto(s.points,x,z,this.radius,push)){x+=push[0];z+=push[1];}
   }
   this.velocityY-=12*h;let next=y+this.velocityY*h,landing=-Infinity,lift:string|undefined;
   for(let si=0;si<count;si++){
    const s=solids[si];
    if(!circleContactInto(s.points,x,z,this.radius-.015,push))continue;
    const top=heightAt(s,x,z),bottom=heightAt(s,x,z,false);
    if(top<=y+(this.grounded?this.step:.025)&&top>=next-.025&&top>landing){landing=top;lift=s.lift;}
    if(this.velocityY>0&&bottom>=y+this.height-.01&&bottom<next+this.height){next=bottom-this.height;this.velocityY=0;}
   }
   const ground=groundAt?.(x,z)??-Infinity;
   if(ground>=next-.025 && ground<=y+this.step && ground>landing){landing=ground;lift=undefined;}
   if(landing>-Infinity&&this.velocityY<=0){next=landing;this.velocityY=0;this.grounded=true;this.supportLift=lift;}else{this.grounded=false;this.supportLift=undefined;}
   this.position[0]=x;this.position[1]=next;this.position[2]=z;
  }
 }
}
export function spawnPoint(model:SiteModel,level=0):Vec3 {
 if(model.walkStart)return [...model.walkStart];
 const pitch=model.profile?.pitch??3000,st=model.storeys.find(s=>Math.abs(s.elevation-level*pitch)<1)??model.storeys[0],y=(model.groundElevation+st.elevation)/1000;
 const r=st.model.rooms.find(r=>r.corridor&&!r.id.includes('hub'))??st.model.rooms[0];
 if(r.polygon){const ps=r.polygon;return [ps.reduce((s,p)=>s+p[0],0)/ps.length/1000-model.width/2000,y+.02,ps.reduce((s,p)=>s+p[1],0)/ps.length/1000-model.depth/2000];}
 return [(r.clear.x0+r.clear.x1-model.width)/2000,y+.02,(r.clear.z0+r.clear.z1-model.depth)/2000];
}
