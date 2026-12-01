import type {BlockGround} from "./blockGround.ts";

/** Accumulate horizontal coverage over two subrows. A narrow passage can
 * contribute to a distant texel even when its centre falls outside the lane. */
export function blockGroundMask(surfaces:BlockGround["surfaces"],trail:Uint8Array,left:number,top:number,span:number,size:number){
  const data=new Uint8Array(size*size*4),step=span/size;
  for(let i=0;i<trail.length;i++)data[i*4]=trail[i];
  for(const s of surfaces){
    const channel=s.kind==="service"?3:s.kind==="concrete"?1:2;
    const rowStart=Math.max(0,Math.floor((s.north-top)/step)),rowEnd=Math.min(size,Math.ceil((s.south-top)/step));
    for(let j=rowStart;j<rowEnd;j++)for(const offset of [.25,.75]){
      const y=top+(j+offset)*step;
      let west=Infinity,east=-Infinity;
      for(let k=0;k<s.polygon.length;k++){
        const a=s.polygon[k],b=s.polygon[(k+1)%s.polygon.length];
        if((a[1]>y)===(b[1]>y))continue;
        const x=(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1])-left)/step;
        west=Math.min(west,x);east=Math.max(east,x);
      }
      for(let x=Math.max(0,Math.floor(west));x<Math.min(size,Math.ceil(east));x++){
        const i=(j*size+x)*4+channel,coverage=Math.min(x+1,east)-Math.max(x,west);
        data[i]=Math.min(255,data[i]+Math.round(coverage*128));
      }
    }
  }
  return data;
}
