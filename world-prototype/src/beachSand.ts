import { clamp, fieldNoise, mix, smooth } from "./math.ts";
import { MAP_SIZE, NORTH, WEST, type Terrain } from "./terrain.ts";

const spacing = 32;
export const beachCeiling = 6;
export const beachPlantCutoff = .2;
const surveys = new WeakMap<Terrain["landscape"], { water: number; reach: Uint8Array }>();

// Flood only from the map edge so low inland basins and freshwater channels
// keep their own soils. This coarse survey is shared by planting and rendering.
function survey(t: Terrain, side: number) {
  const water = t.settings.water;
  const reach = new Uint8Array(side * side);
  const visited = new Uint8Array(reach.length);
  const queue = new Uint32Array(reach.length);
  let head = 0, tail = 0;
  function visit(i: number, j: number) {
    const k = i + j * side;
    if (visited[k]) return;
    visited[k] = 1;
    const x = WEST + i * spacing, z = NORTH + j * spacing;
    if (t.base(x,z) > water - .2 || t.landscape.waterAt(x,z) > water + .05) return;
    reach[k] = 255;
    queue[tail++] = k;
  }
  for (let n = 0; n < side; n++) {
    visit(0,n); visit(side-1,n); visit(n,0); visit(n,side-1);
  }
  while (head < tail) {
    const k = queue[head++], i = k % side, j = Math.floor(k / side);
    if (i > 0) visit(i-1,j);
    if (i+1 < side) visit(i+1,j);
    if (j > 0) visit(i,j-1);
    if (j+1 < side) visit(i,j+1);
  }
  // Only coastal ocean samples contribute a short distance falloff on land.
  // Use the frozen ocean queue so the landward band never propagates further.
  for (let n = 0; n < tail; n++) {
    const k = queue[n], i = k % side, j = Math.floor(k / side);
    if ((i === 0 || reach[k-1] === 255) && (i+1 === side || reach[k+1] === 255) &&
        (j === 0 || reach[k-side] === 255) && (j+1 === side || reach[k+side] === 255)) continue;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (i+dx < 0 || i+dx >= side || j+dz < 0 || j+dz >= side) continue;
      const at = k + dx + dz * side;
      const distance = spacing * Math.hypot(dx,dz);
      const weight = Math.round(254 * (1-smooth((distance-38)/53)));
      reach[at] = Math.max(reach[at],weight);
    }
  }
  surveys.set(t.landscape, { water, reach });
  return reach;
}

/** Maritime sediment coverage. Elevation is absolute; grade is rise / run. */
export function beachSand(t: Terrain, x: number, z: number, elevation: number, grade?: number) {
  const height = elevation - t.settings.water;
  if (height >= beachCeiling || (grade !== undefined && grade >= .56)) return 0;
  const side = MAP_SIZE / spacing + 1, cached = surveys.get(t.landscape);
  const reach = cached?.water === t.settings.water ? cached.reach : survey(t,side);
  const u = clamp((x-WEST)/spacing,0,side-1), v = clamp((z-NORTH)/spacing,0,side-1);
  const i = Math.min(Math.floor(u),side-2), j = Math.min(Math.floor(v),side-2), k = i+j*side;
  const marine = mix(mix(reach[k],reach[k+1],u-i),mix(reach[k+side],reach[k+side+1],u-i),v-j) / 255;
  if (marine === 0) return 0;
  const upperBeach = height <= 2.9 ? 1 : 1-smooth((height-3.45-.55*fieldNoise(x/57,z/57,t.seed))/2);
  if (grade === undefined) {
    const [nx,ny,nz] = t.surfaceNormal(x,z);
    grade = Math.hypot(nx,nz) / ny;
  }
  return marine * upperBeach * (1-smooth((grade-.32)/.24));
}
