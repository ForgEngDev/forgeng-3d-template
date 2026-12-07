/**
 * Quantitative QA audit of building entrances, foundation plinths, sidewalks, and block passages.
 * Runs against the exact same assembled regional world as `bake-island-plan.mjs`.
 *
 * Usage:
 *   node tools/audit-entrance-grading.mjs
 */
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {Unpackr} from "msgpackr";
import {generateRegionalWorld} from "../src/world.ts";
import {applyCivicInfrastructure,capeCoreWalkPatches} from "../src/civicInfrastructure.ts";
import {applyCivicFacilities} from "../src/civicFacilities.ts";
import {applyCivicBuildings} from "../src/civicBuildings.ts";
import {applyUrbanFrontages,finalizeSiteGrading,urbanFrontageFloor} from "../src/urbanFrontageFinish.ts";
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
import {Terrain} from "../src/terrain.ts";
import {planBlockGround} from "../src/blockGround.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {sitePoint} from "../src/townPlan.ts";
import {streetLayout} from "../src/streetFootprints.ts";

const t0 = performance.now();
const useBaked = process.argv.includes("--baked");
let world;
if (useBaked) {
  const unpackr = new Unpackr({useRecords:false});
  const plan = unpackr.unpack(gunzipSync(readFileSync("dist/island-plan.bin")));
  const models = unpackr.unpack(gunzipSync(readFileSync("dist/island-models.bin")));
  world = plan.world ?? plan;
  if (world.region && !world.region.models?.length && models?.models) world.region.models = models.models;
} else {
  world = generateRegionalWorld();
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
}

const region = world.region;
console.log(`Loaded world (${region.sites.length} sites, ${world.earthworks.length} earthworks) in ${((performance.now()-t0)/1000).toFixed(1)}s`);
const terrain = new Terrain(world.settings, world.earthworks).enableCache();
const blockGround = planBlockGround(region);
const city = cityPavement(region, blockGround.alleys, (x, z) => terrain.surface(x, z));
const pavedWalk = walkFromGrid(packCityWalk(city.surfaces.filter((p) => p.continuous)), true);
const frontageWalk = urbanFrontageFloor(region.sites);
const apronPatches = region.capeCoreAprons?.length ? capeCoreWalkPatches(region.capeCoreAprons) : [];
const apronWalk = apronPatches.length ? walkFromGrid(packCityWalk(apronPatches), true) : () => 0;
const drivePatches = region.capeCourtDrives?.length ? capeCoreWalkPatches(region.capeCourtDrives) : [];
const driveWalk = drivePatches.length ? walkFromGrid(packCityWalk(drivePatches), true) : () => 0;
console.log(`Built terrain + pavement grids in ${((performance.now()-t0)/1000).toFixed(1)}s`);

// Spatial grid for door landings & steps (kind: "stairs" in region.furniture)
const stairParts = (region.furniture ?? []).filter((p) => p.kind === "stairs" && (p.id?.startsWith("door-landing-") || p.id?.startsWith("door-step-") || p.id?.startsWith("entry-tread-")));
const stairGrid = new Map();
for (const p of stairParts) {
  const gx = Math.floor(p.center[0] / 32), gz = Math.floor(p.center[2] / 32);
  for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
    const k = ix + "," + iz;
    let arr = stairGrid.get(k);
    if (!arr) { arr = []; stairGrid.set(k, arr); }
    arr.push(p);
  }
}
function sampleDoorLanding(x, z) {
  const list = stairGrid.get(Math.floor(x / 32) + "," + Math.floor(z / 32));
  if (!list) return 0;
  let best = 0;
  for (const p of list) {
    const dx = x - p.center[0], dz = z - p.center[2];
    const c = Math.cos(-(p.yaw ?? 0)), s = Math.sin(-(p.yaw ?? 0));
    const lx = c * dx - s * dz, lz = s * dx + c * dz;
    if (Math.abs(lx) <= p.size[0] * 0.5 + 0.15 && Math.abs(lz) <= p.size[2] * 0.5 + 0.15) {
      const top = p.center[1] + p.size[1] * 0.5;
      if (top > best) best = top;
    }
  }
  return best;
}

function sampleRenderedGround(x, z) {
  const f = frontageWalk(x, z) || 0;
  const a = apronWalk(x, z) || 0;
  const d = driveWalk(x, z) || 0;
  const p = pavedWalk(x, z) || 0;
  const st = sampleDoorLanding(x, z) || 0;
  const t = terrain.surface(x, z);
  const top = Math.max(f || -1e9, a || -1e9, d || -1e9, p || -1e9, st || -1e9, t);
  const source = top === st ? "stairs" : top === f ? "frontage" : top === a ? "apron" : top === d ? "drive" : top === p ? "sidewalk" : "terrain";
  return { y: top, f, a, d, p, st, t, source };
}

// Spatial grid for retaining walls (O(1) corner lookup)
const walls = world.retainingWalls ?? [];
const wallGrid = new Map();
for (const w of walls) {
  const x0 = Math.floor((Math.min(w.start[0], w.end[0]) - 2) / 32);
  const x1 = Math.floor((Math.max(w.start[0], w.end[0]) + 2) / 32);
  const z0 = Math.floor((Math.min(w.start[1], w.end[1]) - 2) / 32);
  const z1 = Math.floor((Math.max(w.start[1], w.end[1]) + 2) / 32);
  for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
    const k = gx + "," + gz;
    let arr = wallGrid.get(k);
    if (!arr) { arr = []; wallGrid.set(k, arr); }
    arr.push(w);
  }
}
function hasStemWallNear(x, z, floorY) {
  const list = wallGrid.get(Math.floor(x / 32) + "," + Math.floor(z / 32));
  if (!list) return false;
  for (const w of list) {
    if (w.top < floorY - 0.12) continue;
    const dx = w.end[0] - w.start[0], dz = w.end[1] - w.start[1];
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - w.start[0]) * dx + (z - w.start[1]) * dz) / len2)) : 0;
    const px = w.start[0] + dx * t, pz = w.start[1] + dz * t;
    if (Math.hypot(x - px, z - pz) < 0.85) return true;
  }
  return false;
}

// Compute built-in foundation bottom relative to model.entryHeight for each model
const modelBottomDrop = region.models.map((m) => {
  let minY = m.entryHeight;
  for (const p of m.near ?? []) {
    if (p.kind === "foundation" || p.group === "foundation" || p.id?.startsWith("plinth-")) {
      const bot = p.center[1] - p.size[1] * 0.5;
      if (bot < minY) minY = bot;
    }
  }
  return Math.max(0, m.entryHeight - minY);
});

const buried = [];
const floating = [];
const buriedSecondary = [];
const floatingSecondary = [];
let totalPrimary = 0, totalSecondary = 0, skippedNonGroundEntries = 0;
let floatingCornersUrban = 0, floatingCornersCivic = 0, totalCorners = 0;
const worstCornersUrban = [], worstCornersCivic = [];

for (let i = 0; i < region.sites.length; i++) {
  const site = region.sites[i];
  const model = region.models[site.model];
  const sillY = site.origin[1] + model.entryHeight;
  const tag = site.civicParcel || site.frontStreet || `site#${i}`;
  const isCivic = !!site.civicParcel;
  const drop = modelBottomDrop[site.model];

  // 1. Primary entry
  totalPrimary++;
  const [ex, ez] = sitePoint(site, model.entry[0] + model.exit[0] * 0.45, model.entry[1] + model.exit[1] * 0.45);
  const g = sampleRenderedGround(ex, ez);
  const delta = g.y - sillY;
  if (delta > 0.05) buried.push({ i, tag, delta, sillY, groundY: g.y, src: g.source, x: ex, z: ez, hasFrontage: !!site.frontage, civic: isCivic });
  else if (delta < -0.16) floating.push({ i, tag, delta, sillY, groundY: g.y, src: g.source, x: ex, z: ez, hasFrontage: !!site.frontage, civic: isCivic });

  // 2. Ground-floor doors in model.entries (deduplicate double-door leaves by trigger proximity)
  if (model.entries?.length) {
    const seen = [[model.entry[0], model.entry[1]]];
    for (let eIdx = 0; eIdx < model.entries.length; eIdx++) {
      const leaf = model.entries[eIdx];
      const trig = leaf.trigger;
      if (!trig) continue;
      const leafY = leaf.pivot ? leaf.pivot[1] : model.entryHeight;
      if (Math.abs(leafY - model.entryHeight) > 0.8) { skippedNonGroundEntries++; continue; }
      const lx = trig[0];
      const lz = trig[2];
      if (seen.some(([px, pz]) => Math.hypot(lx - px, lz - pz) < 1.5)) continue;
      seen.push([lx, lz]);
      // Step 0.85m outside the door wall along its outward facade normal
      const dxEdge = Math.abs(Math.abs(lx) - model.width / 2);
      const dzEdge = Math.abs(Math.abs(lz) - model.depth / 2);
      const outX = dxEdge < dzEdge ? Math.sign(lx) : 0;
      const outZ = dxEdge < dzEdge ? 0 : Math.sign(lz);
      const [sx, sz] = sitePoint(site, lx + outX * 0.85, lz + outZ * 0.85);
      const sg = sampleRenderedGround(sx, sz);
      const leafSillY = site.origin[1] + leafY;
      const sDelta = sg.y - leafSillY;
      totalSecondary++;
      if (sDelta > 0.05) buriedSecondary.push({ i, tag, eIdx, delta: sDelta, sillY: leafSillY, groundY: sg.y, src: sg.source, x: sx, z: sz, civic: isCivic });
      else if (sDelta < -0.18) floatingSecondary.push({ i, tag, eIdx, delta: sDelta, sillY: leafSillY, groundY: sg.y, src: sg.source, x: sx, z: sz, civic: isCivic });
    }
  }

  // 3. Perimeter corners (accounting for built-in foundation drop + retaining wall stems)
  const w = model.width / 2, d = model.depth / 2;
  const plates = model.envelope?.plates ?? [[[-w, -d], [w, -d], [w, d], [-w, d]]];
  for (const plate of plates) {
    for (const [u, v] of plate) {
      totalCorners++;
      const [cx, cz] = sitePoint(site, u, v);
      const cg = sampleRenderedGround(cx, cz);
      const gap = (sillY - drop) - cg.y;
      if (gap > 0.06 && !hasStemWallNear(cx, cz, sillY)) {
        if (isCivic) {
          floatingCornersCivic++;
          if (gap > 0.15) worstCornersCivic.push({ i, tag, gap, x: cx, z: cz });
        } else {
          floatingCornersUrban++;
          if (gap > 0.15) worstCornersUrban.push({ i, tag, gap, x: cx, z: cz });
        }
      }
    }
  }
}

// 4. Block alleys / passages seams & grades (accounting for geometry.ts +0.15m curb lift)
const passageIssues = [];
for (const alley of blockGround.alleys) {
  const ends = [["start", alley.from]];
  if (alley.through) ends.push(["end", alley.to]);
  for (const [label, pt] of ends) {
    const p = pavedWalk(pt[0], pt[1]);
    const alleySurface = terrain.surface(pt[0], pt[1]) + 0.15;
    if (p && Math.abs(p - alleySurface) > 0.10) {
      passageIssues.push({ block: alley.block, district: alley.district, kind: alley.kind, end: label, step: p - alleySurface, x: pt[0], z: pt[1] });
    }
  }
}

buried.sort((a, b) => b.delta - a.delta);
floating.sort((a, b) => a.delta - b.delta);
buriedSecondary.sort((a, b) => b.delta - a.delta);
floatingSecondary.sort((a, b) => a.delta - b.delta);
worstCornersUrban.sort((a, b) => b.gap - a.gap);
worstCornersCivic.sort((a, b) => b.gap - a.gap);
passageIssues.sort((a, b) => Math.abs(b.step) - Math.abs(a.step));

const countSplit = (arr) => `${arr.length} (urban:${arr.filter(x=>!x.civic).length}, civic:${arr.filter(x=>x.civic).length})`;
console.log(`=== OBALA GRADING QA AUDIT (${((performance.now() - t0) / 1000).toFixed(1)}s) ===`);
console.log(`Sites: ${region.sites.length} | Primary: ${totalPrimary} | Ground-floor Secondary: ${totalSecondary} (skipped non-ground: ${skippedNonGroundEntries}) | Corners: ${totalCorners} | Alleys: ${blockGround.alleys.length}`);
console.log(`PRIMARY   buried (>+5cm): ${countSplit(buried)} | floating (<-16cm): ${countSplit(floating)}`);
console.log(`SECONDARY buried (>+5cm): ${countSplit(buriedSecondary)} | floating (<-18cm): ${countSplit(floatingSecondary)}`);
console.log(`CORNERS   unwalled floating (>6cm): urban:${floatingCornersUrban} (>15cm:${worstCornersUrban.length}) | civic:${floatingCornersCivic} (>15cm:${worstCornersCivic.length})`);
console.log(`PASSAGES  curb step issues (>10cm): ${passageIssues.length}`);

const show = (title, list, fmt) => {
  if (!list.length) return;
  console.log(`\n--- ${title} (top ${Math.min(10, list.length)} of ${list.length}) ---`);
  for (const item of list.slice(0, 10)) console.log(" ", fmt(item));
};
show("PRIMARY BURIED", buried, (r) => `${r.tag} (${r.civic ? "civic" : "urban"}) delta=+${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("PRIMARY FLOATING (URBAN)", floating.filter(x=>!x.civic), (r) => `${r.tag} delta=${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("PRIMARY FLOATING (CIVIC)", floating.filter(x=>x.civic), (r) => `${r.tag} delta=${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("SECONDARY BURIED", buriedSecondary, (r) => `${r.tag}#${r.eIdx} (${r.civic ? "civic" : "urban"}) delta=+${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("SECONDARY FLOATING (URBAN)", floatingSecondary.filter(x=>!x.civic), (r) => `${r.tag}#${r.eIdx} delta=${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("SECONDARY FLOATING (CIVIC)", floatingSecondary.filter(x=>x.civic), (r) => `${r.tag}#${r.eIdx} delta=${r.delta.toFixed(2)}m src=${r.src} at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("UNWALLED FLOATING CORNERS URBAN (>15cm)", worstCornersUrban, (r) => `${r.tag} gap=${r.gap.toFixed(2)}m at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("UNWALLED FLOATING CORNERS CIVIC (>15cm)", worstCornersCivic, (r) => `${r.tag} gap=${r.gap.toFixed(2)}m at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
show("PASSAGE CURB STEPS (>10cm)", passageIssues, (r) => `block#${r.block} (${r.district}/${r.kind}/${r.end}) step=${r.step.toFixed(2)}m at (${r.x.toFixed(1)},${r.z.toFixed(1)})`);
