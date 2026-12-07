import type {V3, XZ} from "./contracts.ts";
import type { StandardMesh } from "forgeng";
import type { bakeGround } from "./groundBake.ts";
import type { neighborhoodMaterials } from "./neighborhoodMaterials.ts";
import { CHUNK_SIZE } from "./terrain.ts";

type Materials = Awaited<ReturnType<typeof neighborhoodMaterials>>;
type Ground = ReturnType<typeof bakeGround>;
type Tile = {mesh:StandardMesh;proxy?:StandardMesh;origin:[number,number,number];urban:boolean;detail?:Ground;tier?: "walk"|"orbit"};

function contains(tile: Tile, x: number, z: number) {
  const [left, top, size] = tile.origin;
  return x >= left && z >= top && x < left + size && z < top + size;
}

/** Stream detail around the walker or along the driven road. The overview stays bound
 * until the replacement and its complete mip chain are ready on the GPU. */
export class GroundDetail {
  private tiles: Tile[] = [];
  private forest?: Awaited<ReturnType<Materials["loadForestDetail"]>>;
  private started = false;
  private busy = false;
  private disposed = false;
  private failed = false;
  private lastDrive?: {x:number; z:number; time:number};
  private currentDriveTile?: Tile;
  private nextDriveTile?: Tile;
  private readonly materials: Materials;
  private readonly cover: Uint8Array<ArrayBuffer>;
  private readonly geology: Uint8Array<ArrayBuffer>;
  private readonly paths: V3[][];
  private readonly overview: Ground;
  private readonly device: GPUDevice;
  private readonly changed?: () => void;

  constructor(materials: Materials, cover: Uint8Array<ArrayBuffer>, geology: Uint8Array<ArrayBuffer>,
    paths: V3[][], overview: Ground, device: GPUDevice, changed?: () => void) {
    this.materials = materials;
    this.cover = cover;
    this.geology = geology;
    this.paths = paths;
    this.overview = overview;
    this.device = device;
    this.changed = changed;
  }

  add(mesh: StandardMesh, x:number, z:number,span=CHUNK_SIZE,proxy?:StandardMesh) {
    const urban=this.overview.fields.blocks?.surfaces.some(s=>s.east>x&&s.west<x+span&&s.south>z&&s.north<z+span)??false;
    this.tiles.push({mesh,proxy,origin:[x,z,span],urban});
  }
  setProxy(mesh: StandardMesh, proxy: StandardMesh) {
    const tile = this.tiles.find(t => t.mesh === mesh);
    if (!tile) return;
    tile.proxy = proxy;
    if (tile.detail) this.materials.applyLandscape(proxy, tile.detail);
  }
  remove(mesh:StandardMesh){
    const i=this.tiles.findIndex(tile=>tile.mesh===mesh);
    if(i<0)return;
    const [tile]=this.tiles.splice(i,1);
    if(tile===this.currentDriveTile)this.currentDriveTile=undefined;
    if(tile===this.nextDriveTile)this.nextDriveTile=undefined;
    tile.detail?.destroy();
  }
  private bind(tile:Tile,ground:Ground){
    this.materials.applyLandscape(tile.mesh,ground);
    if(tile.proxy)this.materials.applyLandscape(tile.proxy,ground);
  }
  private updateDrivingTiles(position?: XZ) {
    const previous = this.lastDrive;
    if (!position) {
      this.lastDrive = undefined;
      this.currentDriveTile = undefined;
      this.nextDriveTile = undefined;
      return;
    }
    const [x,z] = position, time = performance.now();
    // The renderer can present the same simulation tick twice.
    if (previous && x === previous.x && z === previous.z && time-previous.time < 200) return;
    this.nextDriveTile = undefined;
    this.lastDrive = {x,z,time};
    if (!this.currentDriveTile || !contains(this.currentDriveTile,x,z)) {
      this.currentDriveTile = this.tiles.find(tile => contains(tile,x,z));
    }
    if (!previous || !this.currentDriveTile) return;
    const dt = (time-previous.time)/1000;
    if (dt <= 0 || dt > 1) return;
    const vx = (x-previous.x)/dt, vz = (z-previous.z)/dt, speed = Math.hypot(vx,vz);
    // Pausing, teleporting, and selecting a new route start a fresh movement sample.
    if (speed < 1 || speed > 80) return;
    const [left,top,size] = this.currentDriveTile.origin;
    const tx = vx === 0 ? Infinity : ((vx > 0 ? left+size : left)-x)/vx;
    const tz = vz === 0 ? Infinity : ((vz > 0 ? top+size : top)-z)/vz;
    const crossing = Math.min(tx,tz);
    if (crossing > 3) return;
    // Sample just across the first boundary, even when the path then crosses a second one.
    const nextX = x+vx*(crossing+.001), nextZ = z+vz*(crossing+.001);
    this.nextDriveTile = this.tiles.find(tile => contains(tile,nextX,nextZ));
  }
  update(eye: ArrayLike<number>, close: boolean,urbanRadius=0,drivingPosition?:XZ) {
    this.updateDrivingTiles(close ? drivingPosition : undefined);
    if (close && !this.started) {
      this.started = true;
      void this.materials.loadForestDetail().then(maps => {
        if (!this.disposed) {this.forest = maps;this.changed?.();}
      }).catch(error => console.warn("Forest detail unavailable",error));
    }
    if (this.failed || this.busy) return;
    let nearest: Tile | undefined, best=Infinity,tier:"walk"|"orbit"="orbit";
    const walkDetail=close&&this.forest;
    for (const tile of this.tiles) {
      const orbitDetail=tile.urban&&urbanRadius>0;
      if(!tile.detail&&!walkDetail&&!orbitDetail)continue;
      const [x,z,span] = tile.origin;
      const dx=Math.max(x-eye[0],0,eye[0]-x-span),dz=Math.max(z-eye[2],0,eye[2]-z-span);
      const distanceSquared=dx*dx+dz*dz;
      const current=tile===this.currentDriveTile, upcoming=tile===this.nextDriveTile;
      const target=walkDetail&&(current||upcoming||distanceSquared<(tile.tier==="walk"?29:20)**2)?"walk":
        orbitDetail&&distanceSquared<(urbanRadius+(tile.tier==="orbit"?12:0))**2?"orbit":undefined;
      if (tile.detail && !target) {
        this.bind(tile,this.overview);
        tile.detail.destroy();
        tile.detail=undefined;tile.tier=undefined;
      }
      if(target&&target!==tile.tier){
        const score=current?-2:upcoming?-1:Math.sqrt(distanceSquared)+(target==="orbit"?1000:0);
        if(score<best){nearest=tile;best=score;tier=target;}
      }
    }
    if (!nearest) return;
    this.busy = true;
    const tile = nearest;
    const predictive = tile === this.nextDriveTile;
    const ground=this.materials.bakeLandscape(this.cover,this.geology,this.paths,tier==="walk"?this.forest:undefined,
      tile.origin,this.overview.fields,undefined,tier==="orbit");
    void this.device.queue.onSubmittedWorkDone().then(() => {
      if (this.disposed || !this.tiles.includes(tile) ||
        (predictive && tile!==this.nextDriveTile && tile!==this.currentDriveTile)) { ground.destroy(); return; }
      this.bind(tile,ground);
      tile.detail?.destroy();
      tile.detail=ground;tile.tier=tier;
    }).catch(error => {
      ground.destroy();
      console.warn("Terrain tile detail unavailable",error);
      this.failed = true;
    }).finally(() => { this.busy = false; if(!this.disposed)this.changed?.(); });
  }
  destroy() {
    this.disposed = true;
    this.updateDrivingTiles();
    for (const tile of this.tiles) tile.detail?.destroy();
    this.tiles = [];
  }
}
