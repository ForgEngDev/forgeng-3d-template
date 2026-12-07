import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";

interface ShadowMesh {
  frustumCulled?: boolean;
  getWorldBounds?(): ArrayLike<number>;
  getAlphaCutoff?(): number;
  getAuthoritativeAlphaCutoff?(): number;
  getShadowCastingCapability?(): {mode?: string; castsShadow: boolean};
  obalaCascadeRanges?:(count:number,layer:number,matrix:Float32Array,outside:OutsideSphere)=>number[]|undefined;
}

interface ShadowBatch {mesh: ShadowMesh;indexed?:boolean;instanceCount?:number;instanceOffset?:number}
interface ShadowPass {layerIndex: number; matrixIndex: number; shadowKind: number}

export type CascadeBatches<T> = T[] & {unclipped?: T[]};

/** Match the light's depth volume, including casters outside the player's view.
 * Masked geometry can move in its vertex shader and retains its full range. */
export function clipCascadeCasters<T extends ShadowBatch>(
  full: T[], layer: number, passes?: ShadowPass[], matrices?: Float32Array,
): CascadeBatches<T> {
  const pass = passes?.find(pass => pass.layerIndex === layer);
  if (!pass || pass.shadowKind !== 0 || !matrices) return full;
  const matrix = matrices.subarray(pass.matrixIndex * 16, pass.matrixIndex * 16 + 16);
  if (matrix.length !== 16 || matrix.some(value => !Number.isFinite(value)) ||
      matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) return full;
  const {outsideSphere} = createCameraFrustum(matrix);
  const result:CascadeBatches<T>=[];
  let changed=false;
  for(const batch of full){
    const {mesh,instanceCount,instanceOffset}=batch;
    if(mesh.frustumCulled===false||!mesh.getWorldBounds){result.push(batch);continue;}
    const masked=(mesh.getAuthoritativeAlphaCutoff?.()??mesh.getAlphaCutoff?.()??0)>0;
    const margin=masked?2.5:.5;
    const bounds=mesh.getWorldBounds();
    const [x,y,z,radius]=[bounds[0],bounds[1],bounds[2],bounds[3]];
    if(radius>0 && [x,y,z,radius].every(Number.isFinite) && outsideSphere(x,y,z,radius+margin)){
      changed=true;continue;
    }
    if(batch.indexed!==true||instanceCount===undefined||instanceOffset===undefined){result.push(batch);continue;}
    const ranges=mesh.obalaCascadeRanges?.(instanceCount,layer,matrix,outsideSphere);
    if(!ranges){result.push(batch);continue;}
    changed=true;
    for(let i=0;i<ranges.length;i+=2){
      result.push({...batch,instanceOffset:instanceOffset+ranges[i],instanceCount:ranges[i+1]});
    }
  }
  if(!changed)return full;
  result.unclipped=full;
  return result;
}
