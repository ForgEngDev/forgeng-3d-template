// Compatibility fix for the pinned 3.4.2 InstancedMesh, whose original bounds
// were always [0, 0, 0, 150]. Instance matrices are already world matrices.
// Keep culling enabled, but bound every active instance, not the scene origin.
const cache = new WeakMap();
export function getInstancedWorldBounds(mesh) {
  const geometry = mesh.geometry;
  const count = mesh.getInstanceCount();
  const matrices = mesh.getInstanceMatrices();
  const version = mesh.getInstanceDataVersion();
  const previous = cache.get(mesh);
  if (previous && previous.geometry === geometry && previous.count === count &&
      previous.matrices === matrices && previous.version === version) return previous.sphere;
  const sphere = new Float32Array(4);
  if (geometry && count > 0) {
    const center = geometry.localBoundsCenter ?? [0, 0, 0];
    const radius = geometry.localBoundsRadius ?? 0;
    const min = geometry.localBoundsMin ?? center.map(v => v - radius);
    const max = geometry.localBoundsMax ?? center.map(v => v + radius);
    const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2, cz = (min[2] + max[2]) / 2;
    const hx = (max[0] - min[0]) / 2, hy = (max[1] - min[1]) / 2, hz = (max[2] - min[2]) / 2;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < count; i++) {
      const o = i * 16;
      const x = matrices[o] * cx + matrices[o + 4] * cy + matrices[o + 8] * cz + matrices[o + 12];
      const y = matrices[o + 1] * cx + matrices[o + 5] * cy + matrices[o + 9] * cz + matrices[o + 13];
      const z = matrices[o + 2] * cx + matrices[o + 6] * cy + matrices[o + 10] * cz + matrices[o + 14];
      const dx = Math.abs(matrices[o]) * hx + Math.abs(matrices[o + 4]) * hy + Math.abs(matrices[o + 8]) * hz;
      const dy = Math.abs(matrices[o + 1]) * hx + Math.abs(matrices[o + 5]) * hy + Math.abs(matrices[o + 9]) * hz;
      const dz = Math.abs(matrices[o + 2]) * hx + Math.abs(matrices[o + 6]) * hy + Math.abs(matrices[o + 10]) * hz;
      x0 = Math.min(x0, x - dx); x1 = Math.max(x1, x + dx);
      y0 = Math.min(y0, y - dy); y1 = Math.max(y1, y + dy);
      z0 = Math.min(z0, z - dz); z1 = Math.max(z1, z + dz);
    }
    sphere[0] = (x0 + x1) / 2; sphere[1] = (y0 + y1) / 2; sphere[2] = (z0 + z1) / 2;
    const r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
    // Cover Float32 center/radius rounding at large world coordinates too.
    sphere[3] = r + 2e-6 * (1 + r + Math.max(Math.abs(sphere[0]), Math.abs(sphere[1]), Math.abs(sphere[2])));
  }
  cache.set(mesh, {geometry, count, matrices, version, sphere});
  return sphere;
}
