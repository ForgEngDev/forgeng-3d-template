import type {RetainingWall,XZ} from "./contracts.ts";
import {inside} from "./math.ts";
import type {Terrain} from "./terrain.ts";
import type {TownModel} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

/** Where a transport cut or the downhill neighbour limits filling, carry the
 * ground floor on a concrete stem seated into the finished ground. */
export function hasBuiltInDeepFoundation(model:TownModel){
  return (model.near??[]).some(p=>
    (p.kind==="foundation"||p.group==="foundation"||p.id?.startsWith("plinth-"))&&
    p.center[1]-p.size[1]*.5<model.entryHeight-2.0);
}

export function urbanFoundationWalls(site:TownSite,model:TownModel,ground:Pick<Terrain,"surface">,id:string){
  if(hasBuiltInDeepFoundation(model))return [];
  const w=model.width/2,d=model.depth/2,floor=site.origin[1]+model.entryHeight;
  const plates=model.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]];
  const walls:RetainingWall[]=[];
  for(const plate of plates){
    const winding=Math.sign(plate.reduce((sum,[u,v],i)=>sum+u*plate[(i+1)%plate.length][1]-v*plate[(i+1)%plate.length][0],0));
    for(let j=0;j<plate.length;j++){
      const [ax,az]=plate[j],[bx,bz]=plate[(j+1)%plate.length],dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(length<.01)continue;
      const nx=winding*dz/length,nz=-winding*dx/length,segments=Math.ceil(length/1.5);
      const point=(f:number,out:number):XZ=>sitePoint(site,ax+dx*f+nx*out,az+dz*f+nz*out);
      let first=-1,bottom=Infinity;
      const close=(end:number)=>{
        if(first<0)return;
        walls.push({id:id+"-stem-"+walls.length,parcelId:id,start:point(first/segments,-.145),
          end:point(end/segments,-.145),bottom:bottom-.35,top:floor-.015,thickness:.28});
        first=-1;bottom=Infinity;
      };
      let last=ground.surface(...point(0,.14));
      for(let k=0;k<segments;k++){
        const f=(k+.5)/segments,u=ax+dx*f+.12*nx,v=az+dz*f+.12*nz;
        const next=ground.surface(...point((k+1)/segments,.14)),mid=ground.surface(...point(f,.14));
        const deepest=Math.min(last,mid,next);
        if(deepest<floor-.04&&!plates.some(other=>other!==plate&&inside([u,v],other))){
          if(first<0)first=k;
          bottom=Math.min(bottom,deepest);
        }else close(k);
        last=next;
      }
      close(segments);
    }
  }
  return walls;
}
