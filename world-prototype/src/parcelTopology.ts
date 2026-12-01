import type { Parcel, World, XZ, ParcelEdge } from "./contracts.ts";
import { distance } from "./math.ts";
const EPS = 1e-7;
const snap = (p: XZ): XZ => [
  Math.round(p[0] * 1e6) / 1e6,
  Math.round(p[1] * 1e6) / 1e6,
];
export const pointKey = (p: XZ) => snap(p).join(",");

export function alignParcelBoundaries(world: World): void {
  world.parcelEdges = buildParcelEdges(
    world.parcels.filter((p) => p.validation.accepted),
  );
}
/** Split collinear overlaps/T junctions before deduplicating, so a shared fence is never doubled. */
export function buildParcelEdges(parcels: Parcel[]): ParcelEdge[] {
  const segments = parcels.flatMap((p) =>
      p.boundary.map((a, i) => ({
        a,
        b: p.boundary[(i + 1) % p.boundary.length],
        parcelId: p.id,
      })),
    ),
    edges = new Map<string, ParcelEdge>();
  const vertices = [
    ...new Map(
      segments.flatMap((s) => [s.a, s.b]).map((p) => [pointKey(p), snap(p)]),
    ).values(),
  ].sort((a, b) =>
    pointKey(a) < pointKey(b) ? -1 : pointKey(a) > pointKey(b) ? 1 : 0,
  );
  // Clipping/projection can put a shared T-junction a few micrometres apart.
  // Reuse one actual vertex rather than quantizing each edge independently.
  const canonical = (p: XZ): XZ =>
    vertices.find((v) => distance(v, p) < 1e-5) ?? snap(p);
  for (const segment of segments) {
    const { a, b } = segment,
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      length2 = dx * dx + dz * dz,
      ts = [0, 1];
    if (length2 < EPS) continue;
    for (const other of segments)
      for (const p of [other.a, other.b]) {
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length2;
        if (t <= EPS || t >= 1 - EPS) continue;
        if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz) < 1e-5)
          ts.push(t);
      }
    const cuts = [...new Set(ts.map((t) => Math.round(t * 1e9) / 1e9))].sort(
      (x, y) => x - y,
    );
    for (let i = 1; i < cuts.length; i++) {
      let start = canonical([a[0] + dx * cuts[i - 1], a[1] + dz * cuts[i - 1]]),
        end = canonical([a[0] + dx * cuts[i], a[1] + dz * cuts[i]]);
      if (distance(start, end) < 1e-5) continue;
      let ka = pointKey(start),
        kb = pointKey(end);
      if (ka > kb) {
        [start, end] = [end, start];
        [ka, kb] = [kb, ka];
      }
      const id = `edge/${ka}/${kb}`;
      const edge = edges.get(id) ?? { id, start, end, parcelIds: [] };
      if (!edge.parcelIds.includes(segment.parcelId))
        edge.parcelIds.push(segment.parcelId);
      edges.set(id, edge);
    }
  }
  return [...edges.values()]
    .map((e) => ({ ...e, parcelIds: e.parcelIds.sort() }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
