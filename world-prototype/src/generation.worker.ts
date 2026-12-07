import {worldProtection} from "./motorwayProtection.ts";
import {generateWorkerGround} from "./workerGround.ts";
import {woodlandTreeKind} from "./planting.ts";
import {readSectorGround} from "./readSectorGround.ts";
import {readIslandSoil} from "./islandSoil.ts";
import { Terrain } from "./terrain.ts";
import { groundCover, geologyMap } from "./groundCover.ts";
import { neighborhoodFinishes, type NeighborhoodFinishes } from "./buildingFinishes.ts";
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
import {applyUrbanFrontages,finalizeSiteGrading} from "./urbanFrontageFinish.ts";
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
import type {StartupReporter} from "./startupProgress.ts";
import {startupTransfers} from "./startupTransfers.ts";
self.onmessage = async (e: MessageEvent) => {
  try {
    const progress=(message:string)=>self.postMessage({revision:e.data.revision,progress:message});
    const report:StartupReporter=update=>self.postMessage({revision:e.data.revision,startup:update});
    report({task:"plan",detail:"Priprema plana ostrva"});
    const loadBuildings=()=>loadBuildingsApi().catch(() => undefined);
    const presetRequest=new AbortController();
    const presetUrl=e.data.presetUrl;
    let soil:Promise<Awaited<ReturnType<typeof readIslandSoil>>|undefined>|undefined;
    let sectorGround:Promise<{data:Awaited<ReturnType<typeof readSectorGround>>;ms:number}|{error:unknown}>|undefined;
    let world,bakedFinishes:NeighborhoodFinishes|undefined;
    if(presetUrl && isPublishedIsland(e.data.settings) && typeof DecompressionStream!=="undefined"){
      performance.setResourceTimingBufferSize?.(2048);
      progress("Učitavanje plana ostrva…");
      try{
        ({world,finishes:bakedFinishes}=await readIslandPreset(presetUrl,e.data.settings,loadBuildings,(plan,manifest)=>{
          if(plan.region?.capeWaterfront){
            const soilStarted=performance.now(),soilUrl=new URL("island-soil.bin",presetUrl);
            soil=readIslandSoil(presetUrl,presetRequest.signal,(bytes,total)=>
              report({task:"soil",bytes,loaded:bytes,total,detail:"Arhiva podloge"})).then(data=>{
                report({task:"soil",done:true,detail:"Arhiva podloge",transfers:startupTransfers([soilUrl.href],soilStarted)});
                return data;
              }).catch(()=>undefined);
          }
          // Older sectors contain the old stop bars and lane markings.
          if(!manifest||plan.region?.capeCorePreview&&!plan.region.streetFixtures?.capeApproaches)return;
          const started=performance.now();
          report({task:"sectors",detail:"Čitanje spiska zona"});
          sectorGround=readSectorGround(new URL(manifest,presetUrl),presetRequest.signal,report)
            .then(data=>({data,ms:performance.now()-started}),(error:unknown)=>({error}));
        },report));
      }catch{
        // A missing or interrupted release asset can always be regenerated.
        presetRequest.abort();
        soil=sectorGround=undefined;
      }
    }
    // Older releases still build the neighborhood finishes with their Buildings API.
    const buildingsReady=bakedFinishes?undefined:loadBuildings();
    const fromPreset=Boolean(world);
    if(!world){
      progress("Planiranje naselja i saobraćaja oko zaliva…");
      report({task:"plan",loaded:0,total:0,detail:"Generisanje plana na uređaju"});
      report({task:"models",loaded:0,total:0,detail:"Generisanje modela na uređaju"});
      await buildingsReady;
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
      finalizeSiteGrading(world);
    }
    applyCapeTraffic(world);
    if(!fromPreset)report({task:"plan",done:true,detail:"Generisan na uređaju"});
    // Full facade buffers are not read by terrain, paving or vegetation generation.
    // Deserialize the architectural catalog in independent browser tasks while the worker is still active.
    const models=world.region?.models??[];
    for(const [index,model] of models.entries()){
      const buffers=new Set<ArrayBuffer>();
      for(const skin of model.skins)for(const mesh of [skin.geometry,skin.middle,skin.distant])
        if(mesh)for(const array of Object.values(mesh))buffers.add(array.buffer as ArrayBuffer);
      for(const entry of model.entries??[])for(const mesh of [entry.solid,entry.glass])
        for(const array of Object.values(mesh))buffers.add(array.buffer);
      self.postMessage({revision:e.data.revision,index,model},{transfer:[...buffers]});
      if(index%8===0)report({task:"models",loaded:90+10*(index+1)/models.length,total:100,detail:`Priprema ${index+1} / ${models.length} modela`});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    report({task:"models",done:true,detail:`${models.length} modela · ${fromPreset?"katalog ostrva":"generisano na uređaju"}`});
    self.postMessage({revision:e.data.revision,plan:{...world,region:world.region?{...world.region,models:[]}:undefined}});
    const t = performance.now();
    progress(sectorGround?"Učitavanje pripremljenih zona ostrva…":"Oblikovanje terena, obale i ulica…");
    const terrain = new Terrain(world.settings,world.earthworks).enableCache();
    const protection=worldProtection(world,terrain);
    self.postMessage({revision:e.data.revision,protection});
    const loadedGround=await sectorGround;
    if(loadedGround&&"error" in loadedGround){
      const {error}=loadedGround;
      const reason=error instanceof Error?error.message:String(error);
      report({task:"sectors",detail:`Pripremljene zone nisu dostupne · ${reason}`});
      throw new Error(reason);
    }
    const bakedGround=loadedGround?.data;
    const terrainLod=bakedGround?.terrainLod;
    const groundSource=bakedGround?"sectors":"procedural";
    if(!bakedGround)report({task:"sectors",loaded:0,total:0,detail:"Generisanje terena i ulica na uređaju"});
    const generationStarted=performance.now();
    const {renderTiles,packed,walkGrid,plants}=bakedGround??generateWorkerGround(world,terrain,protection);
    for(const plant of plants){
      plant.kind=woodlandTreeKind(plant.kind,plant.origin[0],plant.origin[2],plant.scale);
    }
    if(loadedGround?.data)world.timings.sectorGround=loadedGround.ms;
    else world.timings.proceduralGround=performance.now()-generationStarted;
    report({task:"sectors",done:true,detail:terrainLod?"Pripremljene zone i daleki teren":
      bakedGround?"Pripremljene zone i prateći podaci":"Generisano na uređaju"});
    progress("Raspoređivanje vegetacije i priprema podloge ostrva…");
    report({task:"world",detail:"Kolizije, obalna linija i vodene površine"});
    const fences=fenceParts(world,terrain);
    const transit=world.region?.transit;
    const water=waterSurface(renderTiles,world.settings.water,terrain.landscape.channels,riverStones(terrain),beachView(terrain)?.ahead,transit?.reaches,transit?.drainage,
      {basins:terrain.lakeBasins,ground:(x,z)=>terrain.surface(x,z)});
    const waterMesh={positions:Float32Array.from(water.positions),normals:Float32Array.from(water.normals),
      colors:Float32Array.from(water.colors),uvs:Float32Array.from(water.uvs),
      indices:Uint32Array.from(water.indices),coarseIndices:Uint32Array.from(water.coarseIndices),
      flowReference:water.flowReference,mouthWidth:water.mouthWidth,sectors:water.sectors};
    const bakedSoil=await soil;
    if(!bakedSoil)report({task:"soil",loaded:0,total:0,detail:"Računanje podloge na uređaju"});
    const {cover,geology}=bakedSoil??{
      cover:groundCover(world,renderTiles.map(data=>({data})),plants,terrain),geology:geologyMap(terrain),
    };
    if(!bakedSoil)report({task:"soil",done:true,detail:"Podloga izračunata na uređaju"});
    await buildingsReady;
    const finishes=bakedFinishes??neighborhoodFinishes(world);
    const transfer: ArrayBuffer[] = [cover.buffer,geology.buffer,waterMesh.positions.buffer,waterMesh.normals.buffer,
      waterMesh.colors.buffer,waterMesh.uvs.buffer,waterMesh.indices.buffer,waterMesh.coarseIndices.buffer];
    for(const {geometry} of finishes.shells)for(const buffer of Object.values(geometry)) transfer.push(buffer.buffer as ArrayBuffer);
    for(const {positions,normals,uvs,indices} of renderTiles)
      transfer.push(positions.buffer as ArrayBuffer,normals.buffer as ArrayBuffer,
        uvs.buffer as ArrayBuffer,indices.buffer as ArrayBuffer);
    for(const patches of Object.values(packed))for(const patch of patches)
      transfer.push(patch.positions.buffer as ArrayBuffer,patch.normals.buffer as ArrayBuffer,
        patch.uvs.buffer as ArrayBuffer,patch.indices.buffer as ArrayBuffer);
    for(const batch of terrainLod??[]){
      const overview=batch.overview;
      if(overview)transfer.push(overview.vertices.buffer as ArrayBuffer,overview.extra.buffer as ArrayBuffer,
        overview.indices.buffer as ArrayBuffer);
    }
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
    const buffers=[...new Set(transfer)];
    report({task:"world",done:true,detail:"Nekomprimovani baferi iz workera",bytes:buffers.reduce((sum,buffer)=>sum+buffer.byteLength,0)});
    self.postMessage({
      revision: e.data.revision,
      survey,timings:world.timings,groundSource,
      tiles: renderTiles,
      terrainLod,
      surfaces:packed,
      walkGrid,
      fences,
      finishes,
      plants, cover, geology,waterMesh,
    }, {transfer:buffers});
  } catch (error) {
    self.postMessage({
      revision: e.data.revision,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

