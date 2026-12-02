import {gzipSync} from "node:zlib";
import {copyFileSync,mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {isDeepStrictEqual} from "node:util";
import {Packr,Unpackr} from "msgpackr";
import {generateRegionalWorld} from "../src/world.ts";
import {geologyMap,groundCover} from "../src/groundCover.ts";
import {Terrain,CHUNKS_PER_SIDE} from "../src/terrain.ts";
import {planPlanting} from "../src/planting.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {planBlockGround} from "../src/blockGround.ts";
import {bakeOpening} from "./bake-opening.mjs";
import {applyCivicInfrastructure} from "../src/civicInfrastructure.ts";
import {applyCivicFacilities} from "../src/civicFacilities.ts";
import {applyCivicBuildings} from "../src/civicBuildings.ts";
import {applyUrbanFrontages} from "../src/urbanFrontageFinish.ts";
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
applyCapeTraffic(world);
bakeOpening(world,join(process.argv[2],"island-overview.bin"));
// The soil atlas samples the regular-grid vertices, which precede the cuts appended to each tile.
{
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const city=cityPavement(world.region,planBlockGround(world.region).alleys);
  const plants=planPlanting(world,terrain,city.medianPlanting,city.curbTrees,city.medianTrees),tiles=[];
  for(let z=0;z<CHUNKS_PER_SIDE;z++)for(let x=0;x<CHUNKS_PER_SIDE;x++){
    const {positions,normals}=terrain.chunk(x,z,false);
    tiles.push({data:{positions,normals}});
  }
  const cover=groundCover(world,tiles,plants,terrain),geology=geologyMap(terrain);
  writeFileSync(join(process.argv[2],"island-soil.bin"),gzipSync(Buffer.concat([cover,geology])));
  const chart=makeTransportChart(world,geology);
  assert.ok(chart.addresses.length>0,"Transport chart lost the White City addresses");
  const packed=new Packr({structuredClone:true}).pack(chart);
  writeFileSync(join(process.argv[2],"island-chart.bin"),gzipSync(packed));
}
// Pre-bake the deterministic building model catalog so the browser loads it
// in milliseconds instead of regenerating all ~76+ buildings on the main/worker CPU.
const modelCount=world.region.models.length;
const modelsBytes=new Packr({structuredClone:true}).pack({format:1,modelCount,models:world.region.models});
writeFileSync(join(process.argv[2],"island-models.bin"),gzipSync(modelsBytes,{level:6}));
world.region.models=[];
world.timings={};
// MessagePack encodes -0 as an integer. Keep its IEEE sign, including in
// shared transforms, without converting all the other coordinates to strings.
const signedZeros=[],seen=new WeakSet();
function collect(value){
  if(!value || typeof value!=="object" || seen.has(value) || ArrayBuffer.isView(value))return;
  seen.add(value);
  for(const key of Object.keys(value)){
    if(Object.is(value[key],-0))signedZeros.push([value,key]);
    else collect(value[key]);
  }
}
collect(world);
const bytes=new Packr({structuredClone:true}).pack({format:1,modelCount,world,signedZeros});
const restored=new Unpackr().unpack(bytes);
for(const [owner,key] of restored.signedZeros)owner[key]=-0;
assert.ok(isDeepStrictEqual(restored.world,world),"Island plan changed during packing");
writeFileSync(join(process.argv[2],"island-plan.bin"),gzipSync(bytes,{level:6}));
const licenses=join(process.argv[2],"licenses");
mkdirSync(licenses,{recursive:true});
copyFileSync(new URL("LICENSE",import.meta.resolve("msgpackr")),join(licenses,"msgpackr.txt"));
