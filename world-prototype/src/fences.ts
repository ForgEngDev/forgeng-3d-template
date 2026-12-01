import type { World, XZ, Access } from "./contracts.ts";
import type { BuildingPart } from "../../src/scene/buildingData.ts";
import { Terrain } from "./terrain.ts";
import { distance } from "./math.ts";
import { pointKey } from "./parcelTopology.ts";

interface Interval {
  from: number;
  to: number;
}
const point = (a: XZ, b: XZ, t: number): XZ => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
function mergeIntervals(input: Interval[]): Interval[] {
  const result: Interval[] = [];
  for (const interval of input.sort((a, b) => a.from - b.from)) {
    const last = result.at(-1);
    if (last && interval.from <= last.to + 1e-7)
      last.to = Math.max(last.to, interval.to);
    else result.push({ ...interval });
  }
  return result;
}

/** Intersection of a boundary with the swept access width, including diagonal crossings. */
export function accessIntervals(a: XZ, b: XZ, access: Pick<Access,"points"|"width">): Interval[] {
  const intervals: Interval[] = [];
  for (let i = 1; i < access.points.length; i++) {
    const start = access.points[i - 1],
      end = access.points[i],
      dx = end[0] - start[0],
      dz = end[2] - start[2],
      length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const ux = dx / length,
      uz = dz / length,
      project = (p: XZ) => [
        (p[0] - start[0]) * ux + (p[1] - start[2]) * uz,
        -(p[0] - start[0]) * uz + (p[1] - start[2]) * ux,
      ],
      pa = project(a),
      pb = project(b),
      half = access.width / 2 + 0.35;
    let from = 0,
      to = 1;
    for (const [axis, low, high] of [
      [0, -0.25, length + 0.25],
      [1, -half, half],
    ]) {
      const delta = pb[axis] - pa[axis];
      if (Math.abs(delta) < 1e-9) {
        if (pa[axis] < low || pa[axis] > high) {
          from = 1;
          to = 0;
          break;
        }
      } else {
        const t0 = (low - pa[axis]) / delta,
          t1 = (high - pa[axis]) / delta;
        from = Math.max(from, Math.min(t0, t1));
        to = Math.min(to, Math.max(t0, t1));
      }
    }
    if (to - from > 1e-6) intervals.push({ from, to });
  }
  return mergeIntervals(intervals);
}

/** Fences belong to physical edges, not to individual building generators. */
export function planFences(world: World): void {
  const occupied = new Set(world.buildings.map((b) => b.parcelId));
  world.fences = [];
  world.gates = [];
  for (const edge of world.parcelEdges) {
    if (!edge.parcelIds.some((id) => occupied.has(id))) continue;
    const gaps: Interval[] = [];
    for (const parcelId of edge.parcelIds) {
      const parcel = world.parcels.find((p) => p.id === parcelId)!;
      for (const [kind, access] of [
        ["pedestrian", parcel.street.pedestrian],
        ["vehicle", parcel.street.vehicle],
      ] as const) {
        if (!access) continue;
        for (const [i, interval] of accessIntervals(
          edge.start,
          edge.end,
          access,
        ).entries()) {
          const start = point(edge.start, edge.end, interval.from),
            end = point(edge.start, edge.end, interval.to);
          gaps.push(interval);
          world.gates.push({
            id: `gate/${parcelId}/${kind}/${edge.id}/${i}`,
            edgeId: edge.id,
            parcelId,
            kind,
            start,
            end,
            width: distance(start, end),
          });
        }
      }
    }
    let cursor = 0;
    const add = (from: number, to: number) => {
      if ((to - from) * distance(edge.start, edge.end) < 0.08) return;
      world.fences.push({
        id: `fence/${edge.id}/${from.toFixed(8)}/${to.toFixed(8)}`,
        edgeId: edge.id,
        parcelIds: edge.parcelIds,
        start: point(edge.start, edge.end, from),
        end: point(edge.start, edge.end, to),
        height: 1.15,
      });
    };
    for (const gap of mergeIntervals(gaps)) {
      add(cursor, gap.from);
      cursor = gap.to;
    }
    add(cursor, 1);
  }
}

/** Vertical pickets/post bases sample the committed terrain individually. Rails follow its grade. */
export function fenceParts(world: World, terrain = new Terrain(world.settings, world.earthworks).enableCache()): BuildingPart[] {
  const parts: BuildingPart[] = [],
    posts = new Set<string>();
  for (const fence of world.fences) {
    const dx = fence.end[0] - fence.start[0],
      dz = fence.end[1] - fence.start[1],
      length = Math.hypot(dx, dz),
      yaw = Math.atan2(dz, dx),
      panels = Math.max(1, Math.ceil(length / 1.8));
    for (let i = 0; i <= panels; i++) {
      const p = point(fence.start, fence.end, i / panels),
        key = pointKey(p);
      if (posts.has(key)) continue;
      posts.add(key);
      const h = terrain.surface(...p);
      parts.push({
        id: "fence-post/" + key,
        kind: "frame",
        size: [0.13, 1.3, 0.13],
        center: [p[0], h + 0.61, p[1]],
        variant: 0,
        yaw,
        tint: "#6b5943",
      });
    }
    const pickets = Math.max(1, Math.ceil(length / 0.27));
    for (let i = 0; i < pickets; i++) {
      const p = point(fence.start, fence.end, (i + 0.5) / pickets),
        h = terrain.surface(...p);
      parts.push({
        id: fence.id + "/picket/" + i,
        kind: "frame",
        size: [Math.min(0.16, (length / pickets) * 0.8), fence.height, 0.055],
        center: [p[0], h + fence.height / 2 - 0.025, p[1]],
        variant: 0,
        yaw,
        tint: "#a68b64",
      });
    }
    for (let i = 0; i < panels; i++) {
      const a = point(fence.start, fence.end, i / panels),
        b = point(fence.start, fence.end, (i + 1) / panels),
        ha = terrain.surface(...a),
        hb = terrain.surface(...b),
        span = distance(a, b);
      for (const elevation of [0.3, 0.87])
        parts.push({
          id: fence.id + `/rail/${i}/${elevation}`,
          kind: "frame",
          size: [span, 0.075, 0.065],
          center: [
            (a[0] + b[0]) / 2,
            (ha + hb) / 2 + elevation,
            (a[1] + b[1]) / 2,
          ],
          variant: 0,
          yaw,
          shearYx: (hb - ha) / span,
          tint: "#806c50",
        });
    }
  }
  return parts;
}

export function fenceDistance(x: number, z: number, a: XZ, b: XZ): number {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1),
      ),
    );
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
