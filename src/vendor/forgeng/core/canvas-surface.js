/** Layout is in CSS pixels. Only an intentional resize may apply this size. */
export function measureCanvasSize(canvas, options) {
  const width = Math.max(1, Math.floor(canvas.clientWidth || options.width || globalThis.innerWidth || 1280));
  const height = Math.max(1, Math.floor(canvas.clientHeight || options.height || globalThis.innerHeight || 720));
  const requestedRatio = options.pixelRatio ?? 1;
  const pixelRatio = Math.max(.1, Math.min(requestedRatio === 0 ? globalThis.devicePixelRatio || 1 : requestedRatio, options.maxPixelRatio));
  return {width: Math.max(1, Math.floor(width * pixelRatio)), height: Math.max(1, Math.floor(height * pixelRatio)), pixelRatio};
}

function setCanvasSize(canvas, width, height) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

export function resizeCanvasToLayout(canvas, engine, options) {
  const size = measureCanvasSize(canvas, options);
  engine.resize(size.width, size.height);
  // A platform provider can implement resizing without owning the DOM canvas.
  setCanvasSize(canvas, size.width, size.height);
  return size;
}

export function createCanvasSurfaceReader(canvas, options) {
  // Establish the backing size before the renderer allocates its first attachments.
  const initial = measureCanvasSize(canvas, options);
  setCanvasSize(canvas, initial.width, initial.height);
  return () => {
    // A visibility notification only reports the current surface. Reassigning
    // either canvas attribute here reconfigures the swapchain behind the renderer.
    const physicalWidth = Math.max(1, canvas.width);
    const physicalHeight = Math.max(1, canvas.height);
    const logicalWidth = Math.max(1, canvas.clientWidth || Math.round(physicalWidth / initial.pixelRatio));
    const logicalHeight = Math.max(1, canvas.clientHeight || Math.round(physicalHeight / initial.pixelRatio));
    const doc = canvas.ownerDocument;
    return {logicalWidth, logicalHeight, physicalWidth, physicalHeight, pixelRatio: physicalWidth / logicalWidth,
      visible: !doc || (doc.visibilityState !== "hidden" && !doc.hidden)};
  };
}

export function resizeRenderSurface(core, width, height) {
  width = Math.max(1, width);
  height = Math.max(1, height);
  const canvas = core.canvas;
  if (!core.context || !core.device) {
    setCanvasSize(canvas, width, height);
    return;
  }
  // A host may have resized the backing store before forwarding the request.
  // Color, MSAA and depth attachments are allocated together by the core.
  const color = core.sceneColorTexture;
  if (canvas.width === width && canvas.height === height && color?.width === width && color.height === height) return;
  core.createRenderTargets(width, height, core.msaaSampleCount);
  core.requestSurfaceRecovery("resize");
}
