// Shared CPU/WGSL uniform capacity. Reserve one slot for the sun.
// 128 lights occupy 16,400 bytes, within the WebGPU uniform binding limit.
export const FORGENG_LIGHT_CAPACITY = 128;
