import { generateCatalog } from "../scene/catalogData.ts";
import { ARCHITECTURAL_FAMILIES, isArchitecturalFamily } from "../scene/architecturalFamilies.ts";
import { generateJoinery, leafMatrix, visiblePaneSlice, type JoineryData } from "../scene/joineryData.ts";
import { partMatrix, type BuildingPart, type Vec3 } from "../scene/buildingData.ts";
import { DEFAULT_SITE, type SiteModel, type SiteSettings } from "../scene/siteData.ts";
import {
  FAMILIES,
  FORMS,
  INSTITUTION_STYLES,
  SKYLINE_PRESETS,
  familyProfile,
  isAuxiliary,
  isCivic,
  isDomestic,
  isUrban,
  type BuildingForm,
  type FamilyId,
} from "../scene/families.ts";
import { frameFinishPlan, isFinishedPart } from "../scene/frameFinish.ts";
import { compileStaticBatches } from "../scene/staticBatches.ts";
import { proxyParts } from "../scene/lod.ts";
import { prismGeometry } from "../scene/shapes.ts";
import { textureRole, exteriorWalls, MINERAL_FACADE, DEFAULT_TEXTURES } from "../scene/textures.ts";
import { interiorFloorZones, roomLevel } from "../scene/interiorData.ts";
import { CURTAIN_WALL } from "../scene/curtainWall.ts";
import { acquireMineralFacadeMaps } from "../scene/proceduralFacade.ts";
import { drapeGeometry, buildWindowDrapes } from "../scene/windowDrapes.ts";
import { rgb, srgbToLinear, surface, joinerySurface } from "../scene/materials.ts";

export const API_VERSION = "1.0.0";
export const BUILDINGS_API_BASE = "https://play.forgeng.dev/buildings/api/v1";
export const BUILDINGS_CATALOG_URL = `${BUILDINGS_API_BASE}/catalog.json`;
export const BUILDINGS_MODULE_URL = `${BUILDINGS_API_BASE}/buildings.esm.js`;

export type BuildingCategory = "Domestic" | "Urban" | "Civic" | "Industrial" | "Auxiliary";

export interface BuildingCatalogEntry {
  readonly family: FamilyId;
  readonly category: BuildingCategory;
  readonly label: string;
  readonly description: string;
  readonly minFloors: number;
  readonly maxFloors: number;
  readonly defaultFloors: number;
  readonly belowMin: number;
  readonly belowMax: number;
  readonly pitchMm: number;
  readonly frameMm: number;
  readonly slabMm: number;
  readonly supportsStorefronts: boolean;
  readonly supportsInstitutionStyles: boolean;
  readonly forms: readonly BuildingForm[];
}

export interface BuildingAssetOptions {
  readonly preset?: "compact" | "family" | "large";
  readonly floors?: number;
  readonly basement?: boolean;
  readonly basementFloors?: number;
  readonly form?: BuildingForm;
  readonly institutionStyle?: string;
  readonly storefronts?: boolean;
  readonly attic?: boolean;
  readonly yard?: boolean;
  readonly slope?: number;
  readonly clearance?: number;
  readonly roomColumns?: number;
  readonly roomRows?: number;
  readonly urbanGrid?: "6x4";
  readonly streetEntrance?: boolean;
  readonly courtyardEntrance?: boolean;
}

export interface BuildingAsset {
  readonly apiVersion: string;
  readonly family: FamilyId;
  readonly preset: "compact" | "family" | "large";
  readonly seed: number;
  readonly settings: SiteSettings;
  readonly spec: BuildingCatalogEntry;
  readonly model: SiteModel;
  readonly joinery: JoineryData;
  readonly lod1: BuildingPart[];
  readonly lod2: BuildingPart[];
  readonly metrics: {
    readonly widthM: number;
    readonly depthM: number;
    readonly heightM: number;
    readonly floors: number;
    readonly rooms: number;
    readonly parts: number;
    readonly openings: number;
  };
}

function categoryOf(id: FamilyId): BuildingCategory {
  const architectural = ARCHITECTURAL_FAMILIES.find(profile=>profile.id===id);
  if (architectural) return architectural.category;
  if (isDomestic(id)) return "Domestic";
  if (isCivic(id)) return "Civic";
  if (isAuxiliary(id)) return "Auxiliary";
  if (id === "industrial") return "Industrial";
  return "Urban";
}

function formsFor(id: FamilyId): readonly BuildingForm[] {
  if (isArchitecturalFamily(id)) return ["rectangle"];
  if (isCivic(id)) return ["auto", "rectangle", "u", "wide", "oval", "rotunda"];
  if (id === "supertall") return ["stepped", "cross", "ring"];
  if (id === "industrial" || isAuxiliary(id)) return ["rectangle"];
  if (id === "tower") return ["auto", "rectangle", "l", "u", "cross", "ring", "wide", "stepped"];
  return ["auto", "rectangle", "l", "u", "wide", "stepped"];
}

export const BUILDING_CATALOG: readonly BuildingCatalogEntry[] = FAMILIES.map((f) => ({
  family: f.id,
  category: categoryOf(f.id),
  label: f.name,
  description: f.description,
  minFloors: f.min,
  maxFloors: f.max,
  defaultFloors: f.floors,
  belowMin: f.belowMin,
  belowMax: f.belowMax,
  pitchMm: f.pitch,
  frameMm: f.frame,
  slabMm: f.slab,
  supportsStorefronts: isUrban(f.id) || f.id === "hotel",
  supportsInstitutionStyles: isCivic(f.id),
  forms: formsFor(f.id),
}));

export function listBuildings(filter?: {
  category?: BuildingCategory;
  family?: FamilyId;
}): readonly BuildingCatalogEntry[] {
  if (!filter) return BUILDING_CATALOG;
  return BUILDING_CATALOG.filter(
    (entry) =>
      (!filter.category || entry.category === filter.category) &&
      (!filter.family || entry.family === filter.family),
  );
}

export function getBuildingSpec(family: FamilyId): BuildingCatalogEntry {
  const entry = BUILDING_CATALOG.find((item) => item.family === family);
  if (!entry) throw new Error(`Unknown building family: ${family}`);
  return entry;
}

export function getBuildingAsset(
  family: FamilyId,
  seed = 1,
  options: BuildingAssetOptions = {},
): BuildingAsset {
  const spec = getBuildingSpec(family);
  const preset = options.preset ?? "compact";
  const floors = options.floors ?? spec.defaultFloors;
  const basementFloors =
    options.basementFloors ?? (options.basement !== undefined ? Number(options.basement) : spec.belowMin);
  const settings: SiteSettings = {
    ...DEFAULT_SITE,
    family,
    floors,
    basement: basementFloors > 0,
    basementFloors,
    form: options.form ?? (family==="supertall"?"stepped":isCivic(family)?"auto":"rectangle"),
    institutionStyle: isCivic(family) ? (options.institutionStyle ?? "auto") : undefined,
    storefronts: options.storefronts,
    attic: options.attic ?? false,
    yard: options.yard ?? true,
    slope: options.slope ?? 0,
    clearance: options.clearance ?? 350,
    roomColumns: options.roomColumns,
    roomRows: options.roomRows,
    urbanGrid: options.urbanGrid,
    streetEntrance: options.streetEntrance,
    courtyardEntrance: options.courtyardEntrance,
  };
  const model = generateCatalog(preset, seed, settings);
  const joinery = generateJoinery(model);
  const lod1 = proxyParts(model, 1);
  const lod2 = proxyParts(model, 2);
  return {
    apiVersion: API_VERSION,
    family,
    preset,
    seed,
    settings: model.settings,
    spec,
    model,
    joinery,
    lod1,
    lod2,
    metrics: {
      widthM: model.width / 1000,
      depthM: model.depth / 1000,
      heightM: model.height / 1000,
      floors: model.floorCount ?? floors,
      rooms: model.rooms.length,
      parts: model.parts.length,
      openings: joinery.openings.length,
    },
  };
}

export {
  generateCatalog,
  generateJoinery,
  leafMatrix,
  visiblePaneSlice,
  partMatrix,
  frameFinishPlan,
  isFinishedPart,
  compileStaticBatches,
  proxyParts,
  prismGeometry,
  textureRole,
  exteriorWalls,
  interiorFloorZones,
  roomLevel,
  familyProfile,
  FAMILIES,
  FORMS,
  INSTITUTION_STYLES,
  SKYLINE_PRESETS,
  CURTAIN_WALL,
  MINERAL_FACADE,
  DEFAULT_TEXTURES,
  acquireMineralFacadeMaps,
  drapeGeometry,
  buildWindowDrapes,
  rgb,
  srgbToLinear,
  surface,
  joinerySurface,
};
export type { BuildingPart, Vec3, SiteModel, SiteSettings, JoineryData, BuildingForm, FamilyId };
