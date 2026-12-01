import type { World, V3 } from "./contracts.ts";
import { Terrain } from "./terrain.ts";
import { grade } from "./math.ts";
export function surfaceGrade(points: V3[], terrain: Terrain): number {
  let maximum = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = Math.hypot(b[0] - a[0], b[2] - a[2]),
      steps = Math.max(1, Math.ceil(length * 2));
    let previous: V3 | undefined;
    for (let j = 0; j <= steps; j++) {
      const f = j / steps,
        x = a[0] + (b[0] - a[0]) * f,
        z = a[2] + (b[2] - a[2]) * f,
        p: V3 = [x, terrain.surface(x, z), z];
      if (previous) maximum = Math.max(maximum, grade(previous, p));
      previous = p;
    }
  }
  return maximum;
}
/** Validate the edited, triangulated surface, not just the original planning lines. */
export function validateSurface(world: World): void {
  const terrain = new Terrain(world.settings, world.earthworks).enableCache();
  for (const road of world.roads) {
    road.maxGrade = surfaceGrade(road.points, terrain);
    if (road.maxGrade > world.settings.maxRoadGrade + 0.001)
      throw Error(
        `Konačna trasa ${road.id} prelazi zadati nagib. Promenite seed ili granicu nagiba.`,
      );
  }
  for (const p of world.parcels.filter((p) => p.validation.accepted)) {
    for (const access of [p.street.pedestrian, p.street.vehicle])
      if (access) {
        access.maxGrade = surfaceGrade(access.points, terrain);
        if (access.maxGrade > world.settings.maxAccessGrade) {
          p.validation = {
            accepted: false,
            reasons: [
              `Konačni prilaz ${(access.maxGrade * 100).toFixed(1)}% > ${(world.settings.maxAccessGrade * 100).toFixed(0)}%`,
            ],
          };
          break;
        }
      }
  }
  const rejected = new Set(
    world.parcels.filter((p) => !p.validation.accepted).map((p) => p.id),
  );
  world.buildings = world.buildings.filter((b) => !rejected.has(b.parcelId));
  for (const p of world.parcels) if (rejected.has(p.id)) p.earthworks = [];
  world.earthworks = world.earthworks.filter(
    (e) =>
      e.kind === "road" ||
      world.parcels.some(
        (p) => p.validation.accepted && p.earthworks.includes(e),
      ),
  );
}
