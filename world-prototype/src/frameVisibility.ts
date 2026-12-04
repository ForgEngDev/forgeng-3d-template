interface VisibilityQueue {
  submitted: object[];
  opaque: object[];
  cutout: object[];
  transparent: object[];
}

interface CullingContext {
  mainFrustumCulling?: boolean;
  frustumPlanes?: ArrayLike<ArrayLike<number>> | null;
}

interface FrameSubmission {
  position: number[];
  planes?: number[][];
  submitted: object[];
  opaque: object[];
  cutout: object[];
  transparent: object[];
}

// Each render is synchronous. Shadow, opaque and transparent stages can ask
// for the same camera's draw lists without running visibility and sorting again.
let frame: WeakMap<VisibilityQueue, FrameSubmission> | undefined;

export function withFrameVisibility(render: () => void) {
  const previous = frame;
  frame = new WeakMap();
  try { render(); }
  finally { frame = previous; }
}

function sameValues<T>(a: ArrayLike<T>, b: ArrayLike<T>) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function reuseMainVisibility(queue: VisibilityQueue, position: ArrayLike<number>, context?: CullingContext) {
  const previous = frame?.get(queue);
  if (!previous || !sameValues(position, previous.position) ||
      !sameValues(queue.submitted, previous.submitted)) return false;
  const planes = context?.mainFrustumCulling ? context.frustumPlanes : undefined;
  if (Boolean(planes) !== Boolean(previous.planes)) return false;
  if (planes && previous.planes) {
    if (planes.length !== previous.planes.length) return false;
    for (let i = 0; i < planes.length; i++) if (!sameValues(planes[i], previous.planes[i])) return false;
  }
  for (const bucket of ["opaque", "cutout", "transparent"] as const) {
    const visible = previous[bucket];
    queue[bucket].length = visible.length;
    for (let i = 0; i < visible.length; i++) queue[bucket][i] = visible[i];
  }
  return true;
}

export function saveMainVisibility(queue: VisibilityQueue, position: ArrayLike<number>, context?: CullingContext) {
  if (!frame) return;
  const planes = context?.mainFrustumCulling && context.frustumPlanes
    ? Array.from(context.frustumPlanes, plane => Array.from(plane)) : undefined;
  frame.set(queue, {position: Array.from(position), planes, submitted: queue.submitted.slice(),
    opaque: queue.opaque.slice(), cutout: queue.cutout.slice(), transparent: queue.transparent.slice()});
}
