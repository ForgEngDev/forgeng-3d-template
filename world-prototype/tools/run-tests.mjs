import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { cachedRegionalWorld, cachedWorld } from "../tests/worldFixture.mjs";

const cacheDir = mkdtempSync(path.join(os.tmpdir(), "obala-test-cache-"));
process.env.OBALA_TEST_CACHE_DIR = cacheDir;

try {
  // Pre-warm the two default deterministic fixtures once so parallel test
  // processes load them in milliseconds instead of recomputing them 8+ times.
  const t0 = Date.now();
  cachedWorld();
  cachedRegionalWorld({});
  const warmSec = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[test-runner] Pre-warmed default world & regional fixtures in ${warmSec}s`);

  const args = process.argv.slice(2);
  const testArgs = args.length ? args : ["tests/*.test.mjs"];
  const result = spawnSync(process.execPath, ["--test", ...testArgs], {
    stdio: "inherit",
    env: { ...process.env, OBALA_TEST_CACHE_DIR: cacheDir },
  });
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}
