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
import {capeWaterfrontHome,capeWaterfrontHomeModels} from "./capeWaterfrontHomes.ts";
import {gardenHeightsModels} from "./capeGardenHeights.ts";

export {isPublishedIsland};

export async function readIslandPreset(url:string,settings:Settings,buildingsReady:Promise<unknown>,
  onPlan:(world:World,sectorManifest?:string)=>void):Promise<World>{
  const started=performance.now();
  const modelsRequest=fetch(new URL("island-models.bin",url),{signal:AbortSignal.timeout(60000),priority:"low"}).catch(()=>undefined);
  const response=await fetch(url,{signal:AbortSignal.timeout(90000)});
  if(!response.ok || !response.body)throw Error("Island preset: HTTP "+response.status);
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const {format,world,modelCount,signedZeros,sectorManifest}=new Unpackr().unpack(new Uint8Array(bytes)) as {
    format:number;world:World;modelCount:number;signedZeros:[Record<string,number>,string][];sectorManifest?:string;
  };
  if(format!==1 || world.version!==VERSION || !world.region || !isPublishedIsland(world.settings) || !isPublishedIsland(settings))
    throw Error("Island preset does not match this world");
  for(const [owner,key] of signedZeros)owner[key]=-0;
  const manifest=sectorManifest && /^island-sectors-[a-f0-9]+\.json$/.test(sectorManifest)?sectorManifest:undefined;
  onPlan(world,manifest);
  let models:NonNullable<World["region"]>["models"]|undefined;
  try{
    const res=await modelsRequest;
    if(res?.ok && res.body){
      const raw=await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      const payload=new Unpackr().unpack(new Uint8Array(raw)) as {format:number;modelCount:number;models:NonNullable<World["region"]>["models"]};
      if(payload.format===ISLAND_MODELS_FORMAT && payload.modelCount===modelCount && payload.models?.length===modelCount)models=payload.models;
    }
  }catch{
    // Fall back to deterministic CPU generation if pre-baked models are unavailable.
  }
  if(!models){
    await buildingsReady;
    models=townModels(seedOf(settings.seed,"city")>>>0);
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
    if(world.region.capeGardenHeights)models.push(...gardenHeightsModels());
  }
  if(models.length!==modelCount)throw Error("Island preset model catalog mismatch");
  world.region.models=models;
  world.timings={total:performance.now()-started};
  return world;
}
