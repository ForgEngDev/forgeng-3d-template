import {readPacket} from "./islandPacket.ts";
import {REFLECTION_SIZE, type reflectionField} from "./reflectionField.ts";

export interface ReflectionPacket {
  field: Pick<ReturnType<typeof reflectionField>, "size" | "data">;
  volumes: Uint8Array<ArrayBuffer>;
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
