import type {OutsideSphere} from "./cameraFrustum.ts";
import {visibleRanges} from "./streetVisibility.ts";

type LocalBox={min:ArrayLike<number>;max:ArrayLike<number>};
interface InstanceSource {
  getInstanceCount():number;
  getInstanceDataVersion():number;
  getInstanceMatrices():Float32Array;
  getIndexCount():number;
  getLocalAabbForRayTracing():LocalBox|null;
  usesExternalBuffer():boolean;
}

/** The resident uploader preserves slot order. A shadow draw can trim that
 * sequence without touching the instance buffer shared by the other passes. */
export function cascadeInstanceRanges(mesh:InstanceSource) {
  let spheres=new Float32Array(0),keep=new Uint8Array(0);
  let source:Float32Array|undefined,version=-1,previousCount=-1;
  let previousBox:number[]=[];
  const cascades=new Map<number,{matrix:Float32Array;ranges:number[]|undefined;valid:boolean}>();
  return (count:number,layer:number,matrix:Float32Array,outside:OutsideSphere)=>{
    const triangles=mesh.getIndexCount()/3;
    if(mesh.usesExternalBuffer()||count!==mesh.getInstanceCount()||count<2||count*triangles<2400)return;
    const transforms=mesh.getInstanceMatrices(),box=mesh.getLocalAabbForRayTracing();
    if(!box||transforms.length<count*16)return;
    const {min,max}=box;
    const changed=source!==transforms||previousCount!==count||version!==mesh.getInstanceDataVersion()||
      [0,1,2].some(i=>previousBox[i]!==min[i]||previousBox[i+3]!==max[i]);
    if(changed){
      source=transforms;previousCount=count;version=mesh.getInstanceDataVersion();
      previousBox=[min[0],min[1],min[2],max[0],max[1],max[2]];
      for(const entry of cascades.values())entry.valid=false;
      if(keep.length<count){keep=new Uint8Array(count);spheres=new Float32Array(count*4);}
      const cx=(min[0]+max[0])/2,cy=(min[1]+max[1])/2,cz=(min[2]+max[2])/2;
      const hx=max[0]-cx,hy=max[1]-cy,hz=max[2]-cz;
      const m=transforms;
      for(let i=0;i<count;i++){
        const j=i*16,k=i*4;
        let radiusSquared=0;
        for(let axis=0;axis<3;axis++){
          const a=m[j+axis],b=m[j+4+axis],c=m[j+8+axis];
          spheres[k+axis]=a*cx+b*cy+c*cz+m[j+12+axis];
          const half=Math.abs(a)*hx+Math.abs(b)*hy+Math.abs(c)*hz;
          radiusSquared+=half*half;
        }
        spheres[k+3]=Math.sqrt(radiusSquared)+2;
      }
    }
    let slot=cascades.get(layer);
    if(slot&&slot.valid){
      let same=true;
      for(let i=0;i<16;i++)if(matrix[i]!==slot.matrix[i]){same=false;break;}
      if(same)return slot.ranges;
    }
    for(let i=0;i<count;i++){
      const j=i*4;
      keep[i]=outside(spheres[j],spheres[j+1],spheres[j+2],spheres[j+3])?0:1;
    }
    const ranges=visibleRanges(keep,count,triangles);
    if(!slot){
      slot={matrix:new Float32Array(16),ranges,valid:true};
      cascades.set(layer,slot);
    }else{
      slot.ranges=ranges;
      slot.valid=true;
    }
    slot.matrix.set(matrix);
    return ranges;
  };
}
