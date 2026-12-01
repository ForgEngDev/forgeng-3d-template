import type {V3,XZ} from "./contracts.ts";
import {inside} from "./math.ts";
import {peninsulaQuarters} from "./peninsulaDistrictSurvey.ts";
import type {PeninsulaBlock} from "./peninsulaPlan.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

const wards=new Set(["bay-meadows",...peninsulaQuarters.map(q=>q.id)]);

/** Survey the actual terrain triangles under the landing and the entire walk
 * to its curb. A road cut can override the design elevations between them. */
export function walkableFrontage(path:V3[],ground:Pick<Terrain,"surface"|"waterLevel">){
  for(let k=1;k<path.length;k++){
    const a=path[k-1],b=path[k],dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    if(!run)continue;
    const steps=Math.ceil(run/.5),maxRise=run/steps/12;
    let previous=ground.surface(a[0],a[2]);
    for(let i=1;i<=steps;i++){
      const x=a[0]+dx*i/steps,z=a[2]+dz*i/steps,h=ground.surface(x,z);
      if(Math.abs(h-previous)>maxRise+1e-6||h<=ground.waterLevel(x,z)+.25)return false;
      previous=h;
    }
  }
  return true;
}

export function finishPeninsulaEntrances(r:Region,ground:Terrain,infill?:{sites:Set<TownSite>;blocks:Set<PeninsulaBlock>}){
  const cities=r.settlements??[],blocks=(r.peninsulaBlocks??[]).filter(b=>wards.has(b.district)||infill?.blocks.has(b));
  if(!blocks.length)return;
  const streets=new Set(r.roads.filter(road=>[...wards].some(id=>road.id.startsWith(id+"-"))).map(road=>road.id));
  let start=r.sites.length-cities.reduce((sum,city)=>sum+city.count,0);
  for(const city of cities){
    for(let i=start+city.count-1;i>=start;i--){
      const s=r.sites[i];
      if(!infill?.sites.has(s)&&(!s.frontStreet||!streets.has(s.frontStreet)))continue;
      const walk=r.walks[i],model=r.models[s.model];
      if(walkableFrontage(walk,ground)){
        for(const p of walk)p[1]=ground.surface(p[0],p[2]);
        s.origin[1]=walk[0][1]+.07-model.entryHeight;
      }else{
        const x=Math.min(5,model.width/2),z=Math.min(5,model.depth/2);
        r.gardens.push([[-x,-z],[x,-z],[x,z],[-x,z]].map(p=>sitePoint(s,p[0],p[1])));
        r.trees.push([s.origin[0],s.origin[2]]);
        r.sites.splice(i,1);r.walks.splice(i,1);city.count--;
      }
    }
    start+=city.count;
  }
  const centres=r.sites.map(s=>[s.origin[0],s.origin[2]] as XZ);
  for(const b of blocks){
    const xs=b.polygon.map(p=>p[0]),zs=b.polygon.map(p=>p[1]);
    const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
    if(!centres.some(([x,z])=>x>=west&&x<=east&&z>=north&&z<=south&&inside([x,z],b.polygon)))b.use="park";
  }
}
