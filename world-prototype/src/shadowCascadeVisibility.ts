import {createCameraFrustum} from "./cameraFrustum.ts";

interface ShadowMesh {
  frustumCulled?: boolean;
  getWorldBounds?(): ArrayLike<number>;
  getAlphaCutoff?(): number;
  getAuthoritativeAlphaCutoff?(): number;
  getShadowCastingCapability?(): {mode?: string; castsShadow: boolean};
}

interface ShadowBatch {mesh: ShadowMesh}
interface ShadowPass {layerIndex: number; matrixIndex: number; shadowKind: number}

export type CascadeBatches<T> = T[] & {unclipped?: T[]};

/** Skip only complete batches lying outside the actual directional depth
 * pass. Keep masked casters, whose vertices can move in the wind shader. */
export function clipCascadeCasters<T extends ShadowBatch>(
  full: T[], layer: number, passes?: ShadowPass[], matrices?: Float32Array,
): CascadeBatches<T> {
  const pass = passes?.find(pass => pass.layerIndex === layer);
  if (!pass || pass.shadowKind !== 0 || !matrices) return full;
  const matrix = matrices.subarray(pass.matrixIndex * 16, pass.matrixIndex * 16 + 16);
  if (matrix.length !== 16 || matrix.some(value => !Number.isFinite(value)) ||
      matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) return full;
  const {outsideSphere} = createCameraFrustum(matrix);
  const visible = full.filter(({mesh}) => {
    if (mesh.frustumCulled === false || !mesh.getWorldBounds ||
      (mesh.getAuthoritativeAlphaCutoff?.() ?? mesh.getAlphaCutoff?.() ?? 0) > 0) return true;
    const bounds = mesh.getWorldBounds();
    const x = bounds[0], y = bounds[1], z = bounds[2], radius = bounds[3];
    if (!(radius > 0) || ![x, y, z, radius].every(Number.isFinite)) return true;
    // Cover the directional shader's caster-normal offset and floating-point
    // error at the far end of the island.
    return !outsideSphere(x, y, z, radius + .5);
  }) as CascadeBatches<T>;
  if (visible.length === full.length) return full;
  visible.unclipped = full;
  return visible;
}
