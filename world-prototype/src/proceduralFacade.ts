import type {GeometryData,StandardMesh} from "forgeng";
import {clamp,mix} from "./math.ts";
import {facades} from "./exteriorMaterials.ts";

export const proceduralFacadeFinish="mineral-render";
export const isFacadeScan=(finish:string)=>(facades as readonly string[]).includes(finish);
export const isSolidFacade=(finish:string)=>isFacadeScan(finish)||finish==="stone-base"||
  finish==="cape-white-render"||finish==="civic-masonry"||finish===proceduralFacadeFinish;

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

const size=256,tileMetres=2.2,levels=1+Math.log2(size);

/** Only the fine grain wraps; the wall's larger variation uses local metres. */
function noise(x:number,y:number,seed:number,period=0){
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const sample=(a:number,b:number)=>{
    if(period){a=(a+period)%period;b=(b+period)%period;}
    const hash=Math.imul(a+seed,0x27d4eb2d)^Math.imul(b+19,0x165667b1);
    return ((Math.imul(hash^(hash>>>15),0x85ebca6b)>>>8)&0xffff)/65535;
  };
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  return mix(mix(sample(ix,iy),sample(ix+1,iy),u),mix(sample(ix,iy+1),sample(ix+1,iy+1),u),v);
}

export function facadeWeathering(geometry:GeometryData):GeometryData{
  if(!geometry.colors)return geometry;
  const colors=new Float32Array(geometry.colors);
  for(let i=0,j=0;i<geometry.positions.length;i+=3,j+=4){
    const x=geometry.positions[i],y=geometry.positions[i+1],z=geometry.positions[i+2];
    const tone=noise(.22*x+.13*z,.28*y+.11*z,37);
    const runnel=noise(.37*x-.29*z,.095*y+.08*z,121);
    const atBase=clamp(1-y/.85,0,1);
    const tint=1+.09*(tone-.5)+.045*(runnel-.5)-.035*atBase;
    colors[j]*=tint;colors[j+1]*=tint;colors[j+2]*=tint;
  }
  return {...geometry,colors};
}

function generateFacade(device:GPUDevice,sidewalk:boolean){
  const color=new Uint8Array(size*size*4),normal=new Uint8Array(color.length),orm=new Uint8Array(color.length);
  const height=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=y*size+x,index=i*4;
    const grain=noise(u*58,v*58,67,58),fine=noise(u*119,v*119,11,119);
    const joint=sidewalk?1-clamp(Math.min(x,y,size-x,size-y)/1.3,0,1):0;
    const tone=.955+.032*grain+.013*fine-.25*joint;
    const ao=.94+.043*grain+.017*fine;
    const rough=.58+.115*grain+.065*fine;
    color.set([(sidewalk?226:255)*tone,(sidewalk?226:252)*tone,(sidewalk?225:246)*tone,255],index);
    orm.set([255*ao,255*rough,0,255],index);
    height[i]=.0028*grain+.00095*fine-.0015*joint;
  }
  const at=(x:number,y:number)=>height[((y+size)%size)*size+(x+size)%size];
  const metresPerStep=tileMetres/size;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(at(x-1,y)-at(x+1,y))/(2*metresPerStep),dy=(at(x,y-1)-at(x,y+1))/(2*metresPerStep);
    const length=Math.hypot(dx,dy,1);
    normal.set([128+127*dx/length,128+127*dy/length,128+127/length,255],(y*size+x)*4);
  }
  const maps=[{name:"base color",format:"rgba8unorm-srgb",pixels:color},
    {name:"normal",format:"rgba8unorm",pixels:normal},{name:"occlusion and roughness",format:"rgba8unorm",pixels:orm}] as const;
  const textures=maps.map(({name,format,pixels})=>{
    const texture=device.createTexture({label:(sidewalk?"Obala concrete sidewalk ":"Obala mineral render ")+name,format,size:[size,size],mipLevelCount:levels,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    let data=pixels;
    for(let level=0,width=size;level<levels;level++,width/=2){
      device.queue.writeTexture({texture,mipLevel:level},data,{bytesPerRow:width*4},[width,width]);
      if(width===1)break;
      const next=new Uint8Array(width*width);
      for(let y=0;y<width/2;y++)for(let x=0;x<width/2;x++)for(let k=0;k<4;k++){
        const i=(y*2*width+x*2)*4+k;
        next[(y*width/2+x)*4+k]=Math.round((data[i]+data[i+4]+data[i+width*4]+data[i+width*4+4])/4);
      }
      data=next;
    }
    return texture;
  });
  const [albedo,relief,roughness]=textures.map(texture=>texture.createView());
  const sampler=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",magFilter:"linear",minFilter:"linear",
    mipmapFilter:"linear",maxAnisotropy:4});
  return {apply(mesh:StandardMesh,metricUvs=true){
    const material=mesh.getMaterial() as {
      setAlbedoTexture(view:GPUTextureView):void;setNormalTexture(view:GPUTextureView):void;
      setAOTexture(view:GPUTextureView):void;setMetallicRoughnessTexture(view:GPUTextureView):void;
      setTextureSampler(sampler:GPUSampler):void;setNormalStrength(x:number):void;
      setAOIntensity(x:number):void;setRoughness(x:number):void;setUvTransform(scale:number[],offset:number[]):void;
    };
    material.setAlbedoTexture(albedo);material.setNormalTexture(relief);
    material.setAOTexture(roughness);material.setMetallicRoughnessTexture(roughness);
    const pitch=tileMetres*(metricUvs?1:.55);
    const target=mesh as StandardMesh & {setSurfaceMode?(mode:number):void;obalaSurfaceMode?:number};
    const surfaceMode=metricUvs?0:2;
    if(typeof target.setSurfaceMode==="function")target.setSurfaceMode(surfaceMode);
    else target.obalaSurfaceMode=surfaceMode;
    material.setTextureSampler(sampler);material.setUvTransform([1/pitch,1/pitch],[0,0]);
    material.setNormalStrength(.78);material.setAOIntensity(.5);material.setRoughness(1);
    (mesh as StandardMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
  },destroy(){textures.forEach(texture=>texture.destroy());}};
}

const materials=new WeakMap<GPUDevice,{facade:ReturnType<typeof generateFacade>;users:number}>();
const sidewalks=new WeakMap<GPUDevice,{facade:ReturnType<typeof generateFacade>;users:number}>();
export const sidewalkConcreteColor="#dce0e1";
export const cityCurbColor="#aab4b9";

/** The opening preview and full renderer can overlap on one device. */
export function acquireFacadeMaterial(device:GPUDevice,finish:"render"|"sidewalk"="render"){
  const cache=finish==="sidewalk"?sidewalks:materials;
  let material=cache.get(device);
  if(!material){material={facade:generateFacade(device,finish==="sidewalk"),users:0};cache.set(device,material);}
  const entry=material;
  entry.users++;
  let released=false;
  return {apply:entry.facade.apply,release(){
    if(released)return;
    released=true;
    if(--entry.users===0){entry.facade.destroy();cache.delete(device);}
  }};
}
