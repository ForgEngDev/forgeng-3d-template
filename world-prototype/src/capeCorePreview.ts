import {capeCoreIds,capeCoreStreets,capeSideBuildingPlots,capeWestBuildingPlots,insideCapeCore} from "./capeCoreStreets.ts";
import {isCapeCrownParcel} from "./capeCrown.ts";
import {capeStationDistrictIds} from "./capeStationDistrict.ts";
import {invalidateBlockGround} from "./blockGround.ts";
import type {World,XZ} from "./contracts.ts";
import {inside} from "./math.ts";
import {invalidatePeninsulaPlan} from "./peninsulaPlan.ts";

const pilotRoads=new Set(capeCoreStreets.map(road=>road.id));
const cape=(id:string|undefined)=>id==="cape"||id?.startsWith("cape-");
const pilot=(id:string|undefined)=>!!id&&(capeCoreIds.has(id[0])||isCapeCrownParcel(id)||capeWestBuildingPlots.has(id)||
  capeSideBuildingPlots.has(id)||capeStationDistrictIds.has(id));
const centre=(polygon:XZ[]):XZ=>polygon.reduce<XZ>(([u,v],[x,z])=>[u+x/polygon.length,v+z/polygon.length],[0,0]);

/** Filter the published comparison scene after planning. The underlying city
 * plan is retained so the other neighborhoods can return after this review. */
export function applyCapeCorePreview(world:World){
  const region=world.region;
  if(!region?.civicBuildingsPrepared||region.capeCorePreview)return;
  const capeBlocks=(region.peninsulaBlocks??[]).filter(b=>cape(b.district));
  const blocks=capeBlocks.map(({polygon})=>{
    const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
    return {polygon,minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  });
  const inCape=([x,z]:XZ)=>blocks.some(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ&&inside([x,z],b.polygon));
  const retainedPilotTree=(p:XZ)=>capeCoreStreets.some(({points:[a,b],width})=>{
    const dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    const u=((p[0]-a[0])*dx+(p[1]-a[2])*dz)/run;
    const v=((p[0]-a[0])*dz-(p[1]-a[2])*dx)/run;
    return u>0&&u<run&&Math.abs(Math.abs(v)-(width/2+1.10))<.01;
  });

  const removedStreets=new Set(region.roads.filter(r=>cape(r.id)&&!pilotRoads.has(r.id)&&
    !r.motorway&&!r.motorwayRamp).map(r=>r.id));
  region.roads=region.roads.filter(r=>!removedStreets.has(r.id));
  const removedSites=new Set(region.sites.flatMap((site,index)=>{
    if(pilot(site.civicParcel))return [];
    return site.civicParcel||insideCapeCore([site.origin[0],site.origin[2]])||cape(site.frontStreet)||!site.frontStreet&&inCape([site.origin[0],site.origin[2]])?[index]:[];
  }));
  region.sites=region.sites.filter((_,i)=>!removedSites.has(i));
  region.walks=region.walks.filter((_,i)=>!removedSites.has(i));
  region.civicBlocks=region.civicBlocks?.filter(block=>!block.roads.some(id=>removedStreets.has(id)));
  region.blockAlleys=region.blockAlleys?.filter(alley=>!cape(alley.district));
  region.blockCourts=region.blockCourts?.filter(court=>!court.beds.some(b=>inCape(centre(b))));
  region.plazas=region.plazas.filter(p=>!inCape(centre(p)));
  region.gardens=region.gardens.filter(p=>!inCape(centre(p)));
  region.markings=region.markings.filter(p=>!inCape(centre(p)));
  region.trees=region.trees.filter(p=>!inCape(p)||retainedPilotTree(p)||
    region.capeCoreBeds?.some(bed=>inside(p,bed)));
  if(region.transit){
    // The Cape corridor owns the canal water and its terrain cuts, including the outfalls.
    delete region.transit;
    const station=region.islandRail?.stations.find(s=>s.id==="cape");
    if(station)station.metro=false;
  }
  region.furniture=region.furniture.filter(p=>!(/^(civic-return-|civic-square-seat|cape-park-|cape-loggia-|cape-pergola-|metro-|storm-)/.test(p.id)));
  if(region.streetFixtures){
    region.streetFixtures.stops=region.streetFixtures.stops.filter(p=>!removedStreets.has(p.roadId));
    region.streetFixtures.signals=region.streetFixtures.signals.filter(p=>!removedStreets.has(p.roadId));
  }

  const removedEdits=new Set<string>();
  world.earthworks=world.earthworks.filter(edit=>{
    const {id,points}=edit;
    const obsolete=removedStreets.has(id)||/^cape-core-cape-/.test(id)||
      /^cape-(?:inland-)?(?:pad|entry|access|estuary-front)-/.test(id)||
      id.startsWith("cape-civic-grade-")&&!/^cape-civic-grade-(?:compact|core-through)-/.test(id)||
      /^urban-(?:frontage|block-grade)-/.test(id)&&points.some(([x,,z])=>inCape([x,z]));
    if(obsolete)removedEdits.add(id);
    return !obsolete;
  });
  world.retainingWalls=world.retainingWalls?.filter(wall=>!removedEdits.has(wall.parcelId)&&
    !(/^urban-frontage-/.test(wall.id)&&inCape(wall.start)));
  region.capeCorePreview=true;
  invalidatePeninsulaPlan(region);
  invalidateBlockGround(region);
}
