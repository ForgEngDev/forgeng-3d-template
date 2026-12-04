import {packCityWalk, type WalkPatch} from "./cityWalkGrid.ts";
import type {World} from "./contracts.ts";
import {planPlanting} from "./planting.ts";
import {streetLayout} from "./streetFootprints.ts";
import type {Terrain} from "./terrain.ts";
import {terrainTileStream, prepareSurfaces, type RenderTile} from "./geometry.ts";
import {packSurfaces} from "./surfacePatches.ts";
import type {ProtectionRun} from "./motorwayProtection.ts";

export function generateWorkerGround(world: World, terrain: Terrain, protection: ProtectionRun[]) {
  const layout = streetLayout(world, terrain);
  const renderTiles: RenderTile[] = Array.from(terrainTileStream(world, terrain, layout), ({data, cuts}) => ({
    positions: Float32Array.from(data.positions), normals: Float32Array.from(data.normals),
    uvs: Float32Array.from(data.uvs), indices: Uint32Array.from(data.indices), cuts,
  }));
  const localWalks: WalkPatch[] = [];
  const surfaces = prepareSurfaces(world, terrain, layout, protection, localWalks);
  return {renderTiles, packed: packSurfaces(surfaces, []), ...buildWorkerGroundExtras(world, terrain, layout, localWalks)};
}

/** Both the release bake and procedural generation use these same street planes and planting rules. */
export function buildWorkerGroundExtras(world: World, terrain: Terrain, layout: ReturnType<typeof streetLayout>, localWalks: WalkPatch[]) {
  const city = layout.city;
  const plants = planPlanting(world, terrain, city?.medianPlanting, city?.curbTrees, city?.medianTrees);
  const cityWalks = city?.surfaces ?? [];
  const walkGrid = packCityWalk([...cityWalks.filter(p => !p.surveyed), ...localWalks]);
  const surveyed = [...(layout.civic?.walks ?? cityWalks.filter(p => p.surveyed)), ...layout.frontages];
  if (surveyed.length) {
    walkGrid.surveyed = packCityWalk(surveyed);
  }
  if(layout.civic?.guardColliders.length)walkGrid.guards=layout.civic.guardColliders;
  return {plants, walkGrid};
}
