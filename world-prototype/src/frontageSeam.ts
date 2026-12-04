import type {Road,V3,XZ} from "./contracts.ts";
import {segment} from "./math.ts";
import type {Terrain} from "./terrain.ts";
import type {TownSite} from "./townPlan.ts";

export interface FrontagePlane {polygon:XZ[];x:number;z:number;h:number;gx:number;gz:number;exposed?:boolean[]}

export function tieFrontageToSidewalk(site:TownSite,road:Road,walk:(x:number,z:number)=>number){
  const frontage=site.frontage;
  if(!frontage||frontage.points.length<2)return site;
  const [a,b]=frontage.points.slice(-2);
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
  if(length<.01)return site;
  const level=(x:number,z:number)=>walk(x,z)||walk(x+.06*(b[0]-a[0])/length,z+.06*(b[2]-a[2])/length);
  const y=level(b[0],b[2]);
  if(!y)return site;
  const atStreet:TownSite={...site,frontage:{...frontage,sidewalkEdge:undefined,points:[
    ...frontage.points.slice(0,-1),[b[0],y,b[2]]
  ]}};
  setFrontageSeam(atStreet,road,{surface:(x,z)=>level(x,z)||y},0);
  return atStreet;
}

/** The back of the sidewalk follows the street in plan and elevation. A
 * diagonal approach needs a skewed end cap, even when its centre fits. */
export function setFrontageSeam(site:TownSite,road:Road,ground:Pick<Terrain,"surface">,lift:number){
  const path=site.frontage;
  if(!path||path.points.length<2)return;
  const [a,b]=path.points.slice(-2),dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
  if(run<.01)return;
  let nearest=Infinity,tx=0,tz=0;
  for(let k=1;k<road.points.length;k++){
    const p=road.points[k-1],q=road.points[k],u=q[0]-p[0],v=q[2]-p[2],len=Math.hypot(u,v);
    if(len<.01)continue;
    const gap=segment(b[0],b[2],p,q).distance;
    if(gap<nearest){nearest=gap;tx=u/len;tz=v/len;}
  }
  const nx=-dz/run,nz=dx/run,alignment=nx*tx+nz*tz;
  if(Math.abs(alignment)<.1)return;
  const half=path.width/2,along=half/alignment;
  const lateral=(side:number):V3=>{
    const x=b[0]+side*tx*along,z=b[2]+side*tz*along;
    return [x,ground.surface(x,z)+lift,z];
  };
  const left=lateral(1),right=lateral(-1);
  // A very short, sharply angled link can end inside the doorway's own
  // cross-section. Keep its original end for the local landing in that case.
  if([left,right].some(p=>(p[0]-a[0])*dx+(p[2]-a[2])*dz<run*.015))return;
  if(Math.hypot(tx*along-nx*half,tz*along-nz*half)<.012 &&
    Math.max(Math.abs(left[1]-b[1]),Math.abs(right[1]-b[1]))<.008)return;
  path.sidewalkEdge=[left,right];
}

function plane(a:V3,b:V3,c:V3,exposed:boolean[]):FrontagePlane{
  const u=b[0]-a[0],v=b[2]-a[2],w=c[0]-a[0],t=c[2]-a[2],det=u*t-v*w;
  const p=b[1]-a[1],q=c[1]-a[1];
  return {polygon:[a,b,c].map(([x,,z])=>[x,z]),x:a[0],z:a[2],h:a[1],
    gx:(p*t-q*v)/det,gz:(u*q-w*p)/det,exposed};
}

export function entrancePlanes(path:NonNullable<TownSite["frontage"]>):FrontagePlane[]{
  return path.points.slice(1).flatMap((b,i)=>{
    const a=path.points[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    if(length<.01)return [];
    const nx=-dz/length*path.width/2,nz=dx/length*path.width/2;
    const left:V3=[a[0]+nx,a[1],a[2]+nz],right:V3=[a[0]-nx,a[1],a[2]-nz];
    if(path.sidewalkEdge && i===path.points.length-2){
      const [l,r]=path.sidewalkEdge;
      // Keep the surveyed middle line as an edge of every half-landing.
      return [plane(left,l,b,[true,true,false]),plane(left,b,a,[false,false,true]),
        plane(a,b,r,[false,true,false]),plane(a,r,right,[false,true,true])];
    }
    const slope=(b[1]-a[1])/length;
    return [{polygon:[[left[0],left[2]],[b[0]+nx,b[2]+nz],[b[0]-nx,b[2]-nz],[right[0],right[2]]],
      x:a[0],z:a[2],h:a[1],gx:dx/length*slope,gz:dz/length*slope}];
  });
}

/** Paving and soil ownership depend on the outside boundary only. Cutting
 * the terrain separately along the internal walking triangles would split
 * the same native and distant terrain faces several times. */
export function entranceBeds(sites:TownSite[]){
  return sites.flatMap(({frontage})=>frontage?.points.slice(1).flatMap((b,i)=>{
    const a=frontage.points[i],dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    if(run<.01)return [];
    const nx=-dz*frontage.width/(2*run),nz=dx*frontage.width/(2*run);
    const edge=i===frontage.points.length-2?frontage.sidewalkEdge:undefined;
    const left=edge?.[0]??[b[0]+nx,b[1],b[2]+nz],right=edge?.[1]??[b[0]-nx,b[1],b[2]-nz];
    const outline:XZ[]=[[a[0]+nx,a[2]+nz],[left[0],left[2]],[right[0],right[2]],[a[0]-nx,a[2]-nz]];
    const gx=(b[1]-a[1])*dx/(run*run),gz=(b[1]-a[1])*dz/(run*run);
    const floor=Math.min(a[1],... [left,right].map(([x,y,z])=>y-(x-a[0])*gx-(z-a[2])*gz))-.065;
    return [{outline,x:a[0],z:a[2],floor,roof:a[1]+100,gx,gz}];
  })??[]);
}
