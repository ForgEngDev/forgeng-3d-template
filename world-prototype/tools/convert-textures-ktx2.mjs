/**
 * Batch-convert Obala 3D .webp textures into hardware-compressed .ktx2 (UASTC + Zstd + mipmaps).
 * Requires Khronos KTX-Software (`ktx`) and Python Pillow (`PIL`) for WebP decoding.
 *
 * Usage:
 *   node tools/convert-textures-ktx2.mjs [--dry-run] [--all]
 */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const dryRun = process.argv.includes("--dry-run");
const convertAll = process.argv.includes("--all");
const forceAll = process.argv.includes("--force");
const forceLinear = process.argv.includes("--force-linear");

const ACTIVE_MATERIAL_IDS = [
  "thxkdinl",  // floor
  "vlznbajfw", // roof timber
  "umekaebfw", // terrace & wet tiles
  "wckscdz",   // utility floor
  "uekndggo",  // roof 1
  "tlolfgwfw", // roof 2
  "uekoaezo",  // roof 3
  "tk4gcgldy", // roof 4
  "uizjbdpew", // civic pavers
];

// maskedAtlas textures use copyExternalImageToTexture for custom mip sheets (must stay uncompressed).
const SKIP_BASENAMES = new Set([
  "hornbeam-canopy-color.webp",
  "woodland-crowns.webp",
  "botanical.webp",
]);

const roots = [
  path.resolve(import.meta.dirname, "../src/assets/asphalt"),
  path.resolve(import.meta.dirname, "../src/assets/landscape"),
  ...(convertAll
    ? [path.resolve(import.meta.dirname, "../../public/materials")]
    : ACTIVE_MATERIAL_IDS.map((id) => path.resolve(import.meta.dirname, "../../public/materials", id))),
];

function findKtx() {
  const candidates = [
    "ktx",
    "C:\\Program Files\\KTX-Software\\bin\\ktx.exe",
  ];
  for (const bin of candidates) {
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
    else if (
      entry.name.endsWith(".webp") &&
      !entry.name.includes("-mips") &&
      !SKIP_BASENAMES.has(entry.name)
    ) {
      out.push(full);
    }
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
const ktxBin = findKtx();
console.log(`Found ${files.length} active 3D .webp textures (${convertAll ? "all" : "active Obala set"}).`);
if (!ktxBin) {
  console.error("`ktx` (Khronos KTX-Software) was not found on PATH or C:\\Program Files\\KTX-Software\\bin\\ktx.exe.");
  process.exit(dryRun ? 0 : 1);
}

const todo = [];
let skipped = 0;
for (const file of files) {
  const target = file.replace(/\.webp$/i, ".ktx2");
  const srgb = isSrgbMap(file);
  const mustConvert = forceAll || (forceLinear && !srgb);
  if (!mustConvert && existsSync(target) && statSync(target).mtimeMs >= statSync(file).mtimeMs) {
    skipped++;
    continue;
  }
  todo.push({ file, target, srgb });
}

if (dryRun) {
  for (const item of todo) {
    console.log(`[dry-run] ${item.srgb ? "SRGB " : "UNORM"} ${path.relative(process.cwd(), item.file)} -> .ktx2`);
  }
  console.log(`Dry-run: ${todo.length} to convert, ${skipped} up-to-date.`);
  process.exit(0);
}

const concurrency = Math.max(2, Math.min(6, os.cpus().length - 1));
let nextIndex = 0;
let converted = 0;
let totalWebpBytes = 0;
let totalKtx2Bytes = 0;

async function worker(workerId) {
  while (true) {
    const idx = nextIndex++;
    if (idx >= todo.length) break;
    const { file, target, srgb } = todo[idx];
    const tmpPng = path.join(os.tmpdir(), `obala_ktx2_${process.pid}_${workerId}_${idx}.png`);
    try {
      await execFileAsync("python", [
        "-c",
        "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGBA').save(sys.argv[2], 'PNG')",
        file,
        tmpPng,
      ]);
      await execFileAsync(ktxBin, [
        "create",
        "--format", srgb ? "R8G8B8A8_SRGB" : "R8G8B8A8_UNORM",
        "--assign-tf", srgb ? "srgb" : "linear",
        "--encode", "uastc",
        "--zstd", "18",
        "--generate-mipmap",
        tmpPng,
        target,
      ]);
      // KTX-Software 4.4.x sets DFD bytesPlane0=16 even with Zstd supercompression;
      // the KTX2 spec requires bytesPlane0=0 when supercompressionScheme != 0.
      const ktxBytes = Buffer.from(await import("node:fs").then((m) => m.readFileSync(target)));
      const dfdOff = ktxBytes.readUInt32LE(48);
      if (ktxBytes.readUInt32LE(44) !== 0 && ktxBytes[dfdOff + 20] !== 0) {
        ktxBytes[dfdOff + 20] = 0;
        (await import("node:fs")).writeFileSync(target, ktxBytes);
      }
      totalWebpBytes += statSync(file).size;
      totalKtx2Bytes += statSync(target).size;
      converted++;
      if (converted % 10 === 0 || converted === todo.length) {
        console.log(`Converted ${converted}/${todo.length}...`);
      }
    } finally {
      if (existsSync(tmpPng)) rmSync(tmpPng, { force: true });
    }
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, todo.length)) }, (_, i) => worker(i)));
console.log(
  `Done: ${converted} converted, ${skipped} up-to-date. ` +
  `WebP ${(totalWebpBytes / 1048576).toFixed(1)} MiB -> KTX2 ${(totalKtx2Bytes / 1048576).toFixed(1)} MiB (GPU VRAM ~4x smaller!).`,
);
