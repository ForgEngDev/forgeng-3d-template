import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSite, terrainHeight } from "../src/scene/siteData.ts";
import { generateHouse } from "../src/scene/houseData.ts";
import { PRESETS, KINDS, partMatrix } from "../src/scene/buildingData.ts";

const near = (a, b) => Math.abs(a - b) < 1e-6;
const overlaps = (a, b) => [0, 1, 2].every(k =>
  Math.abs(a.center[k] - b.center[k]) < (a.size[k] + b.size[k]) / 2 - 1e-7);
const rectOverlap = (a, b) => Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) + 1e-6 &&
  Math.min(a.z1, b.z1) > Math.max(a.z0, b.z0) + 1e-6;

for (const preset of PRESETS) test(`${preset.id}: basement, foundations and terrain remain valid across grades`, () => {
  for (const slope of [-20, -10, 0, 10, 20]) for (const clearance of [350, 1000])
    for (const basement of [true, false]) for (const seed of [0, 7, 999999]) {
      const m = generateSite(preset.id, seed, { slope, clearance, basement });
      assert.equal(m.storeys.length, basement ? 3 : 2);
      assert.ok(near(m.groundElevation - m.terrainMax, clearance));
      assert.ok(m.minY < m.terrainMin - 600);
      assert.equal(new Set(m.parts.map(p => p.id)).size, m.parts.length);
      for (const kind of KINDS) assert.ok(m.parts.filter(p => p.kind === kind).length <= 512);
      const solids = m.parts.filter(p => p.kind !== "terrain");
      for (let i = 0; i < solids.length; i++) {
        const p = solids[i];
        assert.ok(p.size.every(n => Number.isFinite(n) && n > 0));
        for (let j = i + 1; j < solids.length; j++) assert.ok(!overlaps(p, solids[j]),
          `${preset.id}/${slope}/${clearance}/${basement}/${seed}: ${p.id} / ${solids[j].id}`);
      }
      // Every lowest-level column continues into a plinth or central pier.
      for (const p of solids.filter(p => p.kind === "column" && p.group === (basement ? "basement" : "ground"))) {
        assert.ok(solids.some(q => q.kind === "foundation" &&
          near(q.center[1] + q.size[1] / 2, p.center[1] - p.size[1] / 2 - .35) &&
          Math.abs(p.center[0] - q.center[0]) <= (q.size[0] - p.size[0]) / 2 + 1e-6 &&
          Math.abs(p.center[2] - q.center[2]) <= (q.size[2] - p.size[2]) / 2 + 1e-6));
      }
      // Terrain is actually clipped, and each cap corner lies on the same plane.
      for (const p of m.parts.filter(p => p.kind === "terrain")) {
        const rect = { x0: (p.center[0] - p.size[0]/2)*1000 + m.width/2,
          x1: (p.center[0] + p.size[0]/2)*1000 + m.width/2,
          z0: (p.center[2] - p.size[2]/2)*1000 + m.depth/2,
          z1: (p.center[2] + p.size[2]/2)*1000 + m.depth/2 };
        if (rectOverlap(rect, m.footprint)) assert.ok((p.center[1] + p.size[1]/2)*1000 <= m.minY + 1e-6);
        if (p.id.startsWith("surface-")) {
          for (const side of [-1, 1]) {
            const x = (rect.x0 + rect.x1)/2 + side * p.size[0]*500;
            const top = (p.center[1]+p.size[1]/2 + side*p.size[0]/2*p.shearYx)*1000;
            assert.ok(near(top, terrainHeight(x,m.width,slope)));
          }
          const matrix = partMatrix(p, 0);
          assert.ok(near(matrix[1], p.size[0]*p.shearYx));
        }
      }
      const edges = [...m.openings.filter(o => o.connects.length === 2).map(o => o.connects), ...m.circulation];
      const visited = new Set(["outside"]);
      for (let n = 0; n < m.rooms.length; n++) for (const [a,b] of edges) {
        if (visited.has(a)) visited.add(b);
        if (visited.has(b)) visited.add(a);
      }
      assert.ok(m.rooms.every(r => visited.has(r.id)), "All rooms connect to the entrance");
      assert.ok(!m.openings.some(o => o.id.startsWith("B:") && o.connects.includes("outside")));
    }
});

test("basement shares the ground frame and keeps both stair directions and headroom clear", () => {
  const m = generateSite();
  assert.equal(m.parts.filter(p => p.group === "ground" && p.kind === "joint").length, 9);
  assert.equal(m.parts.filter(p => p.group === "basement" && p.kind === "joint").length, 9);
  assert.ok(!m.parts.some(p => p.id.startsWith("ground-guard:stair-guard-end")));
  assert.ok(!m.parts.some(p => p.id.startsWith("B:") && p.id.includes("-top-")));
  const h = m.stairOpening;
  const opening = { center: [(h.x0+h.x1-m.width)/2000, m.groundElevation/1000-.12,
    (h.z0+h.z1-m.depth)/2000], size: [(h.x1-h.x0-100)/1000,.24,(h.z1-h.z0-100)/1000] };
  for (const p of m.parts.filter(p => p.kind !== "stairs" && p.kind !== "terrain"))
    assert.ok(!overlaps(p, opening), `${p.id} obstructs the ground stair opening`);
  for (const p of m.parts.filter(p => /^B:stair-(out|return)-\d+$/.test(p.id))) {
    const headroom = { center: [p.center[0],p.center[1]+p.size[1]/2+1,p.center[2]], size:[.2,2,.8] };
    for (const q of m.parts.filter(q => q.kind !== "terrain"))
      assert.ok(!overlaps(q,headroom), `${q.id} obstructs headroom above ${p.id}`);
  }
  const base = generateHouse();
  const noBasement = generateSite("family",1,{basement:false,slope:0,clearance:350});
  assert.deepEqual(noBasement.parts.filter(p => p.kind !== "foundation" && p.kind !== "terrain"),base.parts);
  assert.deepEqual(generateSite(),m);
});
