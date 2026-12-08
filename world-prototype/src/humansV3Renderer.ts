import type {Scene} from "forgeng";
import type {OutsideSphere} from "./cameraFrustum.ts";
import type {CapeWalker} from "./capeCrossingWalkers.ts";
import type {BenchSpot} from "./cityStreetLife.ts";
import type {Stop} from "./cityStreetFixtures.ts";
import type {V3} from "./contracts.ts";
import {daylight, type SolarState} from "./sunlight.ts";
import type {TimeOfDay} from "./streetLighting.ts";
import type {VehicleKind} from "./vehicleAdapter.ts";
import type {QualityTier} from "./qualityProfile.ts";

export const HUMANS_V3_API_BASE = "https://play.forgeng.dev/humans/api/v1/";
export const HUMANS_V3_MODULE_URL =
  (import.meta.env.VITE_HUMANS_V3_URL as string | undefined) ||
  `${HUMANS_V3_API_BASE}humans.esm.mjs`;

type HumanKind = "adult-male" | "adult-female";
type BodyType = "average" | "heavy" | "slim" | "muscular";
type AgeGroup = "young" | "middle" | "old";

interface SkinnedPartRaw {
  vertexCount: number;
  indexCount: number;
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  uvs: Float32Array | null;
  boneIds: Uint8Array;
  boneWeights: Uint8Array;
  morphHeavy?: Int8Array;
  morphSlim?: Int8Array;
  morphMuscular?: Int8Array;
  morphOld?: Int8Array;
  morphRange?: number;
  indices: Uint32Array;
  hasMorphs?: boolean;
}

interface SkinnedAssetRaw {
  kind: HumanKind;
  boneCount: number;
  parts: Record<string, SkinnedPartRaw>;
  bytes: number;
}

interface AnimController {
  readonly kind: HumanKind;
  readonly clipId: string;
  readonly time: number;
  readonly phase: number;
  readonly transitioning: boolean;
  reset(nextClipId: string, startTime?: number): void;
  transitionTo(
    nextClipId: string,
    overrides?: {duration?: number; autoGenderWalk?: boolean; waitForExitWindow?: boolean; maxWaitSec?: number; phaseMatch?: boolean},
  ): unknown;
  setLookTarget(targetPos: readonly [number, number, number] | null, options?: {weight?: number; bodyFollow?: number; speed?: number}): void;
  clearLookTarget(): void;
  update(
    dt: number,
    outMatrices: Float32Array,
    opts?: {
      inPlace?: boolean;
      postureStoop?: number;
      heightScale?: number;
      heavyWeight?: number;
      muscularWeight?: number;
      charPos?: readonly [number, number, number];
      charYaw?: number;
      leftHandIK?: {target: readonly [number, number, number]; weight?: number; grip?: string; role?: string} | null;
      rightHandIK?: {target: readonly [number, number, number]; weight?: number; grip?: string; role?: string} | null;
      steeringIK?: Record<string, unknown> | null;
      playbackRate?: number;
    },
  ): {
    headPos: [number, number, number];
    leftHandPos: [number, number, number];
    rightHandPos: [number, number, number];
    lookYaw: number;
    lookPitch: number;
  };
}

interface VozilaRig {
  kind: string;
  seatId: string;
  role: "driver" | "passenger";
  seatOriginInVozila: [number, number, number];
  seatHeightOffsetY: number;
  clips: {openDoor: string | null; enter: string; sitOrDrive: string; exit: string};
  steering: Record<string, unknown> | null;
}

interface HumansV3Api {
  API_VERSION: string;
  HUMAN_BODY_PRESETS: Record<BodyType, {label: string; morph: readonly [number, number, number]}>;
  HUMAN_AGE_PRESETS: Record<AgeGroup, {label: string; oldMorph: number; postureStoop: number; heightScale: number; skinAge: number}>;
  HUMAN_MATERIAL_MAPS: Record<"skin" | "cotton" | "denim", {color: string; finish: string}>;
  HUMAN_GROOM_TEXTURES: Record<string, string>;
  getHumanSkinnedAsset(kind?: HumanKind, signal?: AbortSignal): Promise<SkinnedAssetRaw>;
  getHumanSkinnedPack(kind?: HumanKind, packName?: string, signal?: AbortSignal): Promise<SkinnedAssetRaw>;
  getHumanAnimations(signal?: AbortSignal): Promise<{boneCount: number; bytes: number; clips: Record<string, unknown>}>;
  createHumanAnimController(animLib: unknown, kind: HumanKind, initialClip?: string): AnimController;
  getVozilaVehicleRig(kind?: string, seatId?: string): VozilaRig;
}

export interface VehicleDriverSample {
  id: number;
  kind: VehicleKind;
  matrix: Float32Array;
  curvature: number;
  distSq: number;
  /** Non-zero while a city bus is dwelling at a bus stop to board/alight passengers (s). */
  dwell?: number;
}

export interface HumansV3Controller {
  readonly ready: boolean;
  setTime(time: TimeOfDay): void;
  setSolar(solar?: SolarState): void;
  setWind(strength: number): void;
  setVisible(visible: boolean): void;
  update(
    nowSec: number,
    eye: ArrayLike<number>,
    outside: OutsideSphere,
    occ: ((x: number, topY: number, z: number, radius: number) => boolean) | undefined,
    walkers: readonly CapeWalker[],
    floorAt: (x: number, z: number, hintY: number) => number,
    drivers: readonly VehicleDriverSample[],
  ): void;
  stats(): {characters: number; draws: number; triangles: number};
  /** Static sidewalk positions occupied by conversing social pairs & waiting bus commuters for pedestrian avoidance. */
  socialObstacles(): {x: number; z: number; r: number}[];
  destroy(): void;
}

interface PartGpu {
  posBuf: GPUBuffer;
  nrmBuf: GPUBuffer;
  colBuf: GPUBuffer;
  uvBuf: GPUBuffer;
  skinBuf: GPUBuffer;
  morphBuf: GPUBuffer;
  idxBuf: GPUBuffer;
  count: number;
  hasUv: boolean;
  morphRange: number;
}

interface OutfitPreset {
  archetype: "casual" | "business" | "street" | "sport" | "runner" | "worker" | "police" | "soldier";
  top?: string;
  topTex?: string;
  bot?: string;
  botTex?: string;
  full?: string;
  fullTex?: string;
  packs: readonly string[];
  arms: boolean;
  neutralTop: boolean;
  topCol: keyof typeof TOP_COLORS;
  botCol: keyof typeof BOT_COLORS;
  shoe: keyof typeof SHOE_CATALOG;
  hg: string;
  eye: "none" | "glasses" | "sunglasses";
  hair: string;
  facial?: "none" | "stubble" | "beard" | "moustache";
}

interface CharacterStyle {
  kind: HumanKind;
  preset: OutfitPreset;
  bodyType: BodyType;
  ageGroup: AgeGroup;
  skinTone: keyof typeof MPFB_SKIN_GRADE;
  hairColor: keyof typeof HAIR_COLORS;
  topTint: readonly number[];
  botTint: readonly number[];
  hair: string;
  facial: "none" | "stubble" | "beard" | "moustache";
  idleClip: string;
  walkClip: string;
  isRunner: boolean;
}

const MPFB_SKIN_GRADE = {
  light: [1.0, 0.9, 0.84, 1],
  warm: [0.98, 0.8, 0.66, 1],
  tan: [0.86, 0.65, 0.5, 1],
  brown: [0.78, 0.62, 0.52, 1],
  deep: [0.58, 0.44, 0.36, 1],
} as const;

const HAIR_COLORS = {
  brown: [0.14, 0.085, 0.052, 1],
  chestnut: [0.24, 0.115, 0.058, 1],
  black: [0.055, 0.048, 0.045, 1],
  blonde: [0.48, 0.34, 0.17, 1],
  grey: [0.23, 0.23, 0.24, 1],
} as const;

const TOP_COLORS = {
  orig: [1, 1, 1, 0],
  white: [0.92, 0.92, 0.9, 0.95],
  black: [0.065, 0.068, 0.075, 0.96],
  navy: [0.065, 0.115, 0.24, 0.95],
  olive: [0.145, 0.195, 0.115, 0.95],
  burgundy: [0.28, 0.065, 0.08, 0.95],
  sand: [0.52, 0.43, 0.31, 0.94],
  sky: [0.24, 0.42, 0.64, 0.94],
  rose: [0.6, 0.3, 0.35, 0.94],
  hivis: [0.88, 0.84, 0.04, 0.96],
  orange: [0.92, 0.28, 0.02, 0.96],
} as const;

const BOT_COLORS = {
  orig: [1, 1, 1, 0],
  indigo: [0.065, 0.105, 0.21, 0.95],
  lightdenim: [0.27, 0.39, 0.56, 0.94],
  black: [0.055, 0.06, 0.068, 0.96],
  charcoal: [0.14, 0.15, 0.165, 0.95],
  khaki: [0.42, 0.35, 0.24, 0.95],
  olive: [0.145, 0.18, 0.115, 0.95],
  navy: [0.065, 0.11, 0.23, 0.95],
} as const;

const HG_COLORS: Record<string, readonly number[]> = {
  orig: [1, 1, 1, 0],
  black: [0.06, 0.065, 0.072, 0.98],
  burgundy: [0.28, 0.055, 0.075, 0.98],
  navy: [0.065, 0.11, 0.24, 0.98],
  olive: [0.2, 0.26, 0.14, 0.78],
  white: [0.92, 0.92, 0.9, 0.96],
  yellow: [0.94, 0.72, 0.03, 1.0],
  orange: [0.95, 0.26, 0.02, 1.0],
};

const SHOE_CATALOG = {
  "sneakers-white": {pack: "wardrobe", mesh: "sneakers", tex: "shoe-sneakers-white", normTex: "shoe-sneakers", leather: false},
  "sneakers-navy": {pack: "wardrobe", mesh: "sneakers", tex: "shoe-sneakers-navy", normTex: "shoe-sneakers", leather: false},
  runner: {pack: "shoes-extra", mesh: "runner", tex: "shoe-runner", normTex: "shoe-runner", leather: false},
  street_kick: {pack: "shoes-extra", mesh: "street_kick", tex: "shoe-street_kick", normTex: "shoe-street_kick", leather: false},
  "oxfords-brown": {pack: "wardrobe", mesh: "oxfords", tex: "shoe-oxfords-brown", normTex: "shoe-oxfords", leather: true},
  "oxfords-black": {pack: "wardrobe", mesh: "oxfords", tex: "shoe-oxfords-black", normTex: "shoe-oxfords", leather: true},
  boots: {pack: "shoes-extra", mesh: "boots", tex: "shoe-boots", normTex: "shoe-boots", leather: true},
  "combat-black": {pack: "shoes-extra", mesh: "combat_boots", tex: "shoe-combat-black", normTex: "shoe-combat-black", leather: false},
  "combat-tan": {pack: "shoes-extra", mesh: "combat_boots", tex: "shoe-combat-tan", normTex: "shoe-combat-tan", leather: false},
} as const;

const MALE_PRESETS: readonly OutfitPreset[] = [
  // Casual (high weight)
  {archetype: "casual", top: "tshirt", topTex: "male-casual", bot: "straight", botTex: "male-casual", packs: [], arms: true, neutralTop: true, topCol: "orig", botCol: "orig", shoe: "sneakers-white", hg: "none", eye: "none", hair: "swept", facial: "stubble"},
  {archetype: "casual", top: "tshirt", topTex: "male-casual", bot: "straight", botTex: "male-casual", packs: [], arms: true, neutralTop: true, topCol: "sky", botCol: "indigo", shoe: "sneakers-navy", hg: "none", eye: "none", hair: "crop", facial: "none"},
  {archetype: "casual", top: "polo", topTex: "male-urban", bot: "slim", botTex: "male-urban", packs: [], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "sneakers-navy", hg: "none", eye: "none", hair: "textured", facial: "stubble"},
  {archetype: "casual", top: "shirt_top", topTex: "male-shirt", bot: "shirt_bot", botTex: "male-shirt", packs: ["wardrobe"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-brown", hg: "none", eye: "none", hair: "parted", facial: "stubble"},
  // Business
  {archetype: "business", top: "suit_top", topTex: "male-suit", bot: "suit_bot", botTex: "male-suit", packs: ["wardrobe"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-black", hg: "none", eye: "glasses", hair: "parted", facial: "none"},
  {archetype: "business", full: "suit3_full", fullTex: "arch-suit3_full", packs: ["business"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-black", hg: "none", eye: "none", hair: "swept", facial: "stubble"},
  {archetype: "business", full: "suitdb_full", fullTex: "arch-suitdb_full", packs: ["business"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-brown", hg: "none", eye: "glasses", hair: "parted", facial: "none"},
  {archetype: "business", top: "bizshirt_top", topTex: "arch-bizshirt_top", bot: "wool_bot", botTex: "arch-wool_bot", packs: ["business"], arms: false, neutralTop: false, topCol: "orig", botCol: "charcoal", shoe: "oxfords-brown", hg: "none", eye: "glasses", hair: "crop", facial: "stubble"},
  // Street
  {archetype: "street", top: "hoodie_top", topTex: "arch-hoodie_top", bot: "cargo_bot", botTex: "arch-cargo_bot", packs: ["street"], arms: false, neutralTop: false, topCol: "black", botCol: "orig", shoe: "street_kick", hg: "cap:black", eye: "sunglasses", hair: "crop", facial: "beard"},
  {archetype: "street", top: "hoodie_top", topTex: "arch-hoodie_top", bot: "chain_bot", botTex: "arch-chain_bot", packs: ["street"], arms: false, neutralTop: false, topCol: "burgundy", botCol: "orig", shoe: "street_kick", hg: "beanie:black", eye: "none", hair: "textured", facial: "beard"},
  {archetype: "street", top: "tshirt", topTex: "male-casual", bot: "street_shorts", botTex: "arch-street_shorts", packs: ["street"], arms: true, neutralTop: true, topCol: "white", botCol: "black", shoe: "sneakers-white", hg: "cap:navy", eye: "sunglasses", hair: "crop", facial: "stubble"},
  // Sport & Runner
  {archetype: "runner", top: "tshirt", topTex: "male-casual", bot: "run_shorts", botTex: "arch-run_shorts", packs: ["sport"], arms: true, neutralTop: true, topCol: "sky", botCol: "black", shoe: "runner", hg: "none", eye: "none", hair: "crop", facial: "stubble"},
  {archetype: "sport", top: "tank_sport", topTex: "arch-tank_sport", bot: "run_shorts", botTex: "arch-run_shorts", packs: ["sport"], arms: true, neutralTop: false, topCol: "orig", botCol: "black", shoe: "runner", hg: "visor:orig", eye: "sunglasses", hair: "buzz", facial: "none"},
  // Worker
  {archetype: "worker", top: "work_jacket", topTex: "arch-work_jacket", bot: "work_pants", botTex: "arch-work_pants", packs: ["worker"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "boots", hg: "hardhat:yellow", eye: "none", hair: "crop", facial: "stubble"},
  {archetype: "worker", full: "overalls_full", fullTex: "arch-overalls_full", packs: ["worker"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "boots", hg: "hardhat:orange", eye: "none", hair: "textured", facial: "moustache"},
  // Police
  {archetype: "police", top: "police_vest_short", topTex: "arch-police_vest", bot: "police_pants_belt", botTex: "arch-police_pants", packs: ["police"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "combat-black", hg: "none", eye: "sunglasses", hair: "crop", facial: "stubble"},
  {archetype: "police", top: "police_shirt_short", topTex: "arch-police_shirt", bot: "police_pants_belt", botTex: "arch-police_pants", packs: ["police"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "combat-black", hg: "police_cap:orig", eye: "none", hair: "crop", facial: "none"},
  // Soldier (rare coastal patrol)
  {archetype: "soldier", top: "soldier_top", topTex: "arch-soldier_multicam", bot: "soldier_pants", botTex: "arch-soldier_pants_multicam", packs: ["soldier"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "combat-tan", hg: "combat_helmet:orig", eye: "sunglasses", hair: "buzz", facial: "stubble"},
];

const FEMALE_PRESETS: readonly OutfitPreset[] = [
  // Casual
  {archetype: "casual", top: "tshirt", topTex: "female-casual", bot: "straight", botTex: "female-casual", packs: [], arms: true, neutralTop: true, topCol: "orig", botCol: "orig", shoe: "sneakers-white", hg: "none", eye: "none", hair: "ponytail"},
  {archetype: "casual", top: "tshirt", topTex: "female-casual", bot: "straight", botTex: "female-casual", packs: [], arms: true, neutralTop: true, topCol: "rose", botCol: "lightdenim", shoe: "sneakers-white", hg: "none", eye: "none", hair: "long"},
  {archetype: "casual", top: "summer_top", topTex: "female-summer", bot: "summer_bot", botTex: "female-summer", packs: ["wardrobe"], arms: true, neutralTop: true, topCol: "rose", botCol: "orig", shoe: "sneakers-white", hg: "none", eye: "sunglasses", hair: "swept"},
  {archetype: "casual", top: "polo", topTex: "female-elegant", bot: "slim", botTex: "female-elegant", packs: [], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-black", hg: "none", eye: "none", hair: "textured"},
  // Business
  {archetype: "business", full: "fsuit1_full", fullTex: "arch-fsuit1_full", packs: ["business"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-black", hg: "none", eye: "glasses", hair: "parted"},
  {archetype: "business", full: "fsuitdb_full", fullTex: "arch-fsuitdb_full", packs: ["business"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "oxfords-black", hg: "none", eye: "none", hair: "swept"},
  {archetype: "business", top: "polo", topTex: "female-elegant", bot: "wool_bot", botTex: "arch-wool_bot", packs: ["business"], arms: true, neutralTop: false, topCol: "orig", botCol: "charcoal", shoe: "oxfords-black", hg: "none", eye: "none", hair: "ponytail"},
  // Street
  {archetype: "street", top: "hoodie_top", topTex: "arch-hoodie_top", bot: "cargo_bot", botTex: "arch-cargo_bot", packs: ["street"], arms: false, neutralTop: false, topCol: "black", botCol: "orig", shoe: "street_kick", hg: "cap:black", eye: "sunglasses", hair: "ponytail"},
  {archetype: "street", top: "sport_top", topTex: "female-sport", bot: "cargo_bot", botTex: "arch-cargo_bot", packs: ["wardrobe", "street"], arms: true, neutralTop: false, topCol: "rose", botCol: "black", shoe: "sneakers-white", hg: "cap:white", eye: "sunglasses", hair: "ponytail"},
  // Sport & Runner
  {archetype: "sport", top: "sport_top", topTex: "female-sport", bot: "sport_bot", botTex: "female-sport", packs: ["wardrobe"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "runner", hg: "none", eye: "none", hair: "ponytail"},
  {archetype: "runner", top: "tshirt", topTex: "female-casual", bot: "run_shorts", botTex: "arch-run_shorts", packs: ["sport"], arms: true, neutralTop: true, topCol: "rose", botCol: "black", shoe: "runner", hg: "none", eye: "none", hair: "ponytail"},
  // Worker
  {archetype: "worker", top: "work_jacket", topTex: "arch-work_jacket", bot: "work_pants", botTex: "arch-work_pants", packs: ["worker"], arms: false, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "boots", hg: "hardhat:yellow", eye: "none", hair: "ponytail"},
  // Police
  {archetype: "police", top: "police_vest_short", topTex: "arch-police_vest", bot: "police_pants_belt", botTex: "arch-police_pants", packs: ["police"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "combat-black", hg: "none", eye: "sunglasses", hair: "ponytail"},
  {archetype: "police", top: "police_shirt_short", topTex: "arch-police_shirt", bot: "police_pants_belt", botTex: "arch-police_pants", packs: ["police"], arms: true, neutralTop: false, topCol: "orig", botCol: "orig", shoe: "combat-black", hg: "police_cap:orig", eye: "none", hair: "ponytail"},
];

const URBAN_IDLES = ["idle", "idle", "idle", "idle_phone_text", "idle_arms_crossed", "idle_hands_hips", "phone_talk"] as const;
const SOCIAL_CLIPS = ["talk_gesture", "listen_nod", "laugh_chat", "wave_greet"] as const;
const CLIP_NATIVE_SPEED: Record<string, number> = {
  walk: 1.183,        // Kimodo Walk: 1.42 m / 1.200 s
  walk_female: 1.071, // Kimodo Walk Female: 1.32 m / 1.233 s
  walk_phone: 0.985,  // Walk Phone: 1.15 m / 1.167 s
  jog: 3.15,          // Kimodo Jog: 2.25 m / 0.667 s (tuned for crisp foot-lock)
};
const BODY_TYPES: readonly BodyType[] = ["average", "average", "average", "slim", "slim", "muscular", "heavy"];
const AGE_GROUPS: readonly AgeGroup[] = ["young", "young", "middle", "middle", "old"];
const SKIN_TONES: readonly (keyof typeof MPFB_SKIN_GRADE)[] = ["light", "warm", "warm", "tan", "brown", "deep"];
const HAIR_KEYS: readonly (keyof typeof HAIR_COLORS)[] = ["brown", "chestnut", "black", "blonde", "grey"];
const CASUAL_TOPS: readonly (keyof typeof TOP_COLORS)[] = ["orig", "white", "black", "navy", "olive", "burgundy", "sand", "sky", "rose"];
const CASUAL_BOTS: readonly (keyof typeof BOT_COLORS)[] = ["orig", "indigo", "lightdenim", "black", "charcoal", "khaki", "navy"];

function hashU32(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt, 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  return x >>> 0;
}

function pickStyle(seed: number, forcedArchetype?: OutfitPreset["archetype"], allowRunner = false): CharacterStyle {
  const isFemale = (hashU32(seed, 1) % 100) < 48;
  const kind: HumanKind = isFemale ? "adult-female" : "adult-male";
  const all = isFemale ? FEMALE_PRESETS : MALE_PRESETS;
  let preset: OutfitPreset;
  if (forcedArchetype) {
    const matching = all.filter(p => p.archetype === forcedArchetype);
    preset = matching.length ? matching[hashU32(seed, 2) % matching.length] : all[0];
  } else {
    // Weighted city crowd distribution: mostly casual/business/street/sport, occasional worker/police/rare soldier
    const roll = hashU32(seed, 2) % 100;
    const targetArch: OutfitPreset["archetype"] =
      roll < 42 ? "casual" :
      roll < 66 ? "business" :
      roll < 80 ? "street" :
      roll < 89 ? "sport" :
      roll < 92 && allowRunner ? "runner" :
      roll < 96 ? "worker" :
      roll < 99 ? "police" :
      (isFemale ? "police" : "soldier");
    const matching = all.filter(p => p.archetype === targetArch);
    preset = matching.length ? matching[hashU32(seed, 3) % matching.length] : all[0];
  }
  const bodyType = preset.archetype === "runner" || preset.archetype === "sport"
    ? (hashU32(seed, 4) % 2 ? "slim" : "muscular")
    : BODY_TYPES[hashU32(seed, 4) % BODY_TYPES.length];
  const ageGroup = preset.archetype === "runner" || preset.archetype === "police" || preset.archetype === "soldier"
    ? (hashU32(seed, 5) % 3 === 0 ? "middle" : "young")
    : AGE_GROUPS[hashU32(seed, 5) % AGE_GROUPS.length];
  const skinTone = SKIN_TONES[hashU32(seed, 6) % SKIN_TONES.length];
  const hairColor: keyof typeof HAIR_COLORS = ageGroup === "old" && (hashU32(seed, 7) % 3 !== 0)
    ? "grey"
    : HAIR_KEYS[hashU32(seed, 7) % 4];
  const topColKey = preset.archetype === "casual" && preset.neutralTop
    ? CASUAL_TOPS[hashU32(seed, 8) % CASUAL_TOPS.length]
    : preset.topCol;
  const botColKey = preset.archetype === "casual" && (preset.bot === "straight" || preset.bot === "slim")
    ? CASUAL_BOTS[hashU32(seed, 9) % CASUAL_BOTS.length]
    : preset.botCol;
  const hair = preset.hair;
  const facial = isFemale ? "none" : (preset.facial ?? "none");
  const idleClip = URBAN_IDLES[hashU32(seed, 10) % URBAN_IDLES.length];
  const isRunner = forcedArchetype === "runner" || (allowRunner && preset.archetype === "runner");
  // Strictly use fluid Kimodo locomotion clips (walk / walk_female / jog) + occasional walk_phone!
  const walkRoll = hashU32(seed, 11) % 10;
  const walkClip = isRunner ? "jog" :
    walkRoll < 8 ? (isFemale ? "walk_female" : "walk") : "walk_phone";
  return {
    kind,
    preset,
    bodyType,
    ageGroup,
    skinTone,
    hairColor,
    topTint: TOP_COLORS[topColKey] ?? TOP_COLORS.orig,
    botTint: BOT_COLORS[botColKey] ?? BOT_COLORS.orig,
    hair,
    facial,
    idleClip,
    walkClip,
    isRunner,
  };
}

// Pure WebGPU 64-bone GPU Skinning + 4-Target Body/Age Morphs + Waist Layering + Skin Bitmask Occlusion
// Outputs Linear HDR matching ForgeNG's rgba16float main pass (+ optional rg16float velocity target).
const HUMANS_V3_WGSL = /* wgsl */ `
struct FrameUniforms {
  viewProj: mat4x4<f32>,
  eyePos: vec4<f32>,   // xyz = camera eye, w = timeSec
  sunDir: vec4<f32>,   // xyz = dir TO sun (normalized), w = sunIntensity
  sunColor: vec4<f32>, // rgb = linear sun color, w = dayFactor (0 night .. 1 day)
  skyColor: vec4<f32>, // rgb = linear sky color, w = ambientStrength
  fogColor: vec4<f32>, // rgb = linear fog color, w = fogDensity
  wind: vec4<f32>,     // xyz = wind vector, w = windStrength
};

struct CharData {
  charModel: mat4x4<f32>,
  morphWeights: vec4<f32>, // heavy, slim, muscular, old
  faceRef: vec4<f32>,      // x, y, z, invScale
  groomHair: vec4<f32>,    // hairR, hairG, hairB, scalpFadeStrength
  groomFlags: vec4<f32>,   // browsStr, beardStr, stacheOnly, skinAge
  motion: vec4<f32>,       // strideAmp, pad, pad, pad
};

struct DrawData {
  tint: vec4<f32>,         // rgba
  anim: vec4<f32>,         // morphRange, waistLayer, pad, isFemale
  modeFlags: vec4<f32>,    // mode, subMode, hasUv, useSkinning
  charInfo: vec4<u32>,     // x = charSlot
};

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var matSampler: sampler;
@group(0) @binding(2) var<storage, read> boneMats: array<mat4x4<f32>>;
@group(0) @binding(3) var<storage, read> chars: array<CharData>;
@group(0) @binding(4) var<storage, read> draws: array<DrawData>;

@group(1) @binding(0) var albedoTex: texture_2d<f32>;
@group(1) @binding(1) var finishTex: texture_2d<f32>;
@group(1) @binding(2) var groomMaskTex: texture_2d<f32>;

struct VsIn {
  @location(0) restPos: vec3<f32>,
  @location(1) restNrm: vec3<f32>,
  @location(2) color: vec4<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) boneIds: vec4<u32>,
  @location(5) boneWts: vec4<f32>,
  @location(6) mHeavy: vec4<f32>,
  @location(7) mSlim: vec4<f32>,
  @location(8) mMusc: vec4<f32>,
  @location(9) mOld: vec4<f32>,
};

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec4<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) restPos: vec3<f32>,
  @location(5) @interpolate(flat) drawIdx: u32,
};

@vertex
fn vs_main(input: VsIn, @builtin(instance_index) drawIdx: u32) -> VsOut {
  let draw = draws[drawIdx];
  let charSlot = draw.charInfo.x;
  let ch = chars[charSlot];
  let boneBase = charSlot * 64u;

  // 1. Real-time 4-target Body & Age Morph Blending in Blender T-pose meters
  let mw = ch.morphWeights;
  let mr = draw.anim.x;
  let dp = (
    input.mHeavy.xyz * mw.x +
    input.mSlim.xyz  * mw.y +
    input.mMusc.xyz  * mw.z +
    input.mOld.xyz   * mw.w
  ) * mr;
  var pRest = input.restPos + dp;

  // 1b. Universal T-pose Pre-Skinning Waist Layering Resolver
  let wLayer = draw.anim.y;
  if (abs(wLayer) > 0.25) {
    let isF = draw.anim.w;
    let hN = vec2<f32>(input.restNrm.x, input.restNrm.y);
    let hL = length(hN);
    let dirOut = select(normalize(vec2<f32>(pRest.x, pRest.y + 0.025) + vec2<f32>(1e-5, 0.0)), hN / hL, hL > 0.18);
    if (wLayer < -0.5 && wLayer > -1.5) {
      let tw = smoothstep(mix(0.915, 0.840, isF), mix(1.035, 0.960, isF), pRest.z);
      pRest.x -= dirOut.x * (0.0130 * tw);
      pRest.y -= dirOut.y * (0.0130 * tw);
    } else if (wLayer > 0.5) {
      let th = (1.0 - smoothstep(mix(0.90, 0.83, isF), mix(1.07, 0.99, isF), pRest.z)) * step(abs(pRest.x), mix(0.26, 0.23, isF));
      pRest.x += dirOut.x * (0.0075 * th);
      pRest.y += dirOut.y * (0.0075 * th);
    } else if (wLayer < -1.5) {
      if (input.uv.x < 0.745) {
        let tt = (1.0 - smoothstep(mix(0.96, 0.89, isF), mix(1.09, 1.02, isF), pRest.z)) * step(abs(pRest.x), mix(0.25, 0.22, isF));
        pRest.x -= dirOut.x * (0.0080 * tt);
        pRest.y -= dirOut.y * (0.0080 * tt);
      }
    }
  }

  // 2. 64-Bone GPU Skeletal Skinning
  let bi = input.boneIds;
  let bw = input.boneWts;
  let skinMat =
    boneMats[boneBase + bi.x] * bw.x +
    boneMats[boneBase + bi.y] * bw.y +
    boneMats[boneBase + bi.z] * bw.z +
    boneMats[boneBase + bi.w] * bw.w;
  var pLocal = (skinMat * vec4<f32>(pRest, 1.0)).xyz;
  let sMat = mat3x3<f32>(skinMat[0].xyz, skinMat[1].xyz, skinMat[2].xyz);
  let nLocal = normalize(sMat * input.restNrm);

  // 3. Real-time GPU hair/beard breeze + stride inertia
  let mode = i32(round(draw.modeFlags.x));
  if (mode == 5) {
    let mob = input.color.a;
    if (mob > 0.01) {
      let t = frame.eyePos.w;
      let amp = ch.motion.x;
      let windStr = frame.wind.w;
      let ph = pLocal.x * 48.0 + pLocal.z * 42.0 + pLocal.y * 36.0 + f32(charSlot) * 1.7;
      let gust = max(0.0, 0.45 + 0.55 * sin(t * 1.9 + pLocal.x * 3.0));
      let flutter = vec3<f32>(
        sin(t * 13.5 + ph) * 0.0028,
        cos(t * 11.0 + ph * 0.7) * 0.0018,
        cos(t * 12.5 + ph * 1.1) * 0.0028
      ) * (0.20 + windStr * 0.65);
      let strideBounce = vec3<f32>(
        sin(t * 5.2 + ph * 0.2) * 0.0025 * amp,
        cos(t * 10.4) * 0.0032 * amp,
        -0.0030 * amp
      );
      pLocal += (frame.wind.xyz * (0.010 * gust) + flutter + strideBounce) * (mob * mob);
    }
  }

  let wp = ch.charModel * vec4<f32>(pLocal, 1.0);
  let m3 = mat3x3<f32>(ch.charModel[0].xyz, ch.charModel[1].xyz, ch.charModel[2].xyz);
  var out: VsOut;
  out.clipPos = frame.viewProj * wp;
  out.worldPos = wp.xyz;
  out.normal = normalize(m3 * nLocal);
  out.color = input.color;
  out.uv = input.uv;
  out.restPos = vec3<f32>(input.restPos.x, input.restPos.z, -input.restPos.y);
  out.drawIdx = drawIdx;
  return out;
}

fn perturbNormal(N: vec3<f32>, p: vec3<f32>, uv: vec2<f32>, nm: vec2<f32>, strength: f32) -> vec3<f32> {
  let dp1 = dpdx(p);
  let dp2 = dpdy(p);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let det = duv1.x * duv2.y - duv1.y * duv2.x;
  if (abs(det) < 1e-8) { return N; }
  let invDet = 1.0 / det;
  let tRaw = (dp1 * duv2.y - dp2 * duv1.y) * invDet;
  let bRaw = (dp2 * duv1.x - dp1 * duv2.x) * invDet;
  let tLen = length(tRaw);
  let bLen = length(bRaw);
  if (tLen < 1e-6 || bLen < 1e-6) { return N; }
  let T = normalize(tRaw / tLen - N * dot(N, tRaw / tLen));
  let B = normalize(bRaw / bLen - N * dot(N, bRaw / bLen));
  return normalize(N + (T * nm.x + B * nm.y) * strength);
}

fn shadeHuman(input: VsOut, frontFacing: bool) -> vec4<f32> {
  let draw = draws[input.drawIdx];
  let ch = chars[draw.charInfo.x];
  var N = normalize(input.normal);
  if (!frontFacing) { N = -N; }
  let toEye = frame.eyePos.xyz - input.worldPos;
  let viewDist = length(toEye);
  let V = toEye / max(viewDist, 1e-4);
  let L1 = normalize(frame.sunDir.xyz);
  let mode = i32(round(draw.modeFlags.x));
  let hasUv = draw.modeFlags.z > 0.5;
  let skinAge = ch.groomFlags.w;

  let skinUv = select(
    vec2<f32>(input.restPos.x * 4.5, input.restPos.y * 4.5),
    vec2<f32>((input.restPos.x - ch.faceRef.x) * ch.faceRef.w, (input.restPos.y - ch.faceRef.y) * ch.faceRef.w),
    mode == 1
  );
  let mapUv = select(
    select(input.uv * 1.9, input.uv * 2.4, mode == 4),
    skinUv * select(1.15, 0.34, mode == 1),
    mode == 1 || mode == 2
  );
  let is2kGar = (mode == 3 || mode == 4 || mode == 7 || mode == 8) && hasUv && draw.modeFlags.y > 0.5;
  let texUv = select(mapUv, input.uv, mode == 5 || is2kGar || ((mode == 1 || mode == 2) && hasUv));
  let normUv = select(mapUv, input.uv, is2kGar);
  let albedoSample = textureSample(albedoTex, matSampler, texUv);
  let finishSample = textureSample(finishTex, matSampler, normUv);
  let groomMask = textureSample(groomMaskTex, matSampler, input.uv);
  let skinMicroStr = mix(0.30, 0.58, skinAge);
  let perturbedSkinN = perturbNormal(N, input.worldPos, mapUv, finishSample.xy * 2.0 - 1.0, skinMicroStr);
  let perturbedFabN = perturbNormal(N, input.worldPos, mapUv, finishSample.xy * 2.0 - 1.0, 0.40);
  let perturbedGarN = perturbNormal(N, input.worldPos, input.uv, vec2<f32>(finishSample.x * 2.0 - 1.0, -(finishSample.y * 2.0 - 1.0)), select(0.74, 0.84, mode == 7));

  // Fallback vertex-color shoes inside 'details' discarded when dedicated textured shoes are active
  if (mode == 0 && draw.modeFlags.y > 0.5 && input.color.a < 0.97) { discard; }

  // AAA 5-bit garment-occlusion skin mask
  if (mode == 1) {
    let occ = i32(round(draw.modeFlags.y));
    let isF = draw.anim.w;
    if ((occ & 1) != 0) {
      let yLo = mix(0.73, 0.72, isF);
      let yHi = mix(0.95, 0.88, isF);
      if (input.restPos.y > yLo && input.restPos.y < yHi && abs(input.restPos.x) < 0.095) { discard; }
      if (input.restPos.y > mix(0.155, 0.145, isF) && input.restPos.y < mix(0.86, 0.80, isF) && abs(input.restPos.x) < 0.26) { discard; }
    }
    if ((occ & 2) != 0) {
      if (input.restPos.y < mix(0.056, 0.052, isF)) { discard; }
      if (input.restPos.y < mix(0.078, 0.073, isF) && input.restPos.z > mix(0.014, 0.012, isF)) { discard; }
    }
    if ((occ & 4) != 0) {
      if (input.restPos.y < mix(0.160, 0.148, isF)) { discard; }
    }
    if ((occ & 8) != 0 && abs(input.restPos.x) < mix(0.275, 0.245, isF)) {
      let yTorsoLo = mix(0.95, 0.88, isF);
      let yTorsoHi = select(mix(1.365, 1.255, isF), mix(1.465, 1.355, isF), input.restPos.z < 0.045);
      if (input.restPos.y > yTorsoLo && input.restPos.y < yTorsoHi) { discard; }
    }
    if ((occ & 16) != 0 && abs(input.restPos.x) < mix(0.21, 0.19, isF)) {
      if (input.restPos.y > mix(0.92, 0.85, isF) && input.restPos.y < mix(1.25, 1.15, isF)) { discard; }
    }
  }
  if (mode == 2) {
    let armOcc = i32(round(draw.modeFlags.y));
    let isF = draw.anim.w;
    if (armOcc == 1 && abs(input.restPos.x) < mix(0.295, 0.265, isF)) { discard; }
    if (armOcc == 2 && abs(input.restPos.x) < mix(0.328, 0.288, isF)) { discard; }
  }
  if (mode == 3 && draw.anim.y < -1.5 && input.uv.x < 0.745 && abs(input.restPos.x) < mix(0.24, 0.21, draw.anim.w)) {
    if (input.restPos.y < mix(1.035, 0.975, draw.anim.w)) { discard; }
  }

  var base = input.color.rgb * draw.tint.rgb;
  var rough = 0.78;
  var alpha = 1.0;
  var sss = 0.0;
  var isHair = 0.0;
  var oilSpec = 0.0;
  var clothSheen = 0.0;

  if (mode == 5 && hasUv) {
    if (albedoSample.a < 0.28) { discard; }
    let hairTex = pow(albedoSample.rgb, vec3<f32>(2.2));
    let hairLum = max(dot(hairTex, vec3<f32>(0.299, 0.587, 0.114)), 0.02);
    let strandDetail = mix(0.54, 1.38, clamp(pow(hairLum, 0.55) * 1.48, 0.0, 1.0));
    base = draw.tint.rgb * strandDetail * input.color.rgb;
    alpha = smoothstep(0.28, 0.78, albedoSample.a);
    rough = 0.38;
    isHair = 1.0;
  } else if (mode == 1 || mode == 2) {
    sss = 0.42 * (1.0 - skinAge * 0.36);
    N = perturbedSkinN;
    rough = clamp(mix(0.42 + (finishSample.b - 0.5) * 0.18, 0.64, skinAge * 0.45), 0.28, 0.68);
    if (hasUv) {
      let skinLin = pow(albedoSample.rgb, vec3<f32>(2.2));
      var skinCol = skinLin * draw.tint.rgb * input.color.rgb * 0.72;
      if (skinAge > 0.01) {
        let sLum = dot(skinCol, vec3<f32>(0.299, 0.587, 0.114));
        let agedTone = vec3<f32>(sLum) * vec3<f32>(1.03, 0.97, 0.89);
        let crease = 1.0 - skinAge * 0.22 * (1.0 - input.color.r);
        skinCol = mix(skinCol, agedTone, skinAge * 0.24) * crease;
      }
      if (mode == 1) {
        let hairCol = ch.groomHair.rgb * 0.86;
        let scalpStr = ch.groomHair.w;
        let browStr = ch.groomFlags.x;
        let beardStr = ch.groomFlags.y;
        let stacheOnly = ch.groomFlags.z;
        let hairLum = dot(hairCol, vec3<f32>(0.299, 0.587, 0.114));
        let isLightHair = smoothstep(0.14, 0.26, hairLum);
        let stipple = fract(sin(dot(floor(input.uv * 420.0), vec2<f32>(12.9898, 78.233))) * 43758.5453);
        let beardTone = mix(hairCol * 0.84, mix(hairCol * 0.42, hairCol * 0.88, stipple), isLightHair);
        let beardAlphaScale = mix(1.0, 0.62, isLightHair);
        let browTone = mix(hairCol * 0.72, hairCol * 0.58, isLightHair);
        let browA = clamp(groomMask.r * browStr * mix(1.0, 0.78, isLightHair), 0.0, 0.94);
        skinCol = mix(skinCol, browTone * input.color.rgb, browA);
        let scalpA = clamp(pow(groomMask.g, 0.65) * scalpStr, 0.0, 0.98);
        skinCol = mix(skinCol, hairCol * 0.82 * input.color.rgb, scalpA);
        var bVal = groomMask.b;
        if (stacheOnly > 0.5) {
          let dy = (ch.faceRef.y + 0.112) - input.restPos.y;
          let stMask = step(abs(input.restPos.x), 0.044) * step(dy, 0.194);
          bVal *= stMask;
        }
        let beardA = clamp(pow(bVal, 0.80) * beardStr * beardAlphaScale, 0.0, 0.90);
        skinCol = mix(skinCol, beardTone * input.color.rgb, beardA);
        let groomCover = max(scalpA, max(beardA, browA));
        sss *= (1.0 - groomCover);
        rough = mix(rough, 0.72, groomCover);
      }
      base = skinCol;
    }
  } else if (is2kGar) {
    if (mode == 8 && albedoSample.a < 0.15) { discard; }
    let garLin = pow(albedoSample.rgb, vec3<f32>(2.2));
    var garCol = garLin;
    let tintAmt = draw.tint.a;
    if (tintAmt > 0.01 && mode != 7) {
      let lum = dot(garLin, vec3<f32>(0.299, 0.587, 0.114));
      let mx = max(garLin.r, max(garLin.g, garLin.b));
      let mn = min(garLin.r, min(garLin.g, garLin.b));
      let sat = (mx - mn) / max(mx, 0.001);
      if (mode == 8 && draw.modeFlags.y > 1.5 && draw.modeFlags.y < 2.5) {
        garCol = draw.tint.rgb;
      } else if ((mode == 3 && draw.modeFlags.y > 1.5) || (mode == 8 && draw.modeFlags.y < 1.5)) {
        garCol = garLin * draw.tint.rgb;
      } else {
        let refLum = select(0.24, 0.18, mode == 4);
        let lumScaled = clamp(pow(max(lum, 0.004) / refLum, 0.80), 0.12, 1.85);
        let dyed = draw.tint.rgb * lumScaled;
        let isWhiteAccent = select(0.0, smoothstep(0.42, 0.65, lum) * (1.0 - smoothstep(0.09, 0.24, sat)), mode == 3 || mode == 4);
        let isLeatherPatch = select(0.0, smoothstep(0.09, 0.22, garLin.r - garLin.b) * smoothstep(0.05, 0.16, lum), mode == 4);
        garCol = mix(dyed, garLin, max(isWhiteAccent, isLeatherPatch));
      }
      garCol = mix(garLin, garCol, tintAmt);
    }
    base = garCol * input.color.rgb;
    if (mode == 8) {
      if (draw.modeFlags.y > 5.5) {
        if (input.uv.y >= 0.74 && input.uv.y < 0.83) {
          base = pow(albedoSample.rgb, vec3<f32>(2.2)) * input.color.rgb;
          rough = 0.08; oilSpec = 1.85;
        } else if (input.uv.y >= 0.47 && input.uv.y < 0.64) {
          N = perturbedGarN; rough = 0.36; oilSpec = 0.72;
        } else {
          N = perturbedGarN; rough = 0.78; clothSheen = 0.14;
        }
      } else if (draw.modeFlags.y > 4.5) {
        if (input.uv.y >= 0.83) {
          N = perturbedGarN; rough = 0.20; oilSpec = 1.65;
        } else if (input.uv.y >= 0.65) {
          rough = 0.09; oilSpec = 1.85;
        } else {
          N = perturbedGarN; rough = 0.80; clothSheen = 0.22;
        }
      } else if (draw.modeFlags.y > 2.5 && draw.modeFlags.y < 3.5) {
        rough = 0.08; oilSpec = 1.65;
      } else if (draw.modeFlags.y > 3.5) {
        rough = 0.14; oilSpec = 1.15;
        if (albedoSample.a < 0.85) {
          let lensGlint = 0.14 + 0.42 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
          base = vec3<f32>(0.72, 0.80, 0.88);
          alpha = clamp(lensGlint, 0.12, 0.55);
        }
      } else if (draw.modeFlags.y > 1.5) {
        rough = 0.24; oilSpec = 0.90;
      } else {
        N = perturbedGarN; rough = 0.84; clothSheen = 0.20;
      }
    } else if (mode == 7) {
      N = perturbedGarN;
      rough = select(0.54, 0.34, draw.modeFlags.y > 1.5);
      oilSpec = select(0.22, 0.72, draw.modeFlags.y > 1.5);
    } else {
      N = perturbedGarN;
      rough = select(0.84, 0.90, mode == 4);
      clothSheen = select(0.22, 0.16, mode == 4);
    }
  } else if ((mode == 3 || mode == 4) && hasUv) {
    base *= mix(vec3<f32>(1.0), albedoSample.rgb / 0.62, 0.52);
    N = perturbedFabN;
    rough = select(0.85, 0.90, mode == 4);
    clothSheen = 0.18;
  }

  // Linear HDR lighting synchronized to Obala's sun/sky/night streetlights & fog
  let dayW = clamp(frame.sunColor.w, 0.0, 1.0);
  let nightW = 1.0 - smoothstep(0.08, 0.40, dayW);
  let sunCol = frame.sunColor.rgb * (frame.sunDir.w * 0.56);
  let ndl = dot(N, L1);
  let diff1 = max(ndl, 0.0);
  let wrap1 = max((ndl + 0.36) / 1.36, 0.0);
  let skinSss = vec3<f32>(0.95, 0.28, 0.15) * pow(max(wrap1 - diff1, 0.0), 1.35) * 0.42 * sss;

  let hemi = 0.5 + 0.5 * N.y;
  let skyAmb = frame.skyColor.rgb * (frame.skyColor.w * 1.45);
  let groundBounce = mix(vec3<f32>(0.11, 0.095, 0.08), vec3<f32>(0.24, 0.16, 0.09), nightW);
  let ambDay = mix(groundBounce * 0.65, skyAmb * 1.15, hemi);
  // Warm urban streetlamp overhead/side fill at night so pedestrians stay legible along boulevards
  let streetLampFill = vec3<f32>(0.28, 0.20, 0.11) * (0.45 + 0.55 * max(0.0, N.y * 0.6 + 0.4)) * nightW;
  let amb = ambDay + streetLampFill;

  let H1 = normalize(L1 + V);
  let ndh1 = max(dot(N, H1), 0.0);
  let fresnel = 0.028 + 0.18 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  var spec = vec3<f32>(0.0);
  if (isHair > 0.5) {
    let flow = vec3<f32>(0.0, -1.0, 0.0);
    let T = normalize(flow - N * dot(flow, N) + vec3<f32>(0.0001, 0.0, 0.0001));
    let isFacial = select(0.0, 1.0, draw.modeFlags.y > 1.5);
    let tdh1 = dot(T, normalize(H1 + N * 0.08));
    let tdh2 = dot(T, normalize(H1 - N * 0.14));
    let sin1 = sqrt(max(0.0, 1.0 - tdh1 * tdh1));
    let sin2 = sqrt(max(0.0, 1.0 - tdh2 * tdh2));
    let glossScale = mix(1.0, 0.22, isFacial);
    let hairVis = max(0.16, diff1 * 0.78 + 0.22) * input.color.r;
    spec = (vec3<f32>(pow(sin1, 72.0) * 0.032 * glossScale) + base * pow(sin2, 24.0) * 0.11 * glossScale) * hairVis;
  } else {
    let a2 = max(0.03, rough * rough);
    let pTight = max(4.0, 2.0 / (a2 * a2) - 2.0);
    let lobe1 = pow(ndh1, pTight) * ((pTight + 2.0) / 8.0) * (0.55 + oilSpec * 0.75);
    let lobe2 = pow(ndh1, 14.0) * 0.16 * sss;
    spec = vec3<f32>((lobe1 + lobe2) * fresnel * (diff1 + 0.12 * nightW) * (1.0 - rough * 0.55));
  }

  let rimFresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  let sheenCol = base * rimFresnel * clothSheen * (0.35 + 0.65 * diff1);
  let rimCol = mix(skyAmb * 0.35, vec3<f32>(0.24, 0.17, 0.10), nightW) * rimFresnel * 0.55;
  var color = base * (amb + sunCol * diff1) + base * sunCol * skinSss + (sunCol + vec3<f32>(0.35, 0.26, 0.16) * nightW) * spec + sheenCol + rimCol;

  // Exponential atmospheric fog matching Obala scene
  let fogDens = frame.fogColor.w * 0.025;
  let fogAmt = 1.0 - exp(-viewDist * fogDens);
  color = mix(color, frame.fogColor.rgb, clamp(fogAmt, 0.0, 0.85));
  return vec4<f32>(color, alpha);
}

@fragment
fn fs_main(input: VsOut, @builtin(front_facing) frontFacing: bool) -> @location(0) vec4<f32> {
  return shadeHuman(input, frontFacing);
}

struct MotionTargets {
  @location(0) color: vec4<f32>,
  @location(1) velocity: vec2<f32>,
};

@fragment
fn fs_velocity(input: VsOut, @builtin(front_facing) frontFacing: bool) -> MotionTargets {
  var o: MotionTargets;
  o.color = shadeHuman(input, frontFacing);
  o.velocity = vec2<f32>(0.0, 0.0);
  return o;
}
`;

interface RenderPassBinding {
  humans?: {render: (pass: GPURenderPassEncoder) => void};
}
const sceneBindings = new WeakMap<Scene, RenderPassBinding>();

type ForgeEngineExt = ReturnType<Scene["getEngine"]> & {
  getVelocityOutputRequired(): boolean;
};

interface KindGpuCache {
  kind: HumanKind;
  parts: Record<string, PartGpu>;
  grooming: Record<string, PartGpu>;
  faceRef: Float32Array;
  loadedPacks: Set<string>;
}

interface DrawCmd {
  part: PartGpu;
  bg: GPUBindGroup;
  drawIdx: number;
  transparent: boolean;
}

interface ManagedNpc {
  ctrl: AnimController;
  style: CharacterStyle;
  lastMoving: boolean;
  lastClip: string;
  idleTimer: number;
  lastSeen: number;
  accDt: number;
  bones?: Float32Array;
}

interface BenchNpc {
  bench: BenchSpot;
  seatPos: V3;
  ctrl: AnimController;
  style: CharacterStyle;
  stage: "sit_idle" | "sit_phone" | "stand_up" | "idle" | "sit_down";
  timer: number;
  standBlend: number;
  accDt: number;
  bones?: Float32Array;
}

interface SocialPair {
  aPos: V3;
  aYaw: number;
  bPos: V3;
  bYaw: number;
  aCtrl: AnimController;
  bCtrl: AnimController;
  aStyle: CharacterStyle;
  bStyle: CharacterStyle;
  timer: number;
  speaker: 0 | 1;
  accDt: number;
  aBones?: Float32Array;
  bBones?: Float32Array;
}

interface BusSeatRider {
  ctrl: AnimController;
  style: CharacterStyle;
  seatVoz: readonly [number, number, number];
  seatY: number;
}

interface DriverActor {
  ctrl: AnimController;
  style: CharacterStyle;
  passengerCtrl?: AnimController;
  passengerStyle?: CharacterStyle;
  busRiders?: BusSeatRider[];
  lastDwellStopId?: number;
  lastSeen: number;
}

interface BusStopCommuter {
  stopIdx: number;
  stopPos: V3;
  waitPos: V3;
  waitYaw: number;
  seated: boolean;
  pos: [number, number, number];
  yaw: number;
  ctrl: AnimController;
  style: CharacterStyle;
  state: "waiting" | "boarding" | "onboard" | "alighting" | "respawning";
  busId: number;
  timer: number;
  targetPos: [number, number, number];
  accDt: number;
  bones?: Float32Array;
}

function makeCharTransformInto(out: Float32Array, offset: number, tx: number, ty: number, tz: number, yawRad: number) {
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  out[offset] = c; out[offset + 1] = 0; out[offset + 2] = -s; out[offset + 3] = 0;
  out[offset + 4] = 0; out[offset + 5] = 1; out[offset + 6] = 0; out[offset + 7] = 0;
  out[offset + 8] = s; out[offset + 9] = 0; out[offset + 10] = c; out[offset + 11] = 0;
  out[offset + 12] = tx; out[offset + 13] = ty; out[offset + 14] = tz; out[offset + 15] = 1;
}

function makeVehicleSeatTransformInto(
  out: Float32Array,
  offset: number,
  vm: Float32Array,
  seatX: number,
  seatY: number,
  seatZ: number,
) {
  // vozila local: +X forward, +Y up, +Z right (-Z left)
  // humans v3 local: +Z forward, +Y up, +X left
  out[offset] = -vm[8]; out[offset + 1] = -vm[9]; out[offset + 2] = -vm[10]; out[offset + 3] = 0;
  out[offset + 4] = vm[4]; out[offset + 5] = vm[5]; out[offset + 6] = vm[6]; out[offset + 7] = 0;
  out[offset + 8] = vm[0]; out[offset + 9] = vm[1]; out[offset + 10] = vm[2]; out[offset + 11] = 0;
  out[offset + 12] = vm[12] + vm[0] * seatX + vm[4] * seatY + vm[8] * seatZ;
  out[offset + 13] = vm[13] + vm[1] * seatX + vm[5] * seatY + vm[9] * seatZ;
  out[offset + 14] = vm[14] + vm[2] * seatX + vm[6] * seatY + vm[10] * seatZ;
  out[offset + 15] = 1;
}

export async function createHumansV3Renderer(
  scene: Scene,
  benches: readonly BenchSpot[],
  stops: readonly Stop[],
  qualityTier: QualityTier,
  active: () => boolean,
): Promise<HumansV3Controller | undefined> {
  const abort = new AbortController();
  let api: HumansV3Api;
  try {
    api = (await import(/* @vite-ignore */ HUMANS_V3_MODULE_URL)) as HumansV3Api;
  } catch (error) {
    console.warn("Humans API v3.0 module unavailable:", error);
    return undefined;
  }
  if (!active()) return undefined;
  if (!api.getHumanSkinnedAsset || !api.getHumanAnimations || !api.createHumanAnimController) {
    console.warn("Humans API v3.0 exports missing, falling back");
    return undefined;
  }

  const engine = scene.getEngine() as ForgeEngineExt;
  const device = engine.getDevice();
  const maxChars = qualityTier === "low" ? 52 : qualityTier === "medium" ? 96 : 160;
  const maxDraws = maxChars * 10;

  const allocatedBuffers: GPUBuffer[] = [];
  const allocatedTextures: GPUTexture[] = [];
  let disposed = false;

  const makeGpuBuf = (data: ArrayBufferView, usage: number): GPUBuffer => {
    const byteLength = Math.max(4, (data.byteLength + 3) & ~3);
    const buf = device.createBuffer({size: byteLength, usage: usage | 0x08}); // COPY_DST = 0x08
    device.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
    allocatedBuffers.push(buf);
    return buf;
  };

  const createSolidView = (rgba: readonly [number, number, number, number]): GPUTextureView => {
    const tex = device.createTexture({size: [1, 1, 1], format: "rgba8unorm", usage: 0x04 | 0x02}); // TEXTURE_BINDING | COPY_DST
    device.queue.writeTexture({texture: tex}, new Uint8Array(rgba), {bytesPerRow: 4}, [1, 1, 1]);
    allocatedTextures.push(tex);
    return tex.createView();
  };

  const whiteView = createSolidView([160, 160, 160, 255]);
  const blackView = createSolidView([0, 0, 0, 255]);
  const flatNormView = createSolidView([128, 128, 160, 255]);

  const shader = device.createShaderModule({label: "Humans v3.0 Skinned", code: HUMANS_V3_WGSL});
  if (typeof shader.getCompilationInfo === "function") {
    const info = await shader.getCompilationInfo();
    const errs = info.messages.filter(m => m.type === "error");
    if (errs.length) {
      for (const m of errs) console.error("Humans v3.0 WGSL error:", m.message, `line ${m.lineNum}:${m.linePos}`);
      return undefined;
    }
  }
  const frameBindLayout = device.createBindGroupLayout({
    entries: [
      {binding: 0, visibility: 3, buffer: {type: "uniform"}},
      {binding: 1, visibility: 2, sampler: {type: "filtering"}},
      {binding: 2, visibility: 1, buffer: {type: "read-only-storage"}},
      {binding: 3, visibility: 3, buffer: {type: "read-only-storage"}},
      {binding: 4, visibility: 3, buffer: {type: "read-only-storage"}},
    ],
  });
  const matBindLayout = device.createBindGroupLayout({
    entries: [
      {binding: 0, visibility: 2, texture: {sampleType: "float"}},
      {binding: 1, visibility: 2, texture: {sampleType: "float"}},
      {binding: 2, visibility: 2, texture: {sampleType: "float"}},
    ],
  });
  const pipelineLayout = device.createPipelineLayout({bindGroupLayouts: [frameBindLayout, matBindLayout]});

  const vertexBuffers: GPUVertexBufferLayout[] = [
    {arrayStride: 12, attributes: [{shaderLocation: 0, offset: 0, format: "float32x3"}]},
    {arrayStride: 12, attributes: [{shaderLocation: 1, offset: 0, format: "float32x3"}]},
    {arrayStride: 4, attributes: [{shaderLocation: 2, offset: 0, format: "unorm8x4"}]},
    {arrayStride: 8, attributes: [{shaderLocation: 3, offset: 0, format: "float32x2"}]},
    {arrayStride: 8, attributes: [{shaderLocation: 4, offset: 0, format: "uint8x4"}, {shaderLocation: 5, offset: 4, format: "unorm8x4"}]},
    {
      arrayStride: 16,
      attributes: [
        {shaderLocation: 6, offset: 0, format: "snorm8x4"},
        {shaderLocation: 7, offset: 4, format: "snorm8x4"},
        {shaderLocation: 8, offset: 8, format: "snorm8x4"},
        {shaderLocation: 9, offset: 12, format: "snorm8x4"},
      ],
    },
  ];

  const makePipeline = (samples: number, velocity: boolean, transparent: boolean): GPURenderPipeline => {
    const target: GPUColorTargetState = transparent
      ? {
          format: "rgba16float",
          blend: {
            color: {srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha"},
            alpha: {srcFactor: "one", dstFactor: "one-minus-src-alpha"},
          },
        }
      : {format: "rgba16float"};
    return device.createRenderPipeline({
      label: transparent ? "Humans v3.0 alpha" : "Humans v3.0 opaque",
      layout: pipelineLayout,
      vertex: {module: shader, entryPoint: "vs_main", buffers: vertexBuffers},
      fragment: {
        module: shader,
        entryPoint: velocity ? "fs_velocity" : "fs_main",
        targets: velocity ? [target, {format: "rg16float"}] : [target],
      },
      primitive: {topology: "triangle-list", cullMode: "none"},
      multisample: {count: samples},
      depthStencil: {format: "depth32float", depthWriteEnabled: true, depthCompare: "less"},
    });
  };

  const pipelines = new Map<string, GPURenderPipeline>();
  const initSamples = engine.getMSAASampleCount();
  const initVel = engine.getVelocityOutputRequired();
  pipelines.set(`${initSamples}/${initVel}/0`, makePipeline(initSamples, initVel, false));
  pipelines.set(`${initSamples}/${initVel}/1`, makePipeline(initSamples, initVel, true));

  const frameUniformCpu = new Float32Array(40); // 160 bytes
  const frameUniformBuf = device.createBuffer({size: 160, usage: 0x40 | 0x08}); // UNIFORM | COPY_DST
  const boneMatsCpu = new Float32Array(maxChars * 64 * 16);
  const boneMatsBuf = device.createBuffer({size: boneMatsCpu.byteLength, usage: 0x80 | 0x08}); // STORAGE | COPY_DST
  const CHAR_FLOATS = 36; // 144 bytes
  const charsCpu = new Float32Array(maxChars * CHAR_FLOATS);
  const charsBuf = device.createBuffer({size: charsCpu.byteLength, usage: 0x80 | 0x08});
  const DRAW_FLOATS = 16; // 64 bytes
  const drawsCpu = new Float32Array(maxDraws * DRAW_FLOATS);
  const drawsU32 = new Uint32Array(drawsCpu.buffer);
  const drawsBuf = device.createBuffer({size: drawsCpu.byteLength, usage: 0x80 | 0x08});
  allocatedBuffers.push(frameUniformBuf, boneMatsBuf, charsBuf, drawsBuf);

  const matSampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "repeat",
  });

  const frameBindGroup = device.createBindGroup({
    layout: frameBindLayout,
    entries: [
      {binding: 0, resource: {buffer: frameUniformBuf}},
      {binding: 1, resource: matSampler},
      {binding: 2, resource: {buffer: boneMatsBuf}},
      {binding: 3, resource: {buffer: charsBuf}},
      {binding: 4, resource: {buffer: drawsBuf}},
    ],
  });

  const makePartGpu = (raw: SkinnedPartRaw): PartGpu => {
    const vc = raw.vertexCount || raw.positions.length / 3;
    const posBuf = makeGpuBuf(raw.positions, 0x20);
    const nrmBuf = makeGpuBuf(raw.normals, 0x20);
    const colArr = raw.colors instanceof Uint8Array ? raw.colors : new Uint8Array(vc * 4).fill(255);
    const colBuf = makeGpuBuf(colArr, 0x20);
    const uvArr = raw.uvs ?? new Float32Array(vc * 2);
    const uvBuf = makeGpuBuf(uvArr, 0x20);
    const skinArr = new Uint8Array(vc * 8);
    const bIds = raw.boneIds, bWts = raw.boneWeights;
    for (let i = 0; i < vc; i++) {
      const s = i * 4, d = i * 8;
      if (bIds && bWts) {
        skinArr[d] = bIds[s]; skinArr[d + 1] = bIds[s + 1]; skinArr[d + 2] = bIds[s + 2]; skinArr[d + 3] = bIds[s + 3];
        skinArr[d + 4] = bWts[s]; skinArr[d + 5] = bWts[s + 1]; skinArr[d + 6] = bWts[s + 2]; skinArr[d + 7] = bWts[s + 3];
      } else {
        skinArr[d + 4] = 255;
      }
    }
    const skinBuf = makeGpuBuf(skinArr, 0x20);
    const morphArr = new Int8Array(vc * 16);
    const m0 = raw.morphHeavy, m1 = raw.morphSlim, m2 = raw.morphMuscular, m3 = raw.morphOld;
    if (m0 && m1 && m2 && m3) {
      for (let i = 0; i < vc; i++) {
        const s = i * 4, d = i * 16;
        morphArr[d] = m0[s]; morphArr[d + 1] = m0[s + 1]; morphArr[d + 2] = m0[s + 2];
        morphArr[d + 4] = m1[s]; morphArr[d + 5] = m1[s + 1]; morphArr[d + 6] = m1[s + 2];
        morphArr[d + 8] = m2[s]; morphArr[d + 9] = m2[s + 1]; morphArr[d + 10] = m2[s + 2];
        morphArr[d + 12] = m3[s]; morphArr[d + 13] = m3[s + 1]; morphArr[d + 14] = m3[s + 2];
      }
    }
    const morphBuf = makeGpuBuf(morphArr, 0x20);
    const idxBuf = makeGpuBuf(raw.indices, 0x10);
    return {
      posBuf, nrmBuf, colBuf, uvBuf, skinBuf, morphBuf, idxBuf,
      count: raw.indices.length, hasUv: !!raw.uvs, morphRange: raw.morphRange ?? 0,
    };
  };

  // Texture loader & material bindGroup cache (cached once per URL / material key!)
  const texViewCache = new Map<string, GPUTextureView>();
  const texPending = new Map<string, Promise<GPUTextureView>>();
  const bindGroupCache = new Map<string, GPUBindGroup>();

  const loadTex = (url: string, fallback: GPUTextureView): Promise<GPUTextureView> => {
    const cached = texViewCache.get(url);
    if (cached) return Promise.resolve(cached);
    let pending = texPending.get(url);
    if (!pending) {
      pending = (async () => {
        try {
          const resp = await fetch(url, {signal: abort.signal});
          if (!resp.ok) return fallback;
          const bmp = await createImageBitmap(await resp.blob());
          try {
            if (disposed) return fallback;
            const tex = device.createTexture({
              size: [bmp.width, bmp.height, 1],
              format: "rgba8unorm",
              usage: 0x04 | 0x02 | 0x10, // TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT
            });
            device.queue.copyExternalImageToTexture({source: bmp}, {texture: tex}, [bmp.width, bmp.height]);
            allocatedTextures.push(tex);
            const view = tex.createView();
            texViewCache.set(url, view);
            bindGroupCache.clear(); // refresh bind groups when new texture arrives
            return view;
          } finally {
            bmp.close();
          }
        } catch {
          return fallback;
        }
      })();
      texPending.set(url, pending);
    }
    return pending;
  };

  const getBindGroup = (key: string, albedo: GPUTextureView, finish: GPUTextureView, groomMask = blackView): GPUBindGroup => {
    let bg = bindGroupCache.get(key);
    if (!bg) {
      bg = device.createBindGroup({
        layout: matBindLayout,
        entries: [
          {binding: 0, resource: albedo},
          {binding: 1, resource: finish},
          {binding: 2, resource: groomMask},
        ],
      });
      bindGroupCache.set(key, bg);
    }
    return bg;
  };

  const skinFinishView = () => texViewCache.get(api.HUMAN_MATERIAL_MAPS.skin.finish) ?? flatNormView;
  const skinViewFor = (kind: HumanKind, tone: keyof typeof MPFB_SKIN_GRADE) => {
    const g = kind === "adult-female" ? "female" : "male";
    const fileTone = tone === "tan" ? "olive" : (tone === "brown" || tone === "deep" ? "deep" : tone);
    return texViewCache.get(`${HUMANS_V3_API_BASE}mpfb/skin-${g}-${fileTone}.webp`) ?? whiteView;
  };
  const groomMaskFor = (kind: HumanKind) => {
    const g = kind === "adult-female" ? "female" : "male";
    return texViewCache.get(`${HUMANS_V3_API_BASE}mpfb/groom-mask-${g}.webp`) ?? blackView;
  };
  const hairTexFor = (kind: HumanKind, hair: string) => {
    if (kind === "adult-female") {
      const f = texViewCache.get(`${HUMANS_V3_API_BASE}groom-female-${hair}.webp`);
      if (f) return f;
    }
    const url = api.HUMAN_GROOM_TEXTURES[hair];
    return (url ? texViewCache.get(url) : undefined) ?? whiteView;
  };
  const wardrobeTexFor = (texKey: string) => ({
    diff: texViewCache.get(`${HUMANS_V3_API_BASE}wardrobe/${texKey}-diff.webp`) ?? whiteView,
    norm: texViewCache.get(`${HUMANS_V3_API_BASE}wardrobe/${texKey}-norm.webp`) ?? flatNormView,
  });
  const shoeTexFor = (shoeKey: keyof typeof SHOE_CATALOG) => {
    const sm = SHOE_CATALOG[shoeKey];
    return {
      diff: texViewCache.get(`${HUMANS_V3_API_BASE}wardrobe/${sm.tex}-diff.webp`) ?? whiteView,
      norm: texViewCache.get(`${HUMANS_V3_API_BASE}wardrobe/${sm.normTex}-norm.webp`) ?? flatNormView,
    };
  };

  // Load animations + both base genders in parallel right away
  let animLib: {boneCount: number; bytes: number; clips: Record<string, unknown>};
  const kindCache = new Map<HumanKind, KindGpuCache>();
  try {
    const [lib, maleBase, femaleBase] = await Promise.all([
      api.getHumanAnimations(abort.signal),
      api.getHumanSkinnedAsset("adult-male", abort.signal),
      api.getHumanSkinnedAsset("adult-female", abort.signal),
    ]);
    if (!active() || disposed) return undefined;
    animLib = lib;
    for (const [kind, raw] of [["adult-male", maleBase], ["adult-female", femaleBase]] as const) {
      const parts: Record<string, PartGpu> = {};
      const grooming: Record<string, PartGpu> = {};
      for (const [name, p] of Object.entries(raw.parts)) {
        const gpu = makePartGpu(p);
        if (["crop", "swept", "parted", "textured", "ponytail", "long", "beard", "moustache"].includes(name)) {
          grooming[name] = gpu;
        } else {
          parts[name] = gpu;
        }
      }
      const height = kind === "adult-female" ? 1.66 : 1.78;
      kindCache.set(kind, {
        kind,
        parts,
        grooming,
        faceRef: new Float32Array([0, height - 0.112, 0.056, 1 / 0.032]),
        loadedPacks: new Set(),
      });
    }
  } catch (error) {
    console.warn("Humans API v3.0 base assets unavailable:", error);
    return undefined;
  }

  // Background streaming of skin/hair/wardrobe textures + all 9 archetype packs (zero startup stall!)
  const kickTexture = (url: string, fallback: GPUTextureView) => {
    void loadTex(url, fallback);
  };
  kickTexture(api.HUMAN_MATERIAL_MAPS.skin.finish, flatNormView);
  for (const g of ["male", "female"] as const) {
    for (const tone of ["light", "warm", "olive", "deep"] as const) {
      kickTexture(`${HUMANS_V3_API_BASE}mpfb/skin-${g}-${tone}.webp`, whiteView);
    }
    kickTexture(`${HUMANS_V3_API_BASE}mpfb/groom-mask-${g}.webp`, blackView);
  }
  for (const url of Object.values(api.HUMAN_GROOM_TEXTURES)) kickTexture(url, whiteView);
  for (const k of ["ponytail", "long", "swept", "parted", "textured", "crop"]) {
    kickTexture(`${HUMANS_V3_API_BASE}groom-female-${k}.webp`, whiteView);
  }
  for (const baseTex of [
    "male-casual", "male-urban", "male-shirt", "male-suit",
    "female-casual", "female-elegant", "female-summer", "female-sport",
  ]) {
    kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${baseTex}-diff.webp`, whiteView);
    kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${baseTex}-norm.webp`, flatNormView);
  }

  const loadedTexKeys = new Set<string>();
  const ensurePackTextures = (pack: string) => {
    const texKeys: string[] = [];
    if (pack === "headgear") {
      texKeys.push("hg-cap", "hg-beanie", "hg-visor", "hg-hardhat", "hg-police_cap", "hg-combat_helmet", "hg-sunglasses", "hg-glasses");
    } else {
      for (const list of [MALE_PRESETS, FEMALE_PRESETS]) {
        for (const p of list) {
          if (!p.packs.includes(pack)) continue;
          if (p.topTex) texKeys.push(p.topTex);
          if (p.botTex) texKeys.push(p.botTex);
          if (p.fullTex) texKeys.push(p.fullTex);
        }
      }
    }
    for (const key of texKeys) {
      if (loadedTexKeys.has(key)) continue;
      loadedTexKeys.add(key);
      kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${key}-diff.webp`, whiteView);
      kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${key}-norm.webp`, flatNormView);
    }
    if (pack === "wardrobe" || pack === "shoes-extra") {
      for (const sm of Object.values(SHOE_CATALOG)) {
        if (sm.pack !== pack) continue;
        kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${sm.tex}-diff.webp`, whiteView);
        kickTexture(`${HUMANS_V3_API_BASE}wardrobe/${sm.normTex}-norm.webp`, flatNormView);
      }
    }
  };

  void (async () => {
    const packOrder = ["wardrobe", "business", "street", "sport", "worker", "police", "shoes-extra", "headgear", "soldier"];
    for (const pack of packOrder) {
      if (disposed || !active()) return;
      ensurePackTextures(pack);
      await Promise.all(
        (["adult-male", "adult-female"] as const).map(async kind => {
          const entry = kindCache.get(kind);
          if (!entry || entry.loadedPacks.has(pack)) return;
          try {
            const data = await api.getHumanSkinnedPack(kind, pack, abort.signal);
            if (disposed || !active()) return;
            for (const [name, p] of Object.entries(data.parts)) {
              if (!entry.parts[name]) entry.parts[name] = makePartGpu(p);
            }
            entry.loadedPacks.add(pack);
          } catch {
            // Optional pack failed — character gracefully falls back to base casual outfit
          }
        }),
      );
    }
  })();

  // Populate up to 48 boulevard benches (some with 2 seated companions!) + 32 conversational social pairs
  const benchNpcs: BenchNpc[] = [];
  const socialPairs: SocialPair[] = [];
  if (benches.length) {
    const stride = Math.max(1, Math.floor(benches.length / 44));
    for (let i = 0; i < benches.length && benchNpcs.length < 56; i += stride) {
      const bench = benches[i];
      const seed = 7001 + i * 37;
      const c = Math.cos(bench.yaw), s = Math.sin(bench.yaw);
      const isDouble = (hashU32(seed, 29) % 100) < 38 && benchNpcs.length + 2 <= 56;
      const lateralSeats = isDouble ? [-0.46, 0.46] : [0];
      for (let seatIdx = 0; seatIdx < lateralSeats.length; seatIdx++) {
        const lat = lateralSeats[seatIdx];
        const sSeed = seed + seatIdx * 131;
        const style = pickStyle(sSeed);
        const startStage: BenchNpc["stage"] = (i + seatIdx) % 3 === 0 ? "sit_phone" : "sit_idle";
        const ctrl = api.createHumanAnimController(animLib, style.kind, startStage);
        const seatPos: V3 = [bench.position[0] + c * lat, bench.position[1], bench.position[2] - s * lat];
        benchNpcs.push({
          bench,
          seatPos,
          ctrl,
          style,
          stage: startStage,
          timer: 7 + (hashU32(sSeed, 21) % 14),
          standBlend: 0,
          accDt: 0,
        });
      }
      // Place lively 2-person conversational pairs ~2.9 m aside along the promenade
      if (socialPairs.length < 32) {
        const sSeed = 9001 + i * 53;
        const sideSign = i % 2 === 0 ? 1 : -1;
        const baseX = bench.position[0] + c * (2.8 * sideSign) + s * 0.85;
        const baseY = bench.position[1];
        const baseZ = bench.position[2] - s * (2.8 * sideSign) + c * 0.85;
        const sep = 0.68;
        const aPos: V3 = [baseX - c * sep, baseY, baseZ + s * sep];
        const bPos: V3 = [baseX + c * sep, baseY, baseZ - s * sep];
        const aYaw = Math.atan2(bPos[0] - aPos[0], bPos[2] - aPos[2]);
        const bYaw = Math.atan2(aPos[0] - bPos[0], aPos[2] - bPos[2]);
        const aStyle = pickStyle(sSeed);
        const bStyle = pickStyle(sSeed + 17);
        const aCtrl = api.createHumanAnimController(animLib, aStyle.kind, "talk_gesture");
        const bCtrl = api.createHumanAnimController(animLib, bStyle.kind, "listen_nod");
        socialPairs.push({
          aPos, aYaw, bPos, bYaw,
          aCtrl, bCtrl, aStyle, bStyle,
          timer: 4 + (hashU32(sSeed, 19) % 7),
          speaker: 0,
          accDt: 0,
        });
      }
    }
  }

  // Populate waiting commuters at EVERY bus shelter (including Cape Core stops at end of stops array!)
  // Only nearby frustum-visible commuters are rendered each frame (within busStopBudget).
  const busCommuters: BusStopCommuter[] = [];
  for (let sIdx = 0; sIdx < stops.length; sIdx++) {
    const stop = stops[sIdx];
    const sc = Math.cos(stop.yaw), ss = Math.sin(stop.yaw);
    // Exact fixtureCollision basis: world = origin + (lx*c - lz*s, 0, lx*s + lz*c)
    // Shelter bench faces -Z_local toward the street -> world forward = (+s, 0, -c)
    const faceStreetYaw = Math.atan2(ss, -sc);
    const localPt = (lx: number, lz: number): V3 => [
      stop.origin[0] + lx * sc - lz * ss,
      stop.origin[1],
      stop.origin[2] + lx * ss + lz * sc,
    ];
    const slots: readonly {lx: number; lz: number; seated: boolean}[] = [
      {lx: 0.25, lz: 0.26, seated: true},   // Seated cleanly on shelter wooden bench
      {lx: -1.35, lz: -0.25, seated: false}, // Standing under shelter curb-side
      ...(sIdx % 2 === 0 ? [{lx: 1.55, lz: -0.22, seated: false}] : []),
    ];
    for (let k = 0; k < slots.length; k++) {
      const sl = slots[k];
      const seed = 14001 + sIdx * 71 + k * 29;
      const style = pickStyle(seed);
      const wp = localPt(sl.lx, sl.lz);
      const startClip = sl.seated ? (k % 2 === 0 ? "sit_idle" : "sit_phone") : style.idleClip;
      const ctrl = api.createHumanAnimController(animLib, style.kind, startClip);
      busCommuters.push({
        stopIdx: sIdx,
        stopPos: stop.origin,
        waitPos: wp,
        waitYaw: faceStreetYaw,
        seated: sl.seated,
        pos: [wp[0], wp[1], wp[2]],
        yaw: faceStreetYaw,
        ctrl,
        style,
        state: "waiting",
        busId: -1,
        timer: 4 + (hashU32(seed, 5) % 8),
        targetPos: [wp[0], wp[1], wp[2]],
        accDt: 0,
      });
    }
  }

  const walkerActors = new WeakMap<CapeWalker, ManagedNpc>();
  const driverActors = new Map<number, DriverActor>();
  const rigCache = new Map<string, VozilaRig>();
  const getRig = (kind: string, seatId: string): VozilaRig => {
    const key = `${kind}:${seatId}`;
    let rig = rigCache.get(key);
    if (!rig) {
      rig = api.getVozilaVehicleRig(kind, seatId);
      rigCache.set(key, rig);
    }
    return rig;
  };

  let timeMode: TimeOfDay = "day";
  let solarState: SolarState | undefined;
  let windStrength = 0.7;
  let visible = true;
  let lastUpdateSec = 0;
  let activeCharCount = 0;
  let activeDrawCount = 0;
  let activeTriangles = 0;
  let renderCallCount = 0;
  let updateCallCount = 0;
  const opaqueCmds: DrawCmd[] = [];
  const alphaCmds: DrawCmd[] = [];
  const charMatScratch = new Float32Array(16);

  const emitDraw = (
    charSlot: number,
    part: PartGpu,
    bg: GPUBindGroup,
    tint: readonly number[],
    isFemale: number,
    mode: number,
    subMode: number,
    waistLayer: number,
    transparent: boolean,
  ) => {
    if (activeDrawCount >= maxDraws) return;
    const idx = activeDrawCount++;
    const off = idx * DRAW_FLOATS;
    drawsCpu[off] = tint[0]; drawsCpu[off + 1] = tint[1]; drawsCpu[off + 2] = tint[2]; drawsCpu[off + 3] = tint[3] ?? 1;
    drawsCpu[off + 4] = part.morphRange; drawsCpu[off + 5] = waistLayer; drawsCpu[off + 6] = 0; drawsCpu[off + 7] = isFemale;
    drawsCpu[off + 8] = mode; drawsCpu[off + 9] = subMode; drawsCpu[off + 10] = part.hasUv ? 1 : 0; drawsCpu[off + 11] = 1;
    drawsU32[off + 12] = charSlot; drawsU32[off + 13] = 0; drawsU32[off + 14] = 0; drawsU32[off + 15] = 0;
    activeTriangles += part.count / 3;
    const list = transparent ? alphaCmds : opaqueCmds;
    list.push({part, bg, drawIdx: idx, transparent});
  };

  const pushCharacter = (
    style: CharacterStyle,
    ctrl: AnimController,
    dt: number,
    charPos: readonly [number, number, number],
    charYaw: number,
    charMat: Float32Array,
    strideAmp: number,
    opts?: {
      steeringIK?: Record<string, unknown> | null;
      leftHandIK?: {target: readonly [number, number, number]; weight?: number; grip?: string; role?: string} | null;
      rightHandIK?: {target: readonly [number, number, number]; weight?: number; grip?: string; role?: string} | null;
      playbackRate?: number;
      skipLowerLegs?: boolean;
      cachedBones?: Float32Array;
      farLod?: boolean;
    },
  ) => {
    if (activeCharCount >= maxChars) return;
    const entry = kindCache.get(style.kind);
    if (!entry) return;
    const slot = activeCharCount++;
    const bodyPreset = api.HUMAN_BODY_PRESETS[style.bodyType] ?? api.HUMAN_BODY_PRESETS.average;
    const agePreset = api.HUMAN_AGE_PRESETS[style.ageGroup] ?? api.HUMAN_AGE_PRESETS.young;
    const boneSlice = boneMatsCpu.subarray(slot * 64 * 16, (slot + 1) * 64 * 16);
    if (opts?.cachedBones) {
      boneSlice.set(opts.cachedBones);
    } else {
      ctrl.update(dt, boneSlice, {
        inPlace: true,
        postureStoop: agePreset.postureStoop,
        heightScale: agePreset.heightScale,
        heavyWeight: bodyPreset.morph[0],
        muscularWeight: bodyPreset.morph[2],
        charPos,
        charYaw,
        steeringIK: opts?.steeringIK,
        leftHandIK: opts?.leftHandIK,
        rightHandIK: opts?.rightHandIK,
        playbackRate: opts?.playbackRate,
      });
    }

    const isFemale = style.kind === "adult-female" ? 1 : 0;
    const hairTint = HAIR_COLORS[style.hairColor] ?? HAIR_COLORS.brown;
    const skinTint = MPFB_SKIN_GRADE[style.skinTone] ?? MPFB_SKIN_GRADE.warm;
    const scalpFade = style.hair === "bald" ? 0 : isFemale > 0.5 ? 0.55 : style.hair === "buzz" ? 0.82 : 0.95;
    const browStr = isFemale > 0.5 ? 0.85 : 0.96;
    const beardStr = isFemale > 0.5 ? 0 : style.facial === "none" ? 0 : style.facial === "beard" ? 0.92 : 0.76;
    const stacheOnly = style.facial === "moustache" ? 1 : 0;

    const cOff = slot * CHAR_FLOATS;
    charsCpu.set(charMat, cOff);
    charsCpu[cOff + 16] = bodyPreset.morph[0];
    charsCpu[cOff + 17] = bodyPreset.morph[1];
    charsCpu[cOff + 18] = bodyPreset.morph[2];
    charsCpu[cOff + 19] = agePreset.oldMorph;
    charsCpu.set(entry.faceRef, cOff + 20);
    charsCpu[cOff + 24] = hairTint[0]; charsCpu[cOff + 25] = hairTint[1]; charsCpu[cOff + 26] = hairTint[2]; charsCpu[cOff + 27] = scalpFade;
    charsCpu[cOff + 28] = browStr; charsCpu[cOff + 29] = beardStr; charsCpu[cOff + 30] = stacheOnly; charsCpu[cOff + 31] = agePreset.skinAge;
    charsCpu[cOff + 32] = strideAmp; charsCpu[cOff + 33] = 0; charsCpu[cOff + 34] = 0; charsCpu[cOff + 35] = 0;

    const p = style.preset;
    const fullPart = p.full ? entry.parts[p.full] : undefined;
    const topPart = fullPart ? undefined : (p.top ? entry.parts[p.top] : undefined) ?? entry.parts.tshirt;
    const botPart = fullPart ? undefined : (p.bot ? entry.parts[p.bot] : undefined) ?? entry.parts.straight;
    const fallbackCasual = !fullPart && ((p.top && !entry.parts[p.top]) || (p.bot && !entry.parts[p.bot]));
    const shoeMeta = SHOE_CATALOG[p.shoe] ?? SHOE_CATALOG["sneakers-white"];
    const shoePart = entry.parts[shoeMeta.mesh];

    const isShortOrSkirt = !fallbackCasual && (
      p.full === "fsuit1_full" ||
      (!fullPart && (
        p.bot === "summer_bot" || p.bot === "run_shorts" || p.bot === "street_shorts" || (isFemale > 0.5 && p.bot === "slim")
      ))
    );
    // Crop tops (`sport_top`, `summer_top`) expose the midriff/stomach skin — NEVER discard torso skin for them!
    const isExposedMidriff = !fallbackCasual && (p.top === "sport_top" || p.top === "summer_top");
    const isSleeveless = !fallbackCasual && (
      p.top === "tank_sport" || p.top === "tank_white" || p.top === "sport_top" || p.top === "summer_top" || p.full === "overalls_full"
    );
    const isTank = !fallbackCasual && (p.top === "tank_sport" || p.top === "tank_white");
    const isTucked = !fullPart && !fallbackCasual && (
      p.top === "bizshirt_top" || p.top === "police_vest_short" || p.top === "police_vest_long" ||
      p.top === "police_shirt" || p.top === "police_shirt_short" || p.top === "soldier_top" || p.top === "soldier_top_short"
    );
    const isUniformShort = !fallbackCasual && (p.top === "police_vest_short" || p.top === "police_shirt_short" || p.top === "soldier_top_short");
    const isHighBoot = shoeMeta.mesh === "boots" || shoeMeta.mesh === "combat_boots";

    const skinOccMask =
      (isShortOrSkirt ? 0 : 1) |
      2 |
      (isHighBoot ? 4 : 0) |
      (isSleeveless || isExposedMidriff ? 0 : 8) |
      (isTank && !isExposedMidriff ? 16 : 0);
    const armOccMode = isSleeveless ? 0 : isUniformShort ? 2 : 1;

    const skinView = skinViewFor(style.kind, style.skinTone);
    const skinBg = getBindGroup(`skin:${style.kind}:${style.skinTone}`, skinView, skinFinishView(), groomMaskFor(style.kind));
    if (entry.parts.skin) emitDraw(slot, entry.parts.skin, skinBg, skinTint, isFemale, 1, skinOccMask, 0, false);
    if ((p.arms || fallbackCasual) && entry.parts.arms) {
      const armsBg = getBindGroup(`arms:${style.kind}:${style.skinTone}`, skinView, skinFinishView(), blackView);
      emitDraw(slot, entry.parts.arms, armsBg, skinTint, isFemale, 2, armOccMode, 0, false);
    }
    const detailBg = getBindGroup("details", whiteView, flatNormView, blackView);
    if (entry.parts.details) emitDraw(slot, entry.parts.details, detailBg, [1, 1, 1, 1], isFemale, 0, shoePart ? 1 : 0, 0, false);

    if (fullPart && p.fullTex) {
      const tp = wardrobeTexFor(p.fullTex);
      const bg = getBindGroup(`gar:${p.fullTex}`, tp.diff, tp.norm, blackView);
      emitDraw(slot, fullPart, bg, style.topTint, isFemale, 3, 1, 0, false);
    } else {
      const topKey = fallbackCasual ? (isFemale ? "female-casual" : "male-casual") : (p.topTex ?? "male-casual");
      const botKey = fallbackCasual ? (isFemale ? "female-casual" : "male-casual") : (p.botTex ?? "male-casual");
      const topLayer = isTucked ? -2 : 1;
      const botLayer = isTucked ? 0 : -1;
      if (topPart) {
        const tp = wardrobeTexFor(topKey);
        const bg = getBindGroup(`gar:${topKey}`, tp.diff, tp.norm, blackView);
        emitDraw(slot, topPart, bg, style.topTint, isFemale, 3, p.neutralTop || fallbackCasual ? 2 : 1, topLayer, false);
      }
      if (botPart) {
        const tp = wardrobeTexFor(botKey);
        const bg = getBindGroup(`gar:${botKey}`, tp.diff, tp.norm, blackView);
        emitDraw(slot, botPart, bg, style.botTint, isFemale, 4, 1, botLayer, false);
      }
    }
    if (shoePart && !opts?.skipLowerLegs) {
      const sp = shoeTexFor(p.shoe);
      const bg = getBindGroup(`shoe:${p.shoe}`, sp.diff, sp.norm, blackView);
      emitDraw(slot, shoePart, bg, [1, 1, 1, 1], isFemale, 7, shoeMeta.leather ? 2 : 1, 0, false);
    }

    const [hgKey, hgColKey] = p.hg === "none" ? [null, null] : p.hg.split(":");
    const hgPart = hgKey ? entry.parts[hgKey] : undefined;
    const coversCrown = !!hgPart && (hgKey === "cap" || hgKey === "beanie" || hgKey === "hardhat" || hgKey === "police_cap" || hgKey === "combat_helmet");
    const hideHair = coversCrown && (isFemale < 0.5 || style.hair !== "ponytail");
    if (!hideHair && style.hair !== "bald" && style.hair !== "buzz") {
      const hairPart = entry.grooming[style.hair];
      if (hairPart) {
        const hv = hairTexFor(style.kind, style.hair);
        const bg = getBindGroup(`hair:${style.kind}:${style.hair}`, hv, flatNormView, blackView);
        emitDraw(slot, hairPart, bg, hairTint, isFemale, 5, 1, 0, true);
      }
    }
    if (!opts?.farLod && isFemale < 0.5 && style.facial === "beard" && entry.grooming.beard) {
      const hv = hairTexFor(style.kind, "beard");
      const bg = getBindGroup("hair:beard", hv, flatNormView, blackView);
      emitDraw(slot, entry.grooming.beard, bg, hairTint, isFemale, 5, 2, 0, true);
    }
    if (!opts?.farLod && isFemale < 0.5 && style.facial === "moustache" && entry.grooming.moustache) {
      const hv = hairTexFor(style.kind, "moustache");
      const bg = getBindGroup("hair:moustache", hv, flatNormView, blackView);
      emitDraw(slot, entry.grooming.moustache, bg, hairTint, isFemale, 5, 2, 0, true);
    }
    if (hgPart && hgKey) {
      const hgTint = HG_COLORS[hgColKey ?? "orig"] ?? HG_COLORS.orig;
      const hgSub = hgKey === "combat_helmet" ? 6 : hgKey === "police_cap" ? 5 : hgKey === "hardhat" ? 2 : 1;
      const hp = wardrobeTexFor(`hg-${hgKey}`);
      const bg = getBindGroup(`gar:hg-${hgKey}`, hp.diff, hp.norm, blackView);
      emitDraw(slot, hgPart, bg, hgTint, isFemale, 8, hgSub, 0, false);
    }
    if (!opts?.farLod && p.eye !== "none" && entry.parts[p.eye]) {
      const eyeSub = p.eye === "sunglasses" ? 3 : 4;
      const ep = wardrobeTexFor(`hg-${p.eye}`);
      const bg = getBindGroup(`gar:hg-${p.eye}`, ep.diff, ep.norm, blackView);
      emitDraw(slot, entry.parts[p.eye], bg, [1, 1, 1, 0], isFemale, 8, eyeSub, 0, p.eye === "glasses");
    }
    return slot;
  };

  // Register custom WebGPU draw pass on ForgeNG Scene (exact same hook as islandWater.ts!)
  let binding = sceneBindings.get(scene);
  if (!binding) {
    const slot: RenderPassBinding = {};
    scene.add({render: pass => slot.humans?.render(pass)});
    binding = slot;
    sceneBindings.set(scene, binding);
  }

  const renderPass = (pass: GPURenderPassEncoder) => {
    renderCallCount++;
    if (!visible || disposed || activeDrawCount === 0) return;
    const camera = scene.camera;
    const samples = engine.getMSAASampleCount();
    const vel = engine.getVelocityOutputRequired();
    const getPipe = (transparent: boolean) => {
      const key = `${samples}/${vel}/${transparent ? 1 : 0}`;
      let p = pipelines.get(key);
      if (!p) {
        p = makePipeline(samples, vel, transparent);
        pipelines.set(key, p);
      }
      return p;
    };

    const light = daylight[timeMode];
    const dir = solarState?.direction ?? light.direction;
    const sunCol = solarState?.sun ?? light.sun;
    const skyCol = solarState?.sky ?? light.sky;
    const fogCol = solarState?.fog ?? light.sky;
    const dayFactor = solarState ? Math.min(1, solarState.ibl / 0.51) : timeMode === "day" ? 1 : timeMode === "dusk" ? 0.35 : 0.04;
    frameUniformCpu.set(camera.viewProjectionMatrix, 0);
    frameUniformCpu[16] = camera.position[0];
    frameUniformCpu[17] = camera.position[1];
    frameUniformCpu[18] = camera.position[2];
    frameUniformCpu[19] = (performance.now() / 1000) % 65536;
    // sunDir in shader points TOWARD sun (-dir)
    frameUniformCpu[20] = -dir[0]; frameUniformCpu[21] = -dir[1]; frameUniformCpu[22] = -dir[2];
    frameUniformCpu[23] = solarState?.intensity ?? light.intensity;
    frameUniformCpu[24] = sunCol[0]; frameUniformCpu[25] = sunCol[1]; frameUniformCpu[26] = sunCol[2]; frameUniformCpu[27] = dayFactor;
    frameUniformCpu[28] = skyCol[0]; frameUniformCpu[29] = skyCol[1]; frameUniformCpu[30] = skyCol[2]; frameUniformCpu[31] = solarState?.ambient ?? light.ambient;
    frameUniformCpu[32] = fogCol[0]; frameUniformCpu[33] = fogCol[1]; frameUniformCpu[34] = fogCol[2]; frameUniformCpu[35] = solarState?.fogDensityClear ?? 0.012;
    frameUniformCpu[36] = windStrength * 0.8; frameUniformCpu[37] = 0.08; frameUniformCpu[38] = -windStrength * 0.5; frameUniformCpu[39] = windStrength;

    device.queue.writeBuffer(frameUniformBuf, 0, frameUniformCpu);
    if (activeCharCount > 0) {
      device.queue.writeBuffer(boneMatsBuf, 0, boneMatsCpu, 0, activeCharCount * 64 * 16);
      device.queue.writeBuffer(charsBuf, 0, charsCpu, 0, activeCharCount * CHAR_FLOATS);
    }
    device.queue.writeBuffer(drawsBuf, 0, drawsCpu, 0, activeDrawCount * DRAW_FLOATS);

    const drawBatch = (cmds: DrawCmd[], transparent: boolean) => {
      if (!cmds.length) return;
      pass.setPipeline(getPipe(transparent));
      pass.setBindGroup(0, frameBindGroup);
      let prevBg: GPUBindGroup | undefined;
      let prevPart: PartGpu | undefined;
      for (let i = 0; i < cmds.length; i++) {
        const c = cmds[i];
        if (c.bg !== prevBg) {
          pass.setBindGroup(1, c.bg);
          prevBg = c.bg;
        }
        if (c.part !== prevPart) {
          pass.setVertexBuffer(0, c.part.posBuf);
          pass.setVertexBuffer(1, c.part.nrmBuf);
          pass.setVertexBuffer(2, c.part.colBuf);
          pass.setVertexBuffer(3, c.part.uvBuf);
          pass.setVertexBuffer(4, c.part.skinBuf);
          pass.setVertexBuffer(5, c.part.morphBuf);
          pass.setIndexBuffer(c.part.idxBuf, "uint32");
          prevPart = c.part;
        }
        pass.drawIndexed(c.part.count, 1, 0, 0, c.drawIdx);
      }
    };

    drawBatch(opaqueCmds, false);
    drawBatch(alphaCmds, true);
  };
  binding.humans = {render: renderPass};

  // Scratch candidate lists for distance-prioritized slot allocation
  const maxPedDistSq = (qualityTier === "low" ? 72 : qualityTier === "medium" ? 95 : 125) ** 2;
  const maxBenchDistSq = (qualityTier === "low" ? 65 : 105) ** 2;
  const maxDriverDistSq = (qualityTier === "low" ? 62 : qualityTier === "medium" ? 88 : 110) ** 2;
  const walkerCands: {w: CapeWalker; floor: number; d2: number}[] = [];
  const driverCands: VehicleDriverSample[] = [];

  const controller: HumansV3Controller = {
    ready: true,
    setTime(time) {
      timeMode = time;
    },
    setSolar(solar) {
      solarState = solar;
    },
    setWind(strength) {
      windStrength = strength;
    },
    setVisible(on) {
      visible = on;
    },
    update(nowSec, eye, outside, occ, walkers, floorAt, drivers) {
      if (disposed || !visible) {
        activeCharCount = 0;
        activeDrawCount = 0;
        activeTriangles = 0;
        opaqueCmds.length = 0;
        alphaCmds.length = 0;
        return;
      }
      updateCallCount++;
      const dt = lastUpdateSec > 0 ? Math.min(0.05, Math.max(0.001, nowSec - lastUpdateSec)) : 0.016;
      lastUpdateSec = nowSec;
      activeCharCount = 0;
      activeDrawCount = 0;
      activeTriangles = 0;
      opaqueCmds.length = 0;
      alphaCmds.length = 0;

      const eyeTuple: readonly [number, number, number] = [eye[0], eye[1], eye[2]];

      // 1) Prioritize closest visible walking/waiting pedestrians
      walkerCands.length = 0;
      for (let i = 0; i < walkers.length; i++) {
        const w = walkers[i];
        const [x, y, z] = w.position;
        const d2 = (x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2;
        if (d2 > maxPedDistSq) continue;
        if (outside(x, y + 0.9, z, 2.0)) continue;
        if (d2 > 32 * 32 && occ && occ(x, y + 1.9, z, 1.4)) continue;
        walkerCands.push({w, floor: floorAt(x, z, y), d2});
      }
      walkerCands.sort((a, b) => a.d2 - b.d2);

      // Reserve dedicated slots for drivers (ALL vehicles island-wide!), bus commuters, benches & social pairs
      const driverBudget = Math.min(48, Math.floor(maxChars * 0.32));
      const busStopBudget = Math.min(18, Math.floor(maxChars * 0.12));
      const benchBudget = Math.min(16, Math.floor(maxChars * 0.10));
      const socialBudget = Math.min(16, Math.floor(maxChars * 0.10));
      const walkerLimit = Math.max(24, maxChars - driverBudget - busStopBudget - benchBudget - socialBudget);

      // 0) Sort ALL nearby vehicles (downtown + motorway + ring road + harbor buses) closest-first so EVERY visible car has a driver!
      driverCands.length = 0;
      for (let i = 0; i < drivers.length; i++) {
        const drv = drivers[i];
        if (drv.distSq <= maxDriverDistSq) driverCands.push(drv);
      }
      driverCands.sort((a, b) => a.distSq - b.distSq);

      for (let i = 0; i < walkerCands.length && activeCharCount < walkerLimit; i++) {
        const {w, floor, d2} = walkerCands[i];
        let actor = walkerActors.get(w);
        if (!actor) {
          const style = pickStyle(1009 + w.variant * 97 + i * 13, w.runner ? "runner" : undefined, !!w.runner);
          const moving = w.moving ?? w.stage !== "waiting";
          const startClip = moving ? style.walkClip : style.idleClip;
          const ctrl = api.createHumanAnimController(animLib, style.kind, startClip);
          actor = {ctrl, style, lastMoving: moving, lastClip: startClip, idleTimer: 5 + (w.variant % 6), lastSeen: nowSec, accDt: 0};
          walkerActors.set(w, actor);
        }
        actor.lastSeen = nowSec;
        const actualSpeed = w.actualSpeed ?? (w.moving === false || w.stage === "waiting" ? 0 : actor.style.isRunner ? 2.8 : 1.2);
        const moving = (w.moving ?? w.stage !== "waiting") && actualSpeed > 0.18;
        if (moving !== actor.lastMoving) {
          actor.lastMoving = moving;
          const nextClip = moving ? actor.style.walkClip : actor.style.idleClip;
          actor.ctrl.transitionTo(nextClip, {autoGenderWalk: true, phaseMatch: moving});
          actor.lastClip = nextClip;
        } else if (!moving) {
          actor.idleTimer -= dt;
          if (actor.idleTimer <= 0) {
            actor.idleTimer = 6 + (hashU32(Math.floor(nowSec * 10), w.variant + i) % 8);
            const nextIdle = URBAN_IDLES[hashU32(w.variant + i, Math.floor(nowSec)) % URBAN_IDLES.length];
            if (nextIdle !== actor.lastClip) {
              actor.ctrl.transitionTo(nextIdle);
              actor.lastClip = nextIdle;
            }
          }
        }
        // Foot-locked playbackRate synced to actual 2D ground movement speed (zero foot sliding!)
        const nativeSpeed = CLIP_NATIVE_SPEED[actor.lastClip];
        const playbackRate = moving && nativeSpeed
          ? Math.max(0.58, Math.min(1.42, actualSpeed / nativeSpeed))
          : 1.0;

        // Contextual natural gaze:
        // 1) If passing or politely yielding to another pedestrian, look at THEM (not up at the camera!)
        // 2) Otherwise only glance gently toward the player if very close (< 6 m) AND near street eye level!
        const eyeHeightDiff = Math.abs(eye[1] - (floor + 1.6));
        if (w.lookTarget) {
          actor.ctrl.setLookTarget(w.lookTarget, {weight: 0.72, bodyFollow: 0.25});
        } else if (d2 < 6.0 * 6.0 && eyeHeightDiff < 1.8) {
          actor.ctrl.setLookTarget(eyeTuple, {weight: 0.48, bodyFollow: 0.18});
        } else {
          actor.ctrl.clearLookTarget();
        }
        const [x, , z] = w.position;
        makeCharTransformInto(charMatScratch, 0, x, floor, z, w.heading);
        // Distance-adaptive staggered skeleton evaluation (every frame <38m, every 2nd 38-78m, every 3rd >78m)
        const cadence = d2 < 38 * 38 ? 1 : d2 < 78 * 78 ? 2 : 3;
        actor.accDt += dt;
        const doEval = cadence === 1 || !actor.bones || ((updateCallCount + i) % cadence === 0);
        const evalDt = doEval ? Math.min(0.1, actor.accDt) : 0;
        if (doEval) actor.accDt = 0;
        const slot = pushCharacter(actor.style, actor.ctrl, evalDt, [x, floor, z], w.heading, charMatScratch, moving ? (actor.style.isRunner ? 1.0 : 0.6) : 0, {
          playbackRate,
          cachedBones: doEval ? undefined : actor.bones,
          farLod: d2 > 68 * 68,
        });
        if (doEval && cadence > 1 && slot !== undefined) {
          actor.bones ??= new Float32Array(64 * 16);
          actor.bones.set(boneMatsCpu.subarray(slot * 1024, (slot + 1) * 1024));
        }
      }

      // 2) Bench-Sitting NPCs (0.45 m seat height: sit_down -> sit_idle <-> sit_phone -> stand_up -> idle)
      let benchUsed = 0;
      for (let i = 0; i < benchNpcs.length && benchUsed < benchBudget && activeCharCount < maxChars; i++) {
        const bn = benchNpcs[i];
        const [bx, by, bz] = bn.seatPos;
        const d2 = (bx - eye[0]) ** 2 + (by - eye[1]) ** 2 + (bz - eye[2]) ** 2;
        if (d2 > maxBenchDistSq || outside(bx, by + 0.85, bz, 1.6)) continue;
        if (d2 > 32 * 32 && occ && occ(bx, by + 1.8, bz, 1.3)) continue;
        benchUsed++;
        bn.timer -= dt;
        if (bn.timer <= 0) {
          if (bn.stage === "sit_idle") {
            bn.stage = hashU32(i, Math.floor(nowSec)) % 4 === 0 ? "stand_up" : "sit_phone";
            bn.timer = bn.stage === "stand_up" ? 2.2 : 9 + (i % 7);
          } else if (bn.stage === "sit_phone") {
            bn.stage = "sit_idle";
            bn.timer = 10 + (i % 7);
          } else if (bn.stage === "stand_up") {
            bn.stage = "idle";
            bn.timer = 4.5;
          } else if (bn.stage === "idle") {
            bn.stage = "sit_down";
            bn.timer = 2.4;
          } else {
            bn.stage = "sit_idle";
            bn.timer = 10 + (i % 8);
          }
          bn.ctrl.transitionTo(bn.stage);
        }
        const targetStand = bn.stage === "idle" || bn.stage === "stand_up" ? 1 : 0;
        bn.standBlend += (targetStand - bn.standBlend) * Math.min(1, dt * 2.2);
        const fwd = bn.standBlend * 0.42;
        const sx = bx + Math.sin(bn.bench.yaw) * fwd;
        const sz = bz + Math.cos(bn.bench.yaw) * fwd;
        if (d2 < 7.5 * 7.5 && Math.abs(eye[1] - (by + 1.25)) < 2.0) {
          bn.ctrl.setLookTarget(eyeTuple, {weight: 0.55, bodyFollow: 0.22});
        } else {
          bn.ctrl.clearLookTarget();
        }
        makeCharTransformInto(charMatScratch, 0, sx, by, sz, bn.bench.yaw);
        const cadence = d2 < 35 * 35 ? 1 : 2;
        bn.accDt += dt;
        const doEval = cadence === 1 || !bn.bones || ((updateCallCount + i) % cadence === 0);
        const evalDt = doEval ? Math.min(0.1, bn.accDt) : 0;
        if (doEval) bn.accDt = 0;
        const slot = pushCharacter(bn.style, bn.ctrl, evalDt, [sx, by, sz], bn.bench.yaw, charMatScratch, 0, {
          cachedBones: doEval ? undefined : bn.bones,
          farLod: d2 > 68 * 68,
        });
        if (doEval && cadence > 1 && slot !== undefined) {
          bn.bones ??= new Float32Array(64 * 16);
          bn.bones.set(boneMatsCpu.subarray(slot * 1024, (slot + 1) * 1024));
        }
      }

      // 3) Social Conversational Pairs along Boulevard Promenades
      let socialUsed = 0;
      for (let i = 0; i < socialPairs.length && socialUsed + 2 <= socialBudget && activeCharCount + 2 <= maxChars; i++) {
        const sp = socialPairs[i];
        const mx = (sp.aPos[0] + sp.bPos[0]) * 0.5;
        const my = sp.aPos[1];
        const mz = (sp.aPos[2] + sp.bPos[2]) * 0.5;
        const d2 = (mx - eye[0]) ** 2 + (my - eye[1]) ** 2 + (mz - eye[2]) ** 2;
        if (d2 > maxBenchDistSq || outside(mx, my + 0.9, mz, 2.2)) continue;
        if (d2 > 32 * 32 && occ && occ(mx, my + 1.9, mz, 1.8)) continue;
        socialUsed += 2;
        sp.timer -= dt;
        if (sp.timer <= 0) {
          sp.timer = 4.5 + (hashU32(i, Math.floor(nowSec)) % 5);
          sp.speaker = sp.speaker === 0 ? 1 : 0;
          const talkClip = SOCIAL_CLIPS[hashU32(i + 7, Math.floor(nowSec)) % SOCIAL_CLIPS.length];
          if (sp.speaker === 0) {
            sp.aCtrl.transitionTo(talkClip);
            sp.bCtrl.transitionTo("listen_nod");
          } else {
            sp.aCtrl.transitionTo("listen_nod");
            sp.bCtrl.transitionTo(talkClip);
          }
        }
        const aEye: readonly [number, number, number] = [sp.aPos[0], sp.aPos[1] + 1.55, sp.aPos[2]];
        const bEye: readonly [number, number, number] = [sp.bPos[0], sp.bPos[1] + 1.55, sp.bPos[2]];
        sp.aCtrl.setLookTarget(d2 < 8 * 8 ? eyeTuple : bEye, {weight: 0.9, bodyFollow: 0.45});
        sp.bCtrl.setLookTarget(d2 < 8 * 8 ? eyeTuple : aEye, {weight: 0.9, bodyFollow: 0.45});
        const cadence = d2 < 35 * 35 ? 1 : 2;
        sp.accDt += dt;
        const doEval = cadence === 1 || !sp.aBones || !sp.bBones || ((updateCallCount + i) % cadence === 0);
        const evalDt = doEval ? Math.min(0.1, sp.accDt) : 0;
        if (doEval) sp.accDt = 0;
        makeCharTransformInto(charMatScratch, 0, sp.aPos[0], sp.aPos[1], sp.aPos[2], sp.aYaw);
        const slotA = pushCharacter(sp.aStyle, sp.aCtrl, evalDt, sp.aPos, sp.aYaw, charMatScratch, 0, {
          cachedBones: doEval ? undefined : sp.aBones,
          farLod: d2 > 68 * 68,
        });
        makeCharTransformInto(charMatScratch, 0, sp.bPos[0], sp.bPos[1], sp.bPos[2], sp.bYaw);
        const slotB = pushCharacter(sp.bStyle, sp.bCtrl, evalDt, sp.bPos, sp.bYaw, charMatScratch, 0, {
          cachedBones: doEval ? undefined : sp.bBones,
          farLod: d2 > 68 * 68,
        });
        if (doEval && cadence > 1) {
          if (slotA !== undefined) {
            sp.aBones ??= new Float32Array(64 * 16);
            sp.aBones.set(boneMatsCpu.subarray(slotA * 1024, (slotA + 1) * 1024));
          }
          if (slotB !== undefined) {
            sp.bBones ??= new Float32Array(64 * 16);
            sp.bBones.set(boneMatsCpu.subarray(slotB * 1024, (slotB + 1) * 1024));
          }
        }
      }

      // 4) Vehicle Drivers, Bus Passengers & Live Bus Stop Boarding/Alighting (sorted closest-first across ENTIRE island!)
      const dwellingBuses: {id: number; matrix: Float32Array; doorPos: [number, number, number]; rearDoorPos: [number, number, number]; dwell: number}[] = [];
      const driverCharLimit = Math.max(driverBudget + 16, maxChars - activeCharCount - busStopBudget);
      let driverCharsUsed = 0;
      for (let i = 0; i < driverCands.length && activeCharCount < maxChars && driverCharsUsed < driverCharLimit; i++) {
        const drv = driverCands[i];
        const beforeChars = activeCharCount;
        const rig = getRig(drv.kind, "driver");
        let actor = driverActors.get(drv.id);
        if (!actor) {
          const forcedArch: OutfitPreset["archetype"] | undefined =
            drv.kind === "police" ? "police" :
            drv.kind === "boxTruck" || drv.kind === "van" || drv.kind === "tractor" || drv.kind === "fireEngine" ? "worker" :
            drv.kind === "bus" ? "business" :
            undefined;
          const style = pickStyle(5003 + drv.id * 41, forcedArch);
          const ctrl = api.createHumanAnimController(animLib, style.kind, rig.clips.sitOrDrive);
          let passengerCtrl: AnimController | undefined;
          let passengerStyle: CharacterStyle | undefined;
          let busRiders: BusSeatRider[] | undefined;
          if (drv.kind === "bus") {
            // Seed 3-4 seated commuters inside every city bus so windows show lively passengers!
            const busSeats: readonly (readonly [number, number, number])[] = [
              [1.95, 0,  0.80],
              [0.35, 0, -0.80],
              [0.35, 0,  0.80],
              [-1.20, 0, -0.80],
              [-1.20, 0,  0.80],
            ];
            const initialRiders = 2 + (hashU32(drv.id, 47) % 3);
            busRiders = [];
            for (let r = 0; r < initialRiders; r++) {
              const rStyle = pickStyle(6101 + drv.id * 59 + r * 31);
              const rCtrl = api.createHumanAnimController(animLib, rStyle.kind, "car_passenger_sit");
              busRiders.push({ctrl: rCtrl, style: rStyle, seatVoz: busSeats[r % busSeats.length], seatY: 0.42});
            }
          } else {
            const supportsPassenger = drv.kind !== "scooter" && drv.kind !== "tractor" && (hashU32(drv.id, 33) % 100) < 35;
            if (supportsPassenger) {
              const pRig = getRig(drv.kind, "front_right");
              passengerStyle = pickStyle(5003 + drv.id * 41 + 19, drv.kind === "police" ? "police" : undefined);
              passengerCtrl = api.createHumanAnimController(animLib, passengerStyle.kind, pRig.clips.sitOrDrive);
            }
          }
          actor = {ctrl, style, passengerCtrl, passengerStyle, busRiders, lastSeen: nowSec};
          driverActors.set(drv.id, actor);
        }
        actor.lastSeen = nowSec;
        const [rawSx, , sz] = rig.seatOriginInVozila;
        // Exact cabin seat calibration for Obala's vozila fleet so truck & bus drivers sit tall behind the wheel!
        const seatAdjustX =
          drv.kind === "bus" ? -0.32 :
          drv.kind === "boxTruck" || drv.kind === "fireEngine" ? 0.08 :
          drv.kind === "van" || drv.kind === "ambulance" ? 0.08 : 0;
        const seatAdjustY =
          drv.kind === "bus" ? 0.30 :
          drv.kind === "boxTruck" || drv.kind === "fireEngine" ? 0.34 :
          drv.kind === "tractor" ? 0.26 :
          drv.kind === "van" || drv.kind === "ambulance" ? 0.14 : 0;
        const sx = rawSx + seatAdjustX;
        const sy = (rig.seatHeightOffsetY || 0) + seatAdjustY;
        makeVehicleSeatTransformInto(charMatScratch, 0, drv.matrix, sx, sy, sz);
        const steerAngle = Math.max(-1.05, Math.min(1.05, drv.curvature * 9.0));
        const charYaw = Math.atan2(charMatScratch[8], charMatScratch[10]);
        const seatWorld: readonly [number, number, number] = [charMatScratch[12], charMatScratch[13], charMatScratch[14]];

        // Keep steering wheel center within natural bent-elbow chest reach (never over-stretching arms/wrists!)
        let steerIK: Record<string, unknown> | null = null;
        let ikCharPos: readonly [number, number, number] = seatWorld;
        let ikCharYaw = charYaw;
        if (rig.steering) {
          if (drv.kind === "scooter") {
            ikCharPos = [0, 0, 0];
            ikCharYaw = 0;
            steerIK = {...rig.steering, steerAngle, weight: 1.0, handlebarGain: 0.08};
          } else {
            const wc = (rig.steering.wheelCenter as readonly [number, number, number] | undefined) ?? [0, 0.91, 0.42];
            const isCommercial = drv.kind === "bus" || drv.kind === "boxTruck" || drv.kind === "fireEngine" || drv.kind === "tractor" || drv.kind === "van" || drv.kind === "ambulance";
            const lx = 0;
            const ly = isCommercial ? 1.24 : Math.max(0.84, Math.min(0.98, wc[1]));
            const lz = isCommercial ? 0.37 : Math.max(0.35, Math.min(0.43, wc[2]));
            const cy = Math.cos(charYaw), syaw = Math.sin(charYaw);
            const worldWheelCenter: [number, number, number] = [
              seatWorld[0] + cy * lx + syaw * lz,
              seatWorld[1] + ly,
              seatWorld[2] - syaw * lx + cy * lz,
            ];
            steerIK = {
              ...rig.steering,
              wheelCenter: worldWheelCenter,
              wheelRadius: isCommercial ? 0.175 : (rig.steering.wheelRadius ?? 0.155),
              steerAngle,
              weight: 1.0,
            };
          }
        }
        if (drv.distSq < 18 * 18 && drv.kind !== "scooter") {
          actor.ctrl.setLookTarget(eyeTuple, {weight: 0.35, bodyFollow: 0.10});
        } else {
          actor.ctrl.clearLookTarget();
        }
        pushCharacter(actor.style, actor.ctrl, dt, ikCharPos, ikCharYaw, charMatScratch, 0, {
          steeringIK: steerIK,
          skipLowerLegs: drv.kind !== "scooter",
        });

        // Track stopped buses at shelters for live commuter boarding/alighting!
        if (drv.kind === "bus" && (drv.dwell ?? 0) > 0.35) {
          const vm = drv.matrix;
          // Bus right-side doors in vozila local: front door (+3.6, 0, +1.55), rear door (+0.9, 0, +1.55)
          const doorPos: [number, number, number] = [
            vm[12] + vm[0] * 3.6 + vm[8] * 1.55,
            vm[13],
            vm[14] + vm[2] * 3.6 + vm[10] * 1.55,
          ];
          const rearDoorPos: [number, number, number] = [
            vm[12] + vm[0] * 0.9 + vm[8] * 1.55,
            vm[13],
            vm[14] + vm[2] * 0.9 + vm[10] * 1.55,
          ];
          dwellingBuses.push({id: drv.id, matrix: vm, doorPos, rearDoorPos, dwell: drv.dwell!});
        }

        // Render seated bus passengers visible through the bus windows!
        if (actor.busRiders && drv.distSq < 58 * 58) {
          for (let r = 0; r < actor.busRiders.length && activeCharCount < maxChars; r++) {
            const rider = actor.busRiders[r];
            makeVehicleSeatTransformInto(charMatScratch, 0, drv.matrix, rider.seatVoz[0], rider.seatY, rider.seatVoz[2]);
            const rWorld: readonly [number, number, number] = [charMatScratch[12], charMatScratch[13], charMatScratch[14]];
            pushCharacter(rider.style, rider.ctrl, dt, rWorld, charYaw, charMatScratch, 0, {
              skipLowerLegs: true,
              farLod: drv.distSq > 36 * 36,
            });
          }
        } else if (actor.passengerCtrl && actor.passengerStyle && activeCharCount < maxChars) {
          const pRig = getRig(drv.kind, "front_right");
          const [rawPx, , pz] = pRig.seatOriginInVozila;
          const px = rawPx + seatAdjustX;
          const py = (pRig.seatHeightOffsetY || 0) + seatAdjustY;
          makeVehicleSeatTransformInto(charMatScratch, 0, drv.matrix, px, py, pz);
          const pWorld: readonly [number, number, number] = [charMatScratch[12], charMatScratch[13], charMatScratch[14]];
          pushCharacter(actor.passengerStyle, actor.passengerCtrl, dt, pWorld, charYaw, charMatScratch, 0, {
            skipLowerLegs: true,
          });
        }
        driverCharsUsed += activeCharCount - beforeChars;
      }

      // 5) Bus Shelter Commuters — Waiting, Boarding Stopped Buses, and Alighting!
      const extraBusSeats: readonly (readonly [number, number, number])[] = [
        [1.95, 0, 0.80], [0.35, 0, -0.80], [0.35, 0, 0.80], [-1.20, 0, -0.80], [-1.20, 0, 0.80],
      ];
      for (let i = 0; i < busCommuters.length && activeCharCount < maxChars; i++) {
        const bc = busCommuters[i];
        const d2 = (bc.pos[0] - eye[0]) ** 2 + (bc.pos[1] - eye[1]) ** 2 + (bc.pos[2] - eye[2]) ** 2;

        // Check if a dwelling bus is stopped right at this commuter's shelter!
        let nearBus: typeof dwellingBuses[number] | undefined;
        for (let b = 0; b < dwellingBuses.length; b++) {
          const db = dwellingBuses[b];
          const bdx = db.doorPos[0] - bc.stopPos[0], bdz = db.doorPos[2] - bc.stopPos[2];
          if (bdx * bdx + bdz * bdz < 9.5 * 9.5) {
            nearBus = db;
            break;
          }
        }

        if (bc.state === "waiting") {
          if (nearBus && nearBus.dwell > 1.2) {
            // Bus has arrived & opened doors — stand up and walk briskly to the front bus door to board!
            bc.state = "boarding";
            bc.busId = nearBus.id;
            bc.targetPos[0] = nearBus.doorPos[0];
            bc.targetPos[1] = floorAt(nearBus.doorPos[0], nearBus.doorPos[2], bc.stopPos[1]);
            bc.targetPos[2] = nearBus.doorPos[2];
            bc.ctrl.transitionTo(bc.style.walkClip, {autoGenderWalk: true});
          } else {
            bc.timer -= dt;
            if (bc.timer <= 0) {
              bc.timer = 6 + (hashU32(i, Math.floor(nowSec)) % 8);
              const nextClip = bc.seated
                ? (hashU32(i + 3, Math.floor(nowSec)) % 2 === 0 ? "sit_idle" : "sit_phone")
                : URBAN_IDLES[hashU32(i + 5, Math.floor(nowSec)) % URBAN_IDLES.length];
              bc.ctrl.transitionTo(nextClip);
            }
          }
        } else if (bc.state === "boarding") {
          const busNow = dwellingBuses.find(b => b.id === bc.busId);
          if (!busNow) {
            // Bus departed before we reached the door — return smoothly to waiting spot!
            bc.state = "alighting";
            bc.targetPos[0] = bc.waitPos[0];
            bc.targetPos[1] = bc.waitPos[1];
            bc.targetPos[2] = bc.waitPos[2];
          } else {
            const dx = busNow.doorPos[0] - bc.pos[0], dz = busNow.doorPos[2] - bc.pos[2];
            const dist = Math.hypot(dx, dz);
            const spd = 1.38;
            if (dist < 0.75) {
              // Stepped inside the bus! Add commuter to the bus's visible seated passengers!
              bc.state = "onboard";
              bc.timer = 14 + (i % 8);
              const busAct = driverActors.get(bc.busId);
              if (busAct && busAct.busRiders && busAct.busRiders.length < 5) {
                const seatVoz = extraBusSeats[busAct.busRiders.length % extraBusSeats.length];
                const rCtrl = api.createHumanAnimController(animLib, bc.style.kind, "car_passenger_sit");
                busAct.busRiders.push({ctrl: rCtrl, style: bc.style, seatVoz, seatY: 0.42});
              }
              continue;
            }
            const step = Math.min(dist, spd * dt);
            bc.pos[0] += (dx / dist) * step;
            bc.pos[2] += (dz / dist) * step;
            bc.pos[1] = floorAt(bc.pos[0], bc.pos[2], bc.stopPos[1]);
            bc.yaw = Math.atan2(dx, dz);
          }
        } else if (bc.state === "onboard") {
          // Wait while bus drives away, then alight when another bus stops OR respawn a fresh commuter at shelter!
          bc.timer -= dt;
          if (nearBus && nearBus.id !== bc.busId && nearBus.dwell > 2.5) {
            // Alight from the newly arrived bus's rear door onto the sidewalk!
            bc.pos[0] = nearBus.rearDoorPos[0];
            bc.pos[2] = nearBus.rearDoorPos[2];
            bc.pos[1] = floorAt(bc.pos[0], bc.pos[2], bc.stopPos[1]);
            bc.targetPos[0] = bc.waitPos[0];
            bc.targetPos[1] = bc.waitPos[1];
            bc.targetPos[2] = bc.waitPos[2];
            bc.state = "alighting";
            bc.ctrl.transitionTo(bc.style.walkClip, {autoGenderWalk: true});
          } else if (bc.timer <= 0 && !nearBus) {
            // Fresh commuter walks into the shelter to wait for the next bus
            bc.pos[0] = bc.waitPos[0] + Math.cos(bc.waitYaw) * 2.4;
            bc.pos[2] = bc.waitPos[2] - Math.sin(bc.waitYaw) * 2.4;
            bc.pos[1] = floorAt(bc.pos[0], bc.pos[2], bc.stopPos[1]);
            bc.targetPos[0] = bc.waitPos[0];
            bc.targetPos[1] = bc.waitPos[1];
            bc.targetPos[2] = bc.waitPos[2];
            bc.state = "alighting";
            bc.ctrl.transitionTo(bc.style.walkClip, {autoGenderWalk: true});
          }
          continue;
        } else if (bc.state === "alighting") {
          const dx = bc.targetPos[0] - bc.pos[0], dz = bc.targetPos[2] - bc.pos[2];
          const dist = Math.hypot(dx, dz);
          if (dist < 0.28) {
            bc.pos[0] = bc.waitPos[0];
            bc.pos[1] = bc.waitPos[1];
            bc.pos[2] = bc.waitPos[2];
            bc.yaw = bc.waitYaw;
            bc.state = "waiting";
            bc.ctrl.transitionTo(bc.seated ? "sit_idle" : bc.style.idleClip);
          } else {
            const step = Math.min(dist, 1.25 * dt);
            bc.pos[0] += (dx / dist) * step;
            bc.pos[2] += (dz / dist) * step;
            bc.pos[1] = floorAt(bc.pos[0], bc.pos[2], bc.stopPos[1]);
            bc.yaw = Math.atan2(dx, dz);
          }
        }

        if (d2 > maxBenchDistSq || outside(bc.pos[0], bc.pos[1] + 0.9, bc.pos[2], 1.6)) continue;
        if (d2 > 32 * 32 && occ && occ(bc.pos[0], bc.pos[1] + 1.8, bc.pos[2], 1.3)) continue;
        if (d2 < 7.0 * 7.0 && Math.abs(eye[1] - (bc.pos[1] + 1.4)) < 2.0) {
          bc.ctrl.setLookTarget(eyeTuple, {weight: 0.45, bodyFollow: 0.18});
        } else {
          bc.ctrl.clearLookTarget();
        }
        const movingBc = bc.state === "boarding" || bc.state === "alighting";
        const nativeSpd = CLIP_NATIVE_SPEED[bc.style.walkClip] ?? 1.15;
        const rate = movingBc ? Math.max(0.75, Math.min(1.3, (bc.state === "boarding" ? 1.38 : 1.25) / nativeSpd)) : 1.0;
        const seatLift = bc.seated && bc.state === "waiting" ? 0.05 : 0;
        const py = bc.pos[1] + seatLift;
        makeCharTransformInto(charMatScratch, 0, bc.pos[0], py, bc.pos[2], bc.yaw);
        pushCharacter(bc.style, bc.ctrl, dt, [bc.pos[0], py, bc.pos[2]], bc.yaw, charMatScratch, movingBc ? 0.6 : 0, {
          playbackRate: rate,
          farLod: d2 > 68 * 68,
        });
      }

      // Periodically evict stale driver controllers to keep RAM tidy
      if (driverActors.size > 96) {
        for (const [id, act] of driverActors) {
          if (nowSec - act.lastSeen > 12) driverActors.delete(id);
        }
      }
    },
    stats() {
      return {characters: activeCharCount, draws: activeDrawCount, triangles: Math.round(activeTriangles)};
    },
    socialObstacles() {
      const obs: {x: number; z: number; r: number}[] = [];
      for (let i = 0; i < socialPairs.length; i++) {
        const sp = socialPairs[i];
        // Both conversing people + center gap so pedestrians walk around the conversation instead of between them!
        obs.push({x: sp.aPos[0], z: sp.aPos[2], r: 0.42});
        obs.push({x: sp.bPos[0], z: sp.bPos[2], r: 0.42});
        obs.push({x: (sp.aPos[0] + sp.bPos[0]) * 0.5, z: (sp.aPos[2] + sp.bPos[2]) * 0.5, r: 0.45});
      }
      for (let i = 0; i < busCommuters.length; i++) {
        const bc = busCommuters[i];
        if (!bc.seated) obs.push({x: bc.waitPos[0], z: bc.waitPos[2], r: 0.36});
      }
      return obs;
    },
    destroy() {
      disposed = true;
      abort.abort();
      if (binding) binding.humans = undefined;
      delete (globalThis as Record<string, unknown>).__OBALA_HUMANS_V3__;
      for (const b of allocatedBuffers) b.destroy();
      allocatedBuffers.length = 0;
      for (const t of allocatedTextures) t.destroy();
      allocatedTextures.length = 0;
      texViewCache.clear();
      texPending.clear();
      bindGroupCache.clear();
      kindCache.clear();
      driverActors.clear();
      pipelines.clear();
    },
  };
  (globalThis as Record<string, unknown>).__OBALA_HUMANS_V3__ = () => ({
    ready: true,
    visible,
    characters: activeCharCount,
    draws: activeDrawCount,
    triangles: Math.round(activeTriangles),
    benches: benchNpcs.length,
    socialPairs: socialPairs.length,
    packsMale: [...(kindCache.get("adult-male")?.loadedPacks ?? [])],
    packsFemale: [...(kindCache.get("adult-female")?.loadedPacks ?? [])],
    texturesLoaded: texViewCache.size,
    updateCalls: updateCallCount,
    renderCalls: renderCallCount,
  });
  return controller;
}
