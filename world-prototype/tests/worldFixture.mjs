import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deserialize, serialize } from "node:v8";
import { generateRegionalWorld, generateWorld } from "../src/world.ts";

const memory = new Map();

function cacheFile(kind, settings) {
  const dir = process.env.OBALA_TEST_CACHE_DIR;
  if (!dir) return null;
  const normalized = settings && Object.keys(settings).length > 0 ? settings : {};
  const key = JSON.stringify(
    Object.keys(normalized)
      .sort()
      .map((k) => [k, normalized[k]]),
  );
  const hash = createHash("sha1").update(kind + ":" + key).digest("hex").slice(0, 16);
  return path.join(dir, `${kind}-${hash}.v8`);
}

function loadOrCompute(kind, settings, compute) {
  const file = cacheFile(kind, settings);
  if (file && existsSync(file)) {
    return deserialize(readFileSync(file));
  }
  const memKey = kind + ":" + JSON.stringify(settings ?? {});
  if (memory.has(memKey)) {
    return deserialize(memory.get(memKey));
  }
  const value = compute(settings);
  const encoded = serialize(value);
  if (file) {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
    writeFileSync(tmp, encoded);
    try {
      renameSync(tmp, file);
    } catch {
      // Another worker won the race and wrote the exact same deterministic fixture.
    }
  } else {
    memory.set(memKey, encoded);
  }
  return value;
}

export function cachedWorld(settings) {
  return loadOrCompute("world", settings, generateWorld);
}

export function cachedRegionalWorld(settings) {
  return loadOrCompute("regional", settings, generateRegionalWorld);
}
