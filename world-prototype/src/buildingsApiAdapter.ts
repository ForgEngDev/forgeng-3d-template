import * as localBuildingsApi from "../../src/api/buildingsApi.ts";
import type {
  BuildingAsset,
  BuildingAssetOptions,
  BuildingCatalogEntry,
  BuildingCategory,
  BuildingForm,
  FamilyId,
} from "../../src/api/buildingsApi.ts";

export const BUILDINGS_API_VERSION = "1.0.0";
export const BUILDINGS_API_BASE = "https://play.forgeng.dev/buildings/api/v1";
export const BUILDINGS_CATALOG_URL = `${BUILDINGS_API_BASE}/catalog.json`;
export const BUILDINGS_MODULE_URL = `${BUILDINGS_API_BASE}/buildings.esm.js`;
const pinnedRelease=import.meta.env?.VITE_BUILDINGS_RELEASE_ID;

export interface BuildingsCatalogResponse {
  readonly apiVersion: string;
  readonly releaseId?: string;
  readonly createdAt?: string;
  readonly moduleUrl?: string;
  readonly immutableModuleUrl?: string;
  readonly buildings?: readonly BuildingCatalogEntry[];
}

export type BuildingsApiModule = typeof localBuildingsApi;

let activeApi: BuildingsApiModule = localBuildingsApi;
let apiPromise: Promise<BuildingsApiModule> | undefined;

/**
 * Loads the production Buildings Delivery API v1 ESM module.
 * A published Obala build loads the same immutable release used to bake its city.
 * Development builds resolve the current public catalog.
 */
export function loadBuildingsApi(): Promise<BuildingsApiModule> {
  if (!apiPromise) {
    apiPromise = (async () => {
      let moduleUrl = BUILDINGS_MODULE_URL;
      if(pinnedRelease){
        if(!/^\d{8}T\d{6}Z-[a-f0-9]{12}$/.test(pinnedRelease))throw new Error("Invalid Buildings release ID");
        moduleUrl=new URL(`/buildings/releases/${pinnedRelease}/api/v1/buildings.esm.js`,BUILDINGS_API_BASE).href;
      }else{
        try {
          const response = await fetch(BUILDINGS_CATALOG_URL, { cache: "default" });
          if (response.ok) {
            const catalog = (await response.json()) as BuildingsCatalogResponse;
            if (
              typeof catalog.immutableModuleUrl === "string" &&
              catalog.immutableModuleUrl.startsWith("https://")
            ) {
              moduleUrl = catalog.immutableModuleUrl;
            }
          }
        } catch {
          // Use the canonical v1 module if catalog lookup fails.
        }
      }
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BuildingsApiModule;
      if(mod.API_VERSION!==BUILDINGS_API_VERSION)throw new Error(`Expected Buildings API ${BUILDINGS_API_VERSION}, received ${mod.API_VERSION}`);
      activeApi = mod;
      return mod;
    })().catch((error) => {
      apiPromise = undefined;
      throw error;
    });
  }
  return apiPromise;
}

/** Returns the loaded remote Buildings Delivery API v1 module when available,
 * or the bundled workspace API during offline/synchronous baking and tests. */
export function getBuildingsApi(): BuildingsApiModule {
  return activeApi;
}

export function setBuildingsApi(api: BuildingsApiModule): void {
  activeApi = api;
}

export type {
  BuildingAsset,
  BuildingAssetOptions,
  BuildingCatalogEntry,
  BuildingCategory,
  BuildingForm,
  FamilyId,
};
