import {roadPaintSurfaceMode,streetSpillSurfaceMode} from "../src/roadPaintDepth.ts";

function depthBias(position:string){
  // Allow for rounding in the world-space view-projection multiply as well
  // as the depth buffer. Road paint (-0.25) sits strictly ahead of street-light
  // spill (-0.125), and spill sits strictly ahead of asphalt/sidewalks at all
  // distances and shallow grazing angles (zero black z-fighting blotches).
  return `if(inst.surfaceGridEnable<-0.06 && inst.surfaceGridEnable>-0.4 && ${position}.w>0. && ${position}.z>0.){
    let eyeClipZ=(camera.viewProjection*vec4<f32>(camera.position,1.)).z;
    let isPaint=inst.surfaceGridEnable<-0.18;
    let scale=select(3.2e-6,5.2e-6,isPaint);
    let maxShift=select(.50,.85,isPaint);
    let bias=min(${position}.w*scale,abs(eyeClipZ)*maxShift/max(${position}.w,.01));
    ${position}.z=max(0.,${position}.z-bias);
  }`.replace(/\s+/g," ");
}

/** Use identical depth in the camera's color, cutout and depth passes. */
export function roadPaintDepth(source:string,shaderStack:boolean){
  const projection="camera.viewProjection*worldPos4;";
  const assignment="out.position="+projection;
  const returned="return "+projection;
  let patched=0;
  const code=source.split(/(?=struct EntityInstance\{)/).map(shader=>{
    const vertex=shader.indexOf("@vertex fn vs");
    if(!shader.startsWith("struct EntityInstance{")||vertex<0)return shader;
    const pass=shader.slice(vertex,shader.indexOf("@fragment",vertex));
    if(!pass.includes("let inst=entityBuffer[realIndex];"))return shader;
    const anchor=shaderStack?assignment:returned;
    if(!pass.includes(anchor))return shader;
    patched++;
    // Older camera pass declarations omit this word from the 112-byte record.
    const layout="shadowReceiverBiasMul:f32,meshId:u32,materialId:u32,}";
    if(!shader.slice(0,shader.indexOf("}")).includes("surfaceGridEnable:f32")){
      if(!shader.includes(layout))throw Error("ForgeNG camera entity layout changed");
      shader=shader.replace(layout,"shadowReceiverBiasMul:f32,surfaceGridEnable:f32,meshId:u32,materialId:u32,}");
    }
    return shader.replace(anchor,shaderStack?anchor+depthBias("out.position"):
      "var paintClip="+projection+depthBias("paintClip")+"return paintClip;");
  }).join("");
  if(patched!==(shaderStack?4:1))throw Error("ForgeNG road paint camera pass layout changed ("+patched+")");
  return code;
}
