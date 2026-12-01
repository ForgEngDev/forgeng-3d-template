export { generateWorld, generateRegionalWorld } from "./world.ts";
export { Terrain, MAP_SIZE, CHUNK_SIZE, CELL } from "./terrain.ts";
export { adaptBuilding } from "./buildingAdapter.ts";
export { alignParcelBoundaries, buildParcelEdges } from "./parcelTopology.ts";
export { planFences } from "./fences.ts";
export type { ParcelEdge, Fence, FenceGate } from "./contracts.ts";
export { DEFAULTS, VERSION } from "./contracts.ts";
export type {
  World,
  Settings,
  Parcel,
  Access,
  Road,
  Earthwork,
  BuildingOutput,
  Block,
  RetainingWall,
} from "./contracts.ts";
