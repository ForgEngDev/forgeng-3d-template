import {reflectionVolumes} from "./reflectionVolumes.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import {reflectionField} from "./reflectionField.ts";
import {reflectionAtlasHeight} from "./localReflections.ts";
import panoramaUrl from "./assets/landscape/tropical-cumulus.webp?url";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
export const facadeRoughness=.17317;

export async function cityReflection(device:GPUDevice,region:Region,terrain:Terrain){
  const field=reflectionField(region,terrain);
  return uploadCityReflection(device,field,reflectionVolumes(region,field.left,field.top,field.scale));
}
export async function uploadCityReflection(device:GPUDevice,{data,size}:Pick<ReturnType<typeof reflectionField>,"data"|"size">,volumes:Uint8Array<ArrayBuffer>){
  const w=size*2;
  const response=await fetch(panoramaUrl);
  if(!response.ok)throw Error("Sky panorama "+response.status);
  const sky=await createImageBitmap(await response.blob());
  const canvas=new OffscreenCanvas(w,size),ctx=canvas.getContext("2d")!;
  try{ctx.drawImage(sky,0,0,w,size);}finally{sky.close();}
  // The upper hemisphere panorama is filtered independently. The plan in the
  // lower half is numerical data and is only read with integer texel loads.
  const texture=device.createTexture({label:"City reflection field and sky",size:[w,reflectionAtlasHeight],mipLevelCount:5,
    format:"rgba8unorm",usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
  try{
    for(let i=0;i<5;i++){
      const width=w>>i,height=size>>i;
      const m=new OffscreenCanvas(width,height),g=m.getContext("2d")!;
      g.drawImage(canvas,0,0,width,height);
      device.queue.writeTexture({texture,mipLevel:i},g.getImageData(0,0,width,height).data,{bytesPerRow:width*4},[width,height]);
    }
    device.queue.writeTexture({texture,origin:[0,size]},data,{bytesPerRow:size*4},[size,size]);
    device.queue.writeTexture({texture,origin:[size,size]},volumes,{bytesPerRow:size*4},[size,size]);
    return texture;
  }catch(error){
    texture.destroy();
    throw error;
  }
}
