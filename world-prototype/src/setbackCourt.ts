import type {Earthwork,World,XZ} from "./contracts.ts";
import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import {polygonsOverlap,segment} from "./math.ts";
import {Terrain} from "./terrain.ts";
import {sitePoint} from "./townPlan.ts";

/** A recessed urban building on a bank needs room to grade both sides of
 * its approach. Keep a paved threshold court and blend planted shoulders
 * back to the slope within the street-facing part of this parcel. */
export function prepareSetbackCourts(world:World){
  const region=world.region;
  if(!region)return;
  const streets=new Map(region.roads.map(r=>[r.id,r]));
  const edits:Earthwork[]=[];
  let ground:Terrain|undefined;
  for(const [index,site] of region.sites.entries()){
    const path=site.frontage,road=streets.get(site.frontStreet??"");
    if(site.suburban||!path||path.plantedSetback||path.points.length!==2||!road||!isCityStreet(road.id)||road.points.length!==2)continue;
    const [door,curb]=path.points,dx=curb[0]-door[0],dz=curb[2]-door[2],run=Math.hypot(dx,dz);
    if(run<14)continue;
    const model=region.models[site.model],tx=dx/run,tz=dz/run;
    const frontWidth=Math.abs(model.exit[0])*model.depth+Math.abs(model.exit[1])*model.width;
    const half=Math.min(6,frontWidth*.27);
    if(half<2.2)continue;
    const pos=(s:number,v:number):XZ=>[door[0]+tx*s-tz*v,door[2]+tz*s+tx*v];
    ground??=new Terrain(world.settings,world.earthworks).enableCache();
    const slope=(curb[1]-door[1])/run;
    const heights=(s:number,v:number)=>Math.abs(ground!.surface(...pos(s,v))-(door[1]+s*slope-.075));
    if([.25,.5,.75].every(f=>[-half*.6,0,half*.6].every(v=>heights(f*run,v)<.28)))continue;
    const [a,b]=road.points,roadRun=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(!roadRun||Math.abs(tx*(b[0]-a[0])+tz*(b[2]-a[2]))>.35*roadRun)continue;
    const finish=run-2.4,shoulder=Math.min(half,3.4);
    const outline=[pos(.1,half),pos(finish,shoulder),pos(finish,-shoulder),pos(.1,-half)];
    const [x,z]=pos(finish/2,0),blend=Math.min(6,half);
    const conflict=region.sites.some(other=>{
      if(other===site||Math.hypot(other.origin[0]-x,other.origin[2]-z)>run/2+70)return false;
      const m=region.models[other.model],w=m.width/2,d=m.depth/2;
      return polygonsOverlap(outline,[[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>sitePoint(other,u,v)),1);
    });
    if(conflict||outline.some(p=>segment(...p,a,b).distance<road.width/2+cityWalkWidth(road)-.05))continue;
    path.plantedSetback=true;
    edits.push({kind:"pad",id:"urban-entry-court-"+index,points:[[x,door[1]+slope*finish/2-.075,z]],
      halfWidth:finish/2,halfDepth:half,yaw:-Math.atan2(tz,tx),gradient:[tx*slope,tz*slope],
      footprint:outline,blend,surfaceStep:2,operation:"cut-fill"});
  }
  world.earthworks.push(...edits);
}
