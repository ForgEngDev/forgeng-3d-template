import type {Region} from "./region.ts";

const BINS = 360;
const RAD_TO_BIN = BINS / (Math.PI * 2);
const CELL_SIZE = 64;
const MAX_OCCLUDER_DIST = 240;

interface Occluder {
  index: number;
  x: number;
  baseY: number;
  topY: number;
  z: number;
  radius: number;
  // Precomputed 4 conservatively inset world-space footprint corners (x0,z0 ... x3,z3)
  cx0: number; cz0: number;
  cx1: number; cz1: number;
  cx2: number; cz2: number;
  cx3: number; cz3: number;
}

/**
 * Conservative 3-band 360-degree angular horizon occluder for dense urban canyons.
 *
 * Uses three strict depth bands (<= 65 m, <= 130 m, <= 240 m) so an occluder
 * can ONLY cull targets mathematically guaranteed to lie strictly behind it
 * (target dMin > bandMaxDist). All occluders are conservatively inset by 1.6 m
 * horizontally, 1.8 m vertically, and 1 degree at left/right silhouette edges,
 * and targets are conservatively expanded by 2.0 m so false-positive popping is
 * impossible. Zero heap allocations per frame.
 */
export class UrbanOccluder {
  private readonly cells = new Map<number, Occluder[]>();
  private readonly band0 = new Float32Array(BINS);
  private readonly band1 = new Float32Array(BINS);
  private readonly band2 = new Float32Array(BINS);
  private readonly cornerScratch = new Float64Array(8);
  private readonly seen: Uint32Array;
  private stamp = 0;
  private eyeX = 0;
  private eyeY = 0;
  private eyeZ = 0;
  active = false;

  constructor(region: Region) {
    const occluders: Occluder[] = [];
    for (const site of region.sites) {
      const m = region.models[site.model];
      if (!m || m.floors < 3) continue;
      // Skip multi-wing / open-courtyard landmarks so gaps never act as false walls.
      if (m.envelope?.plates && m.envelope.plates.length > 1) continue;
      const ihw = m.width * 0.5 - 1.6;
      const ihd = m.depth * 0.5 - 1.6;
      if (ihw < 2.8 || ihd < 2.8) continue;
      let roofTop = 0;
      for (const p of m.skyline) {
        const top = p.center[1] + p.size[1] * 0.5;
        if (top > roofTop) roofTop = top;
      }
      if (roofTop < 9.5) continue;
      const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
      const ox = site.origin[0], oy = site.origin[1], oz = site.origin[2];
      // Same rotation convention as townRenderer: x' = c*u - s*v, z' = s*u + c*v
      const cx0 = ox + c * -ihw - s * -ihd, cz0 = oz + s * -ihw + c * -ihd;
      const cx1 = ox + c *  ihw - s * -ihd, cz1 = oz + s *  ihw + c * -ihd;
      const cx2 = ox + c *  ihw - s *  ihd, cz2 = oz + s *  ihw + c *  ihd;
      const cx3 = ox + c * -ihw - s *  ihd, cz3 = oz + s * -ihw + c *  ihd;
      occluders.push({
        index: occluders.length,
        x: ox,
        baseY: oy,
        topY: oy + roofTop - 1.8,
        z: oz,
        radius: Math.hypot(ihw, ihd),
        cx0, cz0, cx1, cz1, cx2, cz2, cx3, cz3,
      });
    }
    this.seen = new Uint32Array(occluders.length);
    for (let i = 0; i < occluders.length; i++) {
      const o = occluders[i];
      const x0 = Math.floor((o.x - o.radius) / CELL_SIZE);
      const x1 = Math.floor((o.x + o.radius) / CELL_SIZE);
      const z0 = Math.floor((o.z - o.radius) / CELL_SIZE);
      const z1 = Math.floor((o.z + o.radius) / CELL_SIZE);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = (gx + 32768) * 65536 + (gz + 32768);
          let list = this.cells.get(key);
          if (!list) { list = []; this.cells.set(key, list); }
          list.push(o);
        }
      }
    }
  }

  update(eye: ArrayLike<number>): void {
    const ex = eye[0], ey = eye[1], ez = eye[2];
    this.eyeX = ex; this.eyeY = ey; this.eyeZ = ez;
    this.band0.fill(-Infinity);
    this.band1.fill(-Infinity);
    this.band2.fill(-Infinity);
    this.active = false;

    const stamp = ++this.stamp;
    if (stamp === 0xffffffff) { this.seen.fill(0); this.stamp = 1; }
    const s = this.stamp;

    const gx0 = Math.floor((ex - MAX_OCCLUDER_DIST) / CELL_SIZE);
    const gx1 = Math.floor((ex + MAX_OCCLUDER_DIST) / CELL_SIZE);
    const gz0 = Math.floor((ez - MAX_OCCLUDER_DIST) / CELL_SIZE);
    const gz1 = Math.floor((ez + MAX_OCCLUDER_DIST) / CELL_SIZE);

    let count = 0;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = this.cells.get((gx + 32768) * 65536 + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const o = list[k];
          if (this.seen[o.index] === s) continue;
          this.seen[o.index] = s;
          // Only buildings grounded near/below eye level and towering above eye can safely occlude.
          if (o.baseY > ey + 1.2 || o.topY <= ey + 2.2) continue;
          const dx = o.x - ex, dz = o.z - ez;
          const centerDist = Math.hypot(dx, dz);
          if (centerDist < o.radius + 5.0 || centerDist - o.radius > MAX_OCCLUDER_DIST) continue;

          // Project the 4 inset corners to azimuth angles relative to center azimuth (avoids wrap bugs).
          const baseAng = Math.atan2(dz, dx);
          let minRel = Infinity, maxRel = -Infinity, maxCornerDist = 0;
          const corners = this.cornerScratch;
          corners[0] = o.cx0 - ex; corners[1] = o.cz0 - ez;
          corners[2] = o.cx1 - ex; corners[3] = o.cz1 - ez;
          corners[4] = o.cx2 - ex; corners[5] = o.cz2 - ez;
          corners[6] = o.cx3 - ex; corners[7] = o.cz3 - ez;
          for (let c = 0; c < 8; c += 2) {
            const rx = corners[c], rz = corners[c + 1];
            const dist = Math.hypot(rx, rz);
            if (dist > maxCornerDist) maxCornerDist = dist;
            let rel = Math.atan2(rz, rx) - baseAng;
            if (rel > Math.PI) rel -= Math.PI * 2;
            else if (rel < -Math.PI) rel += Math.PI * 2;
            if (rel < minRel) minRel = rel;
            if (rel > maxRel) maxRel = rel;
          }
          if (maxCornerDist > MAX_OCCLUDER_DIST || maxRel - minRel >= Math.PI * 0.9) continue;

          let a0 = baseAng + minRel;
          let a1 = baseAng + maxRel;
          if (a0 < 0) { a0 += Math.PI * 2; a1 += Math.PI * 2; }
          // Conservative 1-bin inset on both silhouette edges.
          const b0 = Math.ceil(a0 * RAD_TO_BIN) + 1;
          const b1 = Math.floor(a1 * RAD_TO_BIN) - 1;
          if (b1 < b0) continue;

          const slope = (o.topY - ey) / maxCornerDist;
          const targetBand = maxCornerDist <= 65 ? this.band0 : maxCornerDist <= 130 ? this.band1 : this.band2;
          for (let b = b0; b <= b1; b++) {
            const bin = b >= BINS ? b - BINS : b;
            if (slope > targetBand[bin]) targetBand[bin] = slope;
          }
          count++;
        }
      }
    }

    if (count < 2) return;
    // Propagate closer bands into further bands: band1 = max(band1, band0), band2 = max(band2, band1).
    for (let i = 0; i < BINS; i++) {
      if (this.band0[i] > this.band1[i]) this.band1[i] = this.band0[i];
      if (this.band1[i] > this.band2[i]) this.band2[i] = this.band1[i];
    }
    this.active = true;
  }

  /** Returns true ONLY when the entire expanded target sphere/column is strictly behind closer buildings. */
  isOccluded = (x: number, topY: number, z: number, radius: number): boolean => {
    if (!this.active) return false;
    const dx = x - this.eyeX, dz = z - this.eyeZ;
    const dist = Math.hypot(dx, dz);
    const dMin = dist - radius;
    if (dMin <= 65) return false;

    const band = dMin > 240 ? this.band2 : dMin > 130 ? this.band1 : this.band0;
    const targetSlope = (topY + 2.0 - this.eyeY) / dMin;
    const ang = Math.atan2(dz, dx);
    const half = Math.asin(Math.min(0.99, (radius + 2.0) / dist)) + 0.02;
    let a0 = ang - half;
    let a1 = ang + half;
    if (a0 < 0) { a0 += Math.PI * 2; a1 += Math.PI * 2; }
    const b0 = Math.floor(a0 * RAD_TO_BIN);
    const b1 = Math.ceil(a1 * RAD_TO_BIN);
    if (b1 - b0 >= BINS) return false;
    for (let b = b0; b <= b1; b++) {
      const bin = b >= BINS ? b - BINS : b < 0 ? b + BINS : b;
      if (band[bin] <= targetSlope) return false;
    }
    return true;
  };
}
