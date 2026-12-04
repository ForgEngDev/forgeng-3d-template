import {Unpackr} from "msgpackr/unpack";

/** Decode one independently compressed file from the published island. */
export async function readPacket<T>(url: URL, signal: AbortSignal, options?: Pick<RequestInit, "priority" | "cache" | "mode">): Promise<T> {
  const response = await fetch(url, {signal, ...options});
  if (!response.ok || !response.body) throw Error("Island packet HTTP " + response.status);
  const buffer = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  signal.throwIfAborted();
  return new Unpackr().unpack(new Uint8Array(buffer)) as T;
}
