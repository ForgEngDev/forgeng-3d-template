declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

// Each row represents a measured opening fraction. Generate each mip from the
// physical opening area so a distant bay converges to its own glass/wall ratio.
export function bayCoverageMip(size:number){
  const data=new Uint8Array(size*size*4).fill(255);
  for(let y=0;y<size;y++){
    const fraction=(y+.5)/size,left=(1-fraction)*.5*size,right=size-left;
    for(let x=0;x<size;x++){
      const area=Math.max(0,Math.min(right,x+1)-Math.max(left,x));
      data[4*(y*size+x)+3]=Math.round(255*area);
    }
  }
  return data;
}
export function bayCoverageAtlas(device:GPUDevice){
  const size=128,levels=8,texture=device.createTexture({label:"Projected window coverage",size:[size,size],
    mipLevelCount:levels,format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  for(let mipLevel=0;mipLevel<levels;mipLevel++){
    const n=size>>mipLevel;
    device.queue.writeTexture({texture,mipLevel},bayCoverageMip(n),{bytesPerRow:n*4},[n,n]);
  }
  const sampler=device.createSampler({addressModeU:"repeat",addressModeV:"clamp-to-edge",minFilter:"linear",magFilter:"linear",mipmapFilter:"linear"});
  return {texture,view:texture.createView(),sampler};
}
