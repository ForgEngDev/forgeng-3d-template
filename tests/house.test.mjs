import { test } from "node:test";
import assert from "node:assert/strict";
import { generateHouse } from "../src/scene/houseData.ts";
import {
  PROFILE,
  FLOOR_HEIGHT,
  PRESETS,
  KINDS,
} from "../src/scene/buildingData.ts";
const overlaps = (a, b) =>
  [0, 1, 2].every(
    (k) =>
      Math.abs(a.center[k] - b.center[k]) < (a.size[k] + b.size[k]) / 2 - 1e-7,
  );
const near = (a, b) => Math.abs(a - b) < 1e-6;
for (const preset of PRESETS)
  test(`${preset.id}: P+1 has no collisions or duplicate shared structure in 100 variants`, () => {
    for (let seed = 0; seed < 100; seed++) {
      const model = generateHouse(preset.id, seed),
        parts = model.parts;
      assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);
      for (const kind of KINDS)
        assert.ok(parts.filter((p) => p.kind === kind).length <= 512);
      for (let i = 0; i < parts.length; i++) {
        assert.ok(parts[i].size.every((n) => Number.isFinite(n) && n > 0));
        assert.ok(parts[i].group);
        for (let j = i + 1; j < parts.length; j++)
          assert.ok(
            !overlaps(parts[i], parts[j]),
            `${preset.id}/${seed}: ${parts[i].id} overlaps ${parts[j].id}`,
          );
      }
      const lower = parts.filter(
          (p) => p.group === "ground" && p.kind === "column",
        ),
        upper = parts.filter((p) => p.group === "upper" && p.kind === "column");
      assert.equal(lower.length, 9);
      assert.equal(upper.length, 9);
      for (const p of upper)
        assert.ok(
          lower.some(
            (q) =>
              near(p.center[0], q.center[0]) && near(p.center[2], q.center[2]),
          ),
        );
      assert.equal(
        parts.filter((p) => p.group === "middle" && p.kind === "joint").length,
        9,
      );
      assert.equal(
        parts.filter((p) => p.group === "roof" && p.kind === "joint").length,
        9,
      );
      // No beam, deck, wall or guardrail fills the clear stair opening at deck height.
      const h = model.stairOpening,
        y = FLOOR_HEIGHT + PROFILE.clearHeight;
      const foyer = model.storeys[0].model.rooms.find((r) => r.id === "foyer");
      assert.equal(
        h.z1,
        foyer.clear.z1,
        "Stair must meet the inner facade face",
      );
      assert.ok(!parts.some((p) => p.id.startsWith("stair-landing-leg-")));
      for (const p of parts.filter((p) => p.id.startsWith("stair-return-")))
        assert.ok(
          near(
            (p.center[2] + p.size[2] / 2) * 1000 + model.depth / 2,
            foyer.clear.z1,
          ),
        );
      const hole = {
        center: [
          ((h.x0 + h.x1) / 2 - model.width / 2) / 1000,
          (y - 120) / 1000,
          ((h.z0 + h.z1) / 2 - model.depth / 2) / 1000,
        ],
        // Edge-mounted handrails occupy 43 mm; the route inside stays open.
        size: [(h.x1 - h.x0 - 100) / 1000, 0.24, (h.z1 - h.z0 - 100) / 1000],
      };
      for (const p of parts.filter((p) => p.kind !== "stairs"))
        assert.ok(!overlaps(hole, p), `Blocked stair opening: ${p.id}`);
      // Both storeys and the terrace must be reachable from the one external entrance.
      const edges = [
        ...model.openings
          .filter((o) => o.type === "door" || o.type === "passage")
          .map((o) => o.connects),
        ...model.circulation,
      ];
      const reached = new Set(["outside"]);
      for (let pass = 0; pass < 20; pass++)
        for (const edge of edges)
          if (edge.some((id) => reached.has(id)))
            edge.forEach((id) => reached.add(id));
      for (const r of model.rooms) {
        assert.ok(reached.has(r.id), `Unreachable ${r.id}`);
        assert.ok(r.area > 0);
      }
      assert.ok(reached.has("terrace"));
      for (const part of parts.filter((p) => p.group === "terrace")) {
        assert.notEqual(part.kind, "column");
        assert.ok(
          part.center[1] - part.size[1] / 2 >=
            PROFILE.clearHeight / 1000 - 1e-7,
          "No terrace supports below its floor frame",
        );
      }
      const terraceBeams = parts.filter(
        (p) => p.group === "terrace" && p.kind === "beam",
      );
      assert.equal(terraceBeams.length, 3);
      for (const beam of terraceBeams)
        assert.ok(
          near(
            beam.center[1] + beam.size[1] / 2,
            (FLOOR_HEIGHT + PROFILE.clearHeight) / 1000,
          ),
        );
      const exteriorDoors = model.openings.filter((o) =>
        o.connects.includes("outside"),
      );
      assert.equal(exteriorDoors.length, 1);
      assert.ok(!model.rooms.some((r) => r.id.includes("stairwell")));
      for (const level of [0, 1]) {
        const passage = model.openings.find(
          (o) => o.type === "passage" && o.connects.includes(`L${level}:foyer`),
        );
        assert.ok(passage && passage.connects.includes(`L${level}:hall`));
        assert.ok(passage.width >= 4000 && passage.height === 2650);
        // A person can turn from the main hall directly onto either stair landing.
        const entranceZ = exteriorDoors[0].offset + exteriorDoors[0].width / 2;
        const landingZ = h.z0 + (level ? 1525 : 475);
        const approach = {
          center: [
            (model.width / 2 - 650) / 1000,
            (FLOOR_HEIGHT + level * PROFILE.clearHeight + 1000) / 1000,
            ((entranceZ + landingZ) / 2 - model.depth / 2) / 1000,
          ],
          size: [0.8, 2, (landingZ - entranceZ) / 1000],
        };
        for (const p of parts)
          assert.ok(
            !overlaps(approach, p),
            `Hall-to-stair route obstructed by ${p.id}`,
          );
      }
      // Test actual clear door prisms, not just the circulation graph.
      for (const o of model.openings.filter((o) => o.type === "door")) {
        const w = model.walls.find((w) => w.id === o.wallId),
          elevation = o.id.startsWith("L1:") ? PROFILE.clearHeight : 0;
        const along = o.offset + o.width / 2,
          height = o.height - PROFILE.frame;
        const clear = {
          center: [
            ((w.axis === "x" ? along : w.at) - model.width / 2) / 1000,
            (FLOOR_HEIGHT + elevation + height / 2) / 1000,
            ((w.axis === "z" ? along : w.at) - model.depth / 2) / 1000,
          ],
          size: (w.axis === "x"
            ? [o.width - 2 * PROFILE.frame, height, w.thickness]
            : [w.thickness, height, o.width - 2 * PROFILE.frame]
          ).map((n) => n / 1000),
        };
        for (const p of parts)
          assert.ok(!overlaps(clear, p), `Blocked door ${o.id}: ${p.id}`);
      }
    }
  });
test("open stair treads give continuous ascent, headroom and clear space below", () => {
  const m = generateHouse(),
    h = m.stairOpening;
  const flight1 = Array.from({ length: 8 }, (_, i) =>
    m.parts.find((p) => p.id === `stair-out-${i}`),
  );
  const flight2 = Array.from({ length: 8 }, (_, i) =>
    m.parts.find((p) => p.id === `stair-return-${i}`),
  );
  const half = m.parts.find((p) => p.id === "stair-half-landing");
  const route = [...flight1, half, ...flight2];
  for (const tread of [...flight1, ...flight2])
    assert.ok(near(tread.size[1], 0.06));
  assert.ok(near(half.size[1], 0.12));
  const highStep = flight2[7];
  const below = {
    center: [
      highStep.center[0],
      FLOOR_HEIGHT / 1000 + 0.75,
      highStep.center[2],
    ],
    size: [0.15, 1, 0.6],
  };
  for (const p of m.parts)
    assert.ok(!overlaps(below, p), `Space below stair filled by ${p.id}`);
  let height = FLOOR_HEIGHT / 1000;
  for (const tread of route) {
    const top = tread.center[1] + tread.size[1] / 2;
    assert.ok(top - height >= 0.166 - 1e-6 && top - height <= 0.167 + 1e-6);
    height = top;
    const head = {
      center: [tread.center[0], top + 1.0, tread.center[2]],
      size: [Math.min(0.6, tread.size[0]), 2, Math.min(0.6, tread.size[2])],
    };
    for (const p of m.parts)
      assert.ok(!overlaps(head, p), `No headroom above ${tread.id}: ${p.id}`);
  }
  assert.ok(near((FLOOR_HEIGHT + PROFILE.clearHeight) / 1000 - height, 0.167));
  const upperLanding = m.parts.filter(
    (p) => p.group === "middle" && (p.kind === "floor" || p.kind === "beam"),
  );
  const x = h.x1 + 100,
    z = h.z1 - 475;
  assert.ok(
    upperLanding.some(
      (p) =>
        Math.abs((x - m.width / 2) / 1000 - p.center[0]) <=
          p.size[0] / 2 + 1e-7 &&
        Math.abs((z - m.depth / 2) / 1000 - p.center[2]) <=
          p.size[2] / 2 + 1e-7,
    ),
  );
  assert.deepEqual(m, generateHouse());
  assert.notDeepEqual(m.storeys[0].model.rooms, m.storeys[1].model.rooms);
});
