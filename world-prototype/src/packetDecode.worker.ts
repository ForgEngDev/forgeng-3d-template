import {Unpackr} from "msgpackr/unpack";
import {decodeIslandSector} from "./readIslandSector.ts";
import {unpackGzipBody} from "./packetProgress.ts";
import type {IslandSectorPacket} from "./islandSectors.ts";

const unpackr = new Unpackr();

function addMeshBuffers(buffers: Set<ArrayBuffer>, mesh: Record<string, unknown> | undefined) {
  if (!mesh) return;
  for (const value of Object.values(mesh)) {
    if (ArrayBuffer.isView(value) && value.buffer instanceof ArrayBuffer) {
      buffers.add(value.buffer);
    }
  }
}

function measureTransfer(url: string, started: number) {
  const entries = performance.getEntriesByName(url, "resource") as PerformanceResourceTiming[];
  let latest: PerformanceResourceTiming | undefined;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].startTime >= started - 50) {
      latest = entries[i];
      break;
    }
  }
  if (!latest) return undefined;
  const encoded = latest.encodedBodySize || 0;
  const transfer = latest.transferSize;
  const cached = transfer === 0 && encoded > 0;
  return {
    encodedBytes: encoded,
    networkBytes: cached ? 0 : encoded,
    cachedBytes: cached ? encoded : 0,
    cached,
  };
}

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data as
    | {type: "sector"; id: number; url: string; priority?: RequestPriority; maxIdleMs?: number}
    | {type: "models"; id: number; url: string};
  const started = performance.now();
  try {
    if (msg.type === "sector") {
      const idle = msg.maxIdleMs === undefined ? undefined : new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const resetIdle = () => {
        if (!idle) return;
        clearTimeout(timer);
        timer = setTimeout(() => idle.abort(new DOMException("Island packet download timed out", "TimeoutError")), msg.maxIdleMs);
      };
      try {
        resetIdle();
        const response = await fetch(msg.url, {signal: idle?.signal, priority: msg.priority ?? "high"});
        if (!response.ok || !response.body) throw Error("Island packet HTTP " + response.status);
        const raw = await unpackGzipBody(response, idle ? resetIdle : undefined);
        const packet = decodeIslandSector(unpackr.unpack(new Uint8Array(raw)) as Parameters<typeof decodeIslandSector>[0]);
        const buffers = new Set<ArrayBuffer>();
        for (const {tile} of packet.tiles) {
          addMeshBuffers(buffers, tile as unknown as Record<string, unknown>);
        }
        for (const patches of Object.values(packet.surfaces)) {
          if (!patches) continue;
          for (const patch of patches) {
            addMeshBuffers(buffers, patch as unknown as Record<string, unknown>);
          }
        }
        const transfer = measureTransfer(msg.url, started);
        self.postMessage({id: msg.id, ok: true, packet: packet as IslandSectorPacket, transfer}, {transfer: [...buffers]});
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    if (msg.type === "models") {
      const response = await fetch(msg.url, {signal: AbortSignal.timeout(60000), priority: "high"});
      if (!response.ok || !response.body) {
        self.postMessage({id: msg.id, ok: false, error: "Models HTTP " + response.status});
        return;
      }
      const raw = await unpackGzipBody(response, (bytes, total) => {
        self.postMessage({id: msg.id, progress: {bytes, total}});
      });
      const payload = unpackr.unpack(new Uint8Array(raw)) as {
        format: number;
        modelCount: number;
        models?: {
          skins?: {geometry?: Record<string, unknown>; middle?: Record<string, unknown>; distant?: Record<string, unknown>}[];
          entries?: {solid?: Record<string, unknown>; glass?: Record<string, unknown>}[];
        }[];
        finishes?: {
          shells?: {geometry?: Record<string, unknown>}[];
          groups?: {geometry?: Record<string, unknown>}[];
          glass?: {mesh?: Record<string, unknown>}[];
        };
        finishSignedZeros?: [Record<string, number>, string][];
      };
      for (const [owner, key] of payload.finishSignedZeros ?? []) owner[key] = -0;
      delete payload.finishSignedZeros;
      const buffers = new Set<ArrayBuffer>();
      for (const model of payload.models ?? []) {
        for (const skin of model.skins ?? []) {
          addMeshBuffers(buffers, skin.geometry);
          addMeshBuffers(buffers, skin.middle);
          addMeshBuffers(buffers, skin.distant);
        }
        for (const entry of model.entries ?? []) {
          addMeshBuffers(buffers, entry.solid);
          addMeshBuffers(buffers, entry.glass);
        }
      }
      for (const shell of payload.finishes?.shells ?? []) addMeshBuffers(buffers, shell.geometry);
      for (const group of payload.finishes?.groups ?? []) addMeshBuffers(buffers, group.geometry);
      for (const pane of payload.finishes?.glass ?? []) addMeshBuffers(buffers, pane.mesh);
      const transfer = measureTransfer(msg.url, started);
      self.postMessage({id: msg.id, ok: true, payload, transfer}, {transfer: [...buffers]});
    }
  } catch (error) {
    self.postMessage({id: msg.id, ok: false, error: error instanceof Error ? error.message : String(error)});
  }
};
