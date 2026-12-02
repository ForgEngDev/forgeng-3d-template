import type { GeometryData, InstancedMesh, StandardMesh } from "forgeng";
import type { PlantKind } from "./planting.ts";
import type { PlantSurface } from "./plantModels.ts";

export const TREES_API_VERSION = "1.0.0";
export const TREES_API_BASE = "https://play.forgeng.dev/trees/api/v1";
export const TREES_CATALOG_URL = `${TREES_API_BASE}/catalog.json`;
export const TREES_MODULE_URL = `${TREES_API_BASE}/trees.esm.js`;

export type BotanicalCategory = "Trees" | "Shrubs" | "Flowers" | "Grass";
export type BotanicalKind =
  | "mediterranean_pine"
  | "coastal_cypress"
  | "olive_tree"
  | "oak"
  | "birch"
  | "spruce"
  | "blossoming_cherry"
  | "date_palm"
  | "mediterranean_maquis"
  | "boxwood_hedge"
  | "flowering_oleander"
  | "wildflower_cluster"
  | "ornamental_garden_bed"
  | "meadow_grass"
  | "coastal_reed";

export type Season = "spring" | "summer" | "autumn" | "winter";
export type GrowthStage = "sapling" | "young" | "mature" | "ancient";
export type BotanicalLod = "hero" | "forest" | "distant";
export type BotanicalMaterialRole = "bark" | "foliage" | "blossom";
export type TreesTextureRole = "trees-bark" | "trees-foliage" | "trees-blossom";

export interface PackedBotanicalMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly skipTangentGeneration: true;
}

export interface BotanicalCatalogEntry {
  readonly kind: BotanicalKind;
  readonly category: BotanicalCategory;
  readonly label: string;
  readonly scientificName: string;
  readonly biome: string;
  readonly defaultHeight: number;
  readonly evergreen: boolean;
}

export interface BotanicalCatalogResponse {
  readonly apiVersion: string;
  readonly releaseId?: string;
  readonly moduleUrl?: string;
  readonly immutableModuleUrl?: string;
  readonly botanicals?: readonly BotanicalCatalogEntry[];
}

export interface BotanicalAsset {
  readonly kind: BotanicalKind;
  readonly seed: number;
  readonly season: Season;
  readonly stage: GrowthStage;
  readonly lod: BotanicalLod;
  readonly height: number;
  readonly spec: BotanicalCatalogEntry;
  readonly bark: PackedBotanicalMesh | null;
  readonly foliage: PackedBotanicalMesh | null;
  readonly blossom: PackedBotanicalMesh | null;
  readonly totalTriangles: number;
  readonly totalVertices: number;
}

export interface BotanicalMaterialController {
  apply(mesh: InstancedMesh | StandardMesh, role: BotanicalMaterialRole): void;
  destroy(): void;
}

export interface TreesApiModule {
  readonly API_VERSION: string;
  readonly BOTANICAL_CATALOG: readonly BotanicalCatalogEntry[];
  listBotanicals(filter?: { category?: BotanicalCategory; kind?: BotanicalKind }): readonly BotanicalCatalogEntry[];
  getBotanicalSpec(kind: BotanicalKind): BotanicalCatalogEntry;
  getBotanicalAsset(
    kind: BotanicalKind,
    seed?: number,
    options?: { season?: Season; stage?: GrowthStage; lod?: BotanicalLod },
  ): BotanicalAsset;
  createBotanicalMaterials(device: GPUDevice): BotanicalMaterialController;
}

export interface HabitatSpeciesSpec {
  readonly species: BotanicalKind;
  readonly seed: number;
  readonly season: Season;
  readonly stage: GrowthStage;
  readonly woody: boolean;
  /** Non-woody ground cover uses a single optimized LOD tier ("forest"). */
  readonly groundLod?: BotanicalLod;
}

/**
 * Ecologically accurate mapping between Obala's island habitats (planting.ts / habitat.ts)
 * and all 15 procedural species served by Trees Delivery API v1.
 *
 * - Coast & tropical lowlands: date_palm (waterfront, road medians, warm lowlands)
 * - Sunny upland ridges: mediterranean_pine (exposed elevated slopes)
 * - High sheltered mountain belt: spruce (alpine/upland sheltered slopes)
 * - Formal avenues & coastal villas: coastal_cypress (narrow columnar silhouette)
 * - Dominant inland forests, Central Park & city streets: oak
 * - Mediterranean groves & residential yards: olive_tree
 * - Woodland clearings, trail edges & damp riverbanks/lakeshores: birch
 * - Dry rocky hillsides & coastal scrub: mediterranean_maquis
 * - Formal hedges, courtyards & medians: boxwood_hedge
 * - Parks, residential yards & coastal villa gardens ONLY: blossoming_cherry, flowering_oleander, ornamental_garden_bed
 * - Wet riverbanks & bay shores: coastal_reed
 * - Sunlit meadows & glades: wildflower_cluster, meadow_grass
 */
export const OBALA_HABITAT_MAP: Record<Exclude<PlantKind, "fern">, HabitatSpeciesSpec> = {
  palm: { species: "date_palm", seed: 11, season: "summer", stage: "mature", woody: true },
  pine: { species: "mediterranean_pine", seed: 17, season: "summer", stage: "mature", woody: true },
  fir: { species: "spruce", seed: 23, season: "summer", stage: "mature", woody: true },
  poplar: { species: "coastal_cypress", seed: 13, season: "summer", stage: "mature", woody: true },
  hornbeam: { species: "oak", seed: 11, season: "summer", stage: "mature", woody: true },
  alderB: { species: "olive_tree", seed: 19, season: "summer", stage: "mature", woody: true },
  alderA: { species: "birch", seed: 11, season: "summer", stage: "mature", woody: true },
  willow: { species: "birch", seed: 29, season: "summer", stage: "mature", woody: true },
  cherry: { species: "blossoming_cherry", seed: 11, season: "spring", stage: "mature", woody: true },
  scrub: { species: "mediterranean_maquis", seed: 11, season: "summer", stage: "mature", woody: true },
  boxwood: { species: "boxwood_hedge", seed: 11, season: "summer", stage: "mature", woody: true },
  oleander: { species: "flowering_oleander", seed: 17, season: "summer", stage: "mature", woody: true },
  reeds: { species: "coastal_reed", seed: 11, season: "summer", stage: "mature", woody: false, groundLod: "forest" },
  daisies: { species: "wildflower_cluster", seed: 11, season: "summer", stage: "mature", woody: false, groundLod: "forest" },
  gardenBed: { species: "ornamental_garden_bed", seed: 13, season: "summer", stage: "mature", woody: false, groundLod: "forest" },
  grass: { species: "meadow_grass", seed: 11, season: "summer", stage: "mature", woody: false, groundLod: "forest" },
};

let apiPromise: Promise<TreesApiModule> | undefined;

/**
 * Loads the production Trees Delivery API v1 ESM module.
 * Resolves `immutableModuleUrl` from `catalog.json` first for maximum HTTP caching,
 * falling back to the canonical `trees.esm.js` endpoint if catalog lookup fails.
 */
export function loadTreesApi(): Promise<TreesApiModule> {
  if (!apiPromise) {
    apiPromise = (async () => {
      let moduleUrl = TREES_MODULE_URL;
      try {
        const response = await fetch(TREES_CATALOG_URL, { cache: "default" });
        if (response.ok) {
          const catalog = (await response.json()) as BotanicalCatalogResponse;
          if (typeof catalog.immutableModuleUrl === "string" && catalog.immutableModuleUrl.startsWith("https://")) {
            moduleUrl = catalog.immutableModuleUrl;
          }
        }
      } catch {
        // Fall back to the canonical v1 ESM entrypoint.
      }
      return (await import(/* @vite-ignore */ moduleUrl)) as TreesApiModule;
    })().catch((error) => {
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

/**
 * Normalizes a Trees API mesh to Obala's unit-height convention (y in 0..1) so
 * Obala's per-instance `plant.scale` (real-world metres) produces exact proportions.
 */
function normalizeToUnitHeight(
  packed: PackedBotanicalMesh,
  height: number,
  skipTangentGeneration: boolean,
): GeometryData & { skipTangentGeneration: boolean } {
  const inv = 1 / Math.max(height, 0.05);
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
) {
  const layers: readonly [PackedBotanicalMesh | null, TreesTextureRole, boolean][] = [
    // Bark uses the 8-strip normal map atlas, so allow tangent generation on near/middle bark.
    [asset.bark, "trees-bark", tier === "far"],
    [asset.foliage, "trees-foliage", true],
    [asset.blossom, "trees-blossom", true],
  ];
  for (const [packed, texture, skipTangents] of layers) {
    if (!packed || packed.indices.length === 0) continue;
    out.push({
      kind,
      texture,
      color: "#ffffff",
      middle: tier === "middle" ? true : undefined,
      far: tier === "far" ? true : undefined,
      mesh: normalizeToUnitHeight(packed, asset.height, skipTangents),
    });
  }
}

/**
 * Builds Obala-compatible unit-height `PlantSurface[]` for all species mapped to Trees Delivery API v1.
 * Woody species receive all 3 LOD tiers (`near` = hero, `middle` = forest, `far` = 20-tri distant);
 * ground plants receive a single optimized `forest` tier for `groundPlantCells`.
 */
export function buildObalaTreesSurfaces(api: TreesApiModule): PlantSurface[] {
  const surfaces: PlantSurface[] = [];
  for (const [kind, spec] of Object.entries(OBALA_HABITAT_MAP) as [Exclude<PlantKind, "fern">, HabitatSpeciesSpec][]) {
    if (spec.woody) {
      const tiers: readonly [BotanicalLod, "near" | "middle" | "far"][] = [
        ["hero", "near"],
        ["forest", "middle"],
        ["distant", "far"],
      ];
      for (const [lod, tier] of tiers) {
        const asset = api.getBotanicalAsset(spec.species, spec.seed, {
          season: spec.season,
          stage: spec.stage,
          lod,
        });
        pushAssetSurfaces(surfaces, kind, asset, tier);
      }
    } else {
      const asset = api.getBotanicalAsset(spec.species, spec.seed, {
        season: spec.season,
        stage: spec.stage,
        lod: spec.groundLod ?? "forest",
      });
      pushAssetSurfaces(surfaces, kind, asset, "near");
    }
  }
  return surfaces;
}
