import type {StreetBenchmark} from "./streetBenchmark.ts";

type TerrainMaterial={setAdvanced4Raw(min:number,max:number,refine:number):void};
type TileMesh={getMaterial():unknown;getLocalAabbForRayTracing?():{min:ArrayLike<number>;max:ArrayLike<number>}|null};
type Tile={min:number[];max:number[];material:TerrainMaterial;marker:number};

// Landscape tiles are identity instances with world-space vertices. Use the
// nearest point of the entire tile and a two-metre margin at each fade limit.
export function groundDetailMarker(distance:number,canopy:boolean){
  if(distance>=(canopy?802:472))return 75;
  return distance>=112?74:24;
}

export class TerrainDetailTrial{
  mode="off";
  savedTriangles=0;
  drawDelta=0;
  private tiles=new Map<object,Tile>();
  private dirty=true;
  private previousMode="";
  private previousCanopy=false;
  private eye=[NaN,NaN,NaN];
  private matrix?:Float32Array;
  track(mesh:object){
    const tile=mesh as TileMesh,box=tile.getLocalAabbForRayTracing?.();
    if(!box)return;
    this.tiles.set(mesh,{min:Array.from(box.min),max:Array.from(box.max),material:tile.getMaterial() as TerrainMaterial,marker:24});
    this.dirty=true;
  }
  release(mesh:object){this.tiles.delete(mesh);}
  update(eye:ArrayLike<number>,canopy:boolean){
    if(!this.dirty&&this.mode===this.previousMode&&canopy===this.previousCanopy&&
       (this.mode==="off"||this.eye.every((v,i)=>v===eye[i])))return;
    this.eye=Array.from(eye);this.previousCanopy=canopy;this.previousMode=this.mode;this.dirty=false;
    for(const tile of this.tiles.values()){
      const dx=Math.max(0,tile.min[0]-eye[0],eye[0]-tile.max[0]),dy=Math.max(0,tile.min[1]-eye[1],eye[1]-tile.max[1]),dz=Math.max(0,tile.min[2]-eye[2],eye[2]-tile.max[2]);
      const marker=this.mode==="all"?groundDetailMarker(Math.hypot(dx,dy,dz),canopy):24;
      if(marker===tile.marker)continue;
      // Landscape has no parallax. Use its otherwise idle step-count field
      // for the uniform branch, retaining the existing canopy wind parameter.
      tile.material.setAdvanced4Raw(12,marker,3);tile.marker=marker;
    }
  }
  frame(bench:StreetBenchmark,now:number,matrix:Float32Array){
    if(!this.matrix||matrix.some((v,i)=>v!==this.matrix![i])){this.matrix=matrix.slice();bench.reset();}
    bench.frame(now,this);
  }
}

const query=new URLSearchParams(globalThis.location?.search);
export const terrainDetailTrial=query.get("bench")==="terrain"&&query.get("profile")!=="frame"?new TerrainDetailTrial():undefined;
