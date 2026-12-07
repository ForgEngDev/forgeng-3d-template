export const API_VERSION = "2.7.0";
export const HUMAN_OUTFITS = Object.freeze(["tshirt", "polo"]);
export const HUMAN_BODY_PARTS = Object.freeze(["skin", "arms", "details", "tshirt", "polo", "straight", "slim"]);
export const HUMAN_GROOMING = Object.freeze(["crop", "swept", "beard", "moustache"]);
export const HUMAN_ASSET_URL = new URL("./male-shared-motion.bin", import.meta.url).href;
export const HUMAN_DETAIL_URL = new URL("./male-studio-motion.bin", import.meta.url).href;
export const HUMAN_FABRICS = Object.freeze({
  cotton: new URL("./studio-cotton.webp", import.meta.url).href,
  denim: new URL("./studio-denim.webp", import.meta.url).href,
});
const surfaceMaps = material => Object.freeze({
  color: new URL(`./${material}-color.webp`, import.meta.url).href,
  finish: new URL(`./${material}-finish.webp`, import.meta.url).href,
});
export const HUMAN_MATERIAL_MAPS = Object.freeze({
  skin: surfaceMaps("skin"),
  cotton: surfaceMaps("cotton"),
  denim: surfaceMaps("denim"),
});
export const HUMAN_GROOM_TEXTURES = Object.freeze({
  crop: new URL("./groom-crop.webp", import.meta.url).href,
  swept: new URL("./groom-swept.webp", import.meta.url).href,
});
export const HUMAN_CATALOG = Object.freeze([
  Object.freeze({kind: "adult-male", clothing: "casual", outfits: HUMAN_OUTFITS, animations: Object.freeze(["walk", "idle"])}),
]);
const idleShared = new Set(["straight", "slim"]);
const fabricParts = new Set(["tshirt", "polo", "straight", "slim"]);

const shirts = ["#718c9a", "#a3a99a", "#ae785e", "#c7bb9e", "#667561", "#6a7992",
  "#8f655c", "#b8b8b5", "#9d8b63", "#57576c", "#54786f", "#a8afb9"];
const trousers = ["#3d4c61", "#566274", "#777263", "#4d4d4d", "#8a7a62", "#46504f", "#545569"];
const skin = ["#eac2ac", "#dcae92", "#c69270", "#b07c58", "#936445", "#795037", "#5f3d2c"];
const hair = ["#30231f", "#3e2e25", "#574135", "#786048", "#9b7854", "#9c9187"];

function linearColor(hex) {
  const tint = [1, 1, 1, 1];
  for (let i = 0; i < 3; i++) {
    const channel = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    tint[i] = channel < .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  }
  return tint;
}

export function getHumanAppearance(seed) {
  let state = seed >>> 0;
  state = Math.imul(state ^ state >>> 16, 0x85ebca6b);
  state = Math.imul(state ^ state >>> 13, 0xc2b2ae35);
  state = (state ^ state >>> 16) >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const color = palette => linearColor(palette[Math.floor(random() * palette.length)]);
  const shirt = color(shirts), trouser = color(trousers), skinColor = color(skin), hairColor = color(hair);
  const haircut = random(), beard = random() < .35;
  return {
    height: 1.62 + .37 * (random() + random()) / 2,
    width: .87 + .26 * random(),
    shirt,
    trousers: trouser,
    skin: skinColor,
    hair: hairColor,
    haircut: haircut < .15 ? "bald" : haircut < .58 ? "crop" : "swept",
    beard,
    moustache: random() < (beard ? .78 : .28),
    outfit: random() < .4 ? "polo" : "tshirt",
  };
}

export async function getHumanAsset(kind = "adult-male", signal) {
  if (kind !== HUMAN_CATALOG[0].kind) throw new RangeError("Unknown humans API asset");
  return readAsset(HUMAN_ASSET_URL, signal);
}

export async function getHumanDetailAsset(signal) {
  const asset = await readAsset(HUMAN_DETAIL_URL, signal);
  if (!asset.walk[0].parts.tshirt.uvs) throw new Error("Missing Humans Studio fabric UVs");
  return asset;
}

async function readAsset(url, signal) {
  const response = await fetch(url, {signal});
  if (!response.ok) throw new Error("Humans API asset returned HTTP " + response.status);
  return decodeHumanAsset(await response.arrayBuffer());
}

export function decodeHumanAsset(bytes) {
  const data = new DataView(bytes);
  let offset = 0;
  const read = (size, getter) => {
    const value = data[getter](offset, true);
    offset += size;
    return value;
  };
  const u16 = () => read(2, "getUint16");
  const u32 = () => read(4, "getUint32");
  const f32 = () => read(4, "getFloat32");
  const magic = data.byteLength >= 22 ? u32() : 0;
  const texturedGroom = magic === 0x35434846;
  const detailed = texturedGroom || magic === 0x34434846;
  if (!detailed && magic !== 0x33434846) throw new Error("Invalid humans API geometry header");
  const walkFrames = u16(), idleFrames = u16(), partCount = u16(), stride = f32(), height = f32(), idleSeconds = f32();
  const poseCount = walkFrames + idleFrames;
  if (walkFrames < 2 || walkFrames > 60 || idleFrames < 2 || idleFrames > 60 ||
    partCount !== HUMAN_BODY_PARTS.length + HUMAN_GROOMING.length ||
    !Number.isFinite(stride) || stride <= 0 || !Number.isFinite(height) || height <= 0 ||
    !Number.isFinite(idleSeconds) || idleSeconds <= 0 ||
    data.byteLength < offset + poseCount * 64) throw new Error("Invalid humans API animation settings");
  const frames = Array.from({length: poseCount}, () => ({parts: {}, head: Float32Array.from({length: 16}, f32)}));
  const grooming = {};

  function geometry(poseCount, hasUv = false) {
    if (offset > data.byteLength - 8) throw new Error("Invalid humans API mesh size");
    const vertexCount = u32(), indexCount = u32();
    const sectionBytes = 2 * indexCount + vertexCount * (4 + (hasUv ? 4 : 0) + 9 * poseCount);
    if (!vertexCount || vertexCount > 65535 || !indexCount || indexCount % 3 || sectionBytes > data.byteLength - offset) {
      throw new Error("Invalid humans API mesh size");
    }
    const indices = Uint32Array.from({length: indexCount}, u16);
    if (indices.some(index => index >= vertexCount)) throw new Error("Invalid humans API mesh index");
    const colors = Float32Array.from({length: vertexCount * 4}, () => data.getUint8(offset++) / 255);
    const uvs = hasUv ? Float32Array.from({length: vertexCount * 2}, () => read(2, "getInt16") / 4096) : undefined;
    return Array.from({length: poseCount}, () => ({
      positions: Float32Array.from({length: vertexCount * 3}, () => read(2, "getInt16") * .0001),
      normals: Float32Array.from({length: vertexCount * 3}, () => data.getInt8(offset++) / 127),
      colors, indices, ...(uvs ? {uvs} : {}), skipTangentGeneration: true,
    }));
  }
  for (const part of HUMAN_BODY_PARTS) {
    const poses = geometry(idleShared.has(part) ? walkFrames + 1 : poseCount, detailed && fabricParts.has(part));
    frames.forEach((frame, index) => { frame.parts[part] = poses[Math.min(index, poses.length - 1)]; });
  }
  for (const part of HUMAN_GROOMING) {
    [grooming[part]] = geometry(1, texturedGroom && (part === "crop" || part === "swept"));
  }
  if (offset !== data.byteLength) throw new Error("Unexpected trailing humans API geometry");
  return {
    walk: frames.slice(0, walkFrames), idle: frames.slice(walkFrames), curb: frames[walkFrames],
    idleSeconds, grooming, stride, height, bytes: data.byteLength,
  };
}

const f32Buf = new Float32Array(1);
const u32Buf = new Uint32Array(f32Buf.buffer);
function f32ToF16(val) {
  f32Buf[0] = val;
  const x = u32Buf[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = ((x >>> 23) & 0xff) - 112;
  const mant = x & 0x7fffff;
  if (exp <= 0) {
    if (exp < -10) return sign;
    const m = (mant | 0x800000) >>> (1 - exp);
    return sign | ((m + 0x1000) >>> 13);
  }
  if (exp >= 31) return sign | 0x7c00;
  return sign | (exp << 10) | ((mant + 0x1000) >>> 13);
}

/**
 * Pack all animation poses of a single body part into an RGBA16Float 2D Vertex Animation Texture.
 * Layout: width <= 1024, rowsPerPose = ceil(vertexCount / width),
 *         height = poses.length * rowsPerPose * 2 + 1 (last row texel 0 stores [rowsPerPose, walkCount, idleCount, 0]).
 */
export function createHumanVatTexture(device, poses, walkCount, idleCount) {
  const vertexCount = poses[0].positions.length / 3;
  const width = Math.min(1024, Math.max(1, vertexCount));
  const rowsPerPose = Math.ceil(vertexCount / width);
  const poseCount = poses.length;
  const height = poseCount * rowsPerPose * 2 + 1;
  const data = new Uint16Array(width * height * 4);
  for (let f = 0; f < poseCount; f++) {
    const pos = poses[f].positions;
    const nrm = poses[f].normals;
    const posRowBase = (2 * f) * rowsPerPose;
    const nrmRowBase = (2 * f + 1) * rowsPerPose;
    for (let v = 0; v < vertexCount; v++) {
      const vx = v % width;
      const vy = (v / width) | 0;
      const pDst = ((posRowBase + vy) * width + vx) * 4;
      const nDst = ((nrmRowBase + vy) * width + vx) * 4;
      const src = v * 3;
      data[pDst] = f32ToF16(pos[src]);
      data[pDst + 1] = f32ToF16(pos[src + 1]);
      data[pDst + 2] = f32ToF16(pos[src + 2]);
      data[pDst + 3] = 0x3c00; // 1.0
      data[nDst] = f32ToF16(nrm[src]);
      data[nDst + 1] = f32ToF16(nrm[src + 1]);
      data[nDst + 2] = f32ToF16(nrm[src + 2]);
      data[nDst + 3] = 0;
    }
  }
  const metaDst = ((height - 1) * width) * 4;
  data[metaDst] = f32ToF16(rowsPerPose);
  data[metaDst + 1] = f32ToF16(walkCount);
  data[metaDst + 2] = f32ToF16(idleCount);
  data[metaDst + 3] = 0;
  const texture = device.createTexture({
    label: "HumansVAT",
    size: [width, height, 1],
    format: "rgba16float",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture },
    data,
    { bytesPerRow: width * 8, rowsPerImage: height },
    [width, height, 1],
  );
  return { texture, view: texture.createView(), width, height, rowsPerPose };
}
