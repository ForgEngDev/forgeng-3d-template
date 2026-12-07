import {createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {terrainBatches,terrainOverview} from "../src/geometry.ts";
import {terrainContact} from "../src/terrainContact.ts";
import {encodeWords} from "./encode-island-sector.mjs";

function encodeOverview(tile,{mesh,error}){
  // The simplified grid reuses most of its vertices from the detailed grid.
  // Only clipped edges, skirts and other newly interpolated vertices travel twice.
  const positions=new Map();
  const key=(x,z)=>Math.imul(Math.round(x*2048),73856093)^Math.imul(Math.round(z*2048),19349663);
  for(let i=0;i<tile.positions.length;i+=3){
    const coordinate=key(tile.positions[i],tile.positions[i+2]);
    if(!positions.has(coordinate))positions.set(coordinate,i/3);
  }
  const vertices=new Uint32Array(mesh.positions.length/3),extra=[];
  for(let i=0;i<vertices.length;i++){
    const p=i*3,uv=i*2,base=positions.get(key(mesh.positions[p],mesh.positions[p+2]));
    if(base!==undefined && [0,1,2].every(j=>Object.is(mesh.positions[p+j],tile.positions[3*base+j]) &&
      Object.is(mesh.normals[p+j],tile.normals[3*base+j])) &&
      Object.is(mesh.uvs[uv],tile.uvs[2*base]) && Object.is(mesh.uvs[uv+1],tile.uvs[2*base+1])){
      vertices[i]=base;
    }else{
      vertices[i]=0x80000000+extra.length/8;
      extra.push(mesh.positions[p],mesh.positions[p+1],mesh.positions[p+2],mesh.normals[p],mesh.normals[p+1],
        mesh.normals[p+2],mesh.uvs[uv],mesh.uvs[uv+1]);
    }
  }
  return {error,vertices:encodeWords(vertices,1),extra:Float64Array.from(extra),indices:encodeWords(Uint32Array.from(mesh.indices),1)};
}

export function bakeTerrainLod(world,tiles,channels,dir){
  const contact=terrainContact(world,channels);
  const batches=Array.from(terrainBatches(tiles),({tile,span})=>{
    const result=terrainOverview(tile,span,contact);
    return {x:tile.positions[0],z:tile.positions[2],span,overview:result?encodeOverview(tile,result):null};
  });
  const packed=new Packr({moreTypes:true}).pack({format:1,batches});
  const bytes=gzipSync(packed,{level:6});
  const url=`island-terrain-lod-${createHash("sha256").update(bytes).digest("hex").slice(0,20)}.bin`;
  writeFileSync(join(dir,url),bytes);
  return {url,bytes:bytes.length};
}
