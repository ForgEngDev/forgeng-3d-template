import type {MeshData, RenderTile} from "./geometry.ts";
import {mix, smooth} from "./math.ts";
import type {Terrain} from "./terrain.ts";

// The rock camera overlooks this 96 m patch in the published Obala terrain.
const patch = {west:3808, north:-2784, east:3904, south:-2688};
const cellSize = 32;
const subdivisions = 16;
const spacing = cellSize / subdivisions;

export function refineQuarryTile(tile: RenderTile, span: number, terrain: Pick<Terrain, "height">) {
  const {west, north, east, south} = patch;
  const left = tile.positions[0], top = tile.positions[2];
  if (!(west >= left && east <= left + span && north >= top && south <= top + span)) return;
  if (tile.cuts?.some(cut => cut.xmin < east && cut.xmax > west && cut.zmin < south && cut.zmax > north)) return;

  const cellsAcross = (east - west) / cellSize;
  const cellMasks = new Uint8Array(cellsAcross * (south - north) / cellSize);
  const refined: [number, number, number][] = [];
  const mesh: MeshData = {
    positions: Array.from(tile.positions),
    normals: Array.from(tile.normals),
    uvs: Array.from(tile.uvs),
    indices: [],
  };
  for (let i = 0; i < tile.indices.length; i += 3) {
    const a = tile.indices[i], b = tile.indices[i + 1], c = tile.indices[i + 2];
    const ax = tile.positions[3 * a], az = tile.positions[3 * a + 2];
    const bx = tile.positions[3 * b], bz = tile.positions[3 * b + 2];
    const cx = tile.positions[3 * c], cz = tile.positions[3 * c + 2];
    const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
    const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
    if (maxX <= west || minX >= east || maxZ <= north || minZ >= south) {
      mesh.indices.push(a, b, c);
      continue;
    }

    // Work on the regular grid from the island package. Leave changed or cut
    // geometry alone so the trial cannot cover a road or patch a missing face.
    const x = (minX - west) / cellSize, z = (minZ - north) / cellSize;
    const area2 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (x < 0 || z < 0 || !Number.isInteger(x) || !Number.isInteger(z) || maxX > east || maxZ > south ||
        maxX - minX !== cellSize || maxZ - minZ !== cellSize || area2 !== -(cellSize ** 2)) return;
    const corner = (x: number, z: number) => 1 << (Number(x === maxX) + 2 * Number(z === maxZ));
    cellMasks[z * cellsAcross + x] += corner(ax, az) | corner(bx, bz) | corner(cx, cz);
    refined.push([a, b, c]);
  }
  // Both diagonals are valid when the pair covers the cell exactly.
  if (refined.length !== 2 * cellMasks.length || cellMasks.some(mask => mask !== 21 && mask !== 24)) return;

  const vertices = new Map<number, number>();
  const stride = (east - west) / spacing + 1;
  for (const [a, b, c] of refined) {
    const ap = 3 * a, bp = 3 * b, cp = 3 * c;
    const rows: number[][] = [];
    for (let i = 0; i <= subdivisions; i++) {
      const row: number[] = [];
      for (let j = 0; j <= subdivisions - i; j++) {
        const u = i / subdivisions, v = j / subdivisions;
        const sample = (values: ArrayLike<number>, component: number) =>
          values[ap + component] * (1 - u - v) + values[bp + component] * u + values[cp + component] * v;
        const x = sample(tile.positions, 0), z = sample(tile.positions, 2);
        const key = (x - west) / spacing + stride * (z - north) / spacing;
        let id = vertices.get(key);
        if (id === undefined) {
          const edgeDistance = Math.min(x - west, east - x, z - north, south - z);
          const baseY = sample(tile.positions, 1);
          const y = edgeDistance > 0 ? mix(baseY, terrain.height(x, z), smooth(edgeDistance / 14)) : baseY;
          id = mesh.positions.length / 3;
          vertices.set(key, id);
          mesh.positions.push(x, y, z);
          mesh.normals.push(sample(tile.normals, 0), sample(tile.normals, 1), sample(tile.normals, 2));
          mesh.uvs.push(x / 16, z / 16);
        }
        row.push(id);
      }
      rows.push(row);
    }
    for (let i = 0; i < subdivisions; i++) {
      for (let j = 0; j < subdivisions - i; j++) {
        mesh.indices.push(rows[i][j], rows[i + 1][j], rows[i][j + 1]);
        if (j + 1 < subdivisions - i) mesh.indices.push(rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
      }
    }
  }
  // Shade the surface at the same resolution as the drawn geometry. Keep the
  // original normals on the rim so they match the neighbouring triangles.
  const rows = (south - north) / spacing + 1;
  const yAt = (key: number) => mesh.positions[3 * vertices.get(key)! + 1];
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < stride - 1; x++) {
      const key = z * stride + x, p = 3 * vertices.get(key)!;
      const dx = yAt(key + 1) - yAt(key - 1), dz = yAt(key + stride) - yAt(key - stride);
      const length = Math.hypot(dx, 2 * spacing, dz);
      mesh.normals[p] = -dx / length;
      mesh.normals[p + 1] = 2 * spacing / length;
      mesh.normals[p + 2] = -dz / length;
    }
  }
  return mesh;
}
