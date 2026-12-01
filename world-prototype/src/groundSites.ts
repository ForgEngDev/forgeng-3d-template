import {finishWork} from "./workSlices.ts";
import type {World,XZ} from "./contracts.ts";
import type {BlockGround} from "./blockGround.ts";
import type {Outcrop} from "./outcrops.ts";
import {airportClearance} from "./islandAir.ts";
import {isCityStreet,cityWalkWidth,streetWallAprons} from "./cityPavement.ts";
import {fenceDistance} from "./fences.ts";
import {inside} from "./math.ts";
import {motorwayPlanting} from "./motorwayPlanting.ts";
import {railPlantingCorridors} from "./planting.ts";
import {parkPath} from "./park.ts";
import {sitePoint} from "./townPlan.ts";
import {corridorIndex} from "./woodland.ts";
import {coverColumn,coverRow,COVER_SIZE} from "./materialAtlas.ts";
import {civicPlantingFootprints} from "./civicInfrastructure.ts";
import {civicFacilities} from "./civicFacilities.ts";
import {entranceBeds} from "./frontageSeam.ts";
import {capeSportsGround} from "./capeSportsGround.ts";
import {capeWaterfrontAvenue,waterfrontSeaWalk} from "./capeWaterfrontSurface.ts";

class Footprints {
  private cells=new Map<string,XZ[][]>();
  add(p:XZ[]){
    if(p.length<3)return;
    const xs=p.map(v=>v[0]),zs=p.map(v=>v[1]);
    for(let j=Math.floor(Math.min(...zs)/24);j<=Math.floor(Math.max(...zs)/24);j++)
      for(let i=Math.floor(Math.min(...xs)/24);i<=Math.floor(Math.max(...xs)/24);i++){
        const key=i+","+j,list=this.cells.get(key);
        if(list)list.push(p);else this.cells.set(key,[p]);
      }
  }
  touches(x:number,z:number,r:number,interior=false){
    for(let j=Math.floor((z-r)/24);j<=Math.floor((z+r)/24);j++)
      for(let i=Math.floor((x-r)/24);i<=Math.floor((x+r)/24);i++){
        const cell=this.cells.get(i+","+j);
        if(!cell)continue;
        for(const p of cell){
          const within=inside([x,z],p);
          if(interior && !within)continue;
          if(!interior && within)return true;
          const edge=p.some((a,k)=>fenceDistance(x,z,a,p[(k+1)%p.length])<=r);
          if(interior?!edge:edge)return true;
        }
      }
    return false;
  }
}

export function soilWeights(cover:Uint8Array){
  const size=Math.sqrt(cover.length/4),scale=size/COVER_SIZE;
  return (x:number,z:number)=>{
    const u=Math.max(0,Math.min(size-1,coverColumn(x)*scale-.5)),v=Math.max(0,Math.min(size-1,coverRow(z)*scale-.5));
    const i=Math.floor(u),j=Math.floor(v),s=u-i,t=v-j;
    const a=(i+size*j)*4,b=(Math.min(i+1,size-1)+size*j)*4;
    const dz=j+1<size?size*4:0;
    const sample=(k:number)=>((cover[a+k]*(1-s)+cover[b+k]*s)*(1-t)+(cover[a+dz+k]*(1-s)+cover[b+dz+k]*s)*t)/255;
    return {sand:sample(0),rock:sample(1),humus:sample(2),cover:sample(3)};
  };
}

/** The entire plant footprint must fit between hard surfaces. Planted islands
 * can occupy the space reserved around a road, but never its asphalt. */
export function groundSites(world:World,rocks:Outcrop[]=world.region?.rocks??[],blocks?:BlockGround){
  return finishWork(groundSiteIndex(world,rocks,blocks));
}

export function* groundSiteIndex(world:World,rocks:Outcrop[],blocks?:BlockGround){
  let entries=0;
  const region=world.region,roads=[...world.roads,...region?.roads??[]],hard=new Footprints(),beds=new Footprints();
  for(const polygon of civicPlantingFootprints(world))hard.add(polygon);
  for(const {outline} of entranceBeds(region?.sites??[])){
    if((++entries & 127)===0)yield;
    hard.add(outline);
  }
  const civic=civicFacilities(world);
  for(const slab of civic?.slabs??[])hard.add(slab.outline);
  for(const shaft of civic?.shaftCuts??[])hard.add(shaft);
  for(const polygon of region?.gardens??[])beds.add(polygon);
  for(const polygon of region?.capeCoreBeds??[])beds.add(polygon);
  for(const courtyard of region?.blockCourts??[])for(const bed of courtyard.beds)beds.add(bed);
  for(const polygon of region?.plazas??[])hard.add(polygon);
  for(const polygon of region?.capeVillaGardens?.paving??[])hard.add(polygon);
  for(const polygon of region?.capeVillaGardens?.pools??[])hard.add(polygon);
  for(const polygon of region?.capeSportsDistrict?.hardscape??[])hard.add(polygon);
  for(const polygon of capeSportsGround(region?.capeSportsDistrict)?.cuts??[])hard.add(polygon);
  for(const patch of blocks?.surfaces??[]){if((++entries & 127)===0)yield;hard.add(patch.polygon);}
  const addresses=new Map(region?.roads?.map(road=>[road.id,road]));
  for(const site of region?.sites??[]){
    if((++entries & 127)===0)yield;
    const model=region!.models[site.model],{width,depth,envelope}=model,a=width/2+.15,b=depth/2+.15;
    const road=site.frontStreet&&addresses.get(site.frontStreet);
    if(road)for(const {polygon} of streetWallAprons(site,model,road))hard.add(polygon);
    if(site.civicParcel && envelope){
      for(const plate of envelope.plates)hard.add(plate.map(p=>sitePoint(site,...p)));
      continue;
    }
    hard.add([[-a,-b],[a,-b],[a,b],[-a,b]].map(([u,v])=>sitePoint(site,u,v)));
  }
  for(const b of world.buildings??[]){
    const {min,max}=b.bounds;
    hard.add([[min[0],min[2]],[max[0],min[2]],[max[0],max[2]],[min[0],max[2]]]);
  }
  for(const rock of rocks){
    if((++entries & 127)===0)yield;
    const c=Math.cos(rock.yaw),s=Math.sin(rock.yaw);
    hard.add(Array.from({length:12},(_,k)=>{
      const a=k*Math.PI/6,u=1.04*rock.length*Math.cos(a),v=1.04*rock.width*Math.sin(a);
      return [rock.origin[0]+c*u+s*v,rock.origin[2]-s*u+c*v];
    }));
  }
  const clearMotorway=motorwayPlanting(roads);
  const streets=roads.filter(r=>!r.motorway);
  const streetEdge=yield* corridorIndex(streets,5);
  const pavements=yield* corridorIndex(streets.map(r=>{
    const shoulder=capeWaterfrontAvenue(r)?waterfrontSeaWalk:r.id&&isCityStreet(r.id)?cityWalkWidth(r):1.75;
    return {points:r.points,width:r.width+2*shoulder};
  }),5);
  const paths=yield* corridorIndex([
    ...(region?.capeCentralPark?.walks??[]),
    ...(region?.trails??[]).map(points=>({points,width:2.4})),
    ...(region?.walks??[]).map(points=>({points,width:2.2})),
    ...world.parcels.flatMap(p=>[p.street?.vehicle,p.street?.pedestrian].filter(a=>!!a)),
    ...world.parcels.filter(p=>p.use==="green").map(p=>({points:parkPath(p),width:1.7})),
    ...(world.buildings??[]).flatMap(b=>b.pedestrianRoute?[{points:b.pedestrianRoute,width:1.6}]:[]),
    ...railPlantingCorridors(world)
  ],5);
  return {
    bed:(x:number,z:number,r:number)=>beds.touches(x,z,r,true),
    clear(x:number,z:number,y:number,r:number,h:number,inBed=false){
      if(hard.touches(x,z,r) || paths(x,z)<r || !clearMotorway(x,z,y,h,r))return false;
      if(region?.airports && airportClearance(region.airports.airports,x,z,r))return false;
      const level={y,tolerance:3+h};
      if((inBed?streetEdge:pavements)(x,z,level)<r)return false;
      return true;
    }
  };
}
