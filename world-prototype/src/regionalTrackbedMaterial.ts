import type {InstancedMesh} from "forgeng";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

/** A 4.30 m by 2.60 m repeat contains four sleepers and their base plates.
 * Filtering the whole bed together keeps the sleeper rhythm stable in motion. */
export function trackbedMips(){
  const size=256,levels:{size:number;data:Uint8Array<ArrayBuffer>}[]=[];
  let rgb=new Float32Array(size*size*3);
  const linear=(byte:number)=>(byte/255)**2.2;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=Math.abs(((i+.5)/size-.5)*4.30),z=((j+.5)/size*4%1-.5)*.65;
    let hash=Math.imul((i>>1)+1,73856093)^Math.imul((j>>1)+3,19349663);
    hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash^=hash>>>16;
    const grain=((hash>>>0)/4294967296-.5)*49+(((i^j)&1)-.5)*9;
    const k=3*(j*size+i),width=.116+.025*Math.exp(-((x-.72)**2)/.035);
    let r=102+grain,g=98+grain,b=92+grain;
    if(x<1.26&&Math.abs(z)<width){
      const aggregate=grain*.26+(z<-.9*width?-18:0);
      r=167+aggregate;g=162+aggregate;b=150+aggregate;
      if(Math.abs(x-.7175)<.14&&Math.abs(z)<.095){r=85+aggregate;g=78+aggregate;b=71+aggregate;}
    }
    rgb[k]=linear(r);rgb[k+1]=linear(g);rgb[k+2]=linear(b);
  }
  for(let w=size;w>=1;w/=2){
    const data=new Uint8Array(4*w*w);
    for(let k=0;k<w*w;k++){
      for(let c=0;c<3;c++)data[k*4+c]=Math.round(255*rgb[k*3+c]**(1/2.2));
      data[k*4+3]=255;
    }
    levels.push({size:w,data});
    if(w===1)break;
    const half=w/2,next=new Float32Array(half*half*3);
    for(let y=0;y<half;y++)for(let x=0;x<half;x++)for(let c=0;c<3;c++){
      const k=3*(2*y*w+2*x)+c;
      next[(y*half+x)*3+c]=(rgb[k]+rgb[k+3]+rgb[k+3*w]+rgb[k+3*w+3])*.25;
    }
    rgb=next;
  }
  return levels;
}

export function regionalTrackbedMaterial(device:GPUDevice){
  const levels=trackbedMips(),texture=device.createTexture({label:"R1 ballast and concrete sleepers",size:[256,256],
    format:"rgba8unorm-srgb",mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  for(const [mipLevel,{size,data}] of levels.entries())device.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:size*4},[size,size]);
  const view=texture.createView(),sampler=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",
    magFilter:"linear",minFilter:"linear",mipmapFilter:"linear",maxAnisotropy:8});
  return {destroy:()=>texture.destroy(),apply(mesh:InstancedMesh){
    const mat=mesh.getMaterial() as {setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(v:GPUSampler):void;
      setMetallic(n:number):void;setRoughness(n:number):void};
    mat.setAlbedoTexture(view);mat.setTextureSampler(sampler);mat.setMetallic(0);mat.setRoughness(.92);
    (mesh as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
  }};
}
