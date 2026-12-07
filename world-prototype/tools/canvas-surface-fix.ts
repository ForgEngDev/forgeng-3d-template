/**
 * 1. Preserve Obala's managed canvas backing store across `visibilitychange` events.
 * 2. Align WebGPU `writeTexture` copySize to 4x4 blocks for BC/ASTC/ETC2 KTX2 mip levels
 *    smaller than 4x4 (2x2 and 1x1), preventing WebGPU from dropping the tail mips to black.
 */
export function fixCanvasSurface(source: string): string {
  const resizeGuard = "this.sceneColorTexture?.width===i&&this.sceneColorTexture.height===r||(";
  const syncReturn = "return e.width!==o&&(e.width=o),e.height!==l&&(e.height=l),{width:o,height:l,pixelRatio:n}";
  const ktx2Write = "r.queue.writeTexture({texture:n,mipLevel:e.level},i,{offset:0,bytesPerRow:e.bytesPerRow,rowsPerImage:e.rowsPerImage},{width:e.width,height:e.height,depthOrArrayLayers:1})";
  if (
    source.split(resizeGuard).length !== 2 ||
    source.split(syncReturn).length !== 2 ||
    source.split(ktx2Write).length !== 2
  ) {
    throw new Error("ForgeNG canvas/KTX2 surface layout changed");
  }
  return source
    .replace(
      resizeGuard,
      "this.canvas.width===i&&this.canvas.height===r&&this.sceneColorTexture?.width===i&&this.sceneColorTexture.height===r||(",
    )
    .replace(
      syncReturn,
      "return e.__obalaManagedSurface?{width:Math.max(1,e.width),height:Math.max(1,e.height),pixelRatio:n}:(e.width!==o&&(e.width=o),e.height!==l&&(e.height=l),{width:o,height:l,pixelRatio:n})",
    )
    .replace(
      ktx2Write,
      "r.queue.writeTexture({texture:n,mipLevel:e.level},i,{offset:0,bytesPerRow:e.bytesPerRow,rowsPerImage:e.rowsPerImage},{width:s?Math.ceil(e.width/4)*4:e.width,height:s?Math.ceil(e.height/4)*4:e.height,depthOrArrayLayers:1})",
    );
}
