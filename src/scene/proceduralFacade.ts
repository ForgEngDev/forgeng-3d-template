/** Procedural mineral plaster/render PBR maps ported directly from Obala (`world-prototype/src/proceduralFacade.ts`). */
declare const GPUTextureUsage: { TEXTURE_BINDING: number; COPY_DST: number };
const SIZE = 256;
const LEVELS = 1 + Math.log2(SIZE);
const TILE_METRES = 2.2;

function noise(x: number, y: number, seed: number, period = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sample = (a: number, b: number) => {
    if (period) { a = ((a % period) + period) % period; b = ((b % period) + period) % period; }
    const hash = Math.imul(a + seed, 0x27d4eb2d) ^ Math.imul(b + 19, 0x165667b1);
    return ((Math.imul(hash ^ (hash >>> 15), 0x85ebca6b) >>> 8) & 0xffff) / 65535;
  };
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const lo = sample(ix, iy) * (1 - u) + sample(ix + 1, iy) * u;
  const hi = sample(ix, iy + 1) * (1 - u) + sample(ix + 1, iy + 1) * u;
  return lo * (1 - v) + hi * v;
}

export interface ProceduralMaps {
  maps: { view: GPUTextureView; sampler: GPUSampler }[];
  metres: readonly [number, number];
}

const cache = new WeakMap<GPUDevice, ProceduralMaps>();

export function acquireMineralFacadeMaps(device: GPUDevice): ProceduralMaps {
  const existing = cache.get(device);
  if (existing) return existing;

  const color = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(color.length);
  const orm = new Uint8Array(color.length);
  const height = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE, i = y * SIZE + x, index = i * 4;
      const grain = noise(u * 58, v * 58, 67, 58);
      const fine = noise(u * 119, v * 119, 11, 119);
      const tone = 0.955 + 0.032 * grain + 0.013 * fine;
      const ao = 0.94 + 0.043 * grain + 0.017 * fine;
      const rough = 0.58 + 0.115 * grain + 0.065 * fine;
      color.set([255 * tone, 252 * tone, 246 * tone, 255], index);
      orm.set([255 * ao, 255 * rough, 0, 255], index);
      height[i] = 0.0028 * grain + 0.00095 * fine;
    }
  }

  const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  const metresPerStep = TILE_METRES / SIZE;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) / (2 * metresPerStep);
      const dy = (at(x, y - 1) - at(x, y + 1)) / (2 * metresPerStep);
      const length = Math.hypot(dx, dy, 1);
      normal.set([128 + 127 * dx / length, 128 + 127 * dy / length, 128 + 127 / length, 255], (y * SIZE + x) * 4);
    }
  }

  const specs = [
    { name: 'base color', format: 'rgba8unorm-srgb' as GPUTextureFormat, pixels: color },
    { name: 'normal', format: 'rgba8unorm' as GPUTextureFormat, pixels: normal },
    { name: 'occlusion and roughness', format: 'rgba8unorm' as GPUTextureFormat, pixels: orm },
  ];

  const sampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });

  const maps = specs.map(({ name, format, pixels }) => {
    const texture = device.createTexture({
      label: 'Obala mineral render ' + name,
      format,
      size: [SIZE, SIZE],
      mipLevelCount: LEVELS,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    let data = pixels;
    for (let level = 0, width = SIZE; level < LEVELS; level++, width /= 2) {
      device.queue.writeTexture({ texture, mipLevel: level }, data, { bytesPerRow: width * 4 }, [width, width]);
      if (width === 1) break;
      const next = new Uint8Array(width * width);
      for (let y = 0; y < width / 2; y++) {
        for (let x = 0; x < width / 2; x++) {
          for (let k = 0; k < 4; k++) {
            const idx = (y * 2 * width + x * 2) * 4 + k;
            next[(y * width / 2 + x) * 4 + k] = Math.round(
              (data[idx] + data[idx + 4] + data[idx + width * 4] + data[idx + width * 4 + 4]) / 4,
            );
          }
        }
      }
      data = next;
    }
    return { view: texture.createView(), sampler };
  });

  const result: ProceduralMaps = { maps, metres: [TILE_METRES, TILE_METRES] };
  cache.set(device, result);
  return result;
}
