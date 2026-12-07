import {readPacket,type PacketOptions} from "./islandPacket.ts";
import type {IslandSectorPacket, SectorRenderTile} from "./islandSectors.ts";
import type {PackedSurfaces, SurfacePatch} from "./surfacePatches.ts";
import {deriveTerrainUvs} from "./terrainUvs.ts";

type Bytes = {positions:Uint8Array; normals:Uint8Array; uvs:Uint8Array; indices:Uint8Array};
type Encoded<T> = Omit<T,keyof Bytes> & Bytes;
type EncodedTerrain = Omit<Encoded<SectorRenderTile>,"uvs"> & {uvs?:Uint8Array};
interface CompressedSector {
  format: 2|3;
  id: string;
  tiles: {index:number; tile:EncodedTerrain}[];
  surfaces: Partial<Record<keyof PackedSurfaces, Encoded<SurfacePatch>[]>>;
}

// Each lane stores the same byte of the signed difference from the previous
// vertex's matching component. Restore the original bits, including signed zeros.
export function decodeWords(bytes:Uint8Array,stride:number):Uint32Array<ArrayBuffer> {
  if (!(bytes instanceof Uint8Array) || bytes.length % 4) throw Error("Invalid island geometry encoding");
  const count=bytes.length/4,words=new Uint32Array(count);
  for(let i=0;i<count;i++){
    const delta=bytes[i] | bytes[count+i]<<8 | bytes[2*count+i]<<16 | bytes[3*count+i]<<24;
    words[i]=(i>=stride?words[i-stride]:0)+((delta>>>1)^-(delta&1));
  }
  return words;
}

function decodeGeometry<T extends Omit<Bytes,"uvs"> & {uvs?:Uint8Array}>(mesh:T,deriveUvs=false) {
  const positions=new Float32Array(decodeWords(mesh.positions,3).buffer);
  if(mesh.uvs===undefined&&!deriveUvs)throw Error("Island geometry must include texture coordinates");
  const uvs=mesh.uvs===undefined?deriveTerrainUvs(positions):new Float32Array(decodeWords(mesh.uvs,2).buffer);
  return {...mesh,positions,normals:new Float32Array(decodeWords(mesh.normals,3).buffer),uvs,indices:decodeWords(mesh.indices,1)};
}

export function decodeIslandSector(packet:IslandSectorPacket | CompressedSector):IslandSectorPacket {
  if(packet.format===1)return packet;
  if(packet.format!==2&&packet.format!==3)throw Error("Unknown island sector format");
  return {format:1,id:packet.id,tiles:packet.tiles.map(({index,tile})=>({index,tile:decodeGeometry(tile,packet.format===3)})),
    surfaces:Object.fromEntries(Object.entries(packet.surfaces).map(([layer,patches])=>[layer,patches.map(patch=>decodeGeometry(patch))]))};
}

export async function readIslandSector(url:URL,signal:AbortSignal,options?:PacketOptions){
  return decodeIslandSector(await readPacket<IslandSectorPacket|CompressedSector>(url,signal,options));
}
