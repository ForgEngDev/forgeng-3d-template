function encodeWords(array,stride) {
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

function encodeGeometry(mesh) {
  return {...mesh,positions:encodeWords(mesh.positions,3),normals:encodeWords(mesh.normals,3),
    uvs:encodeWords(mesh.uvs,2),indices:encodeWords(mesh.indices,1)};
}

export function encodeIslandSector(packet) {
  return {format:2,id:packet.id,tiles:packet.tiles.map(({index,tile})=>({index,tile:encodeGeometry(tile)})),
    surfaces:Object.fromEntries(Object.entries(packet.surfaces).map(([layer,patches])=>[layer,patches.map(encodeGeometry)]))};
}
