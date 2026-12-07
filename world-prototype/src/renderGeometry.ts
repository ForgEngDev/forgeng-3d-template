import type {GeometryData} from "forgeng";

/** Island views draw filled triangles. Only normal-mapped materials need a tangent frame. */
export function surfaceGeometry(mesh:GeometryData & {skipTangentGeneration?:boolean},normalMapped=true){
  return {...mesh,skipWireframeIndices:true,skipTangentGeneration:mesh.skipTangentGeneration===true || !normalMapped};
}

/** Analytical tangent frame for planar-UV terrain tiles (u = x/16, v = z/16).
 * Matches geometryTangents() without iterating triangle indices or allocating work buffers. */
export function terrainTangents(normals:ArrayLike<number>):Float32Array{
  const vertices=normals.length/3;
  const tangents=new Float32Array(vertices*4);
  for(let i=0,s=0,d=0;i<vertices;i++,s+=3,d+=4){
    const nx=normals[s],ny=normals[s+1];
    const len=Math.hypot(ny,nx);
    if(len>1e-8){
      tangents[d]=ny/len;
      tangents[d+1]=-nx/len;
    }
    tangents[d+3]=-1;
  }
  return tangents;
}

/** Pre-populate planar terrain tangents so ForgeNG skips per-triangle tangent accumulation. */
export function terrainGeometry(mesh:GeometryData & {tangents?:Float32Array;skipTangentGeneration?:boolean}){
  if(mesh.tangents || !mesh.normals?.length)return surfaceGeometry(mesh,true);
  return {...mesh,tangents:terrainTangents(mesh.normals),skipWireframeIndices:true,skipTangentGeneration:false};
}
