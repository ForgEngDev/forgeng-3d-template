import {worldProtection} from "./motorwayProtection.ts";
import {packSurfaces} from "./surfacePatches.ts";
import {packCityWalk,type WalkPatch} from "./cityWalkGrid.ts";
import {streetLayout} from "./streetFootprints.ts";
import { Terrain } from "./terrain.ts";
import { groundCover, geologyMap,COVER_SIZE,GEO_SIZE } from "./groundCover.ts";
import { planPlanting } from "./planting.ts";
import { neighborhoodFinishes } from "./buildingFinishes.ts";
import { generateRegionalWorld } from "./world.ts";
import { terrainTileStream, prepareSurfaces,waterSurface } from "./geometry.ts";
import {riverStones} from "./riverStones.ts";
import {beachView} from "./shoreline.ts";
import { fenceParts } from "./fences.ts";
import {isPublishedIsland} from "./contracts.ts";
import {readIslandPreset} from "./islandPreset.ts";
import {applyCivicInfrastructure,capeCoreWalkPatches} from "./civicInfrastructure.ts";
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
async function readSoil(url:string){
  const response=await fetch(new URL("island-soil.bin",url),{signal:AbortSignal.timeout(30000)});
  if(!response.ok || !response.body)throw Error("Soil atlas unavailable");
  const bytes=new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const size=COVER_SIZE*COVER_SIZE*4;
  if(bytes.length!==size+GEO_SIZE*GEO_SIZE*8)throw Error("Invalid soil atlas size");
  return {cover:bytes.subarray(0,size),geology:bytes.subarray(size)};
}
self.onmessage = async (e: MessageEvent) => {
  try {
    const progress=(message:string)=>self.postMessage({revision:e.data.revision,progress:message});
    let world;
    if(e.data.presetUrl && isPublishedIsland(e.data.settings) && typeof DecompressionStream!=="undefined"){
      progress("Učitavanje plana ostrva…");
      try{world=await readIslandPreset(e.data.presetUrl,e.data.settings);}catch{
        // A missing or interrupted release asset can always be regenerated.
      }
    }
    const fromPreset=Boolean(world);
    const soil=world?.region?.capeWaterfront?readSoil(e.data.presetUrl).catch(()=>undefined):undefined;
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
      applyCapeTraffic(world);
    }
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
    progress("Oblikovanje terena, obale i ulica…");
    const localWalks:WalkPatch[]=[];
    const terrain = new Terrain(world.settings,world.earthworks).enableCache(),
      layout = streetLayout(world,terrain),
      // Pack each cut tile while it is the only tile held as number arrays.
      renderTiles = Array.from(terrainTileStream(world,terrain,layout),({data,cuts})=>({
        positions:new Float32Array(data.positions),normals:new Float32Array(data.normals),
        uvs:new Float32Array(data.uvs),indices:new Uint32Array(data.indices),cuts,
      })),
      protection=worldProtection(world,terrain),
      surfaces = prepareSurfaces(world,terrain,layout,protection,localWalks),
      fences = fenceParts(world,terrain),
      finishes = neighborhoodFinishes(world);
    self.postMessage({revision:e.data.revision,protection});
    progress("Raspoređivanje vegetacije i priprema podloge ostrva…");
    const plants = planPlanting(world,terrain,layout.city?.medianPlanting,layout.city?.curbTrees,layout.city?.medianTrees);
    const {cover,geology}=await soil ?? {
      cover:groundCover(world,renderTiles.map(data=>({data})),plants,terrain),geology:geologyMap(terrain),
    };
    const transfer: ArrayBuffer[] = [...new Set([cover.buffer,geology.buffer])];
    for(const {geometry} of finishes.shells)for(const buffer of Object.values(geometry)) transfer.push(buffer.buffer as ArrayBuffer);
    for(const {positions,normals,uvs,indices} of renderTiles)
      transfer.push(positions.buffer,normals.buffer,uvs.buffer,indices.buffer);
    const packed=packSurfaces(surfaces,transfer);
    const transit=world.region?.transit;
    const water=waterSurface(renderTiles,world.settings.water,terrain.landscape.channels,riverStones(terrain),beachView(terrain)?.ahead,transit?.reaches,transit?.drainage,
      {basins:terrain.lakeBasins,ground:(x,z)=>terrain.surface(x,z)});
    const waterMesh={positions:Float32Array.from(water.positions),normals:Float32Array.from(water.normals),
      colors:Float32Array.from(water.colors),uvs:Float32Array.from(water.uvs),
      indices:Uint32Array.from(water.indices),coarseIndices:Uint32Array.from(water.coarseIndices),
      flowReference:water.flowReference,mouthWidth:water.mouthWidth,sectors:water.sectors};
    transfer.push(waterMesh.positions.buffer,waterMesh.normals.buffer,waterMesh.colors.buffer,waterMesh.uvs.buffer,
      waterMesh.indices.buffer,waterMesh.coarseIndices.buffer);
    const cityWalks=layout.city?.surfaces??[];
    const walkGrid=packCityWalk([...cityWalks.filter(p=>!p.surveyed),...localWalks]);
    const surveyed=cityWalks.filter(p=>p.surveyed);
    if(surveyed.length){
      walkGrid.surveyed=packCityWalk([...surveyed,...capeCoreWalkPatches(world.region?.capeCoreAprons)]);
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
      survey,timings:world.timings,
      tiles: renderTiles,
      surfaces:packed,
      walkGrid,
      fences,
      finishes,
      plants, cover, geology,waterMesh,
    }, {transfer});
  } catch (error) {
    self.postMessage({
      revision: e.data.revision,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

