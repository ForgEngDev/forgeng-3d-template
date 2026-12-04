import type {IslandSectorEntry} from "./islandSectors.ts";

interface GroundTransfer {
  name: string;
  start: number;
  end: number;
  networkBytes: number;
  bodyBytes: number;
}

/** Send only confirmed same-origin transfers; use a common clock for window and worker. */
export function groundTransferSnapshot(url: URL): GroundTransfer[] {
  const prefix = url.origin + "/";
  const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  return entries.filter(r => r.name.startsWith(prefix) && r.encodedBodySize > 0 &&
    (!r.responseStatus || r.responseStatus === 200 || r.responseStatus === 304) &&
    r.responseStart > 0 && r.responseEnd >= r.responseStart).map(r => ({
    name: r.name,
    start: performance.timeOrigin + r.responseStart,
    end: performance.timeOrigin + r.responseEnd,
    // A cached resource can report its full body size after a header-only revalidation.
    networkBytes: Math.min(r.encodedBodySize, r.transferSize),
    bodyBytes: r.decodedBodySize || r.encodedBodySize,
  }));
}

/** Compare the remaining release transfer with the measured 85 s of procedural generation. */
export function preferCachedGround(url: URL, sectors: Pick<IslandSectorEntry, "url" | "bytes">[],
  transfers: GroundTransfer[], since: number, connection?: {saveData?: boolean; effectiveType?: string}) {
  if (connection?.saveData) return true;
  const complete = new Map(transfers.map(r => [r.name, r.bodyBytes]));
  const missingBytes = sectors.reduce((total, sector) => {
    const file = new URL(sector.url, url);
    const available = /-[a-f0-9]{20}\.bin$/.test(file.pathname) && complete.get(file.href) === sector.bytes;
    return available ? total : total + sector.bytes;
  }, 0);
  if (!missingBytes) return false;

  const downloads = transfers.filter(r => r.end >= since && r.end > r.start && r.networkBytes >= 16384)
    .sort((a, b) => a.start - b.start);
  let bytes = 0, activeMs = 0, lastEnd = 0;
  const activeUntil = new Map<string, number>();
  for (const r of downloads) {
    // Browsers can coalesce simultaneous requests for the same file across contexts.
    if (r.start >= (activeUntil.get(r.name) ?? 0)) bytes += r.networkBytes;
    activeUntil.set(r.name, Math.max(activeUntil.get(r.name) ?? 0, r.end));
    activeMs += Math.max(0, r.end - Math.max(r.start, lastEnd));
    lastEnd = Math.max(lastEnd, r.end);
  }
  if (bytes < 1024 * 1024) return ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "");
  return missingBytes * activeMs / bytes > 85000;
}
