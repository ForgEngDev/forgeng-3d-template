export const API_VERSION: "2.7.0";
export const HUMAN_OUTFITS: readonly ["tshirt", "polo"];
export const HUMAN_BODY_PARTS: readonly ["skin", "arms", "details", "tshirt", "polo", "straight", "slim"];
export const HUMAN_GROOMING: readonly ["crop", "swept", "beard", "moustache"];
export const HUMAN_ASSET_URL: string;
export const HUMAN_DETAIL_URL: string;
export const HUMAN_FABRICS: Readonly<{cotton: string; denim: string}>;
export const HUMAN_MATERIAL_MAPS: Readonly<Record<"skin"|"cotton"|"denim",Readonly<{color:string;finish:string}>>>;
export const HUMAN_GROOM_TEXTURES: Readonly<{crop: string; swept: string}>;
export type HumanKind = "adult-male";
export type HumanOutfit = (typeof HUMAN_OUTFITS)[number];
export type HumanPart = (typeof HUMAN_BODY_PARTS)[number];
export type GroomingPart = (typeof HUMAN_GROOMING)[number];
export const HUMAN_CATALOG: readonly {
  readonly kind: HumanKind;
  readonly clothing: "casual";
  readonly outfits: typeof HUMAN_OUTFITS;
  readonly animations: readonly ["walk", "idle"];
}[];
export interface HumanGeometry {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs?: Float32Array;
  indices: Uint32Array;
  skipTangentGeneration: true;
}
export interface HumanFrame {
  parts: Record<HumanPart, HumanGeometry>;
  head: Float32Array;
}
export interface HumanAsset {
  walk: HumanFrame[];
  idle: HumanFrame[];
  curb: HumanFrame;
  idleSeconds: number;
  grooming: Record<GroomingPart, HumanGeometry>;
  stride: number;
  height: number;
  bytes: number;
}
type Rgba = [number, number, number, number];
export interface HumanAppearance {
  height: number;
  width: number;
  outfit: HumanOutfit;
  shirt: Rgba;
  trousers: Rgba;
  skin: Rgba;
  hair: Rgba;
  haircut: "bald" | "crop" | "swept";
  beard: boolean;
  moustache: boolean;
}
export function getHumanAppearance(seed: number): HumanAppearance;
export function getHumanAsset(kind?: HumanKind, signal?: AbortSignal): Promise<HumanAsset>;
export function getHumanDetailAsset(signal?: AbortSignal): Promise<HumanAsset>;
export function decodeHumanAsset(bytes: ArrayBuffer): HumanAsset;
