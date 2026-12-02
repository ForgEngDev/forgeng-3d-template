import type { GeometryData, InstancedMesh, Scene, SpotLight } from "forgeng";
import { setInstance, setInstanceMatrix } from "../../src/scene/instances.ts";
import { rgb } from "../../src/scene/materials.ts";

export const VEHICLES_API_VERSION = "1.0.0";
export const VEHICLES_API_BASE = "https://play.forgeng.dev/vehicles/api/v1";
export const VEHICLES_CATALOG_URL = `${VEHICLES_API_BASE}/catalog.json`;
export const VEHICLES_MODULE_URL = `${VEHICLES_API_BASE}/vehicles.esm.js`;

export type VehicleCategory = "Passenger" | "Commercial" | "Maritime" | "Aviation";
export type VehicleKind =
  | "sedan"
  | "coupe"
  | "luxury"
  | "wagon"
  | "hatchback"
  | "suv"
  | "taxi"
  | "police"
  | "bus"
  | "tractor"
  | "trailer"
  | "bayBoat"
  | "touristShip"
  | "cargoShip"
  | "islandPlane"
  | "airliner";

export type VehicleAssetMode = "traffic" | "hero";

export interface PackedVehicleMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly skipTangentGeneration: true;
}

export interface HeadlampBeamSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rearX?: number;
  readonly range: number;
  readonly intensity: number;
}

export interface VehicleCatalogEntry {
  readonly kind: VehicleKind;
  readonly brand: string;
  readonly modelCode: string;
  readonly category: VehicleCategory;
  readonly label: string;
  readonly paintable: boolean;
  readonly defaultPaint: string;
  readonly headlamps?: HeadlampBeamSpec;
}

export interface VehicleCatalogResponse {
  readonly apiVersion: string;
  readonly releaseId?: string;
  readonly moduleUrl?: string;
  readonly immutableModuleUrl?: string;
  readonly vehicles?: readonly VehicleCatalogEntry[];
}

export interface VehicleAsset {
  readonly kind: VehicleKind;
  readonly seed: number;
  readonly mode: VehicleAssetMode;
  readonly spec: VehicleCatalogEntry;
  readonly defaultPaint: string;
  readonly body: {
    readonly details: PackedVehicleMesh;
    readonly paint: PackedVehicleMesh | null;
    readonly glass: PackedVehicleMesh | null;
  };
  readonly totalTriangles: number;
  readonly totalVertices: number;
}

export interface VehicleMaterialController {
  apply(mesh: InstancedMesh, hasLenses?: boolean, hasGlass?: boolean): void;
  setReflection(view: GPUTextureView): void;
  setCovered(covered: boolean): void;
  setLights(on: boolean): void;
  destroy(): void;
}

export interface VehiclesApiModule {
  readonly API_VERSION: string;
  readonly VEHICLE_CATALOG: readonly VehicleCatalogEntry[];
  listVehicles(filter?: { category?: VehicleCategory; brand?: string; kind?: VehicleKind }): readonly VehicleCatalogEntry[];
  getVehicleSpec(kind: VehicleKind): VehicleCatalogEntry;
  getVehicleAsset(kind: VehicleKind, seed?: number, options?: { mode?: VehicleAssetMode }): VehicleAsset;
  createVehicleMaterials(device: GPUDevice): VehicleMaterialController;
  rgb(hex: string): [number, number, number];
}

/** Deterministic seed variants (2-3 per vehicle class) to diversify traffic without exploding draw calls. */
export const VEHICLE_SEEDS: Record<VehicleKind, readonly number[]> = {
  sedan: [11, 23, 37],
  coupe: [11, 23],
  luxury: [11, 23],
  wagon: [11, 23, 37],
  hatchback: [11, 23],
  suv: [11, 23],
  taxi: [11, 23],
  police: [11, 23],
  bus: [11, 23],
  tractor: [11, 23],
  trailer: [11, 23],
  bayBoat: [11, 23],
  touristShip: [11, 23],
  cargoShip: [11, 23],
  islandPlane: [11, 23],
  airliner: [11, 23],
};

/** Passenger car class pools mapped from Obala's existing traffic simulation slots. */
export const SEDAN_FAMILY_KINDS: readonly VehicleKind[] = ["sedan", "coupe", "hatchback", "luxury"];
export const WAGON_FAMILY_KINDS: readonly VehicleKind[] = ["wagon", "suv"];

export const TRAFFIC_PAINT_PALETTE = [
  "#e0ded5",
  "#36465a",
  "#445f74",
  "#a54c3e",
  "#aaaead",
  "#4c6d61",
  "#293035",
  "#c69957",
] as const;

let apiPromise: Promise<VehiclesApiModule> | undefined;

/**
 * Loads the production Vehicles Delivery API v1 ESM module.
 * Resolves `immutableModuleUrl` from `catalog.json` first for maximum HTTP caching,
 * falling back to the stable `vehicles.esm.js` endpoint if catalog lookup fails.
 */
export function loadVehiclesApi(): Promise<VehiclesApiModule> {
  if (!apiPromise) {
    apiPromise = (async () => {
      let moduleUrl = VEHICLES_MODULE_URL;
      try {
        const response = await fetch(VEHICLES_CATALOG_URL, { cache: "default" });
        if (response.ok) {
          const catalog = (await response.json()) as VehicleCatalogResponse;
          if (typeof catalog.immutableModuleUrl === "string" && catalog.immutableModuleUrl.startsWith("https://")) {
            moduleUrl = catalog.immutableModuleUrl;
          }
        }
      } catch {
        // Fall back to the canonical v1 ESM entrypoint.
      }
      return (await import(/* @vite-ignore */ moduleUrl)) as VehiclesApiModule;
    })().catch((error) => {
      apiPromise = undefined;
      throw error;
    });
  }
  return apiPromise;
}

export function pickVehicleSeed(kind: VehicleKind, index: number): number {
  const seeds = VEHICLE_SEEDS[kind];
  return seeds[((index % seeds.length) + seeds.length) % seeds.length];
}

/** Maps a city/motorway "sedan" or "wagon" slot into the full passenger vehicle lineup. */
export function resolvePassengerKind(base: "sedan" | "wagon", index: number): VehicleKind {
  const pool = base === "sedan" ? SEDAN_FAMILY_KINDS : WAGON_FAMILY_KINDS;
  return pool[((index % pool.length) + pool.length) % pool.length];
}

export interface VehicleBatchSlot {
  readonly mesh: InstancedMesh;
  count: number;
}

export interface VehicleModelBatch {
  readonly kind: VehicleKind;
  readonly seed: number;
  readonly asset: VehicleAsset;
  readonly details: VehicleBatchSlot;
  readonly paint?: VehicleBatchSlot;
  readonly glass?: VehicleBatchSlot;
}

export type RegisterVehicleMesh = (
  geometry: GeometryData,
  matrices?: Float32Array[],
  colors?: string[],
  castShadows?: boolean,
  deferred?: boolean,
  capacity?: number,
) => Promise<VehicleBatchSlot | undefined>;

const WHITE_RGBA = [1, 1, 1, 1] as const;
// Matches ClearGlass alpha (0.56) from the Vehicles generator.
const GLASS_INSTANCE_RGBA = [1, 1, 1, 0.56] as const;

type HeadlampSpot = SpotLight & {
  setEnabled(on: boolean): void;
  setShadowParticipation(on: boolean): void;
};

type ClearGlassMesh = InstancedMesh & {
  setTransparent(on: boolean): void;
  setAlphaCutoff(cutoff: number): void;
  refreshMaterialBindings?: () => void;
};

type ClearGlassMaterial = {
  setAlbedo(r: number, g: number, b: number, a: number): void;
  setRoughness(v: number): void;
  setMetallic?(v: number): void;
  setIOR?(v: number): void;
  setTransmission?(v: number): void;
};

interface VehicleLightRig {
  left: HeadlampSpot;
  right: HeadlampSpot;
  rear: HeadlampSpot;
}

export interface HeadlampCandidate {
  readonly kind: VehicleKind;
  readonly matrix: Float32Array;
  readonly distanceSq: number;
  readonly priority?: boolean;
}

/**
 * Clean Obala adapter around Vehicles Delivery API v1.
 * Creates GPU-instanced batches (`details` + `paint` + translucent `ClearGlass` `glass`) from
 * `getVehicleAsset(..., { mode: "traffic" })`, binds PBR vehicle finishes, city reflections,
 * tunnel cover, day/night emissive lenses, and twin front + rear red SpotLight rigs after dark.
 */
export class ObalaVehicleAdapter {
  private readonly materials: VehicleMaterialController;
  private readonly defaultPaintRgba = new Map<VehicleKind, [number, number, number, number]>();
  private readonly headlampSpecs = new Map<VehicleKind, HeadlampBeamSpec | null>();
  private readonly lightRigs: VehicleLightRig[] = [];
  private lightsOn = false;

  constructor(
    private readonly api: VehiclesApiModule,
    private readonly scene: Scene,
    private readonly registerMesh: RegisterVehicleMesh,
  ) {
    this.materials = api.createVehicleMaterials(scene.getEngine().getDevice());
  }

  private headlampSpec(kind: VehicleKind): HeadlampBeamSpec | null {
    let cached = this.headlampSpecs.get(kind);
    if (cached === undefined) {
      cached = this.api.getVehicleSpec(kind)?.headlamps ?? null;
      this.headlampSpecs.set(kind, cached);
    }
    return cached;
  }

  getAsset(kind: VehicleKind, seed: number): VehicleAsset {
    return this.api.getVehicleAsset(kind, seed, { mode: "traffic" });
  }

  paintRgba(hex: string): [number, number, number, number] {
    const [r, g, b] = rgb(hex);
    return [r, g, b, 1];
  }

  defaultPaintColor(kind: VehicleKind, seed = 11): [number, number, number, number] {
    let cached = this.defaultPaintRgba.get(kind);
    if (!cached) {
      const asset = this.getAsset(kind, seed);
      cached = this.paintRgba(asset.defaultPaint);
      this.defaultPaintRgba.set(kind, cached);
    }
    return cached;
  }

  /**
   * Builds GPU-instanced sub-meshes (`details`, optional `paint`, optional `glass`) for a `(kind, seed)` variant.
   * All models follow Obala's convention: local +X forward, y = 0 at tyre contact / waterline.
   */
  async createModelBatch(
    kind: VehicleKind,
    seed: number,
    options: {
      matrices?: Float32Array[];
      paints?: string[];
      capacity?: number;
      castShadows?: boolean;
    } = {},
  ): Promise<VehicleModelBatch | undefined> {
    const asset = this.getAsset(kind, seed);
    const castShadows = options.castShadows ?? true;
    const deferred = options.capacity !== undefined;
    const matrices = options.matrices;
    const defaultPaint = asset.defaultPaint;
    const paintColors =
      options.paints ?? (matrices ? matrices.map(() => defaultPaint) : undefined);

    const details = await this.registerMesh(
      asset.body.details as unknown as GeometryData,
      matrices,
      undefined,
      castShadows,
      deferred,
      options.capacity,
    );
    if (!details) return undefined;
    this.materials.apply(details.mesh, true, true);

    let paint: VehicleBatchSlot | undefined;
    if (asset.body.paint) {
      paint = await this.registerMesh(
        asset.body.paint as unknown as GeometryData,
        matrices,
        paintColors,
        castShadows,
        deferred,
        options.capacity,
      );
      if (paint) this.materials.apply(paint.mesh, false, false);
    }

    let glass: VehicleBatchSlot | undefined;
    if (asset.body.glass && asset.body.glass.positions.length > 0) {
      // Strip dark vertex colors and apply the same translucent ClearGlass PBR material as the Vehicles generator.
      const glassGeom = {
        positions: asset.body.glass.positions,
        normals: asset.body.glass.normals,
        uvs: asset.body.glass.uvs,
        indices: asset.body.glass.indices,
        skipTangentGeneration: true,
      } as unknown as GeometryData;
      glass = await this.registerMesh(
        glassGeom,
        matrices,
        undefined,
        false,
        deferred,
        options.capacity,
      );
      if (glass) {
        const mesh = glass.mesh as ClearGlassMesh;
        mesh.setTransparent(true);
        mesh.setAlphaCutoff(0);
        const mat = mesh.getMaterial() as ClearGlassMaterial;
        mat.setAlbedo(0.09, 0.14, 0.19, 0.56);
        mat.setRoughness(0.045);
        mat.setMetallic?.(0.08);
        mat.setIOR?.(1.52);
        mat.setTransmission?.(0.44);
        mesh.refreshMaterialBindings?.();
        if (!deferred && matrices) {
          for (let i = 0; i < matrices.length; i++) {
            setInstance(glass.mesh, i, matrices[i], GLASS_INSTANCE_RGBA);
          }
        }
      }
    }

    if (this.lightsOn) this.materials.setLights(true);

    return { kind, seed, asset, details, paint, glass };
  }

  /** Writes a vehicle's world transform (and optional paint color) to all sub-meshes of its batch. */
  setInstancePose(
    batch: VehicleModelBatch,
    slot: number,
    matrix: Float32Array,
    paintColor?: readonly number[],
  ) {
    setInstanceMatrix(batch.details.mesh, slot, matrix);
    if (batch.paint) {
      if (paintColor) {
        setInstance(batch.paint.mesh, slot, matrix, paintColor);
      } else {
        setInstanceMatrix(batch.paint.mesh, slot, matrix);
      }
    }
    if (batch.glass) {
      setInstanceMatrix(batch.glass.mesh, slot, matrix);
    }
  }

  /** Initializes an instance slot in a deferred/dynamic batch (setting matrix + colors on all sub-meshes). */
  writeDynamicSlot(
    batch: VehicleModelBatch,
    slot: number,
    matrix: Float32Array,
    paintColor: readonly number[],
  ) {
    setInstance(batch.details.mesh, slot, matrix, WHITE_RGBA);
    if (batch.paint) {
      setInstance(batch.paint.mesh, slot, matrix, paintColor);
    }
    if (batch.glass) {
      setInstance(batch.glass.mesh, slot, matrix, GLASS_INSTANCE_RGBA);
    }
  }

  setLightsOn(on: boolean) {
    this.lightsOn = on;
    this.materials.setLights(on);
    if (!on) {
      for (const rig of this.lightRigs) {
        rig.left.setEnabled(false);
        rig.right.setEnabled(false);
        rig.rear.setEnabled(false);
      }
    }
  }

  private createSpot(color: [number, number, number], innerAngle: number, outerAngle: number, range: number): HeadlampSpot {
    const light = this.scene.add.spotLight({
      position: [0, -1000, 0],
      direction: [0, -1, 0],
      color,
      intensity: 0,
      innerAngle,
      outerAngle,
      range,
    }) as HeadlampSpot;
    light.setAttenuation(1, 0.03, 0.004);
    light.setShadowParticipation(false);
    light.setEnabled(false);
    return light;
  }

  /**
   * Projects twin front headlamp SpotLights (left & right) AND a rear red tail-light SpotLight
   * for the closest nearby vehicles after dark, matching the Vehicles generator's exact light rig.
   */
  updateHeadlamps(candidates: readonly HeadlampCandidate[], active: boolean, intensityScale = 1) {
    if (!active || !candidates.length) {
      for (const rig of this.lightRigs) {
        rig.left.setEnabled(false);
        rig.right.setEnabled(false);
        rig.rear.setEnabled(false);
      }
      return;
    }
    const maxVehicles = 6;
    const sorted = candidates
      .slice()
      .sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || a.distanceSq - b.distanceSq);
    let used = 0;
    const placeSpot = (
      light: HeadlampSpot,
      m: Float32Array,
      lx: number,
      ly: number,
      lz: number,
      ldx: number,
      ldy: number,
      ldz: number,
      range: number,
      intensity: number,
    ) => {
      const px = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
      const py = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
      const pz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
      let dx = m[0] * ldx + m[4] * ldy + m[8] * ldz;
      let dy = m[1] * ldx + m[5] * ldy + m[9] * ldz;
      let dz = m[2] * ldx + m[6] * ldy + m[10] * ldz;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
      light.setPosition(px, py, pz);
      light.setDirection(dx, dy, dz);
      light.setRange(range);
      light.intensity = intensity;
      light.setEnabled(intensity > 0.01);
    };
    for (const candidate of sorted) {
      if (used >= maxVehicles) break;
      const spec = this.headlampSpec(candidate.kind);
      if (!spec) continue;
      let rig = this.lightRigs[used];
      if (!rig) {
        rig = {
          left: this.createSpot([1.0, 0.94, 0.78], 14, 34, 38),
          right: this.createSpot([1.0, 0.94, 0.78], 14, 34, 38),
          rear: this.createSpot([1.0, 0.14, 0.16], 20, 46, 9),
        };
        this.lightRigs.push(rig);
      }
      const m = candidate.matrix;
      const single = spec.z <= 0.05;
      const frontIntensity = spec.intensity * 0.45 * intensityScale;
      // Twin left & right headlamps (matching Vehicles generator syncBeams)
      placeSpot(rig.left, m, spec.x, spec.y, single ? 0 : -spec.z, 0.94, -0.28, single ? 0 : -0.06, spec.range, frontIntensity);
      if (single) {
        rig.right.setEnabled(false);
      } else {
        placeSpot(rig.right, m, spec.x, spec.y, spec.z, 0.94, -0.28, 0.06, spec.range, frontIntensity);
      }
      // Rear crimson-red tail-light spill onto asphalt behind the vehicle
      if (typeof spec.rearX === "number") {
        placeSpot(rig.rear, m, spec.rearX - 0.1, Math.max(0.7, spec.y + 0.14), 0, -0.9, -0.44, 0, 9, 9.5 * intensityScale);
      } else {
        rig.rear.setEnabled(false);
      }
      used++;
    }
    for (let i = used; i < this.lightRigs.length; i++) {
      this.lightRigs[i].left.setEnabled(false);
      this.lightRigs[i].right.setEnabled(false);
      this.lightRigs[i].rear.setEnabled(false);
    }
  }

  setReflection(view: GPUTextureView) {
    this.materials.setReflection(view);
  }

  setCovered(covered: boolean) {
    this.materials.setCovered(covered);
  }

  destroy() {
    for (const rig of this.lightRigs) {
      for (const light of [rig.left, rig.right, rig.rear]) {
        light.setEnabled(false);
        this.scene.getRenderApi().unregisterLight(light);
      }
    }
    this.lightRigs.length = 0;
    this.materials.destroy();
  }
}

export async function createObalaVehicleAdapter(
  scene: Scene,
  registerMesh: RegisterVehicleMesh,
): Promise<ObalaVehicleAdapter> {
  const api = await loadVehiclesApi();
  return new ObalaVehicleAdapter(api, scene, registerMesh);
}
