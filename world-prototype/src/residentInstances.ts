// The pinned ForgeNG direct renderer consumes a dense list of draw indices.
// Its visible-index buffer lets those indices address stable entity records.
const bytesPerEntity = 112;
const wordsPerEntity = bytesPerEntity / 4;

interface DrawGroup {
  mesh: object;
  material: object;
  meshId: number;
  materialId: number;
  instanceCount: number;
  instanceOffset: number;
  indexed: boolean;
}

interface InstanceMesh {
  material: object;
  receiveShadows: boolean;
  shadowReceiverBiasMul: number;
  getAlphaCutoff(): number;
  getBatchColor(): number[];
  getDirtyRange(): {min: number; max: number} | null;
  clearDirtyRange(): void;
  getEntityInstanceData(meshId: number, materialId: number): object;
  getInstanceColors(): Float32Array | undefined;
  getInstanceDataVersion(): number;
  getInstanceMatrices(): Float32Array;
  getSurfaceMode?(): number;
}

interface Staging {
  u32: Uint32Array;
  fillRangeFromInstancedMeshRaw(
    matrices: Float32Array, source: number, target: number, count: number,
    tint: number[], receiveShadows: number, cutoff: number, meshId: number, materialId: number,
    bias: number, colors: Float32Array | undefined, surfaceMode: number,
  ): void;
  writeInstance(index: number, entity: object): void;
}

interface EntityBuffer {
  device: GPUDevice;
  identityVisibleIndices: Uint32Array<ArrayBuffer>;
  visibleIndicesBuffer: GPUBuffer;
  getBuffer(): GPUBuffer;
  getMaxInstances(): number;
  resize(capacity: number): void;
  uploadRange(staging: Staging, first: number, count: number): void;
}

interface RenderOptions {
  getEntityBufferResizeTarget(count: number, capacity: number, device: GPUDevice): number;
  getEntityBufferUploadEpoch(): number;
  setEntityBufferUploadEpoch(epoch: number): void;
  getEntityInstanceStaging(): Staging;
  setEntityInstanceStaging(staging: Staging): void;
}

interface Allocation {
  offset: number;
  capacity: number;
  lastSeen: number;
  uploaded?: {
    count: number;
    version: number;
    meshId: number;
    materialId: number;
    receive: number;
    cutoff: number;
    bias: number;
    mode: number;
    color: number[];
  };
}

interface ResidentBuffer {
  frame: number;
  buffer: GPUBuffer | undefined;
  indexBuffer: GPUBuffer | undefined;
  allocations: Map<object, Allocation>;
  end: number;
  visible: Uint32Array<ArrayBuffer>;
  layout: number[];
}

const residents = new WeakMap<EntityBuffer, ResidentBuffer>();
const retainFrames = 90;

export function restoreForgeInstanceIndices(buffer: EntityBuffer, options: RenderOptions) {
  const state = residents.get(buffer);
  if (!state) return;
  residents.delete(buffer);
  if (state.indexBuffer === buffer.visibleIndicesBuffer && state.layout.length) {
    buffer.device.queue.writeBuffer(buffer.visibleIndicesBuffer, 0,
      buffer.identityVisibleIndices.subarray(0, state.visible.length));
  }
  options.setEntityBufferUploadEpoch(options.getEntityBufferUploadEpoch() + 1);
}

/** Reclaim old ranges without moving any instance that can still be displayed. */
function retireAllocations(state: ResidentBuffer, groups: DrawGroup[]) {
  const visible = new Set(groups.map(group => group.mesh));
  const occupied: Allocation[] = [];
  for (const [mesh, allocation] of state.allocations) {
    if (!visible.has(mesh) && state.frame - allocation.lastSeen > retainFrames) {
      state.allocations.delete(mesh);
    } else {
      occupied.push(allocation);
    }
  }
  occupied.sort((a, b) => a.offset - b.offset);
  const free: {offset: number; end: number}[] = [];
  let end = 0;
  for (const range of occupied) {
    if (end < range.offset) free.push({offset: end, end: range.offset});
    end = range.offset + range.capacity;
  }
  state.end = end;
  return free;
}

function prepareAllocations(state: ResidentBuffer, groups: DrawGroup[], limit: number, slack: boolean) {
  // The same groups can change order or shrink without changing any allocation.
  // Sweep periodically as well as on demand so vanished meshes can be collected.
  if (state.frame % retainFrames !== 0) {
    let fits = true;
    for (const group of groups) {
      const slot = state.allocations.get(group.mesh);
      if (!slot || slot.capacity < group.instanceCount) { fits = false; break; }
      slot.lastSeen = state.frame;
    }
    if (fits) return true;
  }
  // Retire short ranges before looking for reusable space for their replacement.
  for (const group of groups) {
    const allocation = state.allocations.get(group.mesh);
    if (allocation && allocation.capacity < group.instanceCount) state.allocations.delete(group.mesh);
  }
  const free = retireAllocations(state, groups);
  for (const group of groups) {
    let allocation = state.allocations.get(group.mesh);
    if (!allocation) {
      const count = group.instanceCount;
      const preferred = slack && count > 4 ? count + Math.min(16384, Math.ceil(count / 4)) : count;
      const capacity = Math.min(preferred, Math.max(count, limit - state.end));
      const hole = free.find(range => range.end - range.offset >= capacity);
      const offset = hole?.offset ?? state.end;
      if (offset + capacity > limit) return false;
      if (hole) hole.offset += capacity;
      else state.end += capacity;
      allocation = {offset, capacity, lastSeen: state.frame};
      state.allocations.set(group.mesh, allocation);
    }
    allocation.lastSeen = state.frame;
  }
  return true;
}

function writeGroup(staging: Staging, group: DrawGroup, slot: Allocation) {
  const {meshId, materialId, instanceCount: count, indexed} = group;
  const mesh = group.mesh as InstanceMesh;
  if (!indexed) {
    staging.writeInstance(slot.offset, mesh.getEntityInstanceData(meshId, materialId));
    staging.u32[slot.offset * wordsPerEntity + 26] = 1;
    return [slot.offset, slot.offset + 1] as const;
  }
  const version = mesh.getInstanceDataVersion(), dirty = mesh.getDirtyRange();
  const receive = Number(mesh.receiveShadows), cutoff = Math.max(0, mesh.getAlphaCutoff());
  const bias = Math.min(4, Math.max(.5, mesh.shadowReceiverBiasMul));
  const mode = typeof mesh.getSurfaceMode === "function" ? mesh.getSurfaceMode() : ((mesh as unknown as { obalaSurfaceMode?: number }).obalaSurfaceMode ?? 0);
  const color = mesh.getBatchColor();
  const last = slot.uploaded;
  const sameSettings = last && last.meshId === meshId && last.materialId === materialId &&
    last.receive === receive && last.cutoff === cutoff && last.bias === bias && last.mode === mode &&
    color.every((channel, i) => channel === last.color[i]);
  let first = 0, end = count;
  if (sameSettings && last) {
    if (!dirty && last.version === version) first = Math.min(count, last.count);
    else if (dirty) {
      first = Math.min(count, dirty.min, last.count);
      end = last.count < count ? count : Math.min(count, dirty.max + 1);
    }
  }
  if (last && sameSettings && !dirty && last.version===version && last.count===count) return;
  slot.uploaded = {count, version, meshId, materialId, receive, cutoff, bias, mode, color};
  mesh.clearDirtyRange();
  if (end <= first) return;
  const start = slot.offset + first, stop = slot.offset + end;
  staging.fillRangeFromInstancedMeshRaw(mesh.getInstanceMatrices(), first, start, end - first,
    color, receive, cutoff, meshId, materialId, bias, mesh.getInstanceColors(), mode);
  for (let index = start; index < stop; index++) staging.u32[index * wordsPerEntity + 26] = 1;
  return [start, stop] as const;
}

/** Upload only changed entity data. Group order and logical indices still
 * match ForgeNG's original opaque, transparent and off-screen shadow passes. */
export function uploadResidentInstances(
  buffer: EntityBuffer, groups: DrawGroup[], options: RenderOptions,
  createStaging: (capacity: number) => Staging,
) {
  let state = residents.get(buffer);
  if (!state) {
    state = {frame: 0, buffer: undefined, indexBuffer: undefined, allocations: new Map(),
      end: 0, visible: new Uint32Array(0), layout: []};
    residents.set(buffer, state);
    options.setEntityBufferUploadEpoch(options.getEntityBufferUploadEpoch() + 1);
  }
  state.frame++;
  const active = groups.reduce((count, group) => count + group.instanceCount, 0);
  const limit = Math.floor(buffer.device.limits.maxStorageBufferBindingSize / bytesPerEntity);
  if (active > limit) return false;
  if (!prepareAllocations(state, groups, limit, true)) {
    state.allocations.clear();
    if (!prepareAllocations(state, groups, limit, false)) return false;
  }
  let capacity = buffer.getMaxInstances();
  const required = Math.max(active, state.end);
  if (required > capacity) {
    capacity = options.getEntityBufferResizeTarget(required, capacity, buffer.device);
    buffer.resize(capacity);
    options.setEntityInstanceStaging(createStaging(capacity));
  }
  const staging = options.getEntityInstanceStaging();
  if (state.buffer !== buffer.getBuffer()) {
    state.buffer = buffer.getBuffer();
    state.indexBuffer = buffer.visibleIndicesBuffer;
    state.visible = new Uint32Array(capacity);
    state.layout = [];
    for (const slot of state.allocations.values()) slot.uploaded = undefined;
  }
  const layout: number[] = [];
  const changes: (readonly [number, number])[] = [];
  for (const group of groups) {
    const slot = state.allocations.get(group.mesh)!;
    layout.push(slot.offset, group.instanceCount);
    const range = writeGroup(staging, group, slot);
    if (range) changes.push(range);
  }
  changes.sort((a,b) => a[0] - b[0]);
  let first = -1, end = -1;
  for (const [start, stop] of changes) {
    if (start > end) {
      if (first >= 0) buffer.uploadRange(staging, first, end - first);
      first = start;
    }
    end = stop;
  }
  if (first >= 0) buffer.uploadRange(staging, first, end - first);
  if (layout.length !== state.layout.length || layout.some((entry,i) => entry !== state.layout[i])) {
    let index = 0;
    for (let i = 0; i < layout.length; i += 2) {
      const offset = layout[i], count = layout[i + 1];
      for (let entity = 0; entity < count; entity++) state.visible[index++] = offset + entity;
    }
    if (active > 0) buffer.device.queue.writeBuffer(buffer.visibleIndicesBuffer, 0, state.visible.subarray(0, active));
    state.layout = layout;
  }
  return true;
}
