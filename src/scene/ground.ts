import type { Scene, StandardMesh } from "forgeng";
import { setInstance } from "./instances";
export class Ground {
  private meshes: StandardMesh[] = [];
  async build(scene: Scene): Promise<void> {
    this.meshes.push(
      await scene.add
        .cube(1)
        .setScale(20, 0.12, 20)
        .at(0, -0.08, 0)
        .setColor(0.1, 0.15, 0.18, 1)
        .castShadows(false)
        .build(),
    );
    const grid = await scene.add
      .instancedMesh("cube", 42, 1)
      .castShadows(false)
      .build();
    this.meshes.push(grid);
    let i = 0;
    for (let n = -10; n <= 10; n++) {
      for (const axis of [0, 1]) {
        const major = n % 3 === 0;
        const width = major ? 0.018 : 0.008;
        setInstance(
          grid,
          i++,
          new Float32Array([
            axis ? 20 : width,
            0,
            0,
            0,
            0,
            0.005,
            0,
            0,
            0,
            0,
            axis ? width : 20,
            0,
            axis ? 0 : n,
            -0.016,
            axis ? n : 0,
            1,
          ]),
          major ? [0.22, 0.31, 0.34, 1] : [0.16, 0.23, 0.27, 1],
        );
      }
    }
    grid.setInstanceCount(i);
  }
  destroy(): void {
    this.meshes.forEach((mesh) => mesh.destroy());
    this.meshes = [];
  }
}
