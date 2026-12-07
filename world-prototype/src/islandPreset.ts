import {Unpackr} from "msgpackr/unpack";
import {isPublishedIsland, ISLAND_MODELS_FORMAT, VERSION, type Settings, type World} from "./contracts.ts";
import {townModels} from "./townArchitecture.ts";
import {coastalVillas} from "./coastalVillas.ts";
import {seedOf} from "./math.ts";
import {civicBuildingModels} from "./civicBuildings.ts";
import {capeCrownIds,capeCrownModels} from "./capeCrown.ts";
import {capeSideBuildingPlots,capeWestBuildingPlots} from "./capeCoreStreets.ts";
import {capeWestModels} from "./capeWestQuarter.ts";
import {capeStationDistrictIds,capeStationDistrictModels} from "./capeStationDistrict.ts";
import {capeSportsGarageIds,capeSportsModels} from "./capeSportsDistrict.ts";
import {capeCourtBuildingModels,capeWaterfrontHome,capeWaterfrontHomeModels} from "./capeWaterfrontHomes.ts";
import {capeGardenCourtSite} from "./capeGardenCourts.ts";
import {gardenHeightsModels} from "./capeGardenHeights.ts";
import type {NeighborhoodFinishes} from "./buildingFinishes.ts";
import {unpackGzipBody} from "./packetProgress.ts";
import type {StartupReporter} from "./startupProgress.ts";
import {startupTransfers} from "./startupTransfers.ts";

export {isPublishedIsland};

export async function readIslandPreset(url:string,settings:Settings,loadBuildings:()=>Promise<unknown>,
  onPlan:(world:World,sectorManifest?:string)=>void,report?:StartupReporter){
  const started=performance.now();
  const plan=await fetch(url,{signal:AbortSignal.timeout(90000)});
  if(!plan.ok || !plan.body)throw Error("Island preset: HTTP "+plan.status);
  const modelDownload=new AbortController();
  const modelsUrl=new URL("island-models.bin",url);
  const modelsRequest=fetch(modelsUrl,{
    signal:AbortSignal.any([modelDownload.signal,AbortSignal.timeout(60000)]),priority:"high",
  }).catch(()=>undefined);
  const unpackr=new Unpackr();
  const readPlan=async()=>{
    const bytes=await unpackGzipBody(plan,report&&((bytes,total)=>report({task:"plan",bytes,loaded:bytes,total})));
    const payload=unpackr.unpack(new Uint8Array(bytes)) as {
      format:number;world:World;modelCount:number;signedZeros:[Record<string,number>,string][];sectorManifest?:string;
    };
    if(payload.format!==1 || payload.world.version!==VERSION || !payload.world.region ||
      !isPublishedIsland(payload.world.settings) || !isPublishedIsland(settings))throw Error("Island preset does not match this world");
    return {...payload,world:payload.world as World & {region:NonNullable<World["region"]>}};
  };
  const {world,modelCount,signedZeros,sectorManifest}=await readPlan().catch(error=>{
    modelDownload.abort();throw error;
  });
  for(const [owner,key] of signedZeros)owner[key]=-0;
  const manifest=sectorManifest && /^island-sectors-[a-f0-9]+\.json$/.test(sectorManifest)?sectorManifest:undefined;
  onPlan(world,manifest);
  report?.({task:"plan",done:true,detail:"Pripremljeni plan",transfers:startupTransfers([url],started)});
  type Models=NonNullable<World["region"]>["models"];
  let models:Models|undefined,finishes:NeighborhoodFinishes|undefined;
  try{
    const res=await modelsRequest;
    if(res?.ok && res.body){
      const raw=await unpackGzipBody(res,report&&((bytes,total)=>report({
        task:"models",bytes,loaded:total?90*bytes/total:undefined,total:100,detail:"Arhiva modela",
      })));
      const payload=unpackr.unpack(new Uint8Array(raw)) as {
        format:number;modelCount:number;models:Models;
        finishes?:NeighborhoodFinishes;finishSignedZeros?:[Record<string,number>,string][];
      };
      if(payload.format===ISLAND_MODELS_FORMAT && payload.modelCount===modelCount && payload.models?.length===modelCount){
        models=payload.models;
        for(const [owner,key] of payload.finishSignedZeros??[])owner[key]=-0;
        finishes=payload.finishes;
      }
    }
  }catch{
    // Fall back to deterministic CPU generation if pre-baked models are unavailable.
  }
  report?.({task:"models",transfers:startupTransfers([modelsUrl.href],started)});
  if(!models){
    report?.({task:"models",detail:"Generisanje modela na uređaju",loaded:0,total:0});
    await loadBuildings();
    const citySeed=seedOf(settings.seed,"city")>>>0;
    models=townModels(citySeed);
    if(world.region.vipCoast)models.push(...coastalVillas());
    if(world.region.civicBuildingsPrepared)models.push(...civicBuildingModels());
    if(world.region.sites.some(site=>capeCrownIds.has(site.civicParcel??"")&&site.model>=models!.length))
      models.push(...capeCrownModels());
    if(world.region.sites.some(({civicParcel="",model})=>model>=models!.length&&
      (capeWestBuildingPlots.has(civicParcel)||capeSideBuildingPlots.has(civicParcel))))
      models.push(...capeWestModels());
    if(world.region.sites.some(({civicParcel="",model})=>model>=models!.length&&capeStationDistrictIds.has(civicParcel)))
      models.push(...capeStationDistrictModels());
    if(world.region.sites.some(({civicParcel="",model})=>model>=models!.length&&capeSportsGarageIds.has(civicParcel)))
      models.push(...capeSportsModels());
    if(world.region.sites.some(capeWaterfrontHome))models.push(...capeWaterfrontHomeModels());
    if(world.region.sites.some(capeGardenCourtSite))models.push(...capeCourtBuildingModels(models,citySeed));
    if(world.region.capeGardenHeights)models.push(...gardenHeightsModels());
  }
  if(models.length!==modelCount)throw Error("Island preset model catalog mismatch");
  world.region.models=models;
  world.timings={total:performance.now()-started};
  return {world,finishes};
}
