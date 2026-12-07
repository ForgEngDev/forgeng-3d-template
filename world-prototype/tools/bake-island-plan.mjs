import {gzipSync} from "node:zlib";
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import assert from "node:assert/strict";
import {isDeepStrictEqual} from "node:util";
import {Packr,Unpackr} from "msgpackr";
import {ISLAND_MODELS_FORMAT} from "../src/contracts.ts";
import {generateRegionalWorld} from "../src/world.ts";
import {bakeIslandSectors} from "./bake-island-sectors.mjs";
import {bakeOpening} from "./bake-opening.mjs";
import {applyCivicInfrastructure} from "../src/civicInfrastructure.ts";
import {applyCivicFacilities} from "../src/civicFacilities.ts";
import {applyCivicBuildings} from "../src/civicBuildings.ts";
import {applyUrbanFrontages,finalizeSiteGrading} from "../src/urbanFrontageFinish.ts";
import {applyCapeCorePreview} from "../src/capeCorePreview.ts";
import {applyCapeCentralPark} from "../src/capeCentralPark.ts";
import {applyCapeSportsDistrict} from "../src/capeSportsDistrict.ts";
import {applyCapeStationAccess} from "../src/capeStationAccess.ts";
import {applyCapeSportsExpansion} from "../src/capeSportsExpansion.ts";
import {addCapeSportsLandwardAccess,addCapeSportsSeawardAccess} from "../src/capeSportsInterchange.ts";
import {applyCapeParkMotorwayLink} from "../src/capeParkMotorwayLink.ts";
import {applyCapeWaterfront} from "../src/capeWaterfront.ts";
import {applyCapeWaterfrontHomes} from "../src/capeWaterfrontHomes.ts";
import {applyCapeGardenHeights} from "../src/capeGardenHeights.ts";
import {applyCapeGardenPublicRealm} from "../src/capeGardenPublicRealm.ts";
import {applyCapeTraffic} from "../src/capeTraffic.ts";
import {makeTransportChart} from "../src/transportMap.ts";
import {neighborhoodFinishes} from "../src/buildingFinishes.ts";
import {bakeTownContacts} from "../src/townContacts.ts";
import {BUILDINGS_API_VERSION,setBuildingsApi} from "../src/buildingsApiAdapter.ts";

const buildingsReleaseId=process.env.VITE_BUILDINGS_RELEASE_ID;
if(buildingsReleaseId){
  assert.match(buildingsReleaseId,/^\d{8}T\d{6}Z-[a-f0-9]{12}$/);
  const release=new URL(`../../.releases/${buildingsReleaseId}/`,import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL("release.json",release),"utf8"));
  const part="api/v1/buildings.esm.js",moduleUrl=new URL(part,release);
  assert.equal(manifest.releaseId,buildingsReleaseId);
  assert.equal(createHash("sha256").update(readFileSync(moduleUrl)).digest("hex"),manifest.files.find(f=>f.path===part)?.sha256);
  const api=await import(moduleUrl.href);
  assert.equal(api.API_VERSION,BUILDINGS_API_VERSION);
  setBuildingsApi(api);
  console.log(`Baking Obala with Buildings ${buildingsReleaseId}`);
}
const world=generateRegionalWorld();
applyCivicInfrastructure(world);
applyCivicFacilities(world);
applyCivicBuildings(world);
applyUrbanFrontages(world);
applyCapeCorePreview(world);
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
applyCapeTraffic(world);
// MessagePack encodes -0 as an integer. Keep its IEEE sign, including in
// shared transforms, without converting all the other coordinates to strings.
function signedZeroFields(root){
  const signedZeros=[],seen=new WeakSet();
  function collect(value){
    if(!value || typeof value!=="object" || seen.has(value) || ArrayBuffer.isView(value))return;
    seen.add(value);
    for(const key of Object.keys(value)){
      if(Object.is(value[key],-0))signedZeros.push([value,key]);
      else collect(value[key]);
    }
  }
  collect(root);
  return signedZeros;
}
// Serialize island-models.bin BEFORE bakeIslandSectors so high-detail near geometry
// can be released from V8 heap before the 576-sector geometry bake begins.
const modelCount=world.region.models.length;
const finishes=neighborhoodFinishes(world);
for(const model of world.region.models)model.near=bakeTownContacts(model.near);
{
  const modelsBytes=new Packr({structuredClone:true}).pack({format:ISLAND_MODELS_FORMAT,modelCount,models:world.region.models,
    finishes,finishSignedZeros:signedZeroFields(finishes)});
  writeFileSync(join(process.argv[2],"island-models.bin"),gzipSync(modelsBytes,{level:6}));
}
// Free near-LOD parts and interior-lining skins (unused by bakeIslandSectors / bakeOpening).
for(const model of world.region.models){
  model.near=[];
  if(model.skins){
    model.skins=model.skins.filter(s=>s.finish!=="interior-lining");
    for(const skin of model.skins){
      const door=skin.finish==="entry-glazing"||skin.finish==="entry-leaves";
      if(!door && !skin.middleUsesNear && skin.middle && skin.distant)skin.geometry=skin.distant;
    }
  }
}
const {cover,geology,sectorManifest,plants,reflectionGroundUrl}=bakeIslandSectors(world,process.argv[2]);
bakeOpening(world,join(process.argv[2],"island-overview.bin"),sectorManifest,plants,reflectionGroundUrl);
world.timings={};
{
  writeFileSync(join(process.argv[2],"island-soil.bin"),gzipSync(Buffer.concat([cover,geology])));
  const chart=makeTransportChart(world,geology);
  assert.ok(chart.addresses.length>0,"Transport chart lost the White City addresses");
  const packed=new Packr({structuredClone:true}).pack(chart);
  writeFileSync(join(process.argv[2],"island-chart.bin"),gzipSync(packed));
}
world.region.models=[];
const bytes=new Packr({structuredClone:true}).pack({format:1,modelCount,world,signedZeros:signedZeroFields(world),sectorManifest});
if(process.env.VERIFY_PLAN==="1"){
  const restored=new Unpackr().unpack(bytes);
  for(const [owner,key] of restored.signedZeros)owner[key]=-0;
  assert.ok(isDeepStrictEqual(restored.world,world),"Island plan changed during packing");
}
writeFileSync(join(process.argv[2],"island-plan.bin"),gzipSync(bytes,{level:6}));
const licenses=join(process.argv[2],"licenses");
mkdirSync(licenses,{recursive:true});
copyFileSync(new URL("LICENSE",import.meta.resolve("msgpackr")),join(licenses,"msgpackr.txt"));
