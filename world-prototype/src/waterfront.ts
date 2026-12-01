import type {XZ,Road} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";

/** Reserve open shore and sample planting beyond outward-facing block edges. */
export function reserveWaterfront(fronts:Road[],streets:Road[],t:Terrain,reserves:XZ[][],trees:XZ[]){
  const roadClear=corridorDistance(streets,12);
  const ends:XZ[]=[];
  const above=(p:XZ)=>t.base(...p)-t.waterLevel(...p);
  function reserve(a:XZ,b:XZ,width:number){
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<.1)return;
    const steps=Math.ceil(len/4);
    let last=t.base(...a);
    for(let n=1;n<=steps;n++){
      const f=n/steps,p:XZ=[a[0]+dx*f,a[1]+dz*f],y=t.base(...p);
      if(above(p)<.85 || Math.abs(y-last)>.18*len/steps+.08 || roadClear(...p)<1.15)return;
      last=y;
    }
    const x=dz*width/(len*2),z=-dx*width/(len*2);
    reserves.push([[a[0]+x,a[1]+z],[b[0]+x,b[1]+z],[b[0]-x,b[1]-z],[a[0]-x,a[1]-z]]);
  }
  for(const r of fronts){
    const [a,b]=r.points,dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    const ux=dx/len,uz=dz/len,steps=Math.max(2,Math.round(len/11));
    let previous:XZ|undefined;
    for(let n=0;n<=steps;n++){
      const fraction=(n+.18)/(steps+.36);
      const pos=(offset:number):XZ=>[a[0]+dx*fraction+uz*offset,a[2]+dz*fraction-ux*offset];
      let shore=12;
      while(shore<166 && above(pos(shore))>.65)shore+=4;
      if(shore>=166 || shore<22){previous=undefined;continue;}
      const p=pos(shore-9);
      if(above(p)<1 || roadClear(...p)<3.5){previous=undefined;continue;}
      if(previous && Math.hypot(p[0]-previous[0],p[1]-previous[1])<26)reserve(previous,p,3.4);
      if(n===Math.floor(steps/2))reserve(pos(r.width/2+1.5),p,2.3);
      if(n===0 || n===steps)ends.push(p);
      if(n%3===1)trees.push(pos(shore-13));
      previous=p;
    }
  }
  for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){
    const a=ends[i],b=ends[j],len=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(len>2 && len<24)reserve(a,b,3.4);
  }
}

