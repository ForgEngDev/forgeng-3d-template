import type {TurnSignal} from "./turnSignals.ts";
import {vehicleLampState} from "./vehicleLampState.ts";
import {steerAngle,wheelMatrix,type WheelMotion} from "./wheelMotion.ts";
import type { GeometryData, InstancedMesh, Scene, SpotLight } from "forgeng";
import { setInstance, setInstanceMatrix } from "../../src/scene/instances.ts";
import { rgb } from "../../src/scene/materials.ts";
import {roadBeamProfile,roadBeamSlope,type RoadLightSolids} from "./headlampOcclusion.ts";
import type {V3} from "./contracts.ts";

export const VEHICLES_API_VERSION = "1.5.0";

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
  | "van"
  | "ambulance"
  | "scooter"
  | "boxTruck"
  | "fireEngine"
  | "carFerry"
  | "helicopter"
  | "bayBoat"
  | "touristShip"
  | "cargoShip"
  | "tanker"
  | "islandPlane"
  | "airliner";

export type VehicleAssetMode = "traffic" | "hero";
export type VehicleLod = "near" | "mid" | "far";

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

interface WheelMount {
  readonly pivot: V3;
  readonly steers: boolean;
}

interface PackedVehicleWheels {
  readonly radius: number;
  readonly rotating: PackedVehicleMesh;
  readonly caliper: PackedVehicleMesh | null;
  readonly mounts: readonly WheelMount[];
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
  readonly wheels?: readonly PackedVehicleWheels[];
  readonly totalTriangles: number;
  readonly totalVertices: number;
}

export interface VehicleMaterialController {
  apply(mesh: InstancedMesh, hasLenses?: boolean, hasGlass?: boolean): void;
  setLights(on: boolean): void;
  setBrakeLights(on: boolean): void;
  setTurnSignals(left: boolean, right: boolean): void;
  destroy(): void;
}

export interface VehiclesApiModule {
  readonly API_VERSION: string;
  readonly VEHICLE_CATALOG: readonly VehicleCatalogEntry[];
  listVehicles(filter?: { category?: VehicleCategory; brand?: string; kind?: VehicleKind }): readonly VehicleCatalogEntry[];
  getVehicleSpec(kind: VehicleKind): VehicleCatalogEntry;
  getVehicleAsset(kind: VehicleKind, seed?: number, options?: { mode?: VehicleAssetMode; animateWheels?: boolean; lod?: VehicleLod }): VehicleAsset;
  createVehicleMaterials(device: GPUDevice): VehicleMaterialController;
  rgb(hex: string): [number, number, number];
  vehicleFinishUv(finish: "brakeLamp" | "turnSignalLeft" | "turnSignalRight"): number;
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
  van: [11, 23],
  ambulance: [11, 23],
  scooter: [11, 23],
  boxTruck: [11, 23],
  fireEngine: [11, 23],
  carFerry: [11],
  helicopter: [11],
  bayBoat: [11, 23],
  touristShip: [11, 23],
  cargoShip: [11, 23],
  tanker: [11, 23],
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

/** Loads the Vehicles API from the verified release packaged with Obala. */
export function loadVehiclesApi(): Promise<VehiclesApiModule> {
  if (!apiPromise) {
    apiPromise = import("./vendor/vehicles/vehicles.esm.js").then((api) => {
      if (api.API_VERSION !== VEHICLES_API_VERSION) {
        throw new Error(`Expected Vehicles API ${VEHICLES_API_VERSION}, received ${api.API_VERSION}`);
      }
      return api as VehiclesApiModule;
    }).catch((error) => {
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

interface VehicleWheelBatch {
  readonly rotating: VehicleBatchSlot;
  readonly caliper?: VehicleBatchSlot;
  readonly mounts: readonly WheelMount[];
  readonly steered: readonly WheelMount[];
  readonly radius: number;
}

export interface VehicleModelBatch {
  readonly kind: VehicleKind;
  readonly seed: number;
  readonly asset: VehicleAsset;
  readonly details: VehicleBatchSlot;
  readonly paint?: VehicleBatchSlot;
  readonly glass?: VehicleBatchSlot;
  readonly lampStates?: Uint8Array;
  readonly wheels: readonly VehicleWheelBatch[];
  readonly wheelbase: number;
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
  setRoadBeamProfile(data: Float32Array): void;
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

type TrafficDetails = InstancedMesh & {
  setInstanceColor(index:number,r:number,g:number,b:number,a:number):void;
};

type RoadBeam={light:HeadlampSpot;profile:Float32Array};

interface VehicleLightRig {
  main: RoadBeam;
  second?: RoadBeam;
}

export const vehicleBeamVisibilityDistance=850;
const detailedBeamDistance=45;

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
 * tunnel cover, emissive vehicle lenses, and front headlamp beams after dark.
 */
export class ObalaVehicleAdapter {
  private readonly api:VehiclesApiModule;
  private readonly scene:Scene;
  private readonly registerMesh:RegisterVehicleMesh;
  private readonly materials: VehicleMaterialController;
  private trafficLampMaterials?: VehicleMaterialController;
  private readonly defaultPaintRgba = new Map<VehicleKind, [number, number, number, number]>();
  private readonly headlampSpecs = new Map<VehicleKind, HeadlampBeamSpec | null>();
  private readonly lightRigs: VehicleLightRig[] = [];
  private readonly wheelPose = new Float32Array(16);
  private assetPreparationMs=0;
  private roadSolids:RoadLightSolids=()=>[];
  private lightsOn = false;

  constructor(
    api:VehiclesApiModule,
    scene:Scene,
    registerMesh:RegisterVehicleMesh,
  ) {
    this.api=api;
    this.scene=scene;
    this.registerMesh=registerMesh;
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

  getAsset(kind: VehicleKind, seed: number, animateWheels = false, lod: VehicleLod = "near"): VehicleAsset {
    return this.api.getVehicleAsset(kind, seed, { mode: "traffic", animateWheels, lod });
  }

  get modelPreparationMs(){return this.assetPreparationMs;}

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
      glassCapacity?: number;
      castShadows?: boolean;
      trafficLights?: boolean;
      lights?: boolean;
      animateWheels?: boolean;
      lod?: VehicleLod;
      asset?: VehicleAsset;
    } = {},
  ): Promise<VehicleModelBatch | undefined> {
    const started=performance.now();
    const lod = options.lod ?? "near";
    const asset = options.asset ?? this.getAsset(kind, seed, lod === "near" && !!options.animateWheels, lod);
    this.assetPreparationMs+=performance.now()-started;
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
    const capacity = options.capacity ?? matrices?.length ?? 0;
    const lampStates = options.trafficLights ? new Uint8Array(capacity) : undefined;
    if (lampStates) {
      if (!this.trafficLampMaterials) {
        this.trafficLampMaterials = this.api.createVehicleMaterials(this.scene.getEngine().getDevice());
        this.trafficLampMaterials.setBrakeLights(true);
        this.trafficLampMaterials.setTurnSignals(true, true);
        this.trafficLampMaterials.setLights(this.lightsOn);
      }
      this.trafficLampMaterials.apply(details.mesh, true, false);
      if (matrices) {
        const state = vehicleLampState(false);
        lampStates.fill(state);
        const mesh = details.mesh as TrafficDetails;
        for (let slot = 0; slot < matrices.length; slot++) mesh.setInstanceColor(slot, 1, 1, 1, state);
      }
    } else {
      this.materials.apply(details.mesh, options.lights ?? true, false);
    }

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

    const glass=await this.createGlassBatch(asset,matrices,options.glassCapacity??options.capacity);

    if (this.lightsOn) this.materials.setLights(true);

    const wheels: VehicleWheelBatch[] = [];
    const axlePositions: number[] = [];
    for (const { rotating, caliper, mounts, radius } of asset.wheels ?? []) {
      const steered = mounts.filter((mount) => mount.steers);
      const mountMatrices = (subset: readonly WheelMount[]) => matrices?.flatMap((body) =>
        subset.map(({ pivot }) => wheelMatrix(new Float32Array(16), body, pivot, 0, 0)));
      const tyres = await this.registerMesh(rotating as unknown as GeometryData, mountMatrices(mounts),
        undefined, false, deferred, capacity * mounts.length);
      if (!tyres) return undefined;
      this.materials.apply(tyres.mesh, false, false);
      const frontCaliper = caliper && steered.length
        ? await this.registerMesh(caliper as unknown as GeometryData, mountMatrices(steered),
          undefined, false, deferred, capacity * steered.length) : undefined;
      if (caliper && steered.length && !frontCaliper) return undefined;
      if (frontCaliper) this.materials.apply(frontCaliper.mesh, false, false);
      wheels.push({ rotating: tyres, caliper: frontCaliper, mounts, steered, radius });
      axlePositions.push(...mounts.map(({ pivot }) => pivot[0]));
    }
    const wheelbase = axlePositions.length ? Math.max(...axlePositions) - Math.min(...axlePositions) : 0;
    return { kind, seed, asset, details, paint, glass, lampStates, wheels, wheelbase };
  }

  // Keep the transparent render batches ordered separately even when opaque geometry is shared.
  async createGlassBatch(asset:VehicleAsset,matrices?:Float32Array[],capacity?:number){
    const deferred=capacity!==undefined;
    if (asset.body.glass && asset.body.glass.positions.length > 0) {
      // Strip dark vertex colors and apply the same translucent ClearGlass PBR material as the Vehicles generator.
      const glassGeom = {
        positions: asset.body.glass.positions,
        normals: asset.body.glass.normals,
        uvs: asset.body.glass.uvs,
        indices: asset.body.glass.indices,
        skipTangentGeneration: true,
      } as unknown as GeometryData;
      const glass = await this.registerMesh(
        glassGeom,
        matrices,
        undefined,
        false,
        deferred,
        capacity,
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
      return glass;
    }
  }

  private placeWheels(batch: VehicleModelBatch, slot: number, body: Float32Array,
    motion: WheelMotion | undefined, initialize: boolean) {
    for (const wheel of batch.wheels) {
      const roll = -(motion?.distance ?? 0) % (2 * Math.PI * wheel.radius) / wheel.radius;
      let caliperSlot = slot * wheel.steered.length;
      for (let i = 0; i < wheel.mounts.length; i++) {
        const { pivot, steers } = wheel.mounts[i];
        const angle = steers ? steerAngle(motion?.curvature ?? 0, batch.wheelbase, pivot[2]) : 0;
        const index = slot * wheel.mounts.length + i;
        wheelMatrix(this.wheelPose, body, pivot, angle, roll);
        if (initialize) setInstance(wheel.rotating.mesh, index, this.wheelPose, WHITE_RGBA);
        else setInstanceMatrix(wheel.rotating.mesh, index, this.wheelPose);
        if (steers && wheel.caliper) {
          wheelMatrix(this.wheelPose, body, pivot, angle, 0);
          if (initialize) setInstance(wheel.caliper.mesh, caliperSlot, this.wheelPose, WHITE_RGBA);
          else setInstanceMatrix(wheel.caliper.mesh, caliperSlot, this.wheelPose);
          caliperSlot++;
        }
      }
    }
  }

  /** Writes a vehicle's world transform (and optional paint color) to all sub-meshes of its batch. */
  setInstancePose(
    batch: VehicleModelBatch,
    slot: number,
    matrix: Float32Array,
    paintColor?: readonly number[],
    motion?: WheelMotion,
    glassSlot=slot,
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
      setInstanceMatrix(batch.glass.mesh, glassSlot, matrix);
    }
    this.placeWheels(batch, slot, matrix, motion, false);
  }

  /** Initializes an instance slot in a deferred/dynamic batch (setting matrix + colors on all sub-meshes). */
  writeDynamicSlot(
    batch: VehicleModelBatch,
    slot: number,
    matrix: Float32Array,
    paintColor: readonly number[],
    motion?: WheelMotion,
    braking?: boolean,
    signal?: TurnSignal,
    glassSlot=slot,
  ) {
    if (batch.lampStates) {
      setInstanceMatrix(batch.details.mesh, slot, matrix);
      this.setTrafficLamps(batch, slot, braking, signal);
    } else {
      setInstance(batch.details.mesh, slot, matrix, WHITE_RGBA);
    }
    if (batch.paint) {
      setInstance(batch.paint.mesh, slot, matrix, paintColor);
    }
    if (batch.glass) {
      setInstance(batch.glass.mesh, glassSlot, matrix, GLASS_INSTANCE_RGBA);
    }
    this.placeWheels(batch, slot, matrix, motion, true);
  }

  /** Update only a changed lamp state; vertex positions and instance colors stay shared with the body. */
  setTrafficLamps(batch: VehicleModelBatch, slot: number, braking: boolean | undefined, signal?: TurnSignal) {
    const states = batch.lampStates;
    if (!states) return;
    const state = vehicleLampState(braking, signal);
    if (state === states[slot]) return;
    states[slot] = state;
    (batch.details.mesh as TrafficDetails).setInstanceColor(slot, 1, 1, 1, state);
  }

  setLightsOn(on:boolean) {
    this.lightsOn=on;
    this.materials.setLights(on);
    this.trafficLampMaterials?.setLights(on);
    if(!on)this.updateHeadlamps([],false);
  }

  setRoadLightSolids(query:RoadLightSolids){
    this.roadSolids=query;
  }

  private createRoadBeam():RoadBeam {
    const light=this.scene.add.spotLight({
      position:[0,-1000,0],
      direction:[0,-1,0],
      color:[1,.94,.78],
      intensity:0,
      innerAngle:12,
      outerAngle:28,
      range:38,
    }) as HeadlampSpot;
    light.setAttenuation(1,.03,.004);
    light.setShadowParticipation(false);
    light.setEnabled(false);
    return {light,profile:new Float32Array(16)};
  }

  private placeBeam(beam:RoadBeam,m:Float32Array,spec:HeadlampBeamSpec,lateral:number,intensity:number,solids:ReturnType<RoadLightSolids>){
    const origin:V3=[
      m[0]*spec.x+m[4]*spec.y+m[8]*lateral+m[12],
      m[1]*spec.x+m[5]*spec.y+m[9]*lateral+m[13],
      m[2]*spec.x+m[6]*spec.y+m[10]*lateral+m[14],
    ];
    roadBeamProfile(beam.profile,m,origin,spec.y,spec.range,solids);
    const {light}=beam;
    light.setPosition(...origin);
    light.setDirection(m[0],m[1]-roadBeamSlope,m[2]);
    light.setRange(spec.range);
    light.setRoadBeamProfile(beam.profile);
    light.intensity=intensity;
    light.setEnabled(intensity>.01);
  }

  updateHeadlamps(candidates:readonly HeadlampCandidate[],active:boolean,intensityScale=1){
    const maxVehicles=16;
    let used=0,paired=0;
    if(active && candidates.length){
      const sorted=candidates.slice().sort((a,b)=>Number(!!b.priority)-Number(!!a.priority)||a.distanceSq-b.distanceSq);
      for(const candidate of sorted){
        if(used===maxVehicles)break;
        const spec=this.headlampSpec(candidate.kind);
        if(!spec)continue;
        const distance=Math.sqrt(candidate.distanceSq);
        const fade=1-Math.max(0,Math.min(1,(distance-640)/(vehicleBeamVisibilityDistance-640)));
        if(fade<=0&&!candidate.priority)continue;
        const pair=spec.z>.05&&paired<2&&(candidate.priority||distance<detailedBeamDistance);
        const intensity=spec.intensity*(pair?.45:.76)*intensityScale*(candidate.priority?1:fade);
        const m=candidate.matrix;
        const solids=this.roadSolids(m[12],m[14],spec.range+spec.x+3);
        const rig=this.lightRigs[used]??(this.lightRigs[used]={main:this.createRoadBeam()});
        this.placeBeam(rig.main,m,spec,pair?-spec.z:0,intensity,solids);
        if(pair){
          this.placeBeam(rig.second??=this.createRoadBeam(),m,spec,spec.z,intensity,solids);
          paired++;
        }else rig.second?.light.setEnabled(false);
        used++;
      }
    }
    for(let i=used;i<this.lightRigs.length;i++){
      const rig=this.lightRigs[i];
      rig.main.light.setEnabled(false);
      rig.second?.light.setEnabled(false);
    }
  }

  destroy() {
    for (const rig of this.lightRigs) {
      for (const {light} of [rig.main,...(rig.second?[rig.second]:[])]) {
        light.setEnabled(false);
        this.scene.getRenderApi().unregisterLight(light);
      }
    }
    this.lightRigs.length = 0;
    this.materials.destroy();
    this.trafficLampMaterials?.destroy();
  }
}

export async function createObalaVehicleAdapter(
  scene: Scene,
  registerMesh: RegisterVehicleMesh,
): Promise<ObalaVehicleAdapter> {
  const api = await loadVehiclesApi();
  return new ObalaVehicleAdapter(api, scene, registerMesh);
}
