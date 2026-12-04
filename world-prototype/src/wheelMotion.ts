import type { V3 } from "./contracts.ts";
import { clamp } from "./math.ts";

export interface WheelMotion {
  readonly distance: number;
  /** Signed horizontal curvature in inverse metres, positive toward local +Z. */
  readonly curvature: number;
}

/** Signed curvature of the circle through three samples along a path. */
export function roadCurvature(a: V3, b: V3, c: V3): number {
  const bx = b[0] - a[0], bz = b[2] - a[2];
  const cx = c[0] - b[0], cz = c[2] - b[2];
  const span = Math.hypot(bx, bz) * Math.hypot(cx, cz) * Math.hypot(bx + cx, bz + cz);
  return span > 1e-5 ? 2 * (bx * cz - bz * cx) / span : 0;
}

export function steerAngle(curvature: number, wheelbase: number, lateral: number): number {
  return clamp(Math.atan2(curvature * wheelbase, Math.max(0.35, 1 - curvature * lateral)), -0.5, 0.5);
}

/** Body × translation to the axle × steering about Y × tyre roll about Z. */
export function wheelMatrix(out: Float32Array, body: Float32Array, [x, y, z]: V3, steer: number, roll: number) {
  const c = Math.cos(steer), s = Math.sin(steer);
  const a = Math.cos(roll), b = Math.sin(roll);
  for (let row = 0; row < 3; row++) {
    const forward = body[row] * c + body[row + 8] * s;
    const up = body[row + 4];
    out[row] = forward * a + up * b;
    out[row + 4] = -forward * b + up * a;
    out[row + 8] = -body[row] * s + body[row + 8] * c;
    out[row + 12] = body[row + 12] + body[row] * x + up * y + body[row + 8] * z;
  }
  out[3] = out[7] = out[11] = 0;
  out[15] = 1;
  return out;
}