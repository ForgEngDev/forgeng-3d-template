import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {Earthwork,World,XZ} from "./contracts.ts";
import {clip,excavation} from "./excavationMesh.ts";
import {inside} from "./math.ts";
import type {Terrain} from "./terrain.ts";

const edgeKey=(a:XZ,b:XZ)=>[a.join(","),b.join(",")].sort().join("/");
const middle=(a:XZ,b:XZ):XZ=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const centroid=(p:XZ[]):XZ=>p.reduce<XZ>((c,q)=>[c[0]+q[0]/p.length,c[1]+q[1]/p.length],[0,0]);

/** Fit a sloping formation to spot heights around one developed block.
 * Intersections and the middle of each street side constrain the plane.
 * Keep its transition inside the private property line. */
export function urbanBlockGrade(id:string,polygon:XZ[],verges:number[],finished:(x:number,z:number)=>number,
  natural:(x:number,z:number)=>number,maxChange:number):Earthwork|undefined{
  if(polygon.length<3||!(maxChange>0))return;
  const {planes}=excavation(polygon);
  const blend=2.8;
  let inner=polygon;
  for(let i=0;i<planes.length;i++){
    const {nx,nz,limit}=planes[i],normal=Math.hypot(nx,nz);
    if(!normal)return;
    inner=clip(inner,nx,nz,limit-(verges[i]+blend)*normal);
    if(inner.length<3)return;
  }
  const stations=polygon.flatMap((p,i)=>[p,middle(p,polygon[(i+1)%polygon.length])]);
  const [x,z]=centroid(stations),heights=stations.map(p=>finished(...p));
  const y=heights.reduce((a,b)=>a+b,0)/heights.length;
  let xx=0,zz=0,xz=0,xy=0,zy=0;
  for(const [i,p] of stations.entries()){
    const dx=p[0]-x,dz=p[1]-z,dy=heights[i]-y;
    xx+=dx*dx;zz+=dz*dz;xz+=dx*dz;xy+=dx*dy;zy+=dz*dy;
  }
  const determinant=xx*zz-xz*xz;
  if(determinant<1e-6)return;
  const gradient:XZ=[(zz*xy-xz*zy)/determinant,(xx*zy-xz*xy)/determinant];
  const plane=(p:XZ)=>y+gradient[0]*(p[0]-x)+gradient[1]*(p[1]-z);
  const centre=centroid(inner);
  const probes=[centre,...inner.map(p=>middle(centre,p))];
  if(probes.every(p=>Math.abs(plane(p)-natural(...p))<.12))return;
  const halfWidth=Math.max(...inner.map(p=>Math.abs(p[0]-x))),halfDepth=Math.max(...inner.map(p=>Math.abs(p[1]-z)));
  return {id,kind:"pad",points:[[x,y,z]],halfWidth,halfDepth,gradient,footprint:inner,blend,
    blockGradeLimit:Math.min(1.6,maxChange),operation:"cut-fill"};
}

export function prepareUrbanBlockGrades(world:World,ground:Terrain){
  const r=world.region;
  if(!r||world.earthworks.some(edit=>edit.blockGradeLimit))return 0;
  const roads=new Map(r.roads.filter(road=>isCityStreet(road.id)&&road.points.length===2&&!road.bridges?.length&&!road.tunnels?.length)
    .map(road=>[edgeKey([road.points[0][0],road.points[0][2]],[road.points[1][0],road.points[1][2]]),road]));
  const buildings=r.sites.filter(s=>!s.civicParcel&&s.frontStreet!=="vip-bay-road"&&
    (!s.suburban||r.models[s.model].floors>=4));
  const polygons=[...(r.peninsulaBlocks??[]).filter(b=>!["park","lakeside","station"].includes(b.use)).map(b=>b.polygon),
    ...(r.gradingBlocks??[])];
  const edits:Earthwork[]=[];
  for(const [i,poly] of polygons.entries()){
    if(poly.length<3)continue;
    const bounds=excavation(poly);
    if(!buildings.some(({origin:[x,,z]})=>x>=bounds.xmin&&x<=bounds.xmax&&z>=bounds.zmin&&z<=bounds.zmax&&inside([x,z],poly)))continue;
    // Keep rights of way and drainage structures at their separately surveyed levels.
    const centre=centroid(poly);
    if(ground.base(...centre)<ground.waterLevel(...centre)+1)continue;
    const margins=poly.map((p,i)=>{
      const road=roads.get(edgeKey(p,poly[(i+1)%poly.length]));
      return road?road.width/2+cityWalkWidth(road)+.25:2.8;
    });
    const grade=urbanBlockGrade("urban-block-grade-"+i,poly,margins,(x,z)=>ground.surface(x,z),
      (x,z)=>ground.base(x,z),world.settings.maxEarthwork);
    if(grade)edits.push(grade);
  }
  // Apply the block subgrade before rail, road formations, drainage, registered
  // building pads and final walking surfaces, irrespective of their plan order.
  if(edits.length)world.earthworks.unshift(...edits);
  return edits.length;
}
