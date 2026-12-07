import type { GeometryData, InstancedMesh, Scene, StandardMesh } from "forgeng";
import type { PlantKind } from "./planting.ts";
import type { PlantSurface } from "./plantModels.ts";
import { simplifyForestCrown } from "./forestCrown.ts";
import { TREES_API_PATH } from "./treesDelivery.ts";
export { TREES_API_RELEASE } from "./treesDelivery.ts";
import {cherryBloom,deciduous,seasonalLeafColor,type Season} from "./vegetationSeason.ts";
export type {Season} from "./vegetationSeason.ts";

export const TREES_API_VERSION = "1.0.0";
const bundledEntry = "../vendor/trees/trees.esm.js";
const bundledUrl = typeof document === "undefined"
  ? new URL(bundledEntry, import.meta.url).href
  : new URL((import.meta.env?.BASE_URL ?? "./") + TREES_API_PATH + "trees.esm.js", document.baseURI).href;
export const TREES_MODULE_URL = import.meta.env?.VITE_TREES_MODULE_URL || bundledUrl;

export type BotanicalCategory = "trees" | "shrubs";
export type BotanicalKind = "hornbeam" | "alder_a" | "alder_b" | "weeping_willow" | "poplar" |
  "mediterranean_pine" | "spruce" | "date_palm" | "mediterranean_maquis" | "boxwood_hedge" | "blossoming_cherry" |
  "english_oak" | "european_beech" | "silver_birch";

export type GrowthStage = "sapling" | "mature" | "ancient";
export type BotanicalLod = "hero" | "forest" | "distant";
export type BotanicalMaterialRole = "bark" | "foliage" | "blossom";
export type ObalaTreeFinish = "bark" | "hornbeam-bark" | "canopy" | "boxwood" | "crown" | "botanical" | "willow-leaf" | "solid-foliage" | "fir-needles";
export type TreesTextureRole = "trees-bark" | "trees-foliage" | "trees-blossom";

export interface PackedBotanicalMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly skipTangentGeneration: boolean;
}

export interface BotanicalCatalogEntry {
  readonly kind: BotanicalKind;
  readonly category: BotanicalCategory;
  readonly label: string;
  readonly latinName: string;
  readonly biome: string;
  readonly defaultHeight: number;
  readonly evergreen: boolean;
}

export interface BotanicalAsset {
  readonly kind: BotanicalKind;
  readonly seed: number;
  readonly season: Season;
  readonly stage: GrowthStage;
  readonly lod: BotanicalLod;
  readonly height: number;
  readonly obalaScale: number;
  readonly obalaMaterials?: { bark: ObalaTreeFinish; foliage?: ObalaTreeFinish };
  readonly spec: BotanicalCatalogEntry;
  readonly bark: PackedBotanicalMesh | null;
  readonly foliage: PackedBotanicalMesh | null;
  readonly blossom: PackedBotanicalMesh | null;
  readonly totalTriangles: number;
  readonly totalVertices: number;
}

export interface BotanicalMaterialController {
  prepareObala(roles: readonly ObalaTreeFinish[]): Promise<void>;
  apply(mesh: InstancedMesh | StandardMesh, role: BotanicalMaterialRole, finish?: ObalaTreeFinish): void;
  destroy(): void;
}

export interface GrassFieldConfig {
  bladeHeight?: number;
  windStrength?: number;
  dryRatio?: number;
  enabled?: boolean;
  shadowReceiverWgsl?: string;
  clearingRadius?: number;
}

export interface TreesApiModule {
  readonly API_VERSION: string;
  readonly OBALA_SEASONAL_GEOMETRY?: true;
  readonly GRASS_FIELD_SUPPORTED?: true;
  readonly BOTANICAL_CATALOG: readonly BotanicalCatalogEntry[];
  listBotanicals(filter?: { category?: BotanicalCategory; kind?: BotanicalKind }): readonly BotanicalCatalogEntry[];
  getBotanicalSpec(kind: BotanicalKind): BotanicalCatalogEntry;
  getBotanicalAsset(
    kind: BotanicalKind,
    seed?: number,
    options?: { season?: Season; stage?: GrowthStage; lod?: BotanicalLod },
  ): BotanicalAsset;
  createBotanicalMaterials(device: GPUDevice): BotanicalMaterialController;
  GrassField?: new (scene: Scene, config?: GrassFieldConfig) => unknown;
  createMeadowGroundTexture?(device: GPUDevice): GPUTexture;
}

interface HabitatSpeciesSpec {
  readonly species: BotanicalKind;
  readonly seed: number;
  readonly fallback?: BotanicalKind;
}

// Match Obala's native planting kinds to the verified Trees release.
export const OBALA_HABITAT_MAP = {
  palm: { species: "date_palm", seed: 11 },
  pine: { species: "mediterranean_pine", seed: 17 },
  fir: { species: "spruce", seed: 23 },
  poplar: { species: "poplar", seed: 13 },
  hornbeam: { species: "hornbeam", seed: 11 },
  oak: { species: "english_oak", seed: 11, fallback: "hornbeam" },
  beech: { species: "european_beech", seed: 11, fallback: "hornbeam" },
  birch: { species: "silver_birch", seed: 11, fallback: "alder_b" },
  alderB: { species: "alder_b", seed: 19 },
  alderA: { species: "alder_a", seed: 11 },
  willow: { species: "weeping_willow", seed: 29 },
  cherry: { species: "hornbeam", seed: 11 },
  scrub: { species: "mediterranean_maquis", seed: 11 },
  boxwood: { species: "boxwood_hedge", seed: 11 },
  oleander: { species: "boxwood_hedge", seed: 17 },
} as const satisfies Partial<Record<PlantKind, HabitatSpeciesSpec>>;

type ApiPlantKind = keyof typeof OBALA_HABITAT_MAP;
const detailedCrowns = ["willow", "poplar", "pine", "fir"] as const;
const proceduralCrowns = ["oak", "beech", "birch"] as const;
export const nativeTreeProxies = [...detailedCrowns, ...proceduralCrowns, "hornbeam", "alderA", "alderB", "palm", "cherry"] as const;
export function hasDetailedTreeCrown(kind: PlantKind): boolean {
  return kind==="cherry" || detailedCrowns.some(value => value === kind) || proceduralCrowns.some(value => value === kind);
}
export function usesNativeTreeProxy(kind: PlantKind): boolean {
  return nativeTreeProxies.some(value => value === kind);
}

let apiPromise: Promise<TreesApiModule> | undefined;

export function loadTreesApi(): Promise<TreesApiModule> {
  if (!apiPromise) {
    apiPromise = import(/* @vite-ignore */ TREES_MODULE_URL).then((api: TreesApiModule) => {
      if (api.API_VERSION !== TREES_API_VERSION) throw Error(`Unsupported Trees API ${api.API_VERSION}`);
      return api;
    }).catch(error => {
      apiPromise = undefined;
      throw error;
    });
  }
  return apiPromise;
}

export function isTreesTextureRole(role: string): role is TreesTextureRole {
  return role === "trees-bark" || role === "trees-foliage" || role === "trees-blossom";
}

export function treesMaterialRole(role: TreesTextureRole): BotanicalMaterialRole {
  return role === "trees-bark" ? "bark" : role === "trees-blossom" ? "blossom" : "foliage";
}

const obalaPlantFinishes = new Set<string>(["bark", "hornbeam-bark", "canopy", "boxwood", "crown", "botanical"]);
export async function prepareTreesSurfaces(materials: BotanicalMaterialController, surfaces: readonly PlantSurface[]): Promise<void> {
  const finishes = new Set<ObalaTreeFinish>();
  for (const surface of surfaces) {
    if (surface.treesFinish) finishes.add(surface.treesFinish);
    else if (surface.texture && obalaPlantFinishes.has(surface.texture)) {
      finishes.add(surface.texture as ObalaTreeFinish);
    }
  }
  if (finishes.size) await materials.prepareObala([...finishes]);
}

export interface TreesBinding { api: TreesApiModule; materials: BotanicalMaterialController }
const bindings = new WeakMap<Scene, Promise<TreesBinding>>();
export function loadTreesBinding(scene: Scene): Promise<TreesBinding> {
  let binding = bindings.get(scene);
  if (!binding) {
    binding = loadTreesApi().then(api => {
      if (bindings.get(scene) !== binding) throw new DOMException("Scene closed", "AbortError");
      return {api, materials: api.createBotanicalMaterials(scene.getEngine().getDevice())};
    }).catch(error => {
      if (bindings.get(scene) === binding) bindings.delete(scene);
      throw error;
    });
    bindings.set(scene, binding);
  }
  return binding;
}
export function releaseTreesBinding(scene: Scene) {
  const binding = bindings.get(scene);
  bindings.delete(scene);
  void binding?.then(value => value.materials.destroy()).catch(() => {});
}

/**
 * Restore the native mesh coordinates before Obala applies its planting scale.
 * obalaScale is the API's metres-per-source-unit factor.
 */
function toNativeUnits(
  packed: PackedBotanicalMesh,
  scale: number,
  skipTangentGeneration: boolean,
): GeometryData & { skipTangentGeneration: boolean } {
  if (!Number.isFinite(scale) || scale <= 0) throw Error("Invalid Trees placement scale");
  const inv = 1 / scale;
  const src = packed.positions;
  const positions = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    positions[i] = src[i] * inv;
  }
  return {
    positions,
    normals: packed.normals,
    uvs: packed.uvs,
    colors: packed.colors,
    indices: packed.indices,
    skipTangentGeneration,
  };
}

function pushAssetSurfaces(
  out: PlantSurface[],
  kind: PlantKind,
  asset: BotanicalAsset,
  tier: "near" | "middle" | "far",
  season: Season,
  seasonalApi: boolean,
) {
  const layers: readonly [PackedBotanicalMesh | null, TreesTextureRole, ObalaTreeFinish?][] = [
    [asset.bark, "trees-bark", asset.obalaMaterials?.bark],
    [asset.foliage, "trees-foliage", asset.obalaMaterials?.foliage],
    [asset.blossom, "trees-blossom"],
  ];
  for (const [packed, texture, treesFinish] of layers) {
    if (!packed || packed.indices.length === 0) continue;
    const crown = tier === "middle" && texture === "trees-foliage" && hasDetailedTreeCrown(kind)
      ? simplifyForestCrown(packed, asset.obalaScale, kind === "fir" || kind === "pine" ? 3 : 6)
      : packed;
    let mesh:GeometryData=toNativeUnits(crown, asset.obalaScale, crown.skipTangentGeneration);
    if(!seasonalApi && season!=="summer" && (texture==="trees-foliage" || treesFinish==="boxwood" || kind==="scrub")){
      if(season==="winter" && deciduous(kind))continue;
      if(season==="spring" && kind==="cherry"){
        out.push({kind,color:"#ffffff",middle:tier==="middle",mesh:cherryBloom(mesh,tier==="middle")});
        continue;
      }
      mesh=seasonalLeafColor(mesh,kind,season);
    }
    out.push({
      kind,
      texture,
      color: "#ffffff",
      middle: tier === "middle" ? true : undefined,
      far: tier === "far" ? true : undefined,
      treesFinish,
      mesh,
    });
  }
}

const geometry = new WeakMap<TreesApiModule, Map<string, PlantSurface[]>>();
export function obalaPlantTier(api: TreesApiModule, kind: PlantKind, tier: "near" | "middle" | "far", season: Season = "summer") {
  let cache = geometry.get(api);
  if (!cache) { cache = new Map(); geometry.set(api, cache); }
  const key = kind + "/" + tier + "/" + season;
  const prior = cache.get(key);
  if (prior) return prior;
  const mapping = (OBALA_HABITAT_MAP as Partial<Record<PlantKind, HabitatSpeciesSpec>>)[kind];
  if (!mapping) throw Error(`No Trees species for ${kind}`);
  const seasonalApi=api.OBALA_SEASONAL_GEOMETRY===true;
  const {fallback}=mapping;
  const species=seasonalApi && kind==="cherry" ? "blossoming_cherry" :
    fallback && !api.BOTANICAL_CATALOG?.some(entry=>entry.kind===mapping.species) ? fallback : mapping.species;
  const {seed}=mapping;
  const lod = ({near:"hero", middle:"forest", far:"distant"} as const)[tier];
  const surfaces: PlantSurface[] = [];
  pushAssetSurfaces(surfaces, kind, api.getBotanicalAsset(species, seed, { lod, season }), tier, season, seasonalApi);
  if (!surfaces.length) throw Error("Trees API returned an empty model for " + key);
  cache.set(key, surfaces);
  return surfaces;
}

export function buildObalaTreesSurfaces(api: TreesApiModule, season: Season = "summer", kinds?: ReadonlySet<PlantKind>): PlantSurface[] {
  const surfaces: PlantSurface[] = [];
  for (const kind of Object.keys(OBALA_HABITAT_MAP) as ApiPlantKind[]) {
    if (kinds && !kinds.has(kind)) continue;
    surfaces.push(...obalaPlantTier(api, kind, "near", season), ...obalaPlantTier(api, kind, "middle", season));
    if (!usesNativeTreeProxy(kind)) surfaces.push(...obalaPlantTier(api, kind, "far", season));
  }
  return surfaces;
}
