import type {Scene,InstancedMesh} from 'forgeng';
import type {BuildingPart} from './buildingData.ts';
import type {FrameBatch} from './frameFinish.ts';
import {compileStaticBatches,shouldUseStaticBatches,type StaticBatch} from './staticBatches.ts';
export type PreparedBatch={batch:StaticBatch;mesh:InstancedMesh};
export const sameParts=(a:ReadonlySet<BuildingPart>,b:ReadonlySet<BuildingPart>)=>a.size===b.size&&[...a].every(p=>b.has(p));
/** Preserve exposed contact faces at the edge of a visible floor window too. */
export function walkingFinishPlan(plan:FrameBatch[],visible:ReadonlySet<BuildingPart>):FrameBatch[]{
 return plan.map(b=>({...b,contactOnly:false,parts:b.parts.filter(p=>visible.has(p)&&(!b.contactOnly||b.contactSupports?.get(p)?.some(q=>!visible.has(q))))})).filter(b=>b.parts.length);
}
/** Only one floor window is resident; the editable path remains available while
 * meshes are built. A stale asynchronous result can never replace a new view. */
export class WalkingBatches {
 private generation=0;private source?:FrameBatch[];private visible:ReadonlySet<BuildingPart>=new Set();
 ready:PreparedBatch[]=[];
 private scene:Scene;private changed:()=>void;
 constructor(scene:Scene,changed:()=>void){this.scene=scene;this.changed=changed;}
 request(plan:FrameBatch[],visible:ReadonlySet<BuildingPart>){
  if(this.source===plan&&sameParts(this.visible,visible))return;
  this.clear();this.source=plan;this.visible=new Set(visible);const generation=this.generation;
  void this.prepare(plan,this.visible,generation).catch(error=>console.error('Walking batches:',error));
 }
 private async prepare(plan:FrameBatch[],visible:ReadonlySet<BuildingPart>,generation:number){
  // Return control before CPU compilation on a new floor.
  await new Promise(resolve=>setTimeout(resolve,0));if(generation!==this.generation)return;
  const selected=walkingFinishPlan(plan,visible),compiled=compileStaticBatches(selected,{byLevel:true,maxBytes:16*1024*1024});
  if(!shouldUseStaticBatches(selected,compiled))return;
  const ready:PreparedBatch[]=[];let yielded=performance.now();
  try{for(const batch of compiled){
   const builder=this.scene.add.instancedMesh(batch.geometry,1,1).name('walking-floor-batch');builder.skipCooperativeYield?.();
   const mesh=await builder.build();mesh.setInstanceCount(0);ready.push({batch,mesh});
   if(generation!==this.generation){ready.forEach(x=>x.mesh.destroy());return;}
   if(performance.now()-yielded>8){await new Promise(resolve=>setTimeout(resolve,0));yielded=performance.now();}
  }}catch(error){ready.forEach(x=>x.mesh.destroy());throw error;}
  if(generation!==this.generation){ready.forEach(x=>x.mesh.destroy());return;}
  this.ready=ready;this.changed();
 }
 clear(){this.generation++;this.source=undefined;this.ready.forEach(x=>x.mesh.destroy());this.ready=[];}
}
