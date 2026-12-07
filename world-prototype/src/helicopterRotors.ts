import type { GeometryData } from "forgeng";
import type { PackedVehicleMesh, VehicleAsset } from "./vehicleAdapter.ts";

function buildSubset(
  src: PackedVehicleMesh,
  triIndices: number[],
  pivot?: readonly [number, number, number],
): PackedVehicleMesh {
  const remap = new Int32Array(src.vertexCount).fill(-1);
  const verts: number[] = [];
  const indices = new Uint32Array(triIndices.length);
  for (let i = 0; i < triIndices.length; i++) {
    const oldV = triIndices[i];
    let nextV = remap[oldV];
    if (nextV < 0) {
      nextV = verts.length;
      remap[oldV] = nextV;
      verts.push(oldV);
    }
    indices[i] = nextV;
  }
  const n = verts.length;
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const uvs = new Float32Array(n * 2);
  const colors = new Float32Array(n * 4);
  const px = pivot?.[0] ?? 0, py = pivot?.[1] ?? 0, pz = pivot?.[2] ?? 0;
  for (let i = 0; i < n; i++) {
    const v = verts[i];
    positions[i * 3] = src.positions[v * 3] - px;
    positions[i * 3 + 1] = src.positions[v * 3 + 1] - py;
    positions[i * 3 + 2] = src.positions[v * 3 + 2] - pz;
    normals[i * 3] = src.normals[v * 3];
    normals[i * 3 + 1] = src.normals[v * 3 + 1];
    normals[i * 3 + 2] = src.normals[v * 3 + 2];
    uvs[i * 2] = src.uvs[v * 2];
    uvs[i * 2 + 1] = src.uvs[v * 2 + 1];
    colors[i * 4] = src.colors[v * 4];
    colors[i * 4 + 1] = src.colors[v * 4 + 1];
    colors[i * 4 + 2] = src.colors[v * 4 + 2];
    colors[i * 4 + 3] = src.colors[v * 4 + 3];
  }
  return {
    positions,
    normals,
    uvs,
    colors,
    indices,
    vertexCount: n,
    triangleCount: triIndices.length / 3,
    skipTangentGeneration: true,
  };
}

export interface SplitHelicopter {
  bodyAsset: VehicleAsset;
  mainRotor?: { geometry: GeometryData; pivot: readonly [number, number, number] };
  tailRotor?: { geometry: GeometryData; pivot: readonly [number, number, number] };
}

/**
 * Separate the helicopter's main rotor (Y-axis) and tail rotor (Z-axis) from the static
 * `body.details` mesh so flying helicopters spin both rotors smoothly every frame.
 */
export function splitHelicopterRotors(asset: VehicleAsset): SplitHelicopter {
  const src = asset.body.details;
  const p = src.positions, idx = src.indices;
  const bodyIdx: number[] = [];
  const mainIdx: number[] = [];
  const tailIdx: number[] = [];
  let mrMinX = Infinity, mrMaxX = -Infinity, mrMinY = Infinity, mrMaxY = -Infinity;
  let trMinX = Infinity, trMaxX = -Infinity, trMinY = Infinity, trMaxY = -Infinity, trMinZ = Infinity, trMaxZ = -Infinity;

  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3;
    const cy = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3;
    const cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
    if (cy > 2.95 && cx > -4.6) {
      mainIdx.push(a, b, c);
      for (const v of [a, b, c]) {
        mrMinX = Math.min(mrMinX, p[v * 3]); mrMaxX = Math.max(mrMaxX, p[v * 3]);
        mrMinY = Math.min(mrMinY, p[v * 3 + 1]); mrMaxY = Math.max(mrMaxY, p[v * 3 + 1]);
      }
    } else if (cx < -4.7 && cz > 0.14) {
      tailIdx.push(a, b, c);
      for (const v of [a, b, c]) {
        trMinX = Math.min(trMinX, p[v * 3]); trMaxX = Math.max(trMaxX, p[v * 3]);
        trMinY = Math.min(trMinY, p[v * 3 + 1]); trMaxY = Math.max(trMaxY, p[v * 3 + 1]);
        trMinZ = Math.min(trMinZ, p[v * 3 + 2]); trMaxZ = Math.max(trMaxZ, p[v * 3 + 2]);
      }
    } else {
      bodyIdx.push(a, b, c);
    }
  }

  if (!mainIdx.length && !tailIdx.length) return { bodyAsset: asset };

  const bodyDetails = buildSubset(src, bodyIdx);
  const bodyAsset: VehicleAsset = {
    ...asset,
    body: { ...asset.body, details: bodyDetails },
  };
  const mainPivot: readonly [number, number, number] | undefined = mainIdx.length
    ? [(mrMinX + mrMaxX) * 0.5, (mrMinY + mrMaxY) * 0.5, 0]
    : undefined;
  const tailPivot: readonly [number, number, number] | undefined = tailIdx.length
    ? [(trMinX + trMaxX) * 0.5, (trMinY + trMaxY) * 0.5, (trMinZ + trMaxZ) * 0.5]
    : undefined;

  return {
    bodyAsset,
    mainRotor: mainPivot ? { geometry: buildSubset(src, mainIdx, mainPivot) as unknown as GeometryData, pivot: mainPivot } : undefined,
    tailRotor: tailPivot ? { geometry: buildSubset(src, tailIdx, tailPivot) as unknown as GeometryData, pivot: tailPivot } : undefined,
  };
}

/** Compute world matrix `body * translate(pivot) * rotate(axis, angle)` into `out`. */
export function helicopterRotorMatrix(
  out: Float32Array,
  body: Float32Array,
  pivot: readonly [number, number, number],
  axis: "y" | "z",
  angle: number,
): Float32Array {
  const c = Math.cos(angle), s = Math.sin(angle);
  const b0 = body[0], b1 = body[1], b2 = body[2];
  const b4 = body[4], b5 = body[5], b6 = body[6];
  const b8 = body[8], b9 = body[9], b10 = body[10];
  if (axis === "y") {
    out[0] = b0 * c - b8 * s; out[1] = b1 * c - b9 * s; out[2] = b2 * c - b10 * s; out[3] = 0;
    out[4] = b4;              out[5] = b5;              out[6] = b6;               out[7] = 0;
    out[8] = b0 * s + b8 * c; out[9] = b1 * s + b9 * c; out[10] = b2 * s + b10 * c; out[11] = 0;
  } else {
    out[0] = b0 * c + b4 * s;  out[1] = b1 * c + b5 * s;  out[2] = b2 * c + b6 * s;  out[3] = 0;
    out[4] = -b0 * s + b4 * c; out[5] = -b1 * s + b5 * c; out[6] = -b2 * s + b6 * c; out[7] = 0;
    out[8] = b8;               out[9] = b9;               out[10] = b10;             out[11] = 0;
  }
  const px = pivot[0], py = pivot[1], pz = pivot[2];
  out[12] = b0 * px + b4 * py + b8 * pz + body[12];
  out[13] = b1 * px + b5 * py + b9 * pz + body[13];
  out[14] = b2 * px + b6 * py + b10 * pz + body[14];
  out[15] = 1;
  return out;
}
