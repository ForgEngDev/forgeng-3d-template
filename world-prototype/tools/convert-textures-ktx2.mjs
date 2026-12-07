/**
 * Batch-convert Obala .webp textures into hardware-compressed .ktx2 (UASTC + mipmaps).
 * Requires Khronos KTX-Software (`ktx` or `toktx`) on PATH:
 *   https://github.com/KhronosGroup/KTX-Software/releases
 *
 * Usage:
 *   node tools/convert-textures-ktx2.mjs [--dry-run]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const dryRun = process.argv.includes("--dry-run");
const roots = [
  path.resolve(import.meta.dirname, "../src/assets"),
  path.resolve(import.meta.dirname, "../../public/materials"),
];

function findEncoder() {
  for (const bin of ["toktx", "ktx"]) {
    try {
      execFileSync(bin, ["--version"], { stdio: "ignore" });
      return bin;
    } catch {}
  }
  return null;
}

function collectWebp(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectWebp(full, out);
    else if (entry.name.endsWith(".webp") && !entry.name.includes("-mips")) out.push(full);
  }
  return out;
}

function isSrgbMap(filePath) {
  const lower = path.basename(filePath).toLowerCase();
  return !(
    lower.includes("normal") ||
    lower.includes("orm") ||
    lower.includes("roughness") ||
    lower.includes("metal") ||
    lower.includes("ao") ||
    lower.includes("height") ||
    lower.includes("finish") ||
    lower.includes("meadow-cover")
  );
}

const files = roots.flatMap((root) => collectWebp(root));
const encoder = findEncoder();
console.log(`Found ${files.length} .webp textures across ${roots.length} roots.`);
if (!encoder) {
  console.error("Neither `toktx` nor `ktx` (Khronos KTX-Software) was found on PATH.");
  console.error("Install KTX-Software from https://github.com/KhronosGroup/KTX-Software/releases and re-run.");
  process.exit(dryRun ? 0 : 1);
}

let converted = 0, skipped = 0;
for (const file of files) {
  const target = file.replace(/\.webp$/i, ".ktx2");
  if (existsSync(target) && statSync(target).mtimeMs >= statSync(file).mtimeMs) {
    skipped++;
    continue;
  }
  const srgb = isSrgbMap(file);
  const args = encoder === "toktx"
    ? ["--t2", "--encode", "uastc", "--uastc_quality", "2", "--zcmp", "18", "--genmipmap",
       "--assign_oetf", srgb ? "srgb" : "linear", target, file]
    : ["create", "--format", srgb ? "R8G8B8A8_SRGB" : "R8G8B8A8_UNORM",
       "--encode", "uastc", "--zstd", "18", "--generate-mipmap", file, target];
  if (dryRun) {
    console.log(`[dry-run] ${encoder} ${args.join(" ")}`);
  } else {
    execFileSync(encoder, args, { stdio: "inherit" });
  }
  converted++;
}
console.log(`Done: ${converted} converted, ${skipped} up-to-date.`);
