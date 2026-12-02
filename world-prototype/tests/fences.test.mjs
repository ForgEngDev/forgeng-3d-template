import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWorld } from "../src/world.ts";
import { cachedWorld } from "./worldFixture.mjs";
import { buildParcelEdges, pointKey } from "../src/parcelTopology.ts";
import { planFences, fenceParts, fenceDistance } from "../src/fences.ts";
import { Terrain } from "../src/terrain.ts";
import {
  distance,
  inside,
  polygonsOverlap,
  rect,
  segment,
} from "../src/math.ts";
import { SIDEWALK_WIDTH, planSidewalks, sidewalkLift } from "../src/sidewalks.ts";
import { ribbon } from "../src/geometry.ts";

const fixture = cachedWorld();
const perimeter = (p) =>
  p.boundary.reduce(
    (s, a, i) => s + distance(a, p.boundary[(i + 1) % p.boundary.length]),
    0,
  );
const samePoint = (a, b) => distance(a, b) < 1e-5;

test("suburban yards fill more of occupied blocks and connect to the road verge without covering pavement", () => {
  const parcels = fixture.parcels.filter((p) => p.validation.accepted);
  const terrain = new Terrain(
    fixture.settings,
    fixture.earthworks,
  ).enableCache();
  const area = (polygon) =>
    Math.abs(
      polygon.reduce((sum, [x, z], i) => {
        const [nextX, nextZ] = polygon[(i + 1) % polygon.length];
        return sum + x * nextZ - nextX * z;
      }, 0),
    ) / 2;
  assert.ok(parcels.reduce((sum, p) => sum + area(p.boundary), 0) > 16500);
  const nearStreet = parcels.filter((parcel) => {
    const road = fixture.roads.find((r) => r.id === parcel.street.roadId);
    return parcel.boundary.some((point) =>
      road.points
        .slice(1)
        .some(
          (b, i) =>
            segment(...point, road.points[i], b).distance - road.width / 2 <
            SIDEWALK_WIDTH + 0.25,
        ),
    );
  });
  assert.ok(
    nearStreet.length >= 8,
    `${nearStreet.length} parcels reach the verge`,
  );
  for (const road of fixture.roads) {
    const mesh = ribbon(road.points, road.width, terrain);
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const triangle = mesh.indices
        .slice(i, i + 3)
        .map((j) => [mesh.positions[j * 3], mesh.positions[j * 3 + 2]]);
      for (const p of parcels)
        assert.equal(
          polygonsOverlap(triangle, p.boundary),
          false,
          `${road.id} overlaps ${p.id}`,
        );
    }
  }
});

for (const seed of ["ForgeNG-42", "0", "1", "4", "13", "coast"])
  test(`seed ${seed}: adjoining lots share one boundary and occupied lots have unobstructed gates`, () => {
    const world = seed === "ForgeNG-42" ? fixture : generateWorld({ seed }),
      accepted = world.parcels.filter((p) => p.validation.accepted),
      occupied = new Set(world.buildings.map((b) => b.parcelId));
    assert.ok(
      world.parcelEdges.some((e) => e.parcelIds.length === 2),
      "no adjoining parcels",
    );
    assert.equal(
      new Set(world.parcelEdges.map((e) => e.id)).size,
      world.parcelEdges.length,
    );
    for (let i = 0; i < accepted.length; i++) {
      const p = accepted[i];
      for (let j = i + 1; j < accepted.length; j++)
        assert.equal(polygonsOverlap(p.boundary, accepted[j].boundary), false);
      for (const v of p.buildable)
        assert.ok(inside(v, p.boundary), "boundary cropped building zone");
      const edges = world.parcelEdges.filter((e) => e.parcelIds.includes(p.id));
      assert.ok(
        Math.abs(
          edges.reduce((s, e) => s + distance(e.start, e.end), 0) -
            perimeter(p),
        ) < 0.001,
        "broken edge coverage",
      );
      if (!occupied.has(p.id)) continue;
      assert.ok(world.fences.some((f) => f.parcelIds.includes(p.id)));
      for (const kind of ["pedestrian", "vehicle"])
        assert.ok(
          world.gates.some((g) => g.parcelId === p.id && g.kind === kind),
          `missing ${kind} gate`,
        );
      // The full swept access is cut from the fence, including oblique frontage crossings.
      for (const access of [p.street.pedestrian, p.street.vehicle])
        for (let i = 1; i < access.points.length; i++) {
          const a = access.points[i - 1],
            b = access.points[i],
            steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) * 4);
          for (let j = 0; j <= steps; j++) {
            const t = j / steps,
              x = a[0] + (b[0] - a[0]) * t,
              z = a[2] + (b[2] - a[2]) * t;
            for (const f of world.fences)
              assert.ok(
                fenceDistance(x, z, f.start, f.end) > 0.26,
                `fence obstructs ${p.id} / ${f.id}`,
              );
          }
        }
    }
    for (const edge of world.parcelEdges) {
      assert.ok(edge.parcelIds.length <= 2, "more than two owners");
      const fences = world.fences.filter((f) => f.edgeId === edge.id);
      if (!edge.parcelIds.some((id) => occupied.has(id))) {
        assert.equal(fences.length, 0);
        continue;
      }
      for (const fence of fences)
        assert.deepEqual(fence.parcelIds, edge.parcelIds);
      // A boundary is covered once by a fence or by the union of intentional openings.
      const dx = edge.end[0] - edge.start[0],
        dz = edge.end[1] - edge.start[1],
        length = distance(edge.start, edge.end),
        project = (p) =>
          ((p[0] - edge.start[0]) * dx + (p[1] - edge.start[1]) * dz) / length;
      const intervals = [
        ...fences,
        ...world.gates.filter((g) => g.edgeId === edge.id),
      ]
        .map((s) => [project(s.start), project(s.end)])
        .sort((a, b) => a[0] - b[0]);
      let cursor = 0,
        missing = 0;
      for (const [a, b] of intervals) {
        missing += Math.max(0, a - cursor);
        cursor = Math.max(cursor, b);
      }
      missing += Math.max(0, length - cursor);
      assert.ok(missing < 0.09, "unplanned opening");
    }
    // No two records render the same section, including reversed/shared edges.
    for (let i = 0; i < world.fences.length; i++)
      for (let j = i + 1; j < world.fences.length; j++) {
        const a = world.fences[i],
          b = world.fences[j];
        assert.equal(
          (samePoint(a.start, b.start) && samePoint(a.end, b.end)) ||
            (samePoint(a.start, b.end) && samePoint(a.end, b.start)),
          false,
        );
      }
  });

test("T junctions split a long shared edge and reuse one corner post; shed-only lots are enclosed", () => {
  const base = fixture.parcels.find(
      (p) => p.validation.accepted && p.use === "house",
    ),
    parcel = (id, x, z, hx, hz) => ({
      ...base,
      id,
      boundary: rect([x, z], 0, hx, hz),
      street: {
        roadId: "test",
        frontage: [
          [0, 0],
          [0, 0],
        ],
      },
    });
  const parcels = [
      parcel("a", 0, 0, 5, 10),
      parcel("b", 10, -5, 5, 5),
      parcel("c", 10, 5, 5, 5),
    ],
    world = {
      ...fixture,
      parcels,
      buildings: parcels.map((p) => ({ parcelId: p.id, family: "shed" })),
      parcelEdges: buildParcelEdges(parcels),
      fences: [],
      gates: [],
    };
  planFences(world);
  const shared = world.parcelEdges.filter((e) => e.parcelIds.length === 2);
  assert.equal(shared.length, 3);
  assert.ok(shared.some((e) => e.parcelIds.join(",") === "a,b"));
  assert.ok(shared.some((e) => e.parcelIds.join(",") === "a,c"));
  const parts = fenceParts(world);
  assert.equal(
    parts.filter((p) => p.id === "fence-post/" + pointKey([5, 0])).length,
    1,
  );
  for (const p of parcels)
    assert.ok(world.fences.some((f) => f.parcelIds.includes(p.id)));
});

test("fence posts and pickets are grounded, deterministic, and prepared from one shared network", () => {
  const parts = fenceParts(fixture),
    terrain = new Terrain(fixture.settings, fixture.earthworks).enableCache();
  assert.ok(parts.length > 100);
  assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);
  assert.deepEqual(parts, fenceParts(fixture));
  for (const p of parts) {
    assert.ok(p.size.every((v) => Number.isFinite(v) && v > 0));
    if (p.id.startsWith("fence-post/"))
      assert.ok(
        Math.abs(
          p.center[1] -
            p.size[1] / 2 -
            terrain.surface(p.center[0], p.center[2]) +
            0.04,
        ) < 1e-7,
      );
    if (p.id.includes("/picket/"))
      assert.ok(
        Math.abs(
          p.center[1] -
            p.size[1] / 2 -
            terrain.surface(p.center[0], p.center[2]) +
            0.025,
        ) < 1e-7,
      );
  }
});

test("each default frontage follows the verge and both rows tile the interior block to their common rear line", () => {
  const occupied = fixture.parcels.filter((p) => p.validation.accepted);
  assert.equal(occupied.length, fixture.settings.density);
  for (const p of occupied) {
    const [a, b, c, d] = p.boundary;
    assert.equal(p.boundary.length, 4);
    const road = fixture.roads.find((r) => r.id === p.street.roadId);
    for (let i = 0; i <= 20; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / 20,
        z = a[1] + ((b[1] - a[1]) * i) / 20;
      const verge =
        Math.min(
          ...road.points
            .slice(1)
            .map((q, j) => segment(x, z, road.points[j], q).distance),
        ) -
        road.width / 2;
      assert.ok(verge >= SIDEWALK_WIDTH - 0.01 && verge < SIDEWALK_WIDTH + 0.25, p.id + " frontage");
    }
    if (p.blockId !== "residential") continue;
    const shared = fixture.parcelEdges.filter(
      (e) => e.parcelIds.length === 2 && e.parcelIds.includes(p.id),
    );
    const rear = shared.filter((e) =>
      [e.start, e.end].every(
        (v) => segment(...v, [c[0], 0, c[1]], [d[0], 0, d[1]]).distance < 1e-5,
      ),
    );
    const covered = rear.reduce((sum, e) => sum + distance(e.start, e.end), 0);
    assert.ok(
      Math.abs(covered - distance(c, d)) < 0.0001,
      p.id + " rear boundary",
    );
  }
});
