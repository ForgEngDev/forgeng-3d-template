import {srgbToLinear} from "../../src/scene/materials.ts";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
const tile=64,side=4,size=tile*side,gutter=4;
function variant(id:string){
  let h=2166136261;
  for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);
  return h>>>0;
}

/** Cushioned UVs leave real gutters on every apartment cell. The last row
 * contains wider paired casements, chosen from the catalog opening width. */
export function windowUV(id:string,u:number,v:number,width:number,roomCode=0):[number,number]{
  const h=variant(id),column=h%side,row=(width>1.05?2:0)+((h>>>6)&1);
  return [roomCode%8+(column*tile+gutter+(u+1)*.5*(tile-2*gutter))/size,
    Math.floor(roomCode/8)+(row*tile+gutter+(1-v)*.5*(tile-2*gutter))/size];
}

export function windowMips(){
  const base=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const c=Math.floor(i/tile),r=Math.floor(j/tile);
    const x=Math.max(0,Math.min(1,(i%tile-gutter+.5)/(tile-2*gutter)));
    const y=Math.max(0,Math.min(1,(j%tile-gutter+.5)/(tile-2*gutter)));
    // Interior daylight and fabric only. The room moves behind the casement
    // with the observer; sky and street reflections stay on the outer pane.
    const light=.68+.28*(1-y)+.08*Math.cos((x+.15*r)*Math.PI);
    const warmth=(c+2*r)%3;
    let color=[(76+6*warmth)*light,(77+2*warmth)*light,(76-4*warmth)*light];
    const curtain=c===0?x<.16+.035*r||x>.88:c===3 && x>.66+.035*r;
    const blind=(c===1||r===1) && y<.21+.08*c;
    if(curtain){
      const pleat=.84+.16*Math.sin(57*x);
      color=[155*pleat,147*pleat,131*pleat];
    }else if(blind){
      const slat=.86+.14*Math.cos(113*y);
      color=[150*slat,148*slat,134*slat];
    }
    const k=(j*size+i)*4;for(let a=0;a<3;a++)base[k+a]=Math.round(color[a]);
    // Coverage uses [192,255] so even the open pane is solid to the opaque
    // proxy depth pass. The clear near pane decodes it only for compositing.
    base[k+3]=curtain||blind?255:192;
  }
  const levels=[{size,data:base}];
  for(let n=size/2;n>=1;n/=2){
    const parent=levels.at(-1)!.data,data=new Uint8Array(n*n*4);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=4*(j*n+i),p=4*(2*j*n*2+2*i);
      for(let c=0;c<3;c++){
        const linear=[p,p+4,p+n*8,p+n*8+4].reduce((s,o)=>s+srgbToLinear(parent[o+c]/255),0)/4;
        data[k+c]=Math.round(255*(linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055));
      }
      data[k+3]=Math.round((parent[p+3]+parent[p+7]+parent[p+n*8+3]+parent[p+n*8+7])/4);
    }
    levels.push({size:n,data});
  }
  return levels;
}

export function windowAtlas(device:GPUDevice){
  const levels=windowMips();
  const texture=device.createTexture({label:"Apartment and office glazing",size:[size,size],format:"rgba8unorm-srgb",
    mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  for(const [mipLevel,{size:n,data}] of levels.entries())device.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:n*4},[n,n]);
  return {texture,view:texture.createView(),sampler:device.createSampler({addressModeU:"repeat",addressModeV:"repeat",minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4})};
}
