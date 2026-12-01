import type {JoineryData} from './joineryData.ts';
import type {SiteModel} from './siteData.ts';
import {wallCells,type Vec3,type BuildingPart} from './buildingData.ts';
import {partSolids} from './physics.ts';

/** The running clearance stays empty in the swing plane; the rebate sits behind it.
 * A closed leaf overlaps the stop in projection, without coplanar/doubled faces. */
export function fitJoineryFrames(model:SiteModel,data:JoineryData):void {
 model.parts=model.parts.filter(p=>!p.id.startsWith('joinery-stop:'));
 const frames=new Map<string,BuildingPart[]>();
 for(const p of model.parts)if(p.kind==='frame'&&p.openingId){const list=frames.get(p.openingId)??[];list.push(p);frames.set(p.openingId,list);}
 for(const d of data.openings){
  if(d.glazing==='curtain'||!d.leaves.length)continue;
  const fixed=(frames.get(d.id)??[]).flatMap(partSolids);
  const first=d.leaves[0],a=first.along,n=first.outward,origin=first.pivot;
  const points=d.leaves.flatMap(l=>[l.pivot,l.pivot.map((v,k)=>v+l.along[k]*l.width) as Vec3]);
  const us=points.map(p=>(p[0]-origin[0])*a[0]+(p[2]-origin[2])*a[2]);
  const lo=Math.min(...us),hi=Math.max(...us),height=Math.max(...d.leaves.map(l=>l.height));
  const lip=.008,outer=.004;
  const add=(name:string,u0:number,u1:number,y0:number,y1:number)=>{
   const back=first.thickness/2+.0025;
   // Bevelled frames can already cover part of the rebate. Clip against their
   // actual polygons at this depth instead of layering another coplanar solid.
   const cuts=[];
   for(const solid of fixed){
    let poly=solid.points.map(p=>[(p[0]-origin[0])*a[0]+(p[1]-origin[2])*a[2],(p[0]-origin[0])*n[0]+(p[1]-origin[2])*n[2]]);
    for(const [edge,sign] of [[-back-.0015,1],[-back+.0015,-1]]){
     const out:number[][]=[];
     for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],ip=(p[1]-edge)*sign>=0,iq=(q[1]-edge)*sign>=0;if(ip)out.push(p);if(ip!==iq){const t=(edge-p[1])/(q[1]-p[1]);out.push([p[0]+t*(q[0]-p[0]),edge]);}}
     poly=out;
    }
    if(poly.length)cuts.push({u0:Math.min(...poly.map(p=>p[0]))-.0001,u1:Math.max(...poly.map(p=>p[0]))+.0001,v0:solid.bottom-origin[1]-y0,v1:solid.top-origin[1]-y0});
   }
   const cells=wallCells(u0,u1,y1-y0,cuts);
   for(const [i,q] of cells.entries()){
   const u=(q.u0+q.u1)/2,low=y0+q.v0,high=y0+q.v1;
   const p:BuildingPart={id:'joinery-stop:'+d.id+':'+name+':'+i,kind:'frame',variant:0,openingId:d.id,level:d.level,group:d.group,cutawayHidden:d.cutawayHidden,
    size:[q.u1-q.u0,high-low,.003],center:[origin[0]+a[0]*u-n[0]*back,origin[1]+(low+high)/2,origin[2]+a[2]*u-n[2]*back],yaw:Math.atan2(a[2],a[0])};
   if(Math.abs(a[0])>.99999){delete p.yaw;}else if(Math.abs(a[2])>.99999){p.size=[p.size[2],p.size[1],p.size[0]];delete p.yaw;}
   model.parts.push(p);
   }
  };
  add('left',lo-outer,lo+lip,-.008,height+outer);add('right',hi-lip,hi+outer,-.008,height+outer);
  add('head',lo+lip,hi-lip,height-lip,height+outer);
  add('sill',lo+lip,hi-lip,-.008,lip);
 }
}
/** Astragal travels with one leaf. It never leaves a fixed post in a double doorway. */
export function sealedJoinery(data:JoineryData):JoineryData {
 const pieces=data.pieces.filter(p=>!p.id.endsWith(':meeting-seal'));
 for(const d of data.openings){
  if(d.glazing==='curtain'||d.leaves.length<2)continue;
  for(let i=0;i<d.leaves.length-1;i++){
  const l=d.leaves[i],other=d.leaves[i+1];
  const end=l.pivot.map((v,k)=>v+l.along[k]*l.width);
  const otherEnd=d.fixed?other.pivot:other.pivot.map((v,k)=>v+other.along[k]*other.width);
  const gap=Math.hypot(end[0]-otherEnd[0],end[2]-otherEnd[2]);if(gap>.03)continue;
  const side=(-l.along[2]*l.outward[0]+l.along[0]*l.outward[2]);
  pieces.push({id:l.id+':meeting-seal',openingId:d.id,leafId:l.id,kind:d.type==='door'?'door':'sash',size:[gap+.016,l.height-.024,.003],local:[l.width+gap/2,l.height/2,-side*(l.thickness/2+.0025)]});
  }
 }
 return {...data,pieces};
}
