import {rgb} from "../../src/scene/materials.ts";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
export const curtainFinish="filtered-curtain";
export const landmarkFinish="filtered-landmark";
// Daylit tinted glass, opaque shadow-box spandrel and anodised aluminium.
// The weather face and its mip atlas use the same island material samples.
export const townCurtainWall={glass:"#7a8b93",spandrel:"#4d595c",metal:"#758184"};

/** Integrate the physical area of spandrel, cap and glass in each texel in
 * linear light. The 1×1 mip is the same facade's average at island scale. */
export function curtainMips(landmark:boolean){
  const band=landmark?.84/4:.16,cap=landmark?.06/1.8:.054/1.7;
  const glass=rgb(townCurtainWall.glass),metal=rgb(townCurtainWall.metal),trim=rgb(townCurtainWall.spandrel);
  const levels:{size:number;data:Uint8Array<ArrayBuffer>}[]=[];
  for(let size=64;size>=1;size/=2){
    const data=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const horizontal=Math.min(1,Math.max(0,band*size-y));
      const vertical=Math.min(1,Math.max(0,cap*size-x))*(1-horizontal);
      const k=(y*size+x)*4;
      for(let c=0;c<3;c++){
        const linear=horizontal*trim[c]+vertical*metal[c]+(1-horizontal-vertical)*glass[c];
        data[k+c]=Math.round(255*(linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055));
      }
      data[k+3]=255;
    }
    levels.push({size,data});
  }
  return levels;
}

export function curtainAtlas(device:GPUDevice,landmark:boolean){
  const levels=curtainMips(landmark);
  const texture=device.createTexture({label:"Curtain wall repeat",size:[64,64],format:"rgba8unorm-srgb",
    mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  for(const [mipLevel,{size,data}] of levels.entries()){
    device.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:size*4},[size,size]);
  }
  const sampler=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",magFilter:"linear",
    minFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4});
  return {texture,view:texture.createView(),sampler};
}
