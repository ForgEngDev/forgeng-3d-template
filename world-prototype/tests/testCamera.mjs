// Importing the SDK in Node needs the texture flags normally supplied by WebGPU.
globalThis.GPUTextureUsage??={TEXTURE_BINDING:4,RENDER_ATTACHMENT:16};
const {SceneCamera}=await import("../../src/vendor/forgeng/core/forge-core.esm.js");

export function testCamera(eye,target,{fov=90,aspect=1,near=.1,far=500,up=[0,1,0]}={}) {
  const camera=new SceneCamera();
  camera.setPosition(...eye);
  camera.setTarget(...target);
  camera.setUp(...up);
  camera.setFOV(fov);
  camera.setAspect(aspect);
  camera.setClipping(near,far);
  camera.updateMatrix();
  return camera;
}
