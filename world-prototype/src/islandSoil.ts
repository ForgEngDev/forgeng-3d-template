import {COVER_SIZE, GEO_SIZE} from "./materialAtlas.ts";

export async function readIslandSoil(url: string | URL, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(30000);
  const response = await fetch(new URL("island-soil.bin", url), {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok || !response.body) throw Error("Soil atlas unavailable");
  const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const size = COVER_SIZE * COVER_SIZE * 4;
  if (bytes.length !== size + GEO_SIZE * GEO_SIZE * 8) throw Error("Invalid soil atlas size");
  return {cover: bytes.subarray(0, size), geology: bytes.subarray(size)};
}
