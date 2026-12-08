import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {isCapeSurveyedPlot} from "./capeCoreTerraces.ts";
import {CAPE_WALK_LIFT,cityWalkWidth} from "./cityPavement.ts";
import {StreetGrid} from "./cityStreets.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {seedOf} from "./math.ts";
import {frontage} from "./quayFrontage.ts";
import type {QuayBox} from "./quayVista.ts";
import type {Region} from "./region.ts";
import type {StreetLamp} from "./streetLighting.ts";
import type {Terrain} from "./terrain.ts";
import type {TownModel} from "./townArchitecture.ts";
import {TRAFFIC_PAINT_PALETTE,type VehicleKind} from "./vehicleAdapter.ts";

export interface ParkedCarSpec {
  kind: VehicleKind;
  matrix: Float32Array;
  paint: string;
}

export interface BenchSpot {
  position: V3;
  yaw: number;
}

export interface CityStreetLife {
  interiorBoxes: QuayBox[];
  interiorGlow: QuayBox[];
  streetBoxes: QuayBox[];
  parkedCars: ParkedCarSpec[];
  benches: BenchSpot[];
  colliders: BuildingPart[];
}

type Skin = TownModel["skins"][number]["geometry"];

const CUSTOM_INTERIOR_PARCELS = new Set([
  "Cape North Avenue 14-2",
  "Cape North Avenue 14-1",
  "D3",
  "G2",
]);

const PARKED_KINDS: readonly VehicleKind[] = ["sedan", "hatchback", "suv", "wagon"];
const UMBRELLA_PALETTE = ["#b55b42", "#e8dcc4", "#4d6d63", "#365066", "#c98b47"] as const;
const BOOK_PALETTE = ["#9d513d", "#445e68", "#9a8144", "#5c7a6b", "#cbb18d", "#6e4b58"] as const;
const ART_PALETTE = ["#466c7a", "#b4654a", "#c9a255", "#51705d", "#8d5863"] as const;

function hash01(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt, 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  return (x & 0xffffff) / 0x1000000;
}

function splitFrontGroundGlazing(g: Skin, entryZ: number, entryH: number) {
  const keep: number[] = [];
  const selected: number[] = [];
  const minY = entryH + 0.10;
  const maxY = entryH + 3.55;
  for (let i = 0; i < g.indices.length; i += 3) {
    const tri = [g.indices[i], g.indices[i + 1], g.indices[i + 2]];
    const frontGround = tri.every(
      (id) =>
        Math.abs(g.positions[id * 3 + 2] - entryZ) < 0.65 &&
        g.positions[id * 3 + 1] > minY &&
        g.positions[id * 3 + 1] < maxY,
    );
    (frontGround ? selected : keep).push(...tri);
  }
  return {keep: new Uint32Array(keep), selected};
}

function extractClearGlass(glazing: Skin, selected: number[]): Skin {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const mapped = new Map<number, number>();
  for (const id of selected) {
    let idx = mapped.get(id);
    if (idx === undefined) {
      idx = positions.length / 3;
      mapped.set(id, idx);
      positions.push(glazing.positions[id * 3], glazing.positions[id * 3 + 1], glazing.positions[id * 3 + 2]);
      normals.push(glazing.normals[id * 3], glazing.normals[id * 3 + 1], glazing.normals[id * 3 + 2]);
      colors.push(1, 1, 1, 1);
      uvs.push(-1, -1);
    }
    indices.push(idx);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  };
}

/**
 * Carve ground-floor (L0) front-wall storefront glazing into transparent `entry-glazing`
 * directly on shared Cape Core commercial models (0 extra townRenderer model clones).
 * Far/middle tiers render the opaque door-glazing substitute; near tier uses pooled ClearGlass.
 */
export function glazeCapeStorefronts(solidRegion: Region, glassRegion: Region): void {
  const capeModels = new Set<number>();
  const nonCapeModels = new Set<number>();
  for (const site of solidRegion.sites) {
    if (site.civicParcel && isCapeSurveyedPlot(site.civicParcel)) capeModels.add(site.model);
    else nonCapeModels.add(site.model);
  }
  for (const modelIdx of capeModels) {
    if (nonCapeModels.has(modelIdx)) continue;
    const model = solidRegion.models[modelIdx];
    if (!model?.entry || !model.exit || model.floors < 4 || model.floors > 48) continue;
    if (Math.abs(model.exit[0]) > 0.1 || model.exit[1] > -0.9) continue;
    if (model.skins.some((s) => s.finish === "entry-glazing")) continue;
    const pane = model.skins.find((s) => s.finish === "street-glazing");
    if (!pane) continue;
    const entryZ = model.entry[1];
    const {keep, selected} = splitFrontGroundGlazing(pane.geometry, entryZ, model.entryHeight);
    if (!selected.length) continue;
    const middle = pane.middle ?? pane.geometry;
    const midKeep = splitFrontGroundGlazing(middle, entryZ, model.entryHeight).keep;
    const clearSkin = {
      finish: "entry-glazing",
      geometry: extractClearGlass(pane.geometry, selected),
      distant: undefined,
    };
    const nextSkins = [
      ...model.skins.map((s) =>
        s === pane
          ? {
              ...s,
              distant: s.distant ?? s.geometry,
              middle: {...middle, indices: midKeep},
              geometry: {...s.geometry, indices: keep},
            }
          : s,
      ),
      clearSkin,
    ];
    solidRegion.models[modelIdx] = {
      ...model,
      opaqueStreetGlazing: false,
      glassInMiddle: true,
      skins: nextSkins,
    };
    const glassModel = glassRegion.models[modelIdx];
    if (glassModel && !glassModel.skins.some((s) => s.finish === "entry-glazing")) {
      glassRegion.models[modelIdx] = {
        ...glassModel,
        skins: [...glassModel.skins, clearSkin],
      };
    }
  }
}

/** Build living ground-floor shop interiors, sidewalk café patios, urban micro-furniture, and curbside parked cars. */
export function cityStreetLife(
  world: World,
  walkSurface?: (x: number, z: number) => number,
  terrain?: Pick<Terrain, "surface">,
  lamps: readonly StreetLamp[] = [],
  totems: readonly XZ[] = [],
): CityStreetLife {
  const region = world.region;
  if (!region?.models.length) {
    return {interiorBoxes: [], interiorGlow: [], streetBoxes: [], parkedCars: [], benches: [], colliders: []};
  }
  const interiorBoxes: QuayBox[] = [];
  const interiorGlow: QuayBox[] = [];
  const streetBoxes: QuayBox[] = [];
  const parkedCars: ParkedCarSpec[] = [];
  const benches: BenchSpot[] = [];
  const colliders: BuildingPart[] = [];
  const pushCollider = (id: string, center: V3, size: V3, yaw: number) => {
    colliders.push({id, kind: "wall", variant: 0, center, size, yaw});
  };
  const worldSeed = world.settings.seed;

  // =========================================================================
  // 1. LIVING GROUND-FLOOR SHOP & LOBBY INTERIORS (Cape Core surveyed plots)
  // =========================================================================
  for (const [siteIdx, site] of region.sites.entries()) {
    if (!site.civicParcel || !isCapeSurveyedPlot(site.civicParcel)) continue;
    if (CUSTOM_INTERIOR_PARCELS.has(site.civicParcel)) continue;
    const model = region.models[site.model];
    if (!model?.entry || !model.exit) continue;
    if (Math.abs(model.exit[0]) > 0.1 || model.exit[1] > -0.9) continue;

    const halfW = model.width * 0.5;
    const frontZ = model.entry[1];
    const floorY = model.entryHeight + 0.02;
    const place = frontage(site.origin, site.yaw);
    const sSeed = seedOf(worldSeed, "shop-int-" + site.civicParcel + "-" + siteIdx);

    const pushInt = (u: number, h: number, v: number, w: number, t: number, d: number, tint: string, yawOff = 0) => {
      interiorBoxes.push({
        center: place.point(u, floorY + h, frontZ + v),
        size: [w, t, d],
        yaw: place.yaw + yawOff,
        tint,
      });
    };
    const pushGlow = (u: number, h: number, v: number, w: number, t: number, d: number) => {
      interiorGlow.push({
        center: place.point(u, floorY + h, frontZ + v),
        size: [w, t, d],
        yaw: place.yaw,
        tint: "#ffe5b0",
      });
    };

    // Keep central entry doorway corridor |u - entry[0]| < 2.6 m clear for walking inside.
    const doorU = model.entry[0];
    const wings: {u: number; span: number; side: number}[] = [];
    const leftEdge = -halfW + 1.4;
    const leftDoor = doorU - 2.6;
    if (leftDoor - leftEdge >= 4.2) {
      const span = Math.min(9.5, leftDoor - leftEdge - 0.6);
      wings.push({u: (leftEdge + leftDoor) * 0.5, span, side: -1});
    }
    const rightDoor = doorU + 2.6;
    const rightEdge = halfW - 1.4;
    if (rightEdge - rightDoor >= 4.2) {
      const span = Math.min(9.5, rightEdge - rightDoor - 0.6);
      wings.push({u: (rightDoor + rightEdge) * 0.5, span, side: 1});
    }

    for (const [wIdx, wing] of wings.entries()) {
      const style = (sSeed + wIdx * 3) % 5;
      const u = wing.u;
      const wSpan = wing.span;
      // Warm architectural ceiling cove + hanging pendant lamp shades + backlit wall accent visible through shop glass
      pushGlow(u, 2.72, 1.55, Math.min(4.6, wSpan * 0.62), 0.12, 0.28);
      for (const pu of [-1.25, 1.25]) {
        if (Math.abs(pu) > wSpan * 0.36) continue;
        pushGlow(u + pu, 2.08, 1.48, 0.36, 0.24, 0.36);
      }
      pushGlow(u, 1.88, 3.58, Math.min(3.2, wSpan * 0.44), 0.26, 0.08);

      if (style === 0) {
        // Café / Espresso Bar
        pushInt(u, 1.48, 3.85, Math.min(5.6, wSpan * 0.78), 2.86, 0.14, "#b8906b");
        pushCollider(`int-wall-${siteIdx}-${wIdx}`, place.point(u, floorY + 1.48, frontZ + 3.85), [Math.min(5.6, wSpan * 0.78), 2.86, 0.22], place.yaw);
        pushInt(u + wing.side * 0.4, 0.48, 2.55, Math.min(3.8, wSpan * 0.52), 0.94, 0.74, "#6d4e39");
        pushCollider(`int-bar-${siteIdx}-${wIdx}`, place.point(u + wing.side * 0.4, floorY + 0.52, frontZ + 2.55), [Math.min(4.0, wSpan * 0.55), 1.04, 0.88], place.yaw);
        pushInt(u + wing.side * 0.4, 0.99, 2.55, Math.min(4.0, wSpan * 0.55), 0.09, 0.88, "#e6d8be");
        // Espresso machine + pastry vitrine
        pushInt(u + wing.side * 1.15, 1.24, 2.55, 0.72, 0.42, 0.46, "#3b4447");
        pushInt(u - wing.side * 0.55, 1.22, 2.52, 1.12, 0.36, 0.54, "#c9d4d2");
        // Front window café tables + chairs
        for (const dt of [-1.45, 1.45]) {
          const tu = u + dt;
          if (Math.abs(tu - u) > wSpan * 0.40) continue;
          pushInt(tu, 0.37, 1.12, 0.11, 0.72, 0.11, "#373d40");
          pushInt(tu, 0.75, 1.12, 0.82, 0.06, 0.82, "#b5865a");
          for (const dir of [-1, 1]) {
            pushInt(tu + dir * 0.62, 0.22, 1.12, 0.38, 0.44, 0.38, "#586058");
            pushInt(tu + dir * 0.78, 0.56, 1.12, 0.07, 0.36, 0.38, "#7e5e44");
          }
        }
      } else if (style === 1) {
        // Bookshop / Stationery
        pushInt(u, 1.48, 3.70, Math.min(5.8, wSpan * 0.82), 2.86, 0.14, "#9a8569");
        pushCollider(`int-books-${siteIdx}-${wIdx}`, place.point(u, floorY + 1.48, frontZ + 3.45), [Math.min(5.8, wSpan * 0.82), 2.86, 0.65], place.yaw);
        const shelfW = Math.min(4.8, wSpan * 0.68);
        for (let row = 0; row < 3; row++) {
          const rh = 0.52 + row * 0.62;
          pushInt(u, rh, 3.32, shelfW, 0.08, 0.52, "#634935");
          const blocks = 6;
          for (let b = 0; b < blocks; b++) {
            const bu = u - shelfW * 0.40 + (b / (blocks - 1)) * shelfW * 0.80;
            const bh = 0.28 + ((b * 5 + row * 3 + sSeed) % 4) * 0.04;
            pushInt(bu, rh + bh * 0.5 + 0.04, 3.24, shelfW / blocks * 0.74, bh, 0.28, BOOK_PALETTE[(b + row + sSeed) % BOOK_PALETTE.length]);
          }
        }
        // Central browsing table near front window
        pushInt(u, 0.40, 1.55, Math.min(2.6, wSpan * 0.38), 0.78, 1.05, "#785a41");
        pushInt(u, 0.82, 1.55, Math.min(2.75, wSpan * 0.40), 0.07, 1.15, "#cfb898");
        pushInt(u - 0.55, 0.94, 1.48, 0.52, 0.18, 0.38, BOOK_PALETTE[sSeed % BOOK_PALETTE.length]);
        pushInt(u + 0.45, 0.92, 1.58, 0.48, 0.14, 0.36, BOOK_PALETTE[(sSeed + 2) % BOOK_PALETTE.length]);
      } else if (style === 2) {
        // Coastal Boutique / Art Gallery
        pushInt(u, 1.48, 3.80, Math.min(5.6, wSpan * 0.78), 2.86, 0.14, "#dfd4c1");
        pushCollider(`int-gal-${siteIdx}-${wIdx}`, place.point(u, floorY + 1.48, frontZ + 3.80), [Math.min(5.6, wSpan * 0.78), 2.86, 0.22], place.yaw);
        // Framed gallery art panels on back wall
        for (const [k, offset] of [-1.4, 0, 1.4].entries()) {
          if (Math.abs(offset) > wSpan * 0.34) continue;
          pushInt(u + offset, 1.62, 3.66, 0.96, 1.18, 0.07, "#2f3538");
          pushInt(u + offset, 1.62, 3.61, 0.82, 1.02, 0.06, ART_PALETTE[(sSeed + k) % ART_PALETTE.length]);
        }
        // Display plinths near storefront glass
        for (const offset of [-1.6, 0, 1.6]) {
          if (Math.abs(offset) > wSpan * 0.36) continue;
          const ph = offset === 0 ? 0.96 : 0.74;
          pushInt(u + offset, ph * 0.5, 1.45, 0.76, ph, 0.76, "#e5d9c5");
          pushInt(u + offset, ph + 0.24, 1.45, 0.42, 0.44, 0.42, ART_PALETTE[(sSeed + (offset > 0 ? 1 : 3)) % ART_PALETTE.length]);
        }
      } else if (style === 3) {
        // Bakery / Gourmet Market
        pushInt(u, 1.48, 3.75, Math.min(5.6, wSpan * 0.80), 2.86, 0.14, "#c5a785");
        pushCollider(`int-bak-w-${siteIdx}-${wIdx}`, place.point(u, floorY + 1.48, frontZ + 3.75), [Math.min(5.6, wSpan * 0.80), 2.86, 0.22], place.yaw);
        pushInt(u, 1.85, 3.62, Math.min(3.2, wSpan * 0.45), 0.78, 0.08, "#2c3a39");
        // Slatted market counter + warm display crates near window
        pushInt(u, 0.46, 2.25, Math.min(4.2, wSpan * 0.62), 0.90, 0.82, "#876142");
        pushCollider(`int-bak-c-${siteIdx}-${wIdx}`, place.point(u, floorY + 0.52, frontZ + 2.25), [Math.min(4.4, wSpan * 0.65), 1.04, 0.94], place.yaw);
        pushInt(u, 0.95, 2.25, Math.min(4.4, wSpan * 0.65), 0.09, 0.94, "#ebd9b7");
        for (let c = 0; c < 4; c++) {
          const cu = u - 1.35 + c * 0.90;
          if (Math.abs(cu - u) > wSpan * 0.40) continue;
          pushInt(cu, 1.08, 2.15, 0.68, 0.18, 0.54, "#74543c");
          pushInt(cu, 1.20, 2.15, 0.56, 0.12, 0.42, c % 2 ? "#d49b4e" : "#c66f42");
        }
        // Indoor planter by window corner
        pushInt(u - wing.side * Math.min(2.2, wSpan * 0.34), 0.34, 1.10, 0.62, 0.68, 0.62, "#8f6f58");
        pushInt(u - wing.side * Math.min(2.2, wSpan * 0.34), 0.96, 1.10, 0.72, 0.68, 0.72, "#4b6b4a");
      } else {
        // Bank / Architectural Office Lobby
        pushInt(u, 1.48, 3.90, Math.min(5.8, wSpan * 0.80), 2.86, 0.14, "#6f6356");
        pushCollider(`int-lob-w-${siteIdx}-${wIdx}`, place.point(u, floorY + 1.48, frontZ + 3.90), [Math.min(5.8, wSpan * 0.80), 2.86, 0.22], place.yaw);
        // Reception desk
        pushInt(u, 0.50, 2.45, Math.min(3.4, wSpan * 0.48), 0.98, 0.74, "#4b4642");
        pushCollider(`int-lob-d-${siteIdx}-${wIdx}`, place.point(u, floorY + 0.54, frontZ + 2.45), [Math.min(3.55, wSpan * 0.50), 1.08, 0.86], place.yaw);
        pushInt(u, 1.02, 2.45, Math.min(3.55, wSpan * 0.50), 0.08, 0.86, "#dcd3c3");
        // Lounge sofa + low coffee table near front glass
        pushInt(u - wing.side * 0.6, 0.28, 1.22, 2.15, 0.42, 0.82, "#5b6d73");
        pushInt(u - wing.side * 0.6, 0.60, 0.88, 2.15, 0.46, 0.18, "#4b5c62");
        pushInt(u + wing.side * 1.4, 0.24, 1.28, 1.05, 0.44, 0.68, "#c2aa86");
      }
    }

    // Rear welcome reception counter centered behind main entrance (visible straight through doors)
    if (model.depth >= 16) {
      pushInt(doorU, 0.50, 6.2, 3.0, 0.96, 0.72, "#5c4c3f");
      pushCollider(`int-rec-${siteIdx}`, place.point(doorU, floorY + 0.52, frontZ + 6.2), [3.16, 1.04, 0.84], place.yaw);
      pushInt(doorU, 1.01, 6.2, 3.16, 0.08, 0.84, "#e3d6be");
      pushGlow(doorU, 2.85, 6.0, 2.8, 0.10, 0.24);
    }
  }

  // =========================================================================
  // SPATIAL OBSTACLE GRID FOR ZERO-CLIPPING SIDEWALK PROPS
  // =========================================================================
  const obstacles = new StreetGrid<{x: number; z: number; r: number}>();
  const addObstacle = (x: number, z: number, r: number) => {
    obstacles.add({x, z, r}, x - r - 1, z - r - 1, x + r + 1, z + r + 1);
  };
  const blocked = (x: number, z: number, extra = 0) =>
    obstacles.at(x, z).some((o) => {
      const d = o.r + extra;
      return (o.x - x) ** 2 + (o.z - z) ** 2 < d * d;
    });

  // 1) Trees
  for (const [tx, tz] of region.trees ?? []) addObstacle(tx, tz, 1.85);
  // 2) Street lamps
  for (const l of lamps) addObstacle(l.head[0], l.head[2], 1.55);
  // 3) Citylight totems
  for (const [tx, tz] of totems) addObstacle(tx, tz, 2.1);
  // 4) Traffic signals, bus stops, signs, crosswalk ends
  const fixtures = region.streetFixtures;
  for (const s of fixtures?.signals ?? []) addObstacle(s.origin[0], s.origin[2], 2.2);
  for (const s of fixtures?.stops ?? []) addObstacle(s.origin[0], s.origin[2], 5.2);
  for (const s of fixtures?.signs ?? []) addObstacle(s.origin[0], s.origin[2], 1.6);
  for (const c of fixtures?.pedestrianCrossings ?? []) {
    for (const end of c.ends) addObstacle(end.origin[0], end.origin[2], 3.4);
  }
  // 5) Building doorway approaches + custom frontage zones
  for (const walk of region.walks ?? []) {
    if (walk[0]) addObstacle(walk[0][0], walk[0][2], 3.0);
    if (walk.length > 1) {
      const last = walk[walk.length - 1];
      addObstacle(last[0], last[2], 2.6);
    }
  }
  const buildingBoxes = new StreetGrid<{origin: V3; c: number; s: number; hw: number; hd: number}>();
  for (const site of region.sites) {
    const m = region.models[site.model];
    if (!m) continue;
    const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    const hw = m.width * 0.5, hd = m.depth * 0.5, ext = Math.hypot(hw, hd) + 3;
    buildingBoxes.add(
      {origin: site.origin, c, s, hw, hd},
      site.origin[0] - ext,
      site.origin[2] - ext,
      site.origin[0] + ext,
      site.origin[2] + ext,
    );
    if (m.entry) {
      const p = frontage(site.origin, site.yaw).point(m.entry[0], 0, m.entry[1]);
      addObstacle(p[0], p[2], CUSTOM_INTERIOR_PARCELS.has(site.civicParcel ?? "") ? 14.0 : 3.2);
    }
  }
  const hitsBuilding = (x: number, z: number, pad: number) =>
    buildingBoxes.at(x, z).some((b) => {
      const dx = x - b.origin[0], dz = z - b.origin[2];
      const lx = dx * b.c + dz * b.s;
      const lz = -dx * b.s + dz * b.c;
      return Math.abs(lx) < b.hw + pad && Math.abs(lz) < b.hd + pad;
    });

  const groundAt = (x: number, z: number, fallbackY: number) => {
    const wy = walkSurface?.(x, z);
    if (wy && Number.isFinite(wy) && wy > world.settings.water + 0.4) return wy;
    if (terrain) {
      const ty = terrain.surface(x, z) + CAPE_WALK_LIFT;
      if (Number.isFinite(ty) && ty > world.settings.water + 0.4) return ty;
    }
    return fallbackY + CAPE_WALK_LIFT;
  };

  // =========================================================================
  // 2. BOULEVARD PROMENADE CAFÉ PATIOS (wide flat Cape Core boulevard sidewalks)
  // =========================================================================
  // On wide Cape Core boulevards (width >= 17 m), curb-to-building setback is 7.5-9.7 m.
  // Placing café patios at curb + 3.45 m leaves > 2.0 m clear from curb trees/lamps AND > 3.0 m
  // clear from building terrace railings/doors, seated flush on the flat surveyed sidewalk!
  for (const [rIdx, road] of region.roads.entries()) {
    if (
      !road.id.startsWith("cape-core-") ||
      road.width < 17 ||
      road.points.length !== 2 ||
      road.bridges?.length ||
      road.tunnels?.length
    ) continue;
    const [a, b] = road.points;
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
    if (len < 62) continue;
    const ux = dx / len, uz = dz / len;
    const roadYaw = Math.atan2(uz, ux);
    const rSeed = seedOf(worldSeed, "blvd-patio-" + road.id + "-" + rIdx);
    const ptAt = (u: number, lat: number): XZ => [a[0] + ux * u - uz * lat, a[2] + uz * u + ux * lat];
    const roadY = (u: number) => a[1] + (b[1] - a[1]) * (u / len);

    const patioStations = len >= 94 ? [len * 0.28, len * 0.52, len * 0.74] : [len * 0.34, len * 0.66];
    for (const [pIdx, st] of patioStations.entries()) {
      for (const side of [-1, 1]) {
        if (hash01(rSeed, pIdx * 19 + side * 7 + 3) > 0.62) continue;
        const lat = side * (road.width * 0.5 + 3.45);
        const [cx, cz] = ptAt(st, lat);
        const [lx, lz] = ptAt(st - 2.25, lat);
        const [rx, rz] = ptAt(st + 2.25, lat);
        if (
          blocked(cx, cz, 1.35) || blocked(lx, lz, 0.95) || blocked(rx, rz, 0.95) ||
          hitsBuilding(cx, cz, 1.2) || hitsBuilding(lx, lz, 1.2) || hitsBuilding(rx, rz, 1.2)
        ) continue;

        const cy = groundAt(cx, cz, roadY(st));
        const ly = groundAt(lx, lz, roadY(st - 2.25));
        const ry = groundAt(rx, rz, roadY(st + 2.25));
        // Confirm the sidewalk promenade is smooth and matches road grade cleanly
        if (Math.abs(ly - ry) > 0.45 || Math.abs(cy - (roadY(st) + CAPE_WALK_LIFT)) > 0.85) continue;
        addObstacle(cx, cz, 3.1);

        const pFrame = frontage([cx, cy, cz], roadYaw);
        const pBox = (u: number, h: number, v: number, w: number, t: number, d: number, tint: string, pitch = 0, yawOff = 0) => {
          const pt = pFrame.point(u, h, v);
          const localY = ly + (ry - ly) * ((u + 2.25) / 4.5);
          pt[1] = localY + h;
          streetBoxes.push({
            center: pt,
            size: [w, t, d],
            yaw: pFrame.yaw + yawOff,
            pitch,
            tint,
          });
        };

        // Low timber & stone planter boxes framing both ends of the café terrace
        for (const endU of [-2.25, 2.25]) {
          pBox(endU, 0.24, 0, 0.44, 0.48, 1.45, "#7b5e45");
          pBox(endU, 0.56, 0, 0.36, 0.28, 1.32, "#4b6d4a");
          const cPt = pFrame.point(endU, 0.35, 0);
          cPt[1] = ly + (ry - ly) * ((endU + 2.25) / 4.5) + 0.35;
          pushCollider(`patio-planter-${rIdx}-${pIdx}-${side}-${endU > 0 ? 1 : 0}`, cPt, [0.46, 0.72, 1.46], pFrame.yaw);
        }
        // Two marble-top café tables + 4 bistro chairs
        for (const tu of [-1.10, 1.10]) {
          pBox(tu, 0.37, 0, 0.10, 0.74, 0.10, "#353c40");
          pBox(tu, 0.03, 0, 0.48, 0.06, 0.48, "#2c3236");
          pBox(tu, 0.76, 0, 0.86, 0.06, 0.80, "#e2d4bc");
          const tPt = pFrame.point(tu, 0.40, 0);
          tPt[1] = ly + (ry - ly) * ((tu + 2.25) / 4.5) + 0.40;
          pushCollider(`patio-tbl-${rIdx}-${pIdx}-${side}-${tu > 0 ? 1 : 0}`, tPt, [1.52, 0.82, 0.84], pFrame.yaw);
          for (const dir of [-1, 1]) {
            const cu = tu + dir * 0.60;
            pBox(cu, 0.22, 0.04 * dir, 0.36, 0.42, 0.38, "#4f5954", 0, dir * 0.12);
            pBox(cu + dir * 0.16, 0.58, 0.04 * dir, 0.06, 0.36, 0.38, "#8c6546", 0, dir * 0.12);
          }
        }
        // Coastal café umbrella / parasol centered between the tables (pitched downward from ridge)
        const canopyColor = UMBRELLA_PALETTE[(rSeed + pIdx * 3 + (side > 0 ? 1 : 0)) % UMBRELLA_PALETTE.length];
        pBox(0, 1.20, 0, 0.08, 2.40, 0.08, "#424a4d");
        pBox(0, 0.08, 0, 0.54, 0.16, 0.54, "#3a4044");
        pBox(0, 2.40, -0.55, 2.55, 0.07, 1.20, canopyColor, -0.18);
        pBox(0, 2.40, 0.55, 2.55, 0.07, 1.20, canopyColor, 0.18);
        pBox(0, 2.51, 0, 2.55, 0.08, 0.28, canopyColor);
      }
    }
  }

  // =========================================================================
  // 2B & 3. URBAN MICRO-FURNITURE + PARKED CARS (Cape Core roads)
  // =========================================================================
  for (const [rIdx, road] of region.roads.entries()) {
    if (!road.id.startsWith("cape-core-") || road.points.length !== 2 || road.bridges?.length || road.tunnels?.length) {
      continue;
    }
    const walkW = cityWalkWidth(road);
    if (walkW < 3.0) continue;
    const [a, b] = road.points;
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
    if (len < 36) continue;
    const ux = dx / len, uz = dz / len;
    const roadYaw = Math.atan2(uz, ux);
    const rSeed = seedOf(worldSeed, "street-life-" + road.id + "-" + rIdx);
    const bay = road.pullout;

    const ptAt = (u: number, lat: number): XZ => [a[0] + ux * u - uz * lat, a[2] + uz * u + ux * lat];
    const roadY = (u: number) => a[1] + (b[1] - a[1]) * (u / len);

    const inPulloutBand = (u: number, side: number) =>
      !!bay && bay.side === side && u >= bay.start - 2.5 && u <= bay.end + 2.5;

    // B) Urban Benches, Trash Bins & Bicycle Racks in the outer curb furniture strip
    const curbLatBase = road.width * 0.5 + 0.95;
    const furnitureCount = len >= 92 ? 3 : len >= 58 ? 2 : 1;
    for (let fIdx = 0; fIdx < furnitureCount; fIdx++) {
      const st = ((fIdx + 0.5) / furnitureCount) * (len - 30) + 15;
      for (const side of [-1, 1]) {
        if (inPulloutBand(st, side)) continue;
        const lat = side * curbLatBase;
        const [fx, fz] = ptAt(st, lat);
        if (blocked(fx, fz, 1.1) || hitsBuilding(fx, fz, 0.8)) continue;
        const baseY = groundAt(fx, fz, roadY(st));
        if (Math.abs(baseY - (roadY(st) + CAPE_WALK_LIFT)) > 1.2) continue;

        const pick = hash01(rSeed, fIdx * 31 + side * 7 + 11);
        if (pick < 0.42) {
          // Modern slatted timber + anthracite bench facing inward toward the sidewalk
          addObstacle(fx, fz, 1.6);
          const benchYaw = roadYaw + (side > 0 ? 0 : Math.PI);
          const bf = frontage([fx, baseY, fz], benchYaw);
          benches.push({position: bf.point(0, 0, 0.06), yaw: -benchYaw});
          const bBox = (u: number, h: number, v: number, w: number, t: number, d: number, tint: string) => {
            streetBoxes.push({center: bf.point(u, h, v), size: [w, t, d], yaw: bf.yaw, tint});
          };
          // Seat slats
          for (const dv of [-0.14, 0, 0.14]) bBox(0, 0.45, dv, 1.82, 0.05, 0.12, "#9c724d");
          // Backrest slats on the curb side (v < 0)
          for (const dh of [0.66, 0.81]) bBox(0, dh, -0.22, 1.82, 0.11, 0.05, "#8f6643");
          // Steel side frames / legs
          for (const du of [-0.74, 0.74]) {
            bBox(du, 0.22, -0.18, 0.07, 0.44, 0.07, "#31383c");
            bBox(du, 0.22, 0.18, 0.07, 0.44, 0.07, "#31383c");
            bBox(du, 0.64, -0.22, 0.06, 0.44, 0.06, "#31383c");
          }
          pushCollider(`bench-${rIdx}-${fIdx}-${side}`, bf.point(0, 0.44, -0.02), [1.84, 0.88, 0.54], bf.yaw);
          // Pair a sleek anthracite trash bin beside ~50% of benches
          if (hash01(rSeed, fIdx * 53 + side) < 0.52) {
            const [bx, bz] = ptAt(st + 1.45, lat);
            if (!blocked(bx, bz, 0.6)) {
              const by = groundAt(bx, bz, roadY(st + 1.45));
              addObstacle(bx, bz, 0.8);
              streetBoxes.push(
                {center: [bx, by + 0.42, bz], size: [0.40, 0.84, 0.40], yaw: roadYaw, tint: "#2f363a"},
                {center: [bx, by + 0.88, bz], size: [0.44, 0.08, 0.44], yaw: roadYaw, tint: "#4a5358"},
                {center: [bx, by + 0.42, bz], size: [0.42, 0.54, 0.16], yaw: roadYaw, tint: "#8c6747"},
              );
              pushCollider(`bin-p-${rIdx}-${fIdx}-${side}`, [bx, by + 0.46, bz], [0.44, 0.92, 0.44], roadYaw);
            }
          }
        } else if (pick < 0.56) {
          // 3-hoop steel bicycle rack
          addObstacle(fx, fz, 1.7);
          const rf = frontage([fx, baseY, fz], roadYaw);
          streetBoxes.push({center: rf.point(0, 0.025, 0), size: [2.10, 0.05, 0.58], yaw: rf.yaw, tint: "#3a4247"});
          pushCollider(`rack-${rIdx}-${fIdx}-${side}`, rf.point(0, 0.40, 0), [2.10, 0.80, 0.58], rf.yaw);
          for (const du of [-0.72, 0, 0.72]) {
            streetBoxes.push(
              {center: rf.point(du, 0.40, -0.24), size: [0.055, 0.76, 0.055], yaw: rf.yaw, tint: "#5a646b"},
              {center: rf.point(du, 0.40, 0.24), size: [0.055, 0.76, 0.055], yaw: rf.yaw, tint: "#5a646b"},
              {center: rf.point(du, 0.78, 0), size: [0.055, 0.055, 0.54], yaw: rf.yaw, tint: "#5a646b"},
            );
          }
        } else if (pick < 0.70) {
          // Standalone modern street trash bin
          addObstacle(fx, fz, 0.9);
          streetBoxes.push(
            {center: [fx, baseY + 0.42, fz], size: [0.40, 0.84, 0.40], yaw: roadYaw, tint: "#2f363a"},
            {center: [fx, baseY + 0.88, fz], size: [0.44, 0.08, 0.44], yaw: roadYaw, tint: "#4a5358"},
            {center: [fx, baseY + 0.42, fz], size: [0.42, 0.54, 0.16], yaw: roadYaw, tint: "#8c6747"},
          );
          pushCollider(`bin-${rIdx}-${fIdx}-${side}`, [fx, baseY + 0.46, fz], [0.44, 0.92, 0.44], roadYaw);
        }
      }
    }

    // C) Protective Corner Bollards along wide Cape Core boulevards (set cleanly outside crosswalk ramps)
    if (road.width >= 17 && len >= 60) {
      for (const cornerSt of [15.5, len - 15.5]) {
        for (const side of [-1, 1]) {
          for (const step of [-1.4, 0, 1.4]) {
            const u = cornerSt + step;
            const [bx, bz] = ptAt(u, side * (road.width * 0.5 + 0.46));
            if (blocked(bx, bz, 0.5)) continue;
            const by = groundAt(bx, bz, roadY(u));
            if (Math.abs(by - (roadY(u) + CAPE_WALK_LIFT)) > 1.0) continue;
            streetBoxes.push(
              {center: [bx, by + 0.41, bz], size: [0.13, 0.82, 0.13], yaw: roadYaw, tint: "#2d3438"},
              {center: [bx, by + 0.78, bz], size: [0.145, 0.06, 0.145], yaw: roadYaw, tint: "#bcc4c9"},
            );
            pushCollider(`bollard-${rIdx}-${cornerSt > len * 0.5 ? 1 : 0}-${side}-${step}`, [bx, by + 0.41, bz], [0.16, 0.82, 0.16], roadYaw);
          }
        }
      }
    }

    // =======================================================================
    // 4. CURBSIDE PARKED CARS (100% inside surveyed `road.pullout.parking` bays)
    // =======================================================================
    if (bay?.parking) {
      const start = bay.start + bay.taper;
      const end = bay.end - bay.taper;
      const bayCenterLat = bay.side * (road.width * 0.5 + 0.45);
      // Park facing the right-hand traffic direction on that curb
      const dir = bay.side > 0 ? 1 : -1;
      const pSeed = seedOf(worldSeed, "parked-cars-" + road.id);
      let slotIdx = 0;
      for (let u = start; u + 6 <= end + 0.01; u += 6, slotIdx++) {
        // Leave ~45% of bays naturally open so streets feel organic and realistic
        if (hash01(pSeed, slotIdx * 19 + 5) > 0.54) continue;
        const alongJitter = (hash01(pSeed, slotIdx * 23 + 1) - 0.5) * 0.52;
        const latJitter = (hash01(pSeed, slotIdx * 29 + 3) - 0.5) * 0.08;
        const yawJitter = (hash01(pSeed, slotIdx * 37 + 7) - 0.5) * 0.026;
        const centerU = u + 3.0 + alongJitter;
        const lat = bayCenterLat + latJitter;
        const half = 1.6;
        const [px, pz] = ptAt(centerU, lat);
        const [ax, az] = ptAt(centerU - dir * half, lat);
        const [bx, bz] = ptAt(centerU + dir * half, lat);
        const ay = terrain ? terrain.surface(ax, az) : roadY(centerU - dir * half);
        const by = terrain ? terrain.surface(bx, bz) : roadY(centerU + dir * half);
        if (!Number.isFinite(ay) || !Number.isFinite(by)) continue;

        const planar = Math.hypot(bx - ax, bz - az) || 1;
        const baseC = (bx - ax) / planar, baseS = (bz - az) / planar;
        const cj = Math.cos(yawJitter), sj = Math.sin(yawJitter);
        const c = baseC * cj - baseS * sj;
        const s = baseS * cj + baseC * sj;
        const g = (by - ay) / planar;
        const scale = 1 / Math.hypot(1, g), y = g * scale;
        const matrix = new Float32Array([
          c * scale, y, s * scale, 0,
          -c * y, scale, -s * y, 0,
          -s, 0, c, 0,
          px, (ay + by) * 0.5 + 0.055, pz, 1,
        ]);
        const kind = PARKED_KINDS[(pSeed + slotIdx * 5) % PARKED_KINDS.length];
        const paint = TRAFFIC_PAINT_PALETTE[(pSeed + slotIdx * 7) % TRAFFIC_PAINT_PALETTE.length];
        parkedCars.push({kind, matrix, paint});
        // Compact 1-box OBB proxy collider matching the parked vehicle's footprint and heading.
        pushCollider(
          `parked-${rIdx}-${slotIdx}`,
          [px, (ay + by) * 0.5 + 0.82, pz],
          [kind === "hatchback" ? 4.15 : 4.58, 1.56, 1.92],
          Math.atan2(s, c),
        );
      }
    }
  }

  return {interiorBoxes, interiorGlow, streetBoxes, parkedCars, benches, colliders};
}
