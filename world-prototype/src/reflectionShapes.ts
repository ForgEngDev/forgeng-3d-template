import type {GeometryData} from "forgeng";
import type {V3} from "./contracts.ts";
import type {VehicleAsset} from "./vehicleAdapter.ts";
import type {PlantSurface} from "./plantModels.ts";
import {botanicalMask,canopyMask,leafCovered} from "./reflectionLeafMasks.ts";
import {palmDetail} from "./reflectionPalm.ts";

const edge=24;
// Four 8-bit material IDs per texel. Keep the tile layout in reflectedMesh in sync.
export const reflectionShapeWidth=128,reflectionShapeHeight=27,reflectionShapeRows=432;
const shapeLimit=128;
const treeKinds=["palm","pine","fir","poplar","hornbeam","oak","beech","birch","alderB","alderA","willow","cherry"] as const;
const treeEdge=64,treeRowWidth=1024,treeRowsPerShape=treeEdge**3/(4*treeRowWidth);
export const reflectionTreeRows=treeKinds.length*treeRowsPerShape;

type ReflectionMatter=1|2|3|4|5|6;
type MeshSource={mesh:Pick<GeometryData,"positions"|"indices"|"uvs"|"normals">; offset?:V3; matter:ReflectionMatter; tintTrunk?:boolean; mask?:Uint8Array; blossom?:boolean};
interface ReflectionShape {center:V3;half:V3;kind:number}
const origin:V3=[0,0,0];

export class ReflectionShapes {
  private readonly vehicles=new WeakMap<VehicleAsset,ReflectionShape|undefined>();
  private pending:{id:number;pixels:Uint8Array<ArrayBuffer>}[]=[];
  private count=0;
  private newVehicles=2;
  palm?:ReflectionShape;
  readonly trees=new Map<string,ReflectionShape>();
  private treeTiles=new Map<number,Uint8Array<ArrayBuffer>>();
  private palmDetailPage?:Uint8Array<ArrayBuffer>;
  private hadPalmDetail=false;

  setTrees(models:readonly PlantSurface[]){
    this.trees.clear();
    this.treeTiles.clear();
    this.palmDetailPage=this.hadPalmDetail?new Uint8Array(4):undefined;
    this.hadPalmDetail=false;
    for(const [slot,kind] of treeKinds.entries()){
      const sources:MeshSource[]=[];
      for(const model of models){
        if(model.kind!==kind||model.far||model.middle||model.texture==="crown")continue;
        const finish=model.treesFinish??model.texture;
        // The botanical material stores trunks and fronds in different UV tiles of one mesh.
        const trunk=finish!=="botanical"&&(finish==="bark"||finish==="hornbeam-bark"||model.texture==="trees-bark");
        const mask=finish==="canopy"?canopyMask:finish==="botanical"?botanicalMask:undefined;
        sources.push({mesh:model.mesh,matter:trunk?5:6,mask,blossom:model.texture==="trees-blossom"});
      }
      const shape=this.add(sources,slot);
      if(shape){
        this.trees.set(kind,shape);
        if(kind==="palm"&&sources.length===1&&sources[0].mask===botanicalMask){
          const page=palmDetail(sources[0].mesh,shape.center,shape.half);
          if(page){this.palmDetailPage=page;this.hadPalmDetail=true;}
        }
      }
    }
  }

  beginFrame(){this.newVehicles=2;}

  vehicle(asset:VehicleAsset){
    if(this.vehicles.has(asset))return this.vehicles.get(asset);
    if(this.newVehicles===0)return;
    this.newVehicles--;
    const sources:MeshSource[]=[];
    const {details,paint,glass}=asset.body;
    if(details?.indices?.length)sources.push({mesh:details,matter:paint?3:1});
    if(paint?.indices?.length)sources.push({mesh:paint,matter:1});
    if(glass?.indices?.length)sources.push({mesh:glass,matter:2});
    for(const {rotating,mounts} of asset.wheels??[]){
      for(const {pivot} of mounts)sources.push({mesh:rotating,offset:pivot,matter:4});
    }
    const shape=this.add(sources);
    this.vehicles.set(asset,shape);
    return shape;
  }

  setPalm(trunk:GeometryData[],fronds:GeometryData[]){
    this.palm??=this.add([...trunk.map(mesh=>({mesh,matter:5 as const})),
      ...fronds.map(mesh=>({mesh,matter:6 as const,tintTrunk:trunk.length===0}))]);
  }

  private add(sources:readonly MeshSource[],treeSlot?:number):ReflectionShape|undefined {
    if((treeSlot===undefined&&this.count>=shapeLimit)||!sources.some(({mesh})=>mesh.indices?.length))return;
    const resolution=treeSlot===undefined?edge:treeEdge;
    const min:V3=[Infinity,Infinity,Infinity],max:V3=[-Infinity,-Infinity,-Infinity];
    for(const {mesh:{positions},offset=origin} of sources){
      for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){
        const n=positions[i+axis]+offset[axis];
        min[axis]=Math.min(min[axis],n);max[axis]=Math.max(max[axis],n);
      }
    }
    const center=min.map((n,i)=>(n+max[i])/2) as V3;
    const half=min.map((n,i)=>Math.max(.015,(max[i]-n)/2*1.025)) as V3;
    const low=center.map((n,i)=>n-half[i]);
    const factor=half.map(n=>(resolution-.001)/(2*n));
    const pixels=new Uint8Array(resolution**3);
    const vertex=(positions:ArrayLike<number>,index:number,offset:V3):V3=>{
      const start=index*3;
      return [(positions[start]+offset[0]-low[0])*factor[0],
        (positions[start+1]+offset[1]-low[1])*factor[1],(positions[start+2]+offset[2]-low[2])*factor[2]];
    };
    for(const {mesh:{positions,indices,uvs,normals},offset=origin,matter,tintTrunk,mask,blossom} of sources){
      if(!indices)continue;
      for(let i=0;i<indices.length;i+=3){
        const a=vertex(positions,indices[i],offset),b=vertex(positions,indices[i+1],offset),c=vertex(positions,indices[i+2],offset);
        const u=b.map((value,j)=>value-a[j]),v=c.map((value,j)=>value-a[j]);
        const ia=indices[i],ib=indices[i+1],ic=indices[i+2];
        const up=normals?Math.max(-1,Math.min(1,(normals[ia*3+1]+normals[ib*3+1]+normals[ic*3+1])/3)):0;
        const foliage=8+Math.round(30*(up+1));
        const steps=Math.max(1,Math.ceil(1.35*Math.max(Math.hypot(...u),Math.hypot(...v),Math.hypot(
          b[0]-c[0],b[1]-c[1],b[2]-c[2]))));
        for(let row=0;row<=steps;row++)for(let col=0;col<=steps-row;col++){
          const s=row/steps,t=col/steps;
          const x=Math.floor(a[0]+u[0]*s+v[0]*t),y=Math.floor(a[1]+u[1]*s+v[1]*t),z=Math.floor(a[2]+u[2]*s+v[2]*t);
          let wood=tintTrunk&&y<resolution*.74&&Math.hypot(x-resolution/2,z-resolution/2)<resolution*.12;
          if(mask&&uvs){
            const tu=uvs[2*ia]*(1-s-t)+uvs[2*ib]*s+uvs[2*ic]*t;
            const tv=uvs[2*ia+1]*(1-s-t)+uvs[2*ib+1]*s+uvs[2*ic+1]*t;
            if(!leafCovered(mask,tu,tv))continue;
            const tile=Math.floor(tu*8)+8*Math.floor(tv*8);
            if(mask===botanicalMask&&tile>=16&&tile<22)wood=true;
          }
          pixels[x+resolution*(y+resolution*z)]=wood?5:treeSlot!==undefined&&matter===6?(blossom?7:foliage):matter;
        }
      }
    }
    if(treeSlot!==undefined){
      this.treeTiles.set(treeSlot,pixels);
      return {center,half,kind:2+shapeLimit+treeSlot};
    }
    const id=this.count++;
    this.pending.push({id,pixels});
    return {center,half,kind:id+2};
  }

  upload(queue:GPUQueue,texture:GPUTexture,top:number){
    if(this.palmDetailPage){
      const data=this.palmDetailPage,width=Math.min(treeRowWidth,data.length/4);
      queue.writeTexture({texture,origin:[0,top+reflectionShapeRows+reflectionTreeRows]},data,
        {bytesPerRow:width*4},[width,data.length/(width*4)]);
      this.palmDetailPage=undefined;
    }
    for(const [slot,pixels] of this.treeTiles){
      queue.writeTexture({texture,origin:[0,top+reflectionShapeRows+slot*treeRowsPerShape]},
        pixels,{bytesPerRow:4*treeRowWidth},[treeRowWidth,treeRowsPerShape]);
    }
    this.treeTiles.clear();
    for(const {id,pixels} of this.pending){
      queue.writeTexture({texture,origin:[id%8*reflectionShapeWidth,top+Math.floor(id/8)*reflectionShapeHeight]},
        pixels,{bytesPerRow:reflectionShapeWidth*4},[reflectionShapeWidth,reflectionShapeHeight]);
    }
    this.pending.length=0;
  }
}
