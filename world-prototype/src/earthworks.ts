import type { World, RetainingWall, V3 } from "./contracts.ts";
import { Terrain } from "./terrain.ts";
import { transform, segment } from "./math.ts";
/** Game-scale wall segments retain larger local cuts/fills, never across approaches. */
export function retainingWalls(world: World): RetainingWall[] {
  const t = new Terrain(world.settings, world.earthworks),
    walls: RetainingWall[] = [];
  for (const p of world.parcels.filter((p) => p.validation.accepted))
    for (const edit of p.earthworks.filter(
      (e) => e.kind === "pad" && e.retainingWall,
    )) {
      const hx = edit.halfWidth + 0.22,
        hz = (edit.halfDepth ?? hx) + 0.22;
      for (const [a, b] of [
        [
          [-hx, -hz],
          [-hx, hz],
        ],
        [
          [-hx, -hz],
          [hx, -hz],
        ],
        [
          [-hx, hz],
          [hx, hz],
        ],
      ]) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
          steps = Math.ceil(len / 1.5);
        for (let i = 0; i < steps; i++) {
          const point = (k: number) =>
              transform(
                [a[0] + (b[0] - a[0]) * k, 0, a[1] + (b[1] - a[1]) * k],
                edit.points[0],
                edit.yaw ?? 0,
              ),
            start = point(i / steps),
            end = point((i + 1) / steps),
            mid = point((i + 0.5) / steps);
          if (
            world.earthworks.some(
              (e) =>
                e.kind === "access" &&
                e.points.some(
                  (q, j) =>
                    j &&
                    segment(mid[0], mid[2], e.points[j - 1], q).distance <
                      e.halfWidth + 0.6,
                ),
            )
          )
            continue;
          const natural = t.base(mid[0], mid[2]),
            level = edit.points[0][1];
          if (Math.abs(natural - level) < 0.65) continue;
          const ground = t.surface(mid[0], mid[2]);
          walls.push({
            id: `${edit.id}/wall/${walls.length}`,
            parcelId: p.id,
            start: [start[0], start[2]],
            end: [end[0], end[2]],
            bottom: Math.min(natural, level, ground) - 0.3,
            top: Math.max(level, natural, ground) + 0.12,
            thickness: 0.24,
          });
        }
      }
    }
  return walls;
}
