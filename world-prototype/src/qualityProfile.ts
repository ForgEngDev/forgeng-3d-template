export type QualityTier = "high" | "medium" | "low";

export interface QualityProfile {
  tier: QualityTier;
  label: string;
  /** Building LOD fade distances (m) in townRenderer. */
  townNearFadeStart: number;
  townNearFadeEnd: number;
  townMiddleFadeStart: number;
  townMiddleFadeEnd: number;
  /** Multiplier on tree screen-space pixel thresholds (1 = Desktop full quality). */
  treeLodScale: number;
  /** Maximum urban terrain detail streaming radius (m). */
  groundDetailMaxRadius: number;
  /** Scale factor for near ground vegetation range (grass, ferns, flowers). */
  vegetationRangeScale: number;
  /** Dynamic street lighting pool budgets. */
  maxStreetSpots: number;
  maxCanopyLights: number;
  streetLightRange: number;
  /** City & motorway traffic and pedestrian visibility radii (m). */
  cityTrafficNear: number;
  cityTrafficMax: number;
  motorwayTrafficMax: number;
  pedestrianMaxDist: number;
  /** Street directional shadow cascade coverage distance (m). */
  shadowFar: number;
  /** Height / horizontal distance beyond which downtown shop interiors & patios cull. */
  interiorHideHeight: number;
  interiorHideDist: number;
}

const PROFILES: Record<QualityTier, QualityProfile> = {
  high: {
    tier: "high",
    label: "Visok",
    townNearFadeStart: 78,
    townNearFadeEnd: 110,
    townMiddleFadeStart: 185,
    townMiddleFadeEnd: 240,
    treeLodScale: 1,
    groundDetailMaxRadius: 195,
    vegetationRangeScale: 1,
    maxStreetSpots: 10,
    maxCanopyLights: 3,
    streetLightRange: 135,
    cityTrafficNear: 65,
    cityTrafficMax: 950,
    motorwayTrafficMax: 950,
    pedestrianMaxDist: 145,
    shadowFar: 460,
    interiorHideHeight: 150,
    interiorHideDist: 900,
  },
  medium: {
    tier: "medium",
    label: "Srednji",
    townNearFadeStart: 56,
    townNearFadeEnd: 82,
    townMiddleFadeStart: 145,
    townMiddleFadeEnd: 190,
    treeLodScale: 1.15,
    groundDetailMaxRadius: 140,
    vegetationRangeScale: 0.85,
    maxStreetSpots: 7,
    maxCanopyLights: 2,
    streetLightRange: 115,
    cityTrafficNear: 52,
    cityTrafficMax: 700,
    motorwayTrafficMax: 700,
    pedestrianMaxDist: 115,
    shadowFar: 380,
    interiorHideHeight: 120,
    interiorHideDist: 650,
  },
  low: {
    tier: "low",
    label: "Mobilni",
    townNearFadeStart: 38,
    townNearFadeEnd: 56,
    townMiddleFadeStart: 105,
    townMiddleFadeEnd: 140,
    treeLodScale: 1.35,
    groundDetailMaxRadius: 95,
    vegetationRangeScale: 0.65,
    maxStreetSpots: 5,
    maxCanopyLights: 1,
    streetLightRange: 95,
    cityTrafficNear: 38,
    cityTrafficMax: 460,
    motorwayTrafficMax: 500,
    pedestrianMaxDist: 85,
    shadowFar: 280,
    interiorHideHeight: 85,
    interiorHideDist: 420,
  },
};

export function detectQualityTier(search = typeof location !== "undefined" ? location.search : ""): QualityTier {
  const override = new URLSearchParams(search).get("quality")?.toLowerCase();
  if (override === "high" || override === "medium" || override === "low") return override;
  if (typeof navigator === "undefined") return "high";
  const ua = navigator.userAgent || "";
  const coarsePointer = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 8;
  if (mobileUa || coarsePointer || (memory !== undefined && memory <= 4 && cores <= 4)) {
    return "low";
  }
  if (cores <= 4 || (memory !== undefined && memory <= 4)) {
    return "medium";
  }
  return "high";
}

export function resolveQualityProfile(search?: string): QualityProfile {
  return PROFILES[detectQualityTier(search)];
}
