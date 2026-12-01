import type { XZ, V3 } from "./contracts.ts";
export const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(b, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
export function seedOf(seed: string | number, key: string): number {
  let h = 2166136261;
  for (const c of `${seed}/${key}`) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}
export const random = (seed: number) => {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export function noise(x: number, z: number, seed: number): number {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = smooth(x - i),
    v = smooth(z - j);
  const n = (a: number, b: number) =>
    (seedOf(seed, `${a},${b}`) / 4294967295) * 2 - 1;
  return mix(
    mix(n(i, j), n(i + 1, j), u),
    mix(n(i, j + 1), n(i + 1, j + 1), u),
    v,
  );
}
export const distance = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Independent lattice values on both axes for continuous landscape fields. */
export function fieldNoise(x:number,z:number,seed:number) {
  const hash = (i:number,j:number) => {
    let h = Math.imul(i,0x9e3779b1) ^ Math.imul(j,0x85ebca77) ^ seed;
    h = Math.imul(h ^ (h >>> 16),0x7feb352d);
    h = Math.imul(h ^ (h >>> 15),0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const i=Math.floor(x), j=Math.floor(z), u=smooth(x-i), v=smooth(z-j);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
export function transform(p: V3, origin: V3, yaw: number): V3 {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [
    origin[0] + p[0] * c + p[2] * s,
    origin[1] + p[1],
    origin[2] - p[0] * s + p[2] * c,
  ];
}
export function rect(origin: XZ, yaw: number, hx: number, hz: number): XZ[] {
  return [
    [-hx, -hz],
    [-hx, hz],
    [hx, hz],
    [hx, -hz],
  ].map((p) => {
    const v = transform([p[0], 0, p[1]], [origin[0], 0, origin[1]], yaw);
    return [v[0], v[2]];
  });
}
export function polygonsOverlap(a: XZ[], b: XZ[], gap = 0): boolean {
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length],
        r = p[i],
        axis = [q[1] - r[1], r[0] - q[0]],
        len = Math.hypot(...axis);
      const project = (v: XZ) => (v[0] * axis[0] + v[1] * axis[1]) / len;
      const aa = a.map(project),
        bb = b.map(project);
      if (
        Math.max(...aa) + gap <= Math.min(...bb) + 1e-5 ||
        Math.max(...bb) + gap <= Math.min(...aa) + 1e-5
      )
        return false;
    }
  return true;
}
export function segment(x: number, z: number, a: V3, b: V3) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    t = clamp(
      ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1),
      0,
      1,
    );
  return {
    distance: Math.hypot(x - mix(a[0], b[0], t), z - mix(a[2], b[2], t)),
    height: mix(a[1], b[1], t),
    t,
  };
}
export const grade = (a: V3, b: V3) =>
  Math.abs(a[1] - b[1]) / Math.max(0.001, Math.hypot(a[0] - b[0], a[2] - b[2]));
export function inside(point: XZ, polygon: XZ[]): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      result = !result;
  }
  return result;
}
