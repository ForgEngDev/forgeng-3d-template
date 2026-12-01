import type {XZ} from "./contracts.ts";
import type {Region} from "./region.ts";
import {capeCoreBlocks,capeCorePlots,capeCorePoint,capeCrownOutline,capeSideDistricts,capeSideBuildingPlots,capeWestBlocks,capeWestBuildingPlots} from "./capeCoreStreets.ts";
import {capeCrownIds,isCapeCrownParcel} from "./capeCrown.ts";
import {capeStationDistrictIds,capeStationDistrictOutline} from "./capeStationDistrict.ts";
import {inside} from "./math.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import {gardenHeightsSite} from "./capeGardenHeights.ts";

export interface PeninsulaBlock {district:string;use:string;polygon:XZ[]}
export const planUses:Record<string,{name:string;color:string}>={
  business:{name:"Poslovni centar",color:"#b87569"},
  employment:{name:"Industrija, skladišta i servisi",color:"#9483a3"},
  "station-mixed":{name:"Mešovita gradnja uz stanicu",color:"#c58eab"},
  "high-street":{name:"Lokalni centar",color:"#d19b61"},
  residential:{name:"Stambeni blokovi",color:"#e5bf81"},
  garden:{name:"Nisko stanovanje",color:"#e2d4a8"},
  park:{name:"Javno zelenilo",color:"#99bb8d"},
  lakeside:{name:"Jezerski park",color:"#82aa83"},
  civic:{name:"Javni sadržaji",color:"#83a6be"},
  station:{name:"Stanica i koridor",color:"#a89bb8"}
};

export function blockArea(p:XZ[]){
  return Math.abs(p.reduce((area,[x,z],i)=>{const next=p[(i+1)%p.length];return area+x*next[1]-z*next[0];},0))/2;
}

function buildIndex(region:Region){
  const pilot=region.civicBuildingsPrepared?capeCoreBlocks.map(({west,east,north,south,district}):PeninsulaBlock=>({
    district:"cape-core",use:district==="East"?"station-mixed":district==="South"?"residential":"business",
    polygon:[[west,north],[east,north],[east,south],[west,south]].map(([u,v])=>{
      const [x,,z]=capeCorePoint(u,v);
      return [x,z];
    }),
  })):[];
  if(region.sites.some(site=>capeCrownIds.has(site.civicParcel??"")))
    pilot.push({district:"cape-crown",use:"business",polygon:capeCrownOutline});
  if(region.sites.some(site=>capeStationDistrictIds.has(site.civicParcel??"")))
    pilot.push({district:"cape-civic-centre",use:"civic",polygon:capeStationDistrictOutline});
  const streetDistricts=[
    {id:"cape-west-quarter",blocks:capeWestBlocks,plot:capeWestBuildingPlots},
    ...capeSideDistricts.map(({id,blocks})=>({id,blocks,plot:capeSideBuildingPlots})),
  ];
  for(const {id,blocks,plot} of streetDistricts){
    const belongs=new Set<object>(blocks);
    if(!region.sites.some(site=>belongs.has(plot.get(site.civicParcel??"")?.block??{})))continue;
    for(const {west,east,north,south} of blocks)pilot.push({district:id,use:"high-street",
      polygon:([[west,north],[east,north],[east,south],[west,south]] as XZ[]).map(([u,v])=>{
        const [x,,z]=capeCorePoint(u,v,0);
        return [x,z];
      })});
  }
  pilot.push(...region.capeGardenHeights?.blocks??[]);
  const pilotDistricts=new Set(pilot.map(block=>block.district));
  const blocks=[...(region.peninsulaBlocks??[]),...pilot].map(block=>{
    const xs=block.polygon.map(p=>p[0]),zs=block.polygon.map(p=>p[1]);
    return {...block,west:Math.min(...xs),east:Math.max(...xs),north:Math.min(...zs),south:Math.max(...zs),
      area:blockArea(block.polygon),footprint:0,grossFloorArea:0,dwellings:0,buildings:[] as {site:TownSite;outlines:XZ[][];floors:number;family:string}[]};
  });
  const locate=locatePlanBlock(blocks,pilotDistricts);
  for(const site of region.sites){
    const id=site.civicParcel??"";
    const block=locate(site.origin[0],site.origin[2],
      capeCorePlots.has(id)||isCapeCrownParcel(id)||capeWestBuildingPlots.has(id)||capeSideBuildingPlots.has(id)||capeStationDistrictIds.has(id)||
        gardenHeightsSite(site));
    if(!block)continue;
    const model=region.models[site.model],w=model.width/2,d=model.depth/2;
    const localPlates=model.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]];
    const outlines=localPlates.map(plate=>plate.map(p=>sitePoint(site,...p)));
    block.footprint+=model.envelope?.footprint??model.width*model.depth;
    block.grossFloorArea+=model.envelope?.grossFloorArea??model.width*model.depth*model.floors;
    block.dwellings+=model.envelope?.dwellings??0;
    block.buildings.push({site,outlines,floors:model.floors,family:model.family});
  }
  return {blocks,locate,pilotDistricts};
}
export function locatePlanBlock<T extends {district:string;west:number;east:number;north:number;south:number;polygon:XZ[]}>(blocks:T[],pilotDistricts:ReadonlySet<string>){
  const cells=new Map<string,T[]>();
  for(const b of blocks){
    for(let z=Math.floor(b.north/128);z<=Math.floor(b.south/128);z++)
      for(let x=Math.floor(b.west/128);x<=Math.floor(b.east/128);x++){
        const key=x+","+z,bucket=cells.get(key);
        if(bucket)bucket.push(b);else cells.set(key,[b]);
      }
  }
  return (x:number,z:number,preferPilot=true)=>{
    const candidates=cells.get(Math.floor(x/128)+","+Math.floor(z/128));
    const covers=(b:T)=>x>=b.west&&x<=b.east&&z>=b.north&&z<=b.south&&inside([x,z],b.polygon);
    return (preferPilot?candidates?.find(b=>pilotDistricts.has(b.district)&&covers(b)):undefined)??candidates?.find(covers);
  };
}
/** Map, paving and viewpoints consume the same final lots after the entrance grade check. */
const completedPlans=new WeakMap<Region,ReturnType<typeof buildIndex>>();
export function invalidatePeninsulaPlan(region:Region){completedPlans.delete(region);}
export function indexPeninsulaPlan(region:Region){
  let plan=completedPlans.get(region);
  if(!plan){plan=buildIndex(region);completedPlans.set(region,plan);}
  return plan;
}
export type MappedBlock=ReturnType<typeof indexPeninsulaPlan>["blocks"][number];
