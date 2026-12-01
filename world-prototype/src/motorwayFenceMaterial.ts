import type {InstancedMesh} from "forgeng";
declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

/** Opacity is the fraction of a pixel covered by galvanized wire. All texels
 * carry the same metal colour, including empty ones, so filtering a hole into
 * a wire changes its coverage without introducing a coloured fringe. */
export function motorwayFenceMaterial(device:GPUDevice){
  const size=256,levels=9;
  const texture=device.createTexture({label:"A1 boundary mesh",size:[size,size],mipLevelCount:levels,
    format:"rgba8unorm-srgb",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  let hits=new Uint32Array(size*size);
  const wire=(n:number)=>Math.abs(n-Math.round(n));
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    let coverage=0;
    for(let y=0;y<4;y++)for(let x=0;x<4;x++){
      const u=(i+(x+.5)/4)/size,v=(j+(y+.5)/4)/size;
      if(v>.975||v<.013||Math.min(wire(28*u+17*v),wire(28*u-17*v))<=.038)coverage++;
    }
    hits[j*size+i]=coverage;
  }
  for(let mip=0,w=size;w>=1;w/=2,mip++){
    const bytes=new Uint8Array(w*w*4),samples=16*(size/w)**2;
    for(let i=0;i<hits.length;i++)bytes.set([134,147,145,Math.round(255*hits[i]/samples)],4*i);
    device.queue.writeTexture({texture,mipLevel:mip},bytes,{bytesPerRow:w*4},[w,w]);
    if(w===1)break;
    const half=w/2,next=new Uint32Array(half*half);
    for(let j=0;j<half;j++)for(let i=0;i<half;i++){
      const k=2*j*w+2*i;
      next[j*half+i]=hits[k]+hits[k+1]+hits[k+w]+hits[k+w+1];
    }
    hits=next;
  }
  const sampler=device.createSampler({addressModeU:"repeat",addressModeV:"clamp-to-edge",magFilter:"linear",minFilter:"linear",mipmapFilter:"linear",maxAnisotropy:16});
  const view=texture.createView();
  return {destroy:()=>texture.destroy(),apply(mesh:InstancedMesh){
    const mat=mesh.getMaterial() as {setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void;setMetallic(n:number):void;setRoughness(n:number):void};
    mat.setAlbedoTexture(view);mat.setTextureSampler(sampler);mat.setMetallic(.38);mat.setRoughness(.55);
    // Use the depth-tested cutout pass. Its surviving fragments are opaque,
    // so place the threshold above the coverage of the coarsest mip.
    const cutout=mesh as InstancedMesh&{setAlphaCutoff(value:number):void;refreshMaterialBindings():void};
    mesh.setColor(1,1,1,1);
    cutout.setAlphaCutoff(.28);
    cutout.refreshMaterialBindings();
  }};
}
