declare const GPUTextureUsage: { TEXTURE_BINDING: number; COPY_DST: number };

export interface GlassReflectionMap {
  texture: GPUTexture;
  view: GPUTextureView;
  sampler: GPUSampler;
}

/** Upload the photographic sky panorama (alpine-clouds.webp) as a mipmapped 2D texture
 * for the Obala glass optics WGSL reflection shader. */
export async function uploadGlassReflection(device: GPUDevice, url: string): Promise<GlassReflectionMap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Glass reflection sky: ' + response.status);
  const sky = await createImageBitmap(await response.blob());
  const w = 1024, h = 512, mips = 5;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  try { ctx.drawImage(sky, 0, 0, w, h); } finally { sky.close(); }

  const texture = device.createTexture({
    label: 'Obala glass sky reflection',
    size: [w, h],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  });

  for (let i = 0; i < mips; i++) {
    const mw = w >> i, mh = h >> i;
    const c = new OffscreenCanvas(mw, mh);
    const g = c.getContext('2d')!;
    g.drawImage(canvas, 0, 0, mw, mh);
    device.queue.writeTexture(
      { texture, mipLevel: i },
      g.getImageData(0, 0, mw, mh).data,
      { bytesPerRow: mw * 4 },
      [mw, mh],
    );
  }

  const sampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  return { texture, view: texture.createView(), sampler };
}
