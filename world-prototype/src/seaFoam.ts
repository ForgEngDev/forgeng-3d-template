import {mix,random,smooth} from "./math.ts";

let cached:{size:number;data:Uint8Array<ArrayBuffer>}[]|undefined;
export function seaFoam(){
  if(cached)return cached;
  const size=256,rng=random(0x76ba3);
  // Both the foam density and its pores must wrap before filtering. The
  // samples outside one tile use the seeds on the opposite side.
  function densityField(count:number){
    const values=Float32Array.from({length:count*count},()=>rng());
    return (u:number,v:number)=>{
      const x=u*count,y=v*count,ix=Math.floor(x),iy=Math.floor(y);
      const left=(ix%count+count)%count,top=(iy%count+count)%count;
      const right=(left+1)%count,bottom=(top+1)%count;
      const fx=smooth(x-ix),fy=smooth(y-iy);
      return mix(mix(values[top*count+left],values[top*count+right],fx),
        mix(values[bottom*count+left],values[bottom*count+right],fx),fy);
    };
  }
  function poreField(count:number){
    const pores=Array.from({length:count*count},()=>({
      x:rng(),y:rng(),radius:.22+.48*rng(),aspect:.83+.34*rng()
    }));
    return (u:number,v:number)=>{
      const x=u*count,y=v*count,ix=Math.floor(x),iy=Math.floor(y);
      let nearest=1;
      for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
        const sx=ix+dx,sy=iy+dz;
        const pore=pores[((sy%count+count)%count)*count+(sx%count+count)%count];
        const rx=(sx+pore.x-x)*pore.aspect,ry=(sy+pore.y-y)/pore.aspect;
        nearest=Math.min(nearest,(rx*rx+ry*ry)/(pore.radius*pore.radius));
      }
      return smooth((nearest-.44)/.56);
    };
  }
  const broad=densityField(5),medium=densityField(13),grain=densityField(37);
  const openings=poreField(9),bubbles=poreField(32),data=new Uint8Array(size*size*2);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size,tau=2*Math.PI;
    const a=u+.034*Math.sin(tau*(2*v+u))+.011*Math.cos(tau*(4*u-3*v));
    const b=v+.031*Math.sin(tau*(2*u-v))+.009*Math.sin(tau*(u+5*v));
    const density=.61*broad(a,b)+.29*medium(a,b)+.10*grain(a,b);
    const raft=smooth((density-.32)/.20),open=openings(a,b);
    const micro=bubbles(a,b),fleck=grain(b+.17,a+.49),k=2*(y*size+x);
    // Red stores the coverage of thicker, perforated foam rafts. Deeper
    // patches partially fill their holes. Green resolves finer wet bubbles.
    data[k]=Math.round(255*raft*mix(open,1,.27*smooth((density-.60)/.18))*(.86+.14*micro));
    data[k+1]=Math.round(255*(.12+.88*micro)*(.57+.43*fleck));
  }
  const levels=[{size,data}];
  for(let width=size/2;width>=1;width/=2){
    const previous=levels[levels.length-1],next=new Uint8Array(width*width*2);
    for(let y=0;y<width;y++)for(let x=0;x<width;x++)for(let c=0;c<2;c++){
      const k=2*(2*y*previous.size+2*x)+c,stride=2*previous.size,p=previous.data;
      next[2*(y*width+x)+c]=Math.round(.25*(p[k]+p[k+2]+p[k+stride]+p[k+stride+2]));
    }
    levels.push({size:width,data:next});
  }
  return cached=levels;
}
