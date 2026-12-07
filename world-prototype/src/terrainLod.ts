import type {MeshData,RenderTile} from "./geometry.ts";
import {decodeWords} from "./readIslandSector.ts";

export interface TerrainLodBatch {
  x:number;
  z:number;
  span:number;
  overview:null|{
    error:number;
    vertices:Uint8Array;
    extra:Float64Array|Float32Array;
    indices:Uint8Array;
  };
}

export interface TerrainLodPacket {
  format:1;
  batches:TerrainLodBatch[];
}

export function restoreTerrainLod(batch:TerrainLodBatch|undefined,tile:RenderTile,span:number){
  if(batch?.x!==tile.positions[0] || batch.z!==tile.positions[2] || batch.span!==span)
    throw Error("Island terrain LOD does not match the detailed grid");
  const saved=batch.overview;
  if(saved===null)return;
  if(!saved || !Number.isFinite(saved.error) || saved.error<0 ||
    !(saved.extra instanceof Float64Array || saved.extra instanceof Float32Array) || saved.extra.length%8)
    throw Error("Invalid island terrain LOD");
  const vertices=decodeWords(saved.vertices,1),indices=decodeWords(saved.indices,1);
  if(indices.length%3 || indices.some(index=>index>=vertices.length))throw Error("Invalid island terrain LOD indices");
  const positions=new Array<number>(vertices.length*3),normals=new Array<number>(vertices.length*3);
  const uvs=new Array<number>(vertices.length*2);
  for(let i=0;i<vertices.length;i++){
    const vertex=vertices[i],index=vertex&0x7fffffff;
    const p=i*3,uv=i*2;
    if(vertex>=0x80000000){
      const start=index*8;
      if(start>=saved.extra.length)throw Error("Invalid island terrain LOD vertex");
      for(let j=0;j<3;j++){
        positions[p+j]=saved.extra[start+j];normals[p+j]=saved.extra[start+3+j];
      }
      uvs[uv]=saved.extra[start+6];uvs[uv+1]=saved.extra[start+7];
    }else{
      const start=index*3;
      if(start>=tile.positions.length)throw Error("Invalid island terrain LOD grid vertex");
      for(let j=0;j<3;j++){
        positions[p+j]=tile.positions[start+j];normals[p+j]=tile.normals[start+j];
      }
      uvs[uv]=tile.uvs[index*2];uvs[uv+1]=tile.uvs[index*2+1];
    }
  }
  const mesh:MeshData={positions,normals,uvs,indices:Array.from(indices)};
  return {mesh,error:saved.error};
}
