/** Public world-to-building contract v1. All world values are metres, radians, Y up.
 * X east, Z south, origin at map centre. Positive yaw maps local +X toward -Z. */
export type XZ = [number, number];
export type V3 = [number, number, number];
export interface Settings {
  seed: string;
  relief: number;
  water: number;
  density: number;
  maxRoadGrade: number;
  maxAccessGrade: number;
  maxPlotSlope: number;
  maxEarthwork: number;
}
export const VERSION = "neighborhood-0.13.24";
export const ISLAND_MODELS_FORMAT = 4;
export const DEFAULTS: Settings = {
  seed: "ForgeNG-42",
  relief: 1,
  water: 0,
  density: 12,
  maxRoadGrade: 0.18,
  maxAccessGrade: 0.28,
  maxPlotSlope: 0.24,
  maxEarthwork: 2.5,
};
export interface Earthwork {
  id: string;
  kind: "road" | "pad" | "access";
  motorway?:boolean;
  points: V3[];
  halfWidth: number;
  halfDepth?: number;
  /** Surveyed outline for a pad. Dimensions bound the outline for indexing. */
  footprint?: XZ[];
  /** Maximum local cut or fill of the natural surface beneath an urban block. */
  blockGradeLimit?: number;
  /** A developed building pad that retains the outer toe of a highway bank. */
  buildingPlinth?: boolean;
  /** Resolve a surveyed surface and its tie-ins on a finer terrain grid. */
  surfaceStep?: 1 | 2;
  /** Four-metre survey cells at problem spots around the building perimeter. */
  plinthCells?: [number,number,.5|1|2][];
  /** Road width protected from a surveyed pad at a driveway opening. */
  pavementHalfWidth?: number;
  /** Half-width within which this surveyed formation takes precedence over a verge. */
  pavementPriority?:number;
  gradient?:XZ;
  cutOnly?:boolean;
  /** Limit finished ground under a deck or against a building plinth. */
  pavementCeiling?:boolean;
  yaw?: number;
  blend: number;
  operation: "cut-fill";
  retainingWall?: boolean;
}
export interface RoadDriveway {mouth:XZ;width:number;footprints:XZ[][];shoulders?:[[V3,V3],[V3,V3]]}
export interface Road {
  motorway?:boolean;
  motorwayCode?:"A4";
  /** Points run in traffic order. entering means from A1 onto the ramp. */
  motorwayRamp?:{side:number;entering:boolean;mergeLength?:number;bridgeMouth?:boolean;throughJoin?:boolean;lanes?:number;destination?:{code:string;label:string}};
  motorwayJunctions?:{node:string;index:number}[];
  tunnels?:[number,number][];
  bridges?:[number,number][];
  bridgePierClearance?:{center:XZ;radius:number}[];
  id: string;
  from: string;
  to: string;
  width: number;
  /** Directed road. Traffic travels from the first node to the last. */
  oneWay?:boolean;
  sidewalkWidth?:number;
  /** Both directions are open; the centre marking identifies the two lanes. */
  markCentreLine?:boolean;
  /** The sidewalk uses the surveyed longitudinal section instead of the terrain mesh. */
  surveyedSidewalk?:boolean;
  driveway?:RoadDriveway;
  driveways?:RoadDriveway[];
  courtSidewalk?:-1|0|1;
  pullout?:{side:-1|1;start:number;end:number;width:number;taper:number;parking?:boolean};
  boulevard?:{medianWidth:number;taper?:{start:number;end:number;endWidth:number}};
  points: V3[];
  maxGrade: number;
}
export interface Access {
  roadId: string;
  roadPoint: V3;
  entry: V3;
  points: V3[];
  width: number;
  maxGrade: number;
}
export interface Parcel {
  id: string;
  seed: number;
  buildingSeed: number;
  blockId: string;
  use: "house" | "green";
  coordinates: {
    units: "metres";
    up: "Y";
    origin: V3;
    yaw: number;
    front: "+X";
  };
  boundary: XZ[];
  buildable: XZ[];
  terrain: {
    min: number;
    max: number;
    slope: number;
    normal: V3;
    padElevation: number;
  };
  street: {
    roadId: string;
    frontage: [XZ, XZ];
    pedestrian?: Access;
    vehicle?: Access;
  };
  rules: {
    types: ("house" | "shed")[];
    floors: 1 | 2;
    basement: boolean;
    maxWidth: number;
    maxDepth: number;
    maxHeight: number;
    setback: number;
  };
  earthworks: Earthwork[];
  validation: { accepted: boolean; reasons: string[] };
}
export interface EntryHinge {
  pivot: V3;
  /** Angle about the vertical axis from the passable pose to the closed leaf. */
  closeAngle: number;
}
export type WorldBuildingPart =
  import("../../src/scene/buildingData.ts").BuildingPart & {
    entryHinge?: EntryHinge;
    glassSide?: number;
    hideInBasementSection?: boolean;
    joineryKind?: import("../../src/scene/joineryData.ts").JoineryPiece["kind"];
  };
export interface BuildingOutput {
  parcelId: string;
  source: "existing-generateCatalog";
  seed: number;
  family: string;
  form: string;
  materials: ReturnType<typeof import("./exteriorMaterials.ts").exteriorMaterials>;
  origin: V3;
  yaw: number;
  wings: XZ[][];
  floorElevation: number;
  entrance: V3;
  approach: V3;
  footprint: XZ[];
  /** Outside face of the basement walls at grade, clockwise in local XZ. */
  excavation?: XZ[];
  pedestrianRoute?: V3[];
  parts: WorldBuildingPart[];
  bounds: { min: V3; max: V3 };
}
export interface RetainingWall {
  id: string;
  parcelId: string;
  start: XZ;
  end: XZ;
  bottom: number;
  top: number;
  thickness: number;
}
export interface Block {
  id: string;
  boundary?: XZ[];
  kind: "closed" | "frontage";
  parcelIds: string[];
}
export interface ParcelEdge {
  id: string;
  start: XZ;
  end: XZ;
  parcelIds: string[];
}
export interface Fence {
  id: string;
  edgeId: string;
  parcelIds: string[];
  start: XZ;
  end: XZ;
  height: number;
}
export interface FenceGate {
  id: string;
  edgeId: string;
  parcelId: string;
  kind: "pedestrian" | "vehicle";
  start: XZ;
  end: XZ;
  width: number;
}
export interface World {
  region?: import("./region.ts").Region;
  version: string;
  settings: Settings;
  roads: Road[];
  parcels: Parcel[];
  buildings: BuildingOutput[];
  earthworks: Earthwork[];
  retainingWalls: RetainingWall[];
  centre: XZ;
  blocks: Block[];
  parcelEdges: ParcelEdge[];
  fences: Fence[];
  gates: FenceGate[];
  timings: Record<string, number>;
  warnings: string[];
}

export function isPublishedIsland(settings:Settings){
  return (Object.keys(DEFAULTS) as (keyof Settings)[]).every(key=>settings[key]===DEFAULTS[key]);
}

