import {readPacket} from "./islandPacket.ts";
import type {IslandSectorPacket, SectorRenderTile} from "./islandSectors.ts";
import type {PackedSurfaces, SurfacePatch} from "./surfacePatches.ts";

type Bytes = {positions:Uint8Array; normals:Uint8Array; uvs:Uint8Array; indices:Uint8Array};
type Encoded<T> = Omit<T,keyof Bytes> & Bytes;
interface CompressedSector {
  format: 2;
  id: string;
  tiles: {index:number; tile:Encoded<SectorRenderTile>}[];
  surfaces: Partial<Record<keyof PackedSurfaces, Encoded<SurfacePatch>[]>>;
}

// Each lane stores the same byte of the signed difference from the previous
// vertex's matching component. Restore the original bits, including signed zeros.
function decodeWords(bytes:Uint8Array,stride:number):Uint32Array<ArrayBuffer> {
  if (!(bytes instanceof Uint8Array) || bytes.length % 4) throw Error("Invalid island geometry encoding");
  const count=bytes.length/4,words=new Uint32Array(count);
  for(let i=0;i<count;i++){
    const delta=bytes[i] | bytes[count+i]<<8 | bytes[2*count+i]<<16 | bytes[3*count+i]<<24;
    words[i]=(i>=stride?words[i-stride]:0)+((delta>>>1)^-(delta&1));
  }
  return words;
}

function decodeGeometry<T extends Bytes>(mesh:T) {
  return {...mesh,positions:new Float32Array(decodeWords(mesh.positions,3).buffer),
    normals:new Float32Array(decodeWords(mesh.normals,3).buffer),
    uvs:new Float32Array(decodeWords(mesh.uvs,2).buffer),indices:decodeWords(mesh.indices,1)};
}

export function decodeIslandSector(packet:IslandSectorPacket | CompressedSector):IslandSectorPacket {
  if(packet.format===1)return packet;
  if(packet.format!==2)throw Error("Unknown island sector format");
  return {format:1,id:packet.id,tiles:packet.tiles.map(({index,tile})=>({index,tile:decodeGeometry(tile)})),
    surfaces:Object.fromEntries(Object.entries(packet.surfaces).map(([layer,patches])=>[layer,patches.map(decodeGeometry)]))};
}

export async function readIslandSector(url:URL,signal:AbortSignal,options?:Pick<RequestInit,"priority"|"cache"|"mode">){
  return decodeIslandSector(await readPacket<IslandSectorPacket|CompressedSector>(url,signal,options));
}
