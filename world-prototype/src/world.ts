import { addRegion } from "./region.ts";
import {
  VERSION,
  DEFAULTS,
  type Settings,
  type World,
  type V3,
  type Access,
  type Parcel,
  type XZ,
} from "./contracts.ts";
import { Terrain } from "./terrain.ts";
import { selectSettlement, planStreets, roadEarthworks } from "./roads.ts";
import { planParcels } from "./planner.ts";
import { adaptBuilding } from "./buildingAdapter.ts";
import { parkingEnd, shedSite, shedWalk } from "./houseSiting.ts";
import { planBlocks } from "./blocks.ts";
import { retainingWalls } from "./earthworks.ts";
import { validateSurface } from "./validation.ts";
import { alignParcelBoundaries } from "./parcelTopology.ts";
import { planFences } from "./fences.ts";
import { seedOf, segment, grade, transform } from "./math.ts";

function connectAccess(
  parcel: Parcel,
  entry: V3,
  world: World,
  width: number,
  id: string,
  alignment?: number,
): Access {
  const lead = alignment === undefined ? entry : transform([1.25,0,0],entry,alignment);
  const road = world.roads.find((r) => r.id === parcel.street.roadId)!;
  let nearest = { distance: Infinity, height: 0, t: 0 },
    start: V3 = [0, 0, 0];
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1],
      b = road.points[i],
      q = segment(lead[0], lead[2], a, b);
    if (q.distance < nearest.distance) {
      nearest = q;
      start = [
        a[0] + (b[0] - a[0]) * q.t,
        q.height,
        a[2] + (b[2] - a[2]) * q.t,
      ];
    }
  }
  // Slope up to the actual closed door threshold. Earthwork/paving share this profile.
  const length = Math.hypot(lead[0] - start[0], lead[2] - start[2]),
    edgeDistance = road.width / 2 + 0.5,
    edge: V3 = [
      start[0] + ((lead[0] - start[0]) * edgeDistance) / length,
      start[1],
      start[2] + ((lead[2] - start[2]) * edgeDistance) / length,
    ];
  const points: V3[] = [start, edge, [entry[0], entry[1] - 0.05, entry[2]]];
  if (alignment !== undefined) {
    const run = length - edgeDistance;
    if (run <= 0) throw Error("Ulazno stepenište je preblizu kolovozu");
    const y = edge[1] + (entry[1]-0.05-edge[1])*run/(run+1.25);
    points.splice(2,0,[lead[0],y,lead[2]]);
  }
  const maxGrade = Math.max(
    ...points.slice(1).map((p, i) => grade(p, points[i])),
  );
  const access: Access = {
    roadId: road.id,
    roadPoint: start,
    entry,
    points,
    width,
    maxGrade,
  };
  parcel.earthworks.push({
    id,
    kind: "access",
    points,
    halfWidth: width / 2,
    blend: 0.8,
    operation: "cut-fill",
  });
  return access;
}
function generateCandidate(
  input: Partial<Settings> = {},
  offset: XZ = [0, 0],
): World {
  const settings = { ...DEFAULTS, ...input };
  if (
    ![
      settings.relief,
      settings.water,
      settings.density,
      settings.maxRoadGrade,
      settings.maxAccessGrade,
      settings.maxPlotSlope,
      settings.maxEarthwork,
    ].every(Number.isFinite) ||
    settings.relief < 0 ||
    settings.relief > 2 ||
    Math.abs(settings.water) > 4 ||
    settings.density < 8 ||
    settings.density > 16 ||
    settings.maxRoadGrade <= 0 ||
    settings.maxRoadGrade > 0.35 ||
    settings.maxAccessGrade <= 0 ||
    settings.maxAccessGrade > 0.4 ||
    settings.maxPlotSlope <= 0 ||
    settings.maxPlotSlope > 1 ||
    settings.maxEarthwork <= 0 ||
    settings.maxEarthwork > 5
  )
    throw Error("Podešavanja su izvan opsega prototipa.");
  const t = performance.now(),
    terrain = new Terrain(settings),
    selected = selectSettlement(terrain),
    centre: XZ = [selected[0] + offset[0], selected[1] + offset[1]],
    streetPlan = planStreets(terrain, centre),
    roads = streetPlan.roads,
    roadEnd = performance.now();
  terrain.edits.push(...roadEarthworks(roads));
  terrain.enableCache();
  const parcels = planParcels(terrain, streetPlan),
    plotEnd = performance.now();
  const world: World = {
    version: VERSION,
    settings,
    centre,
    roads,
    parcels,
    buildings: [],
    earthworks: [],
    retainingWalls: [],
    blocks: [],
    parcelEdges: [],
    fences: [],
    gates: [],
    warnings: [],
    timings: { roads: roadEnd - t, parcels: plotEnd - roadEnd },
  };
  for (const p of parcels.filter(
    (p) => p.validation.accepted && p.use === "house",
  )) {
    try {
      const streetSeed = seedOf(world.settings.seed, "palette/" + p.street.roadId.split("-")[0]);
        const building = adaptBuilding(p, "house", [0,0,0], streetSeed);
      const pad = p.earthworks.find(e => e.kind === "pad")!;
      pad.points = [building.origin];
      pad.yaw = building.yaw;
      const bearing = building.parts.filter(part => part.kind === "foundation" || part.group === "yard");
      const c = Math.cos(building.yaw), s = Math.sin(building.yaw);
      const localExtent = (part: typeof bearing[number], axis: "x" | "z") => {
        const dx = part.center[0]-building.origin[0], dz = part.center[2]-building.origin[2];
        return axis === "x" ? Math.abs(dx*c-dz*s)+part.size[0]/2 : Math.abs(dx*s+dz*c)+part.size[2]/2;
      };
      pad.halfWidth = Math.max(...bearing.map(p => localExtent(p,"x"))) + 0.8;
      pad.halfDepth = Math.max(...bearing.map(p => localExtent(p,"z"))) + 0.8;
      p.street.pedestrian = connectAccess(
        p,
        building.approach,
        world,
        1.5,
        "walk/" + p.id,
        building.yaw,
      );
      // Separate parking strip; it stops before the facade instead of crossing a wall.
      const parking = transform(
        parkingEnd,
        p.coordinates.origin,
        p.coordinates.yaw,
      );
      p.street.vehicle = connectAccess(p, parking, world, 2.8, "drive/" + p.id);
      if (
        Math.max(p.street.pedestrian.maxGrade, p.street.vehicle.maxGrade) >
        settings.maxAccessGrade
      )
        throw Error(
          `Prilaz prelazi prototipski nagib od ${(settings.maxAccessGrade * 100).toFixed(0)}%`,
        );
      world.buildings.push(building);
      // Small outbuildings sit on their own graded pads, inside the reserved rear zone.
      if (p.seed % 4 === 0) {
        const origin = transform(
            shedSite,
            p.coordinates.origin,
            p.coordinates.yaw,
          ),
          shed = adaptBuilding(p, "shed", shedSite, streetSeed);
        const path: V3[] = [
          parking,

          ...shedWalk.map(v => transform(v, p.coordinates.origin, p.coordinates.yaw)),
          [shed.entrance[0], shed.entrance[1] - 0.05, shed.entrance[2]],
        ];
        shed.pedestrianRoute = path;
        p.earthworks.push(
          {
            id: "shed-pad/" + p.id,
            kind: "pad",
            points: [origin],
            halfWidth: 2,
            halfDepth: 2.8,
            yaw: p.coordinates.yaw,
            blend: 1,
            operation: "cut-fill",
          },
          {
            id: "shed-walk/" + p.id,
            kind: "access",
            points: path,
            halfWidth: 0.55,
            blend: 0.5,
            operation: "cut-fill",
          },
        );
        world.buildings.push(shed);
      }
    } catch (e) {
      p.validation = {
        accepted: false,
        reasons: [e instanceof Error ? e.message : String(e)],
      };
      p.earthworks = [];
      world.buildings = world.buildings.filter((b) => b.parcelId !== p.id);
    }
  }
  for (const p of parcels.filter(
    (p) => p.validation.accepted && p.use === "green",
  )) {
    const entry = transform([8, 0, 0], p.coordinates.origin, p.coordinates.yaw);
    entry[1] = terrain.base(entry[0], entry[2]) + 0.05;
    p.street.pedestrian = connectAccess(
      p,
      entry,
      world,
      1.5,
      "park-walk/" + p.id,
    );
  }
  world.earthworks = [
    ...roadEarthworks(roads),
    ...parcels
      .filter((p) => p.validation.accepted)
      .flatMap((p) => p.earthworks),
  ];
  validateSurface(world);
  world.blocks = planBlocks(streetPlan, parcels);
  alignParcelBoundaries(world);
  planFences(world);
  world.retainingWalls = retainingWalls(world);
  const count = parcels.filter((p) => p.validation.accepted).length;
  if (count < 8)
    world.warnings.push(
      `Prihvaćeno ${count} parcela; smanjite reljef ili vodu za veći kvart.`,
    );
  world.timings.buildings = performance.now() - plotEnd;
  world.timings.total = performance.now() - t;
  return world;
}
export function generateWorld(input: Partial<Settings> = {}): World {
  const start = performance.now();
  let best: World | undefined, lastError: unknown;
  for (const offset of [
    [0, 0],
    [12, -12],
    [-12, -12],
    [0, 24],
    [-12, 24],
    [0, 12],
    [12, 24],
    [-24, 12],
  ] as XZ[]) {
    try {
      const candidate = generateCandidate(input, offset),
        count = candidate.parcels.filter((p) => p.validation.accepted).length;
      if (
        !best ||
        count > best.parcels.filter((p) => p.validation.accepted).length
      )
        best = candidate;
      if (count >= candidate.settings.density) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!best)
    throw (
      lastError ?? Error("Naselje nije moguće postaviti sa zadatim pravilima.")
    );
  best.timings.total = performance.now() - start;
  return best;
}

/** Generate the coastal quarter first so its original layout and seeds stay stable. */
export function generateRegionalWorld(settings:Partial<Settings>={}) {
  const world=generateWorld(settings), started=performance.now();
  addRegion(world);
  world.timings.region=performance.now()-started;
  world.timings.total+=world.timings.region;
  return world;
}
