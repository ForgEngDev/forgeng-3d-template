import type {V3} from "./contracts.ts";
import type { StandardMesh } from "forgeng";
import type { bakeGround } from "./groundBake.ts";
import type { neighborhoodMaterials } from "./neighborhoodMaterials.ts";
import { CHUNK_SIZE } from "./terrain.ts";

type Materials = Awaited<ReturnType<typeof neighborhoodMaterials>>;
type Ground = ReturnType<typeof bakeGround>;
type Tile = {mesh:StandardMesh;proxy?:StandardMesh;origin:[number,number,number];urban:boolean;detail?:Ground;tier?: "walk"|"orbit"};

/** Stream a small neighbourhood around the walker. The overview stays bound
 * until the replacement and its complete mip chain are ready on the GPU. */
export class GroundDetail {
  private tiles: Tile[] = [];
  private forest?: Awaited<ReturnType<Materials["loadForestDetail"]>>;
  private started = false;
  private busy = false;
  private disposed = false;
  private failed = false;
  constructor(private materials: Materials, private cover: Uint8Array<ArrayBuffer>,
    private geology:Uint8Array<ArrayBuffer>, private paths: V3[][], private overview: Ground, private device: GPUDevice) {}

  add(mesh: StandardMesh, x:number, z:number,span=CHUNK_SIZE,proxy?:StandardMesh) {
    const urban=this.overview.fields.blocks?.surfaces.some(s=>s.east>x&&s.west<x+span&&s.south>z&&s.north<z+span)??false;
    this.tiles.push({mesh,proxy,origin:[x,z,span],urban});
  }
  private bind(tile:Tile,ground:Ground){
    this.materials.applyLandscape(tile.mesh,ground);
    if(tile.proxy)this.materials.applyLandscape(tile.proxy,ground);
  }
  update(eye: ArrayLike<number>, close: boolean,urbanRadius=0) {
    if (close && !this.started) {
      this.started = true;
      void this.materials.loadForestDetail().then(maps => {
        if (!this.disposed) this.forest = maps;
      }).catch(error => console.warn("Forest detail unavailable",error));
    }
    if (this.failed || this.busy) return;
    let nearest: Tile | undefined, best=Infinity,tier:"walk"|"orbit"="orbit";
    for (const tile of this.tiles) {
      const [x,z,span] = tile.origin;
      const distance=Math.hypot(Math.max(x-eye[0],0,eye[0]-x-span),Math.max(z-eye[2],0,eye[2]-z-span));
      const target=close&&this.forest&&distance<(tile.tier==="walk"?29:20)?"walk":
        tile.urban&&urbanRadius>0&&distance<urbanRadius+(tile.tier==="orbit"?12:0)?"orbit":undefined;
      if (tile.detail && !target) {
        this.bind(tile,this.overview);
        tile.detail.destroy();
        tile.detail=undefined;tile.tier=undefined;
      }
      const score=distance+(target==="orbit"?1000:0);
      if (target && target!==tile.tier && score<best) { nearest=tile;best=score;tier=target; }
    }
    if (!nearest) return;
    this.busy = true;
    const tile = nearest;
    const ground=this.materials.bakeLandscape(this.cover,this.geology,this.paths,tier==="walk"?this.forest:undefined,
      tile.origin,this.overview.fields,undefined,tier==="orbit");
    void this.device.queue.onSubmittedWorkDone().then(() => {
      if (this.disposed) { ground.destroy(); return; }
      this.bind(tile,ground);
      tile.detail?.destroy();
      tile.detail=ground;tile.tier=tier;
    }).catch(error => {
      ground.destroy();
      console.warn("Terrain tile detail unavailable",error);
      this.failed = true;
    }).finally(() => { this.busy = false; });
  }
  destroy() {
    this.disposed = true;
    for (const tile of this.tiles) tile.detail?.destroy();
    this.tiles = [];
  }
}
