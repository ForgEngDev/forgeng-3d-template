import type {SiteModel} from './siteData.ts';
import type {BuildingPart,Vec3} from './buildingData.ts';

const EPS=1e-7;
/** Replace the top 12 mm of the existing deck, instead of laying a coplanar
 * cap over parquet. The sill remains flush and shares the joinery material. */
export function addExteriorThresholds(model:SiteModel){
 const exteriorWalls=new Map(model.walls.filter(w=>w.exterior).map(w=>[w.id,w]));
 for(const o of model.openings){
  if(o.type!=='door'||o.sill!==0)continue;
  const w=exteriorWalls.get(o.wallId);if(!w)continue;
  const along=(o.offset+o.width/2)/1000,at=w.at/1000;
  const floor=o.baseY??model.groundElevation/1000;
  const sill:BuildingPart={id:'threshold:'+o.id,kind:'frame',openingId:o.id,wallId:w.id,variant:0,
   group:(o.level??0)<0?'basement':(o.level??0)>0?'upper':'ground',level:o.level,
   center:w.axis==='x'?[along-model.width/2000,floor-.006,at-model.depth/2000]:[at-model.width/2000,floor-.006,along-model.depth/2000],
   size:w.axis==='x'?[o.width/1000,.012,w.thickness/1000]:[w.thickness/1000,.012,o.width/1000]};
  const lo=sill.center.map((v,k)=>v-sill.size[k]/2),hi=sill.center.map((v,k)=>v+sill.size[k]/2);
  let covered=0;
  model.parts=model.parts.flatMap(p=>{
   if(!['beam','joint','floor','ceiling','foundation'].includes(p.kind)||p.shape||p.yaw||p.shearYx)return [p];
   const a=p.center.map((v,k)=>v-p.size[k]/2),b=p.center.map((v,k)=>v+p.size[k]/2);
   if(a.some((v,k)=>Math.min(b[k],hi[k])-Math.max(v,lo[k])<=EPS))return [p];
   const i0=a.map((v,k)=>Math.max(v,lo[k])),i1=b.map((v,k)=>Math.min(v,hi[k]));
   covered+=i0.reduce((v,n,k)=>v*(i1[k]-n),1);
   const pieces:BuildingPart[]=[];
   const emit=(min:number[],max:number[])=>{if(min.some((v,k)=>max[k]-v<=EPS))return;pieces.push({...p,id:p.id+':sill-cut-'+pieces.length,center:min.map((v,k)=>(v+max[k])/2) as Vec3,size:min.map((v,k)=>max[k]-v) as Vec3});};
   // Six disjoint slabs outside the intersection.
   for(let k=0;k<3;k++){
    const left=[...b];left[k]=i0[k];emit(a,left);
    const right=[...a];right[k]=i1[k];emit(right,b);
    a[k]=i0[k];b[k]=i1[k];
   }
   return pieces;
  });
  // Some catalog exits have no deck at their declared elevation.
  if(covered>EPS)model.parts.push(sill);
 }
}
