import {worldProtection} from "./motorwayProtection.ts";
import {generateWorkerGround} from "./workerGround.ts";
import {woodlandTreeKind} from "./planting.ts";
import {readSectorGround} from "./readSectorGround.ts";
import type {groundTransferSnapshot} from "./groundTransfers.ts";
import {readIslandSoil} from "./islandSoil.ts";
import { Terrain } from "./terrain.ts";
import { groundCover, geologyMap } from "./groundCover.ts";
import { neighborhoodFinishes } from "./buildingFinishes.ts";
import { generateRegionalWorld } from "./world.ts";
import {waterSurface} from "./geometry.ts";
import {riverStones} from "./riverStones.ts";
import {beachView} from "./shoreline.ts";
import { fenceParts } from "./fences.ts";
import {isPublishedIsland} from "./contracts.ts";
import {readIslandPreset} from "./islandPreset.ts";
import {applyCivicInfrastructure} from "./civicInfrastructure.ts";
import {applyCivicFacilities} from "./civicFacilities.ts";
import {applyCivicBuildings} from "./civicBuildings.ts";
import {applyUrbanFrontages} from "./urbanFrontageFinish.ts";
import {applyCapeCorePreview} from "./capeCorePreview.ts";
import {applyCapeCentralPark} from "./capeCentralPark.ts";
import {applyCapeSportsDistrict} from "./capeSportsDistrict.ts";
import {applyCapeStationAccess} from "./capeStationAccess.ts";
import {applyCapeSportsExpansion} from "./capeSportsExpansion.ts";
import {addCapeSportsLandwardAccess,addCapeSportsSeawardAccess} from "./capeSportsInterchange.ts";
import {applyCapeParkMotorwayLink} from "./capeParkMotorwayLink.ts";
import {applyCapeWaterfront} from "./capeWaterfront.ts";
import {applyCapeWaterfrontHomes} from "./capeWaterfrontHomes.ts";
import {applyCapeGardenHeights} from "./capeGardenHeights.ts";
import {applyCapeGardenPublicRealm} from "./capeGardenPublicRealm.ts";
import {applyCapeTraffic} from "./capeTraffic.ts";
import {loadBuildingsApi} from "./buildingsApiAdapter.ts";
function requestPageTransfers(revision: number): Promise<ReturnType<typeof groundTransferSnapshot>> {
  return new Promise(resolve => {
    const {port1, port2} = new MessageChannel();
    const finish = (samples: ReturnType<typeof groundTransferSnapshot>) => {
      clearTimeout(timer);
      port1.close();
      resolve(samples);
    };
    const timer = setTimeout(() => finish([]), 2000);
    port1.onmessage = event => finish(event.data);
    self.postMessage({revision, requestTransfers: true}, {transfer: [port2]});
  });
}
self.onmessage = async (e: MessageEvent) => {
  try {
    const progress=(message:string)=>self.postMessage({revision:e.data.revision,progress:message});
    const buildingsReady=loadBuildingsApi().catch(() => undefined);
    const presetRequest=new AbortController();
    const presetUrl=e.data.presetUrl;
    let soil:Promise<Awaited<ReturnType<typeof readIslandSoil>>|undefined>|undefined;
    let sectorGround:Promise<{data:Awaited<ReturnType<typeof readSectorGround>>;ms:number}|undefined>|undefined;
    let world;
    if(presetUrl && isPublishedIsland(e.data.settings) && typeof DecompressionStream!=="undefined"){
      progress("Učitavanje plana ostrva…");
      try{
        world=await readIslandPreset(presetUrl,e.data.settings,buildingsReady,(plan,manifest)=>{
          if(plan.region?.capeWaterfront)soil=readIslandSoil(presetUrl,presetRequest.signal).catch(()=>undefined);
          // Older sectors contain the old stop bars and lane markings.
          if(!manifest||plan.region?.capeCorePreview&&!plan.region.streetFixtures?.capeApproaches)return;
          const started=performance.now();
          sectorGround=readSectorGround(new URL(manifest,presetUrl),
            e.data.pageTransfers?()=>requestPageTransfers(e.data.revision):undefined,presetRequest.signal)
            .then(data=>({data,ms:performance.now()-started})).catch(error=>{
              if(!presetRequest.signal.aborted)console.warn("Baked island geometry unavailable",error);
              return undefined;
            });
        });
      }catch{
        // A missing or interrupted release asset can always be regenerated.
        presetRequest.abort();
        soil=sectorGround=undefined;
      }
    }
    await buildingsReady;
    const fromPreset=Boolean(world);
    if(!world){
      progress("Planiranje naselja i saobraćaja oko zaliva…");
      world=generateRegionalWorld(e.data.settings);
    }
    if(!fromPreset){
      if(!world.region?.capeCorePreview){
        applyCivicInfrastructure(world);
        applyCivicFacilities(world);
        applyCivicBuildings(world);
        applyUrbanFrontages(world);
        applyCapeCorePreview(world);
      }
      applyCapeCentralPark(world);
      applyCapeSportsDistrict(world);
      applyCapeStationAccess(world);
      applyCapeSportsExpansion(world);
      addCapeSportsSeawardAccess(world);
      addCapeSportsLandwardAccess(world);
      applyCapeParkMotorwayLink(world);
      applyCapeWaterfront(world);
      applyCapeWaterfrontHomes(world);
      applyCapeGardenHeights(world);
      applyCapeGardenPublicRealm(world);
    }
    applyCapeTraffic(world);
    // Full facade buffers are not read by terrain, paving or vegetation generation.
    // Deserialize the architectural catalog in independent browser tasks while the worker is still active.
    for(const [index,model] of (world.region?.models??[]).entries()){
      const buffers=new Set<ArrayBuffer>();
      for(const skin of model.skins)for(const mesh of [skin.geometry,skin.middle,skin.distant])
        if(mesh)for(const array of Object.values(mesh))buffers.add(array.buffer as ArrayBuffer);
      self.postMessage({revision:e.data.revision,index,model},{transfer:[...buffers]});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    self.postMessage({revision:e.data.revision,plan:{...world,region:world.region?{...world.region,models:[]}:undefined}});
    const t = performance.now();
    progress(sectorGround?"Učitavanje pripremljenih zona ostrva…":"Oblikovanje terena, obale i ulica…");
    const terrain = new Terrain(world.settings,world.earthworks).enableCache();
    const protection=worldProtection(world,terrain);
    self.postMessage({revision:e.data.revision,protection});
    const loadedGround=await sectorGround;
    const bakedGround=loadedGround?.data;
    const groundSource=bakedGround?"sectors":loadedGround?"procedural-network":sectorGround?"procedural-fallback":"procedural";
    if(sectorGround && !bakedGround)progress("Oblikovanje terena, obale i ulica…");
    const generationStarted=performance.now();
    const {renderTiles,packed,walkGrid,plants}=bakedGround??generateWorkerGround(world,terrain,protection);
    for(const plant of plants){
      plant.kind=woodlandTreeKind(plant.kind,plant.origin[0],plant.origin[2],plant.scale);
    }
    if(loadedGround?.data)world.timings.sectorGround=loadedGround.ms;
    else world.timings.proceduralGround=performance.now()-generationStarted;
    const fences=fenceParts(world,terrain),finishes=neighborhoodFinishes(world);
    progress("Raspoređivanje vegetacije i priprema podloge ostrva…");
    const {cover,geology}=await soil ?? {
      cover:groundCover(world,renderTiles.map(data=>({data})),plants,terrain),geology:geologyMap(terrain),
    };
    const transfer: ArrayBuffer[] = [...new Set([cover.buffer,geology.buffer])];
    for(const {geometry} of finishes.shells)for(const buffer of Object.values(geometry)) transfer.push(buffer.buffer as ArrayBuffer);
    for(const {positions,normals,uvs,indices} of renderTiles)
      transfer.push(positions.buffer as ArrayBuffer,normals.buffer as ArrayBuffer,
        uvs.buffer as ArrayBuffer,indices.buffer as ArrayBuffer);
    for(const patches of Object.values(packed))for(const patch of patches)
      transfer.push(patch.positions.buffer as ArrayBuffer,patch.normals.buffer as ArrayBuffer,
        patch.uvs.buffer as ArrayBuffer,patch.indices.buffer as ArrayBuffer);
    const transit=world.region?.transit;
    const water=waterSurface(renderTiles,world.settings.water,terrain.landscape.channels,riverStones(terrain),beachView(terrain)?.ahead,transit?.reaches,transit?.drainage,
      {basins:terrain.lakeBasins,ground:(x,z)=>terrain.surface(x,z)});
    const waterMesh={positions:Float32Array.from(water.positions),normals:Float32Array.from(water.normals),
      colors:Float32Array.from(water.colors),uvs:Float32Array.from(water.uvs),
      indices:Uint32Array.from(water.indices),coarseIndices:Uint32Array.from(water.coarseIndices),
      flowReference:water.flowReference,mouthWidth:water.mouthWidth,sectors:water.sectors};
    transfer.push(waterMesh.positions.buffer,waterMesh.normals.buffer,waterMesh.colors.buffer,waterMesh.uvs.buffer,
      waterMesh.indices.buffer,waterMesh.coarseIndices.buffer);
    if(walkGrid.surveyed){
      transfer.push(walkGrid.surveyed.patches.buffer as ArrayBuffer);
    }
    transfer.push(walkGrid.patches.buffer as ArrayBuffer);
    if(world.region)world.region.models=[];
    world.timings.mesh=performance.now()-t;
    world.timings.total+=world.timings.mesh;
    const survey=terrain.landscape.survey;
    const {field,strength,exposure,talus,drainage}=survey.basin;
    for(const data of [field,strength,exposure,talus,drainage.moisture,drainage.bars,drainage.water,...Object.values(survey.north??{})])
      transfer.push(data.buffer as ArrayBuffer);
    self.postMessage({
      revision: e.data.revision,
      survey,timings:world.timings,groundSource,
      tiles: renderTiles,
      surfaces:packed,
      walkGrid,
      fences,
      finishes,
      plants, cover, geology,waterMesh,
    }, {transfer:[...new Set(transfer)]});
  } catch (error) {
    self.postMessage({
      revision: e.data.revision,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

