import type {GeometryData} from "forgeng";

/** Island views draw filled triangles. Only normal-mapped materials need a tangent frame. */
export function surfaceGeometry(mesh:GeometryData & {skipTangentGeneration?:boolean},normalMapped=true){
  return {...mesh,skipWireframeIndices:true,skipTangentGeneration:mesh.skipTangentGeneration===true || !normalMapped};
}
