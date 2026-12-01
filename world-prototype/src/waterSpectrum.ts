import {random} from "./math.ts";

export const WATER_SPECTRUM_SIZE=128;
let cache:{size:number;data:Uint8Array<ArrayBuffer>}[]|undefined;

/** Stationary directional sea spectrum. RG store the two surface slopes, B the
 * signed displacement and A the local crest envelope. Frequencies are whole
 * cycles on the tile so both values and derivatives wrap without a seam. */
export function waterSpectrum(){
  if(cache)return cache;
  const size=WATER_SPECTRUM_SIZE;
  const rng=random(0x81b74),modes=[];
  let energy=0;
  for(let x=0;x<=12;x++)for(let y=-10;y<=10;y++){
    const radius=Math.hypot(x,y);
    if(radius<2 || radius>13 || (x===0 && y<0))continue;
    const alignment=x/radius;
    const power=Math.exp(-.5*((radius-5.4)/2.8)**2)*(.18+.82*alignment*alignment);
    const amplitude=(.65+.7*rng())*Math.sqrt(power/radius);
    modes.push({x,y,amplitude,phase:rng()*Math.PI*2});energy+=.5*amplitude*amplitude;
  }
  const cos=new Float64Array(size),sin=new Float64Array(size);
  for(let i=0;i<size;i++){const a=2*Math.PI*i/size;cos[i]=Math.cos(a);sin[i]=Math.sin(a);}
  // Separate the two Fourier axes. All modes with the same x frequency
  // share one oscillator across a row; this small bake runs once per page.
  const frequencies=13,rows=new Float64Array(size*frequencies*4);
  for(const mode of modes){
    const amplitude=.28*mode.amplitude/Math.sqrt(energy);
    const ac=amplitude*Math.cos(mode.phase),as=amplitude*Math.sin(mode.phase);
    const gy=2*Math.PI*mode.y/56;
    for(let y=0;y<size;y++){
      const phase=(y*mode.y)&(size-1),k=(y*frequencies+mode.x)*4;
      const c=cos[phase]*ac-sin[phase]*as,s=sin[phase]*ac+cos[phase]*as;
      rows[k]+=c;rows[k+1]+=s;rows[k+2]+=gy*c;rows[k+3]+=gy*s;
    }
  }
  const signed=(value:number)=>Math.round(127.5*(1+Math.max(-1,Math.min(1,value))));
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let h=0,q=0,gx=0,gy=0;
    for(let kx=0;kx<frequencies;kx++){
      const k=(y*frequencies+kx)*4,phase=(x*kx)&(size-1),c=cos[phase],s=sin[phase];
      const quadrature=-s*rows[k]-c*rows[k+1];
      h+=c*rows[k]-s*rows[k+1];q+=quadrature;
      gx+=quadrature*(2*Math.PI/56)*kx;gy-=s*rows[k+2]+c*rows[k+3];
    }
    const k=(y*size+x)*4;
    data[k]=signed(gx);data[k+1]=signed(gy);data[k+2]=signed(h);
    data[k+3]=Math.round(255*Math.min(1,Math.hypot(h,q)));
  }
  const levels=[{size,data}];
  for(let width=size/2;width>=1;width/=2){
    const previous=levels.at(-1)!,next=new Uint8Array(width*width*4);
    for(let y=0;y<width;y++)for(let x=0;x<width;x++)for(let c=0;c<4;c++){
      const k=(2*y*previous.size+2*x)*4+c,down=previous.size*4;
      next[(y*width+x)*4+c]=Math.round(.25*(previous.data[k]+previous.data[k+4]+previous.data[k+down]+previous.data[k+down+4]));
    }
    levels.push({size:width,data:next});
  }
  return cache=levels;
}
