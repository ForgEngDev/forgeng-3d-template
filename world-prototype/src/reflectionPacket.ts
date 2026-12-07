import {readPacket} from "./islandPacket.ts";
import {REFLECTION_SIZE, type reflectionField} from "./reflectionField.ts";
import type {BakedReflectionGround,ReflectionGround} from "./reflectionGround.ts";

export interface ReflectionPacket {
  field: Pick<ReturnType<typeof reflectionField>, "size" | "data">;
  volumes: Uint8Array<ArrayBuffer>;
  groundUrl?:string;
}

/** Optional high-density samples for the frontage included in this release. */
export async function loadReflectionGround(url:URL,name:unknown,ground:ReflectionGround){
  if(typeof name!=="string"||!/^reflection-ground-[a-f0-9]{20}\.bin$/.test(name))return;
  try{
    const packet=await readPacket<BakedReflectionGround>(new URL(name,url),AbortSignal.timeout(30000));
    ground.setBaked(packet);
  }catch{
    // Procedural sampling continues if the optional packet cannot be loaded.
  }
}

/** A release's reflection atlas is optional. Only accept the layout the shader reads. */
export async function tryBakedReflection<T>(url: URL, upload: (packet: ReflectionPacket) => Promise<T>): Promise<T | undefined> {
  try {
    const packet = await readPacket<ReflectionPacket>(url, AbortSignal.timeout(4000));
    const bytes = REFLECTION_SIZE * REFLECTION_SIZE * 4;
    if (packet?.field?.size !== REFLECTION_SIZE ||
        !(packet.field.data instanceof Uint8Array) || packet.field.data.byteLength !== bytes ||
        !(packet.volumes instanceof Uint8Array) || packet.volumes.byteLength !== bytes) return undefined;
    return await upload(packet);
  } catch {
    return undefined;
  }
}
