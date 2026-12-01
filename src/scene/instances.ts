import type { InstancedMesh } from "forgeng";

/**
 * Compatibility with the template's pinned 3.4.2 runtime.
 * Its bundled declaration calls the matrix setter `setInstanceTransform`, but
 * the runtime's matrix setter is `setInstanceMatrix`; setInstanceTransform
 * accepts x/y/z instead. Colors also take scalar channels rather than a tuple.
 * Keep the correction local: no vendor edits or private module imports.
 */
interface RuntimeInstances {
  setInstanceMatrix(index: number, matrix: Float32Array): void;
  setInstanceColor(
    index: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): void;
}
export function setInstance(
  mesh: InstancedMesh,
  index: number,
  matrix: Float32Array,
  color: readonly number[],
): void {
  const runtime = mesh as unknown as RuntimeInstances;
  if (typeof runtime.setInstanceMatrix !== "function") {
    throw new Error(
      "ForgeNG runtime nema očekivani 3.4.2 setter matrice instance.",
    );
  }
  runtime.setInstanceMatrix(index, matrix);
  runtime.setInstanceColor(index, color[0], color[1], color[2], color[3] ?? 1);
}

export function setInstanceMatrix(mesh:InstancedMesh,index:number,matrix:Float32Array):void {
  (mesh as unknown as RuntimeInstances).setInstanceMatrix(index,matrix);
}
