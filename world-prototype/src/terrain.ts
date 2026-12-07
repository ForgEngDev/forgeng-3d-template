import {finishWork,streamWork} from "./workSlices.ts";
import type { Settings, Earthwork, V3 } from "./contracts.ts";
import { seedOf, noise, mix, smooth, segment, clamp, inside } from "./math.ts";
import { hinterland,type LandSurvey } from "./hinterland.ts";
import { beachPlantCutoff, beachSand } from "./beachSand.ts";
import {isCityStreet} from "./cityPavement.ts";
import {capeJunctionGrades,capeJunctionHeight} from "./capeJunctionGrade.ts";
import {motorwayGround} from "./motorwayFormation.ts";
import {inIslandLakeSurvey,inLakeBasin,lakeBeach,surveyIslandLakes,type IslandLake} from "./lakeBasin.ts";
export const CORE_SIZE = 8192, CORE_WEST = -896, CORE_NORTH = -3968;
export const MAP_SIZE = 12288,
  CHUNK_SIZE = 256,
  CELL = 1;
export const MAP_HALF = MAP_SIZE / 2;
// Keep the 256 m coastal quarter aligned to a single high-resolution tile.
export const WEST = CORE_WEST, EAST = WEST + MAP_SIZE, NORTH = CORE_NORTH - (MAP_SIZE-CORE_SIZE), SOUTH = NORTH + MAP_SIZE;
export const CHUNKS_PER_SIDE = MAP_SIZE / CHUNK_SIZE;
export function outerSector(x:number,z:number) { return x>=CORE_WEST+CORE_SIZE || z<CORE_NORTH; }
/** Aligned, separable spacing keeps every shared tile edge watertight. */
export function terrainStep(axis: number) { if(axis >= -128 && axis < 128)return 1;
  if(axis < CORE_NORTH || axis >= CORE_WEST+CORE_SIZE)return 64;
  if(axis < -1920 || axis >= 1920)return 32;
  return axis < -1152 || axis >= 1152 ? 16 : 8; }
export function countrysideWeight(x:number,z:number) {
  return smooth((Math.max(Math.abs(x),Math.abs(z))-125)/75);
}
type Landscape=ReturnType<typeof hinterland>["coreHeight"];
let lastLandscape: {seed:number; relief:number; landscape:Landscape; original:Landscape} | undefined;
export function restoreLandSurvey(settings:Settings,survey:LandSurvey){
  const seed=seedOf(settings.seed,"terrain"),relief=settings.relief;
  const landscape=hinterland(seed,relief,CORE_WEST,CORE_NORTH,CORE_SIZE,MAP_SIZE,survey);
  lastLandscape={seed,relief,landscape,original:landscape.coreHeight};
}
/** World-space field + ordered edits. No camera input, chunk-local noise or random state. */
export class Terrain {
  readonly seed: number;
  readonly settings: Settings;
  readonly edits: Earthwork[];
  readonly originalSurvey: boolean;
  private gridCache?: Map<number, number>;
  public clearGridCache(): void { this.gridCache?.clear(); this.detailCache.clear(); }
  private formationCells=new Set<number>();
  private surveyedCells=new Map<number,number>();
  private plinthCells=new Map<number,number>();
  private plinthRegions=new Set<number>();
  private formationRevision=-1;
  private formationStep(x:number,z:number){
    if(this.formationRevision!==this.edits.length){
      this.formationRevision=this.edits.length;this.formationCells.clear();this.surveyedCells.clear();this.plinthCells.clear();this.plinthRegions.clear();
      const mark=(x:number,z:number,r:number)=>{
        for(let j=Math.floor((z-r)/64);j<=Math.floor((z+r)/64);j++)
          for(let i=Math.floor((x-r)/64);i<=Math.floor((x+r)/64);i++)this.formationCells.add(i+j*256);
      };
      const markSurvey=(x:number,z:number,ex:number,ez:number,step:number)=>{
        const cellStart=(v:number)=>Math.floor(v/terrainStep(v))*terrainStep(v);
        for(let j=cellStart(z-ez);j<=z+ez;j+=terrainStep(j))
          for(let i=cellStart(x-ex);i<=x+ex;i+=terrainStep(i)){
            const key=i+j*(MAP_SIZE+256);
            this.surveyedCells.set(key,Math.min(step,this.surveyedCells.get(key)??Infinity));
          }
      };
      for(const edit of this.edits){
        if(edit.kind==="pad"&&(edit.plinthCells||edit.surfaceStep)){
          if(edit.plinthCells){
            for(const [i,j,spacing] of edit.plinthCells){
              const code=i+j*(MAP_SIZE+256);
              this.plinthCells.set(code,Math.min(spacing,this.plinthCells.get(code)??Infinity));
              // Within a surveyed native cell the first level of subdivision
              // is 4 m. Only its measured wall contacts subdivide further.
              const bx=terrainStep(i),bz=terrainStep(j);
              for(let v=Math.floor(j/bz)*bz;v<j+4;v+=bz)for(let u=Math.floor(i/bx)*bx;u<i+4;u+=bx){
                const key=u+v*(MAP_SIZE+256);
                this.plinthRegions.add(key);
                this.surveyedCells.set(key,Math.min(4,this.surveyedCells.get(key)??Infinity));
              }
            }
            continue;
          }
          if(!edit.surfaceStep)continue;
          const [x,,z]=edit.points[0],c=Math.abs(Math.cos(edit.yaw??0)),s=Math.abs(Math.sin(edit.yaw??0));
          const width=edit.halfWidth+edit.blend,depth=(edit.halfDepth??edit.halfWidth)+edit.blend;
          const ex=c*width+s*depth,ez=s*width+c*depth;
          markSurvey(x,z,ex,ez,edit.surfaceStep);
        }
        if(edit.gradient || (edit.kind==="pad" && isCityStreet(edit.id))){
          const [x,,z]=edit.points[0],yaw=edit.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
          const hw=edit.halfWidth+edit.blend+32,hd=(edit.halfDepth??edit.halfWidth)+edit.blend+32;
          const ex=Math.abs(c)*hw+Math.abs(s)*hd,ez=Math.abs(s)*hw+Math.abs(c)*hd;
          const cellMargin=32*(Math.abs(c)+Math.abs(s));
          for(let j=Math.floor((z-ez)/64);j<=Math.floor((z+ez)/64);j++)
            for(let i=Math.floor((x-ex)/64);i<=Math.floor((x+ex)/64);i++){
              const dx=(i+.5)*64-x,dz=(j+.5)*64-z;
              if(Math.abs(dx*c-dz*s)<=hw+cellMargin && Math.abs(dx*s+dz*c)<=hd+cellMargin)this.formationCells.add(i+j*256);
            }
        }
        if(edit.kind==="road" && (edit.surfaceStep||edit.motorway||isCityStreet(edit.id)||edit.id==="vip-bay-road"||edit.id==="airport-access"||edit.id==="airfield-access")){
          // The coarse island grid can completely miss a carriageway. Resolve
          // the roadbed and adjacent banks only in cells traversed by the road.
          for(let k=1;k<edit.points.length;k++){
            const a=edit.points[k-1],b=edit.points[k];
            const samples=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/32));
            for(let i=0;i<=samples;i++){
              const f=i/samples;
              const x=a[0]+(b[0]-a[0])*f,z=a[2]+(b[2]-a[2])*f;
              mark(x,z,edit.halfWidth+(edit.motorway?24:edit.blend+32));
              if(edit.surfaceStep){
                const reach=edit.halfWidth+edit.blend+8;
                markSurvey(x,z,reach,reach,edit.surfaceStep);
              }
            }
          }
        }
        if(!edit.motorway && edit.id.startsWith("ring-") && edit.points.length){
          // The shorter ramp abutments also need close surface contact.
          for(const p of [edit.points[0],edit.points.at(-1)!])mark(p[0],p[2],24);
        }
        if(edit.id.startsWith("island-link-"))for(const p of edit.points)mark(p[0],p[2],48);
      }
    }
    return this.surveyedCells.get(x+z*(MAP_SIZE+256))??
      (this.formationCells.has(Math.floor(x/64)+Math.floor(z/64)*256)?4:Infinity);
  }
  plinthStep(x:number,z:number){
    if(!this.plinthCells.size)return Infinity;
    return this.plinthCells.get(4*Math.floor(x/4)+4*Math.floor(z/4)*(MAP_SIZE+256))??Infinity;
  }
  hasPlinthSurvey(x:number,z:number){
    if(this.formationRevision!==this.edits.length)this.formationStep(x,z);
    const bx=terrainStep(x),bz=terrainStep(z);
    return this.plinthRegions.has(Math.floor(x/bx)*bx+Math.floor(z/bz)*bz*(MAP_SIZE+256));
  }
  private detailCache=new Map<number,number>();
  private cacheRevision = 0;
  private capeJunctions?:ReturnType<typeof capeJunctionGrades>;
  private capeJunctionRevision=-1;
  private countryside?: Landscape;
  private editCells = new Map<number, Earthwork[]>();
  /** Opt in for a committed field. Appending edits invalidates cached grid samples. */
  enableCache(): this {
    finishWork(this.indexEdits());
    return this;
  }
  async prepareCache(pause:()=>Promise<void>){
    await streamWork(this.indexEdits(),pause);
    return this;
  }
  private *indexEdits() {
    this.detailCache.clear();
    this.gridCache = new Map();
    this.cacheRevision = this.edits.length;
    let entries=0;
    this.editCells.clear();
    const roadReach = Math.max(0,...this.edits.filter(e => e.kind === "road"&&!e.motorway).map(e => e.halfWidth + e.blend));
    const index = (e: Earthwork, pad: number, depth=pad) => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      const pts = e.points;
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0], pz = pts[i][2];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const z0 = Math.floor((minZ - depth) / 16), z1 = Math.floor((maxZ + depth) / 16);
      const x0 = Math.floor((minX - pad) / 16), x1 = Math.floor((maxX + pad) / 16);
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const key = (x + 32768) * 65536 + (z + 32768);
          let cell = this.editCells.get(key);
          if (!cell) { cell = []; this.editCells.set(key, cell); }
          cell.push(e);
        }
    };
    for (const e of this.edits) {
      if((++entries & 511)===0)yield;
      if (e.kind === "road") {
        // Use the widest corridor's reach to preserve nearest-road ownership at junctions.
        for (let i=1; i<e.points.length; i++){
          if((++entries & 511)===0)yield;
          index({...e, points:[e.points[i-1],e.points[i]]},e.motorway?e.halfWidth+e.blend:roadReach);
        }
      } else {
        const w=e.halfWidth+e.blend;
        if(e.kind==="pad"){
          const d=(e.halfDepth??e.halfWidth)+e.blend,c=Math.abs(Math.cos(e.yaw??0)),s=Math.abs(Math.sin(e.yaw??0));
          index(e,c*w+s*d,s*w+c*d);
        }else index(e,w);
      }
    }
  }
  constructor(settings: Settings, edits: Earthwork[] = [], originalSurvey=false) {
    this.settings = settings;
    this.edits = edits;
    this.originalSurvey=originalSurvey;
    this.seed = seedOf(settings.seed, "terrain");
  }
  get landscape() {
    if (!this.countryside) {
      const r=this.settings.relief;
      if (lastLandscape?.seed !== this.seed || lastLandscape.relief !== r){
        const landscape=hinterland(this.seed,r,CORE_WEST,CORE_NORTH,CORE_SIZE,MAP_SIZE);
        lastLandscape={seed:this.seed,relief:r,landscape,original:landscape.coreHeight};
      }
      this.countryside = this.originalSurvey?lastLandscape.original:lastLandscape.landscape;
    }
    return this.countryside;
  }
  private lakeSurvey?:{count:number;basins:IslandLake[]};
  get lakeBasins(){
    if(this.lakeSurvey?.count!==this.edits.length)this.lakeSurvey={count:this.edits.length,basins:surveyIslandLakes(this)};
    return this.lakeSurvey.basins;
  }
  lakeAt(x:number,z:number){
    return inIslandLakeSurvey(x,z)?this.lakeBasins.find(lake=>inLakeBasin(lake,x,z)):undefined;
  }
  waterLevel(x:number,z:number) {
    return this.lakeAt(x,z)?.level??Math.max(this.settings.water,this.landscape.waterAt(x,z));
  }
  base(x: number, z: number): number {
    const r = this.settings.relief;
    const blend = countrysideWeight(x,z);
    let outer = 0;
    if (blend > 0) {
      outer = this.landscape(x,z);
      if (blend === 1) return outer;
    }
    const quarter = (
      7 +
      x * 0.045 +
      z * 0.006 -
      10 * smooth((-x - 60) / 68) +
      r *
        (3.5 * noise(x / 82, z / 82, this.seed) +
          1.4 * noise(x / 37, z / 37, this.seed + 1) +
          0.3 * noise(x / 14, z / 14, this.seed + 2)) +
      r * 12 * Math.exp(-((x - 85) ** 2 + (z + 85) ** 2) / 1800)
    );
    return mix(quarter,outer,blend);
  }
  height(x: number, z: number): number {
    const key =
      this.gridCache && Number.isInteger(x) && Number.isInteger(z) && x>=WEST-32 && x<=EAST+32 && z>=NORTH-32 && z<=SOUTH+32
        ? x+z*(MAP_SIZE+256)
        : undefined;
    if (this.gridCache && this.cacheRevision !== this.edits.length) {
      this.gridCache.clear();
      this.detailCache.clear();
      this.cacheRevision = this.edits.length;
      finishWork(this.indexEdits());
    }
    if (key !== undefined) {
      const cached = this.gridCache!.get(key);
      if (cached !== undefined) return cached;
    }
    let h = this.base(x, z),
      accessWeight = 0,
      surveyedPadWeight = 0,
      plinthWeight = 0,
      road:
        | { distance: number; height: number; width: number; blend: number; cutOnly?:boolean;
            pavementHalfWidth?:number; ownsPavement?:boolean }
        | undefined,
      motorway: typeof road,
      deckCut: typeof road;
    let pavementCeiling=Infinity,surveyedGrade:number|undefined;
    let capeCarriageways:Map<string,{distance:number;height:number;width:number}>|undefined;
    const edits = this.gridCache ? this.editCells.get((Math.floor(x/16) + 32768) * 65536 + (Math.floor(z/16) + 32768)) : this.edits;
    for (const e of edits ?? []) {
      let d: number, target: number;
      if (e.kind === "pad") {
        const p = e.points[0],
          c = Math.cos(e.yaw ?? 0),
          s = Math.sin(e.yaw ?? 0),
          dx = x - p[0],
          dz = z - p[2];
        d = Math.max(
          Math.abs(dx * c - dz * s) - e.halfWidth,
          Math.abs(dx * s + dz * c) - (e.halfDepth ?? e.halfWidth),
        );
        if(e.footprint&&d<e.blend){
          const footprint=e.footprint;
          d=inside([x,z],footprint)?0:Math.min(...footprint.map(([ax,az],i)=>{
            const [bx,bz]=footprint[(i+1)%footprint.length];
            return segment(x,z,[ax,0,az],[bx,0,bz]).distance;
          }));
        }
        target = p[1]+(e.gradient?dx*e.gradient[0]+dz*e.gradient[1]:0);
        if(e.blockGradeLimit!==undefined)target=clamp(target,h-e.blockGradeLimit,h+e.blockGradeLimit);
      } else {
        let best = { distance: Infinity, height: 0 };
        for (let i = 1; i < e.points.length; i++) {
          const q = segment(x, z, e.points[i - 1], e.points[i]);
          if (q.distance < best.distance) best = q;
        }
        if (e.kind === "road") {
          if(e.pavementCeiling){
            // Work from the final vertical alignment even when a narrower,
            // higher ramp is nearer in plan. Only remove ground above the deck.
            const outside=Math.max(0,best.distance-e.halfWidth);
            if(outside<e.blend){
              const bed=best.height-.025*Math.min(e.halfWidth,best.distance)-.28;
              const bank=bed+outside*.55;
              const weight=smooth(outside/e.blend);
              pavementCeiling=Math.min(pavementCeiling,bank+weight/(1-weight+1e-9)*e.blend);
            }
            continue;
          }
          if(e.motorway){
            const nearest=e.cutOnly?deckCut:motorway;
            if(best.distance<e.halfWidth+e.blend && (!nearest||best.distance<nearest.distance)){
              const formation={...best,width:e.halfWidth,blend:e.blend};
              if(e.cutOnly)deckCut=formation;else motorway=formation;
            }
            continue;
          }
          const ownsPavement=e.pavementPriority!==undefined&&best.distance<=e.pavementPriority;
          if(e.pavementPriority!==undefined&&e.id.startsWith("cape-core-")&&best.distance<e.pavementPriority+6){
            capeCarriageways??=new Map();
            const previous=capeCarriageways.get(e.id);
            if(!previous||best.distance<previous.distance)
              capeCarriageways.set(e.id,{...best,width:e.pavementPriority});
          }
          if (!road || (ownsPavement!==road.ownsPavement?ownsPavement:best.distance<road.distance))
            road = {...best,width:e.halfWidth,blend:e.blend,cutOnly:e.cutOnly,pavementHalfWidth:e.pavementHalfWidth,ownsPavement};
          continue;
        }
        d = best.distance - e.halfWidth;
        target = best.height;
      }
      if(e.pavementCeiling){
        // A foundation has a maximum ground level even when a nearby road or
        // bench adds fill. Ease the limit out beyond the foundation strip.
        if(d<e.blend){
          const weight=smooth(Math.max(0,d)/e.blend);
          pavementCeiling=Math.min(pavementCeiling,target+weight/(1-weight+1e-9)*e.blend);
        }
        continue;
      }
      if (d < e.blend) {
        const weight = 1 - smooth(Math.max(0, d) / e.blend);
        h = mix(h, e.cutOnly?Math.min(h,target):target, weight);
        if(e.kind==="access"||e.kind==="pad"&&e.footprint&&!e.blockGradeLimit)accessWeight=Math.max(accessWeight,weight);
        // Preserve the exact pad inside its surveyed boundary. Access
        // shoulders still own their own grade outside that outline.
        if(e.kind==="pad"&&e.footprint&&!e.blockGradeLimit){
          surveyedPadWeight=Math.max(surveyedPadWeight,weight);
          if(e.buildingPlinth)plinthWeight=Math.max(plinthWeight,weight);
          if(d===0)surveyedGrade=h;
        }
      }
    }
    h=surveyedGrade??h;
    // One road corridor owns the formation. In a surveyed junction, a verge
    // cannot override an adjacent carriageway just because its axis is closer.
    if (road) {
      const d = road.distance - road.width;
      if (d < road.blend){
        const shoulder=road.pavementHalfWidth!==undefined && road.distance>road.pavementHalfWidth;
        h = mix(
          h,
          road.cutOnly?Math.min(h,road.height):road.height,
          (1 - smooth(Math.max(0, d) / road.blend)) *
            (1-Math.max(d>0?accessWeight:0,shoulder?surveyedPadWeight:0)),
        );
      }
    }
    if(motorway){
      const bank=motorwayGround(h,motorway.height,motorway.distance,motorway.width,motorway.blend);
      // Carry the mainline crown through a ramp mouth, then tie the outside
      // shoulder back into the feeder grade over the first few metres.
      const tie=road?smooth((motorway.distance-motorway.width)/14)*
        (1-smooth((road.distance-road.width)/Math.max(1,Math.min(6,road.blend)))):0;
      // A developed plot beyond the motorway's structural shoulder retains
      // its own ground. Taper the remaining embankment into its property line.
      const retainedToe=plinthWeight*smooth((motorway.distance-motorway.width-3)/4);
      h=mix(bank,h,Math.max(tie,retainedToe));
    }
    if(deckCut && (!motorway || deckCut.distance<=motorway.distance))
      h=Math.min(h,motorwayGround(h,deckCut.height,deckCut.distance,deckCut.width,deckCut.blend));
    if(capeCarriageways){
      // Asphalt and vehicles sample the same field. Blend the grades across
      // the bisector where two carriageways meet.
      let total=0,grade=0,coverage=0;
      if(this.capeJunctionRevision!==this.edits.length){
        this.capeJunctions=capeJunctionGrades(this.edits);
        this.capeJunctionRevision=this.edits.length;
      }
      for(const [id,{distance,height,width}] of capeCarriageways){
        const influence=1-smooth((distance-width-1)/5);
        const weight=influence/(1+(distance/(width+1))**2);
        total+=weight;grade+=capeJunctionHeight(this.capeJunctions?.get(id),x,z,height)*weight;
        coverage=Math.max(coverage,influence);
      }
      if(total>0)h=mix(h,grade/total,coverage);
    }
    h=Math.min(h,pavementCeiling);
    if (key !== undefined) {
      if (this.gridCache!.size >= 500_000) this.gridCache!.clear();
      this.gridCache!.set(key, h);
    }
    return h;
  }
  normal(x: number, z: number): V3 {
    const dx = (this.height(x + 0.25, z) - this.height(x - 0.25, z)) / 0.5,
      dz = (this.height(x, z + 0.25) - this.height(x, z - 0.25)) / 0.5,
      l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  }
  /** Surface material comes from the landscape before grading. A steep bank
   * beside a driveway must not expose isolated rock triangles in a lawn. */
  biome(x: number, z: number, rootElevation?: number): "sand" | "rock" | "grass" {
    if (rootElevation !== undefined && Math.max(beachSand(this,x,z,rootElevation),lakeBeach(this,x,z,rootElevation)?.sand??0) > beachPlantCutoff) return "sand";
    const dx = (this.base(x + 2, z) - this.base(x - 2, z)) / 4;
    const dz = (this.base(x, z + 2) - this.base(x, z - 2)) / 4;
    const grade = Math.hypot(dx, dz);
    if (rootElevation === undefined && beachSand(this,x,z,this.base(x,z),grade) > beachPlantCutoff) return "sand";
    return grade > 0.26 + 0.36*countrysideWeight(x,z) ? "rock" : "grass";
  }
  sample(x: number, z: number) {
    const h = this.height(x, z),
      normal = this.normal(x, z),
      slope = Math.hypot(normal[0], normal[2]) / normal[1];
    return {
      height: h,
      normal,
      slope,
      water: h <= this.waterLevel(x,z),
      biome: this.biome(x, z),
      buildability:
        clamp(1 - slope / 0.3, 0, 1) * (h > this.waterLevel(x,z) + 0.8 ? 1 : 0),
    };
  }
  // Keep the original cells on level ground. Subdivide along both axes on
  // broken slopes. The same choice is used by terrain, pavement and walking.
  detailStep(x:number,z:number) {
    const sx=terrainStep(x),sz=terrainStep(z);
    if(sx===1 && sz===1){this.formationStep(x,z);return 1;}
    const key=x+z*(MAP_SIZE+256);
    if(this.gridCache && this.cacheRevision===this.edits.length){
      const cached=this.detailCache.get(key);
      if(cached!==undefined)return cached;
    }
    const a=this.height(x,z),b=this.height(x+sx,z),c=this.height(x,z+sz),d=this.height(x+sx,z+sz);
    const grade=Math.hypot(Math.max(Math.abs(b-a),Math.abs(d-c))/sx,Math.max(Math.abs(c-a),Math.abs(d-b))/sz);
    let step=grade>1.15?1:grade>.53?2:grade>.25?4:8;
    if(grade>.29 && step>1){
      const error=Math.abs(this.height(x+sx/2,z+sz/2)-(b+c)/2);
      if(error>1.1)step=1;
      else if(error>.42)step=Math.min(step,2);
    }
    if(x>=1920 || z < -1024 || z>=1024)step=Math.max(step,grade>.45?8:16);
    if(x>4100 || Math.abs(z)>2400)step=Math.max(step,32);
    if(outerSector(x,z))step=Math.max(step,64);
    step=Math.min(step,this.formationStep(x,z));
    if(step>1)step=Math.min(step,this.landscape.riverStep(x+sx/2,z+sz/2,Math.hypot(sx,sz)/2));
    if(this.gridCache){
      if(this.detailCache.size>=250_000)this.detailCache.clear();
      this.detailCache.set(key,step);
    }
    return step;
  }
  // At a mixed-resolution boundary both tiles interpolate the coarser edge.
  private detailHeight(x:number,z:number):number {
    const sx=terrainStep(x),sz=terrainStep(z),x0=Math.floor(x/sx)*sx,z0=Math.floor(z/sz)*sz;
    const edgeX=x===x0||x%4===0,edgeZ=z===z0||z%4===0;
    if(this.plinthCells.size&&(edgeX||edgeZ)){
      const beforeX=x-.125,afterX=x+.125,beforeZ=z-.125,afterZ=z+.125;
      const left=this.plinthStep(beforeX,afterZ),right=this.plinthStep(afterX,afterZ),above=this.plinthStep(afterX,beforeZ);
      const below=right;
      if(Math.min(left,right,above,this.plinthStep(beforeX,beforeZ))!==Infinity){
        const meshStep=(px:number,pz:number,micro:number)=>{
          const bx=terrainStep(px),bz=terrainStep(pz);
          return Math.min(micro,this.detailStep(Math.floor(px/bx)*bx,Math.floor(pz/bz)*bz));
        };
        if(edgeX){
          const edge=Math.min(sz,Math.max(meshStep(beforeX,afterZ,left),meshStep(afterX,afterZ,right)));
          const low=Math.floor(z/edge)*edge;
          if(low!==z)return mix(this.detailHeight(x,low),this.detailHeight(x,low+edge),(z-low)/edge);
        }
        if(edgeZ){
          const edge=Math.min(sx,Math.max(meshStep(afterX,beforeZ,above),meshStep(afterX,afterZ,below)));
          const low=Math.floor(x/edge)*edge;
          if(low!==x)return mix(this.detailHeight(low,z),this.detailHeight(low+edge,z),(x-low)/edge);
        }
        return this.height(x,z);
      }
    }
    if(x===x0 && z===z0)return this.height(x,z);
    if(x===x0){
      const edge=Math.min(sz,Math.max(this.detailStep(x,z0),this.detailStep(x-terrainStep(x-.5),z0)));
      const low=Math.floor(z/edge)*edge;
      if(low!==z)return mix(this.height(x,low),this.height(x,low+edge),(z-low)/edge);
    }else if(z===z0){
      const edge=Math.min(sx,Math.max(this.detailStep(x0,z),this.detailStep(x0,z-terrainStep(z-.5))));
      const low=Math.floor(x/edge)*edge;
      if(low!==x)return mix(this.height(low,z),this.height(low+edge,z),(x-low)/edge);
    }
    return this.height(x,z);
  }
  private surfacePlane(x:number,z:number,heightAt=this.detailHeight) {
    const bx=terrainStep(x),bz=terrainStep(z);
    const step=Math.min(this.detailStep(Math.floor(x/bx)*bx,Math.floor(z/bz)*bz),this.plinthStep(x,z));
    const sx=Math.min(step,bx),sz=Math.min(step,bz);
    const x0=Math.floor(x/sx)*sx,z0=Math.floor(z/sz)*sz;
    const u=(x-x0)/sx,v=(z-z0)/sz,first=u+v<=1;
    const b=heightAt.call(this,x0+sx,z0),c=heightAt.call(this,x0,z0+sz);
    const pivot=first?heightAt.call(this,x0,z0):heightAt.call(this,x0+sx,z0+sz);
    const dx=first?b-pivot:pivot-c,dz=first?c-pivot:pivot-b;
    return {y:pivot+dx*(first?u:u-1)+dz*(first?v:v-1),dx:dx/sx,dz:dz/sz};
  }
  surface(x:number,z:number) {return this.surfacePlane(x,z).y;}
  /** A dense raster queries the same mesh corners many times. Scope the
   * cache to one synchronous sampling operation so edits are always visible. */
  rasterSurfaceSampler(){
    const rows=new Map<number,Map<number,number>>();
    const heightAt=(x:number,z:number)=>{
      let row=rows.get(z);
      if(!row){row=new Map();rows.set(z,row);}
      let height=row.get(x);
      if(height===undefined){height=this.detailHeight(x,z);row.set(x,height);}
      return height;
    };
    return (x:number,z:number)=>this.surfacePlane(x,z,heightAt).y;
  }
  surfaceWithNormal(x:number,z:number){
    const {y,dx,dz}=this.surfacePlane(x,z),len=Math.hypot(dx,1,dz);
    return {y,nx:-dx/len,ny:1/len,nz:-dz/len};
  }
  surfaceNormal(x:number,z:number):V3 {
    const {dx,dz}=this.surfacePlane(x,z),len=Math.hypot(dx,1,dz);
    return [-dx/len,1/len,-dz/len];
  }
  /** Shared world-grid normal; neighbour samples cross chunk boundaries. */
  gridNormal(x: number, z: number): V3 {
    const reach=1+2*countrysideWeight(x,z);
    const dx = (this.height(x+reach,z)-this.height(x-reach,z))/(2*reach),
      dz = (this.height(x,z+reach)-this.height(x,z-reach))/(2*reach),
      length = Math.hypot(dx, 1, dz);
    return [-dx / length, 1 / length, -dz / length];
  }
  chunk(cx: number, cz: number, includeBiomes = true) {
    const positions: number[] = [],
      normals: number[] = [],
      uvs: number[] = [],
      indices: number[] = [],
      biomes: string[] = [];
    const sx = terrainStep(WEST + cx*CHUNK_SIZE), sz = terrainStep(NORTH + cz*CHUNK_SIZE);
    const stride = CHUNK_SIZE/sx + 1;
    for (let z = 0; z <= CHUNK_SIZE; z+=sz)
      for (let x = 0; x <= CHUNK_SIZE; x+=sx) {
        const wx = WEST + cx * CHUNK_SIZE + x,
          wz = NORTH + cz * CHUNK_SIZE + z,
          height = this.height(wx, wz),
          normal = this.gridNormal(wx, wz);
        positions.push(wx, height, wz);
        normals.push(...normal);
        uvs.push(wx / 16, wz / 16);
        if (includeBiomes) biomes.push(this.biome(wx, wz));
      }
    const added=new Map<number,number>();
    const left=WEST+cx*CHUNK_SIZE,top=NORTH+cz*CHUNK_SIZE;
    const vertex=(x:number,z:number)=>{
      if(x%sx===0 && z%sz===0)return z/sz*stride+x/sx;
      const key=(2*z)*(2*CHUNK_SIZE+1)+2*x,found=added.get(key);
      if(found!==undefined)return found;
      const wx=left+x,wz=top+z,id=positions.length/3;
      added.set(key,id);
      positions.push(wx,this.detailHeight(wx,wz),wz);
      normals.push(...this.gridNormal(wx,wz));
      uvs.push(wx/16,wz/16);
      if(includeBiomes)biomes.push(this.biome(wx,wz));
      return id;
    };
    for(let z=0;z<CHUNK_SIZE;z+=sz)for(let x=0;x<CHUNK_SIZE;x+=sx){
      const step=this.detailStep(left+x,top+z),dx=Math.min(step,sx),dz=Math.min(step,sz);
      for(let j=z;j<z+sz;j+=dz)for(let i=x;i<x+sx;i+=dx){
        const local=this.plinthStep(left+i,top+j),hx=Math.min(dx,local),hz=Math.min(dz,local);
        for(let v=j;v<j+dz;v+=hz)for(let u=i;u<i+dx;u+=hx){
          const a=vertex(u,v),b=vertex(u+hx,v),c=vertex(u,v+hz),d=vertex(u+hx,v+hz);
          indices.push(a,c,b,b,c,d);
        }
      }
    }
    return { positions, normals, uvs, indices, biomes };
  }
}
