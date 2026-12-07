import {canDeriveTerrainUvs} from "../src/terrainUvs.ts";

export function encodeWords(array,stride) {
  const words=new Uint32Array(array.buffer,array.byteOffset,array.length);
  const count=words.length,bytes=new Uint8Array(count*4);
  for(let i=0;i<count;i++){
    const delta=words[i]-(i>=stride?words[i-stride]:0);
    const zigzag=(delta<<1)^(delta>>31);
    bytes[i]=zigzag;
    bytes[count+i]=zigzag>>>8;
    bytes[2*count+i]=zigzag>>>16;
    bytes[3*count+i]=zigzag>>>24;
  }
  return bytes;
}

function encodeGeometry({positions,normals,uvs,indices,...rest},deriveUvs=false) {
  return {...rest,positions:encodeWords(positions,3),normals:encodeWords(normals,3),
    ...(deriveUvs?{}:{uvs:encodeWords(uvs,2)}),indices:encodeWords(indices,1)};
}

export function encodeIslandSector(packet) {
  return {format:3,id:packet.id,tiles:packet.tiles.map(({index,tile})=>({
    index,tile:encodeGeometry(tile,canDeriveTerrainUvs(tile.positions,tile.uvs)),
  })),
    surfaces:Object.fromEntries(Object.entries(packet.surfaces).map(([layer,patches])=>[layer,patches.map(patch=>encodeGeometry(patch))]))};
}
