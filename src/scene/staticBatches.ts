import type {GeometryData} from 'forgeng';
import {partMatrix,type BuildingPart} from './buildingData.ts';
import type {FrameBatch} from './frameFinish.ts';

export interface StaticBatch {key:string;geometry:GeometryData;role:FrameBatch['role'];sample:BuildingPart;parts:Set<BuildingPart>}
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** Identical opaque triangles/UVs in world space; no silhouette reduction.
 * Keep bounded spatial chunks so a large building is not one uncullable mesh.
 * Transparent panes and animated joinery never enter this compiler. */
export function compileStaticBatches(plan:FrameBatch[],options:{byLevel?:boolean;maxBytes?:number}={}):StaticBatch[]{
 // Retain instancing when baking would duplicate more than 32 MB of vertices.
 const estimate=plan.reduce((n,b)=>n+(b.contactOnly?0:(b.geometry.positions.length/3*32+b.geometry.indices!.length*4)*b.parts.length),0);
 if(estimate>(options.maxBytes??32*1024*1024))return [];
 const out:StaticBatch[]=[],buckets=new Map<string,StaticBatch>();
 const origin=[Infinity,Infinity,Infinity];for(const b of plan)if(!b.contactOnly)for(const p of b.parts)for(let k=0;k<3;k++)origin[k]=Math.min(origin[k],p.center[k]);
 for(const batch of plan){if(batch.contactOnly)continue;
  for(const p of batch.parts){
   // Textured/white/joinery roles share one finish; construction colors use
   // the editable instance path instead. Untextured accents retain tint/kind.
   const material=batch.role??[p.kind,p.variant,p.tint??''].join('|');
   const cell=p.center.map((v,k)=>Math.floor((v-origin[k])/32)).join(',');
   const key=material+'|'+cell+(options.byLevel?'|L'+(p.level??'shared'):''),g=batch.geometry;
   let target=buckets.get(key);
   if(!target||target.geometry.indices!.length+g.indices!.length>36000){
    target={key:key+'|'+out.length,geometry:{positions:[],normals:[],uvs:[],indices:[]},role:batch.role,sample:p,parts:new Set};out.push(target);buckets.set(key,target);
   }
   const dest=target.geometry as {positions:number[];normals:number[];uvs:number[];indices:number[]},m=partMatrix(p,0),cols=[[m[0],m[1],m[2]],[m[4],m[5],m[6]],[m[8],m[9],m[10]]],co=[cross(cols[1],cols[2]),cross(cols[2],cols[0]),cross(cols[0],cols[1])];
   const sign=Math.sign(cols[0].reduce((s,v,i)=>s+v*co[0][i],0)),remap=new Map<number,number>();
   for(const ix of g.indices!){
    let next=remap.get(ix);
    if(next===undefined){
     next=dest.positions.length/3;remap.set(ix,next);
     const x=g.positions[ix*3],y=g.positions[ix*3+1],z=g.positions[ix*3+2];
     dest.positions.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]);
     const normal=[0,1,2].map(k=>sign*(co[0][k]*g.normals![ix*3]+co[1][k]*g.normals![ix*3+1]+co[2][k]*g.normals![ix*3+2])),length=Math.hypot(...normal)||1;
     dest.normals.push(...normal.map(v=>v/length));dest.uvs.push(g.uvs?.[ix*2]??0,g.uvs?.[ix*2+1]??0);
    }
    dest.indices.push(next);
   }
   target.parts.add(p);
  }
 }
 return out;
}
export function staticBatchBytes(batches:StaticBatch[]){return batches.reduce((sum,b)=>sum+(b.geometry.positions.length+(b.geometry.normals?.length??0)+(b.geometry.uvs?.length??0)+(b.geometry.indices?.length??0))*4,0);}
export function shouldUseStaticBatches(plan:FrameBatch[],compiled:StaticBatch[]){return compiled.length>0&&compiled.length<plan.filter(b=>!b.contactOnly).length*.8&&staticBatchBytes(compiled)<=32*1024*1024;}
