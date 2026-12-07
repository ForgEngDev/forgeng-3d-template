import {reflectionVolumes} from "./reflectionVolumes.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import {reflectionExtent,reflectionField} from "./reflectionField.ts";
import {reflectionAtlasHeight} from "./localReflections.ts";
import panoramaUrl from "./assets/landscape/tropical-cumulus.webp?url";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
export const facadeRoughness=.17317;

let skyPanoramaBlob:Promise<Blob>|undefined;

/** Start fetching the reflection sky panorama early so it overlaps with geometry setup. */
export function prefetchSkyPanorama(){
  skyPanoramaBlob??=fetch(panoramaUrl).then(response=>{
    if(!response.ok)throw Error("Sky panorama "+response.status);
    return response.blob();
  }).catch(error=>{
    skyPanoramaBlob=undefined;
    throw error;
  });
  return skyPanoramaBlob;
}

const cornerParcels=new Set(["G2","D3","G4","D1"]);

/** Reuse the baked 512² terrain+road+city raster and only patch the 4 avenue-corner
 * sites + oriented volumes instead of re-sampling 16,384 terrain heights on startup. */
export async function uploadBakedCityReflection(
  device:GPUDevice,
  region:Region,
  bakedField:Pick<ReturnType<typeof reflectionField>,"data"|"size">,
  bakedVolumes:Uint8Array<ArrayBuffer>,
  cornersFitted:boolean,
){
  if(!cornersFitted)return uploadCityReflection(device,bakedField,bakedVolumes);
  const {size,scale,left,top}=reflectionExtent(region);
  const data=new Uint8Array(bakedField.data);
  const clamp=(k:number)=>Math.max(0,Math.min(size-1,k));
  const heights=region.models.map(m=>m.skyline.reduce((max,p)=>Math.max(max,p.center[1]+p.size[1]/2),0));
  region.sites.forEach((site,id)=>{
    if(!site.civicParcel || !cornerParcels.has(site.civicParcel))return;
    const [cx,cy,cz]=site.origin,m=region.models[site.model],r=Math.hypot(m.width,m.depth)/2;
    const cs=Math.cos(site.yaw),sn=Math.sin(site.yaw);
    const x0=cx-r,z0=cz-r,x1=cx+r,z1=cz+r;
    if(x1<left||z1<top||x0>=left+scale*size||z0>=top+scale*size)return;
    for(let j=clamp(Math.floor((z0-top)/scale));j<=clamp(Math.floor((z1-top)/scale));j++)
      for(let i=clamp(Math.floor((x0-left)/scale));i<=clamp(Math.floor((x1-left)/scale));i++){
        const x=left+(i+.5)*scale,z=top+(j+.5)*scale;
        const dx=x-cx,dz=z-cz;
        if(Math.abs(dx*cs+dz*sn)>m.width/2||Math.abs(dz*cs-dx*sn)>m.depth/2)continue;
        const k=4*(j*size+i);
        data[k]=Math.min(255,Math.max(0,Math.round(cy+32)));
        data[k+1]=Math.min(255,Math.ceil(heights[site.model]/3));
        data[k+2]=95+10*site.model;
        data[k+3]=1+id%254;
      }
  });
  return uploadCityReflection(device,{data,size},reflectionVolumes(region,left,top,scale));
}

export async function cityReflection(device:GPUDevice,region:Region,terrain:Terrain){
  const field=reflectionField(region,terrain);
  return uploadCityReflection(device,field,reflectionVolumes(region,field.left,field.top,field.scale));
}
export async function uploadCityReflection(device:GPUDevice,{data,size}:Pick<ReturnType<typeof reflectionField>,"data"|"size">,volumes:Uint8Array<ArrayBuffer>){
  const w=size*2;
  const sky=await createImageBitmap(await prefetchSkyPanorama());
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
