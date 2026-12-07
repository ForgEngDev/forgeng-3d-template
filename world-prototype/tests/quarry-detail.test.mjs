import assert from "node:assert/strict";
import test from "node:test";
import {refineQuarryTile} from "../src/quarryDetail.ts";

function grid() {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let z = -2816; z <= -2656; z += 32) {
    for (let x = 3776; x <= 3936; x += 32) {
      positions.push(x, x / 32, z);
      normals.push(-1 / 32, 1, 0);
      uvs.push(x / 16, z / 16);
    }
  }
  for (let z = 0; z < 5; z++) {
    for (let x = 0; x < 5; x++) {
      const a = z * 6 + x;
      indices.push(a, a + 6, a + 1, a + 1, a + 6, a + 7);
    }
  }
  return {
    positions: Float32Array.from(positions), normals: Float32Array.from(normals),
    uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices),
  };
}

const terrain = {height: (x) => x / 32 + 1};

test("refines the quarry interior and keeps its entire boundary on the original mesh", () => {
  const tile = grid();
  const mesh = refineQuarryTile(tile, 160, terrain);
  assert.ok(mesh);
  assert.equal(mesh.indices.length / 3, 32 + 18 * 16 ** 2);
  assert.equal(mesh.positions.length / 3 - tile.positions.length / 3, 49 ** 2);
  assert.deepEqual(mesh.positions.slice(0, tile.positions.length), Array.from(tile.positions));
  let boundary = 0, interior = 0;
  for (let p = tile.positions.length; p < mesh.positions.length; p += 3) {
    const [x, y, z] = mesh.positions.slice(p, p + 3);
    if (x === 3808 || x === 3904 || z === -2784 || z === -2688) {
      assert.equal(y, x / 32);
      assert.deepEqual(mesh.normals.slice(p, p + 3), [-1 / 32, 1, 0]);
      boundary++;
    }
    if (x === 3856 && z === -2736) {
      assert.equal(y, x / 32 + 1);
      assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(p, p + 3)) - 1) < 1e-12);
      interior++;
    }
  }
  assert.equal(boundary, 4 * 48);
  assert.equal(interior, 1);
  let signedArea = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => index * 3);
    const p = mesh.positions;
    const area2 = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[c] - p[a]);
    assert.ok(area2 < 0);
    signedArea += area2 / 2;
  }
  assert.equal(signedArea, -(160 ** 2));
});

test("keeps the original terrain if a cut crosses the patch or the base grid is incomplete", () => {
  const tile = grid();
  assert.equal(refineQuarryTile({...tile, cuts: [{xmin:3810, xmax:3812, zmin:-2780, zmax:-2777}]}, 160, terrain), undefined);
  assert.equal(refineQuarryTile({...tile, indices:tile.indices.filter((_, i) => i < 36 || i >= 39)}, 160, terrain), undefined);
  assert.equal(refineQuarryTile(tile, 64, terrain), undefined);
});
