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
export function circleContact(points:[number,number][],x:number,z:number,r:number):[number,number]|null {
 let inside=true,area=0,nearest=Infinity,nx=0,nz=0;
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-a[1]*b[0];}
 const sign=area>=0?1:-1;
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<1e-10)continue;
  if(sign*(dx*(z-a[1])-dz*(x-a[0]))<0)inside=false;
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(length*length))),qx=a[0]+dx*t,qz=a[1]+dz*t,d=Math.hypot(x-qx,z-qz);
  if(d<nearest){nearest=d;nx=d>1e-8?(x-qx)/d:-sign*dz/length;nz=d>1e-8?(z-qz)/d:sign*dx/length;}
 }
 if(inside)return [-nx*(nearest+r+.0001),-nz*(nearest+r+.0001)];
 return nearest<r?[nx*(r-nearest+.0001),nz*(r-nearest+.0001)]:null;
}
export class CollisionWorld {
 private cells=new Map<string,Solid[]>();private volumes=new Map<string,Solid[]>();private order=new WeakMap<Solid,number>();count=0;
 constructor(parts:BuildingPart[]=[]){this.reset(parts);}
 reset(parts:BuildingPart[]){this.cells.clear();this.volumes.clear();this.order=new WeakMap();this.count=0;for(const p of parts)for(const s of partSolids(p))this.add(s);}
 add(s:Solid){
  this.order.set(s,this.count++);const xs=s.points.map(p=>p[0]),zs=s.points.map(p=>p[1]);
  // Sloping roofs/terrain need the extrema at all footprint vertices.
  const bottom=Math.min(...s.points.map(([x,z])=>heightAt(s,x,z,false))),top=Math.max(...s.points.map(([x,z])=>heightAt(s,x,z)));
  for(let x=Math.floor(Math.min(...xs)/8);x<=Math.floor(Math.max(...xs)/8);x++)for(let z=Math.floor(Math.min(...zs)/8);z<=Math.floor(Math.max(...zs)/8);z++){
   const k=x+','+z;if(!this.cells.has(k))this.cells.set(k,[]);this.cells.get(k)!.push(s);
   for(let y=Math.floor(bottom/4);y<=Math.floor(top/4);y++){const key=k+','+y;if(!this.volumes.has(key))this.volumes.set(key,[]);this.volumes.get(key)!.push(s);}
  }
 }
 query(x:number,z:number,r=.4,minY=-Infinity,maxY=Infinity):Solid[]{
  const found=new Set<Solid>(),bounded=Number.isFinite(minY)&&Number.isFinite(maxY);
  for(let i=Math.floor((x-r)/8);i<=Math.floor((x+r)/8);i++)for(let j=Math.floor((z-r)/8);j<=Math.floor((z+r)/8);j++){
   const key=i+','+j;
   if(bounded){const local=new Set<Solid>();for(let y=Math.floor(minY/4);y<=Math.floor(maxY/4);y++)for(const s of this.volumes.get(key+','+y)??[])local.add(s);
    // Preserve legacy contact resolution order even across vertical cells.
    for(const s of [...local].sort((a,b)=>this.order.get(a)!-this.order.get(b)!))found.add(s);
   }
   else for(const s of this.cells.get(key)??[])found.add(s);
  }
  return [...found];
 }
}
export class Walker {
 position:Vec3=[0,0,0];velocityY=0;grounded=false;supportLift:string|undefined;
 readonly radius=.23;height=1.78;readonly step=.24;
 world:CollisionWorld;
 constructor(world:CollisionWorld){this.world=world;}
 spawn(position:Vec3){this.position=[...position];this.velocityY=0;this.grounded=true;this.supportLift=undefined;}
 intersects(s:Solid){const [x,y,z]=this.position;return heightAt(s,x,z)>y+.03&&heightAt(s,x,z,false)<y+this.height&&!!circleContact(s.points,x,z,this.radius);}
 update(dt:number,dx:number,dz:number,jump:boolean,dynamic:Solid[]=[],groundAt?:(x:number,z:number)=>number){
  if(jump&&this.grounded){this.velocityY=4.4;this.grounded=false;}
  const steps=Math.max(1,Math.ceil(Math.max(dt*60,Math.hypot(dx,dz)/.08))),h=Math.min(dt,.2)/steps;
  for(let i=0;i<steps;i++){
   let [x,y,z]=this.position;x+=dx/steps;z+=dz/steps;
   const sweptY=y+(this.velocityY-12*h)*h;
   const solids=[...this.world.query(x,z,.4,Math.min(y,sweptY)-.025,Math.max(y,sweptY)+this.height+.025),...dynamic];
   for(let pass=0;pass<3;pass++)for(const s of solids){
    if(heightAt(s,x,z)<=y+(this.grounded?this.step:.015)||heightAt(s,x,z,false)>=y+this.height-.01)continue;
    const push=circleContact(s.points,x,z,this.radius);if(push){x+=push[0];z+=push[1];}
   }
   this.velocityY-=12*h;let next=y+this.velocityY*h,landing=-Infinity,lift:string|undefined;
   for(const s of solids){
    if(!circleContact(s.points,x,z,this.radius-.015))continue;
    const top=heightAt(s,x,z),bottom=heightAt(s,x,z,false);
    if(top<=y+(this.grounded?this.step:.025)&&top>=next-.025&&top>landing){landing=top;lift=s.lift;}
    if(this.velocityY>0&&bottom>=y+this.height-.01&&bottom<next+this.height){next=bottom-this.height;this.velocityY=0;}
   }
   const ground=groundAt?.(x,z)??-Infinity;
   if(ground>=next-.025 && ground<=y+this.step && ground>landing){landing=ground;lift=undefined;}
   if(landing>-Infinity&&this.velocityY<=0){next=landing;this.velocityY=0;this.grounded=true;this.supportLift=lift;}else{this.grounded=false;this.supportLift=undefined;}
   this.position=[x,next,z];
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
