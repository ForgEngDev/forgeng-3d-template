import type {PackedBotanicalMesh} from "./treesAdapter.ts";

interface CrownLeaf {
  vertices:number[];
  first:number;
  center:number[];
  edge:number;
}

/** Thin out complete leaves or needles while retaining the shape of the crown. */
export function simplifyForestCrown(source:PackedBotanicalMesh,scale:number,stride:3|6):PackedBotanicalMesh {
  const budget=900;
  const {indices,positions,normals,uvs,colors}=source;
  if(indices.length<=budget*3 || indices.length%stride!==0 || !Number.isFinite(scale) || scale<=0)return source;
  const leaves:CrownLeaf[]=[];
  for(let first=0;first<indices.length;first+=stride){
    const vertices=[...new Set(indices.subarray(first,first+stride))];
    // The pinned Trees release packs each leaf as its own triangle or quad.
    if(vertices.length!==(stride===3?3:4) || vertices.some(vertex=>vertex*3+2>=positions.length))return source;
    const center=[0,0,0];
    for(const vertex of vertices)for(let axis=0;axis<3;axis++)center[axis]+=positions[vertex*3+axis]/vertices.length;
    leaves.push({vertices,first,center,edge:Math.hypot(center[0],center[2])});
  }
  const limit=budget*3/stride;
  const cells=new Map<string,CrownLeaf>();
  for(let step=.045*scale;;step*=1.24){
    cells.clear();
    for(const leaf of leaves){
      const key=leaf.center.map(coordinate=>Math.floor(coordinate/step)).join("/");
      const prior=cells.get(key);
      if(!prior || leaf.edge>prior.edge)cells.set(key,leaf);
    }
    if(cells.size<=limit)break;
  }
  const verticesPerLeaf=stride===3?3:4;
  const vertexCount=cells.size*verticesPerLeaf,triangleCount=cells.size*stride/3;
  const result={
    positions:new Float32Array(vertexCount*3),normals:new Float32Array(vertexCount*3),
    uvs:new Float32Array(vertexCount*2),colors:new Float32Array(vertexCount*4),
    indices:new Uint32Array(triangleCount*3),vertexCount,triangleCount,
    skipTangentGeneration:source.skipTangentGeneration,
  };
  const growth=Math.min(1.75,Math.sqrt(leaves.length/cells.size));
  let slot=0;
  for(const {vertices,first,center} of cells.values()){
    const offset=slot*verticesPerLeaf;
    for(const [local,vertex] of vertices.entries()){
      const dest=offset+local;
      for(let axis=0;axis<3;axis++)
        result.positions[dest*3+axis]=center[axis]+(positions[vertex*3+axis]-center[axis])*growth;
      result.normals.set(normals.subarray(vertex*3,vertex*3+3),dest*3);
      result.uvs.set(uvs.subarray(vertex*2,vertex*2+2),dest*2);
      result.colors.set(colors.subarray(vertex*4,vertex*4+4),dest*4);
    }
    for(let i=0;i<stride;i++)result.indices[slot*stride+i]=offset+vertices.indexOf(indices[first+i]);
    slot++;
  }
  return result;
}
