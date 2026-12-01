import type {RiverStation} from "./watershed.ts";
import {clamp,mix,smooth} from "./math.ts";

interface Reach {
  a:RiverStation;b:RiverStation;dx:number;dz:number;length2:number;
  ax:number;az:number;bx:number;bz:number;
  influence:number;resolution:number;
}
const cellSize=64;
const key=(x:number,z:number)=>Math.floor(z/cellSize)*1024+Math.floor(x/cellSize);

/** These cross sections survive the smoothing of the large erosion field.
 * Resolve their shape only inside the channel, in real world metres. */
export function riverBed(channels:RiverStation[][],bankSupport:(x:number,z:number)=>number){
  const cells=new Map<number,Reach[]>();
  for(const path of channels){
    const tangents=path.map((_,i)=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      return [dx/len,dz/len];
    });
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.z-a.z;
      const width=Math.max(a.width,b.width);
      const influence=2.8*width+14;
      const resolution=width<4?2:width<10?4:8;
      const reach:Reach={a,b,dx,dz,length2:dx*dx+dz*dz,ax:tangents[i-1][0],az:tangents[i-1][1],
        bx:tangents[i][0],bz:tangents[i][1],influence,resolution};
      const pad=influence+24; // half diagonal of the largest terrain cell
      const z0=Math.floor((Math.min(a.z,b.z)-pad)/cellSize),z1=Math.floor((Math.max(a.z,b.z)+pad)/cellSize);
      const x0=Math.floor((Math.min(a.x,b.x)-pad)/cellSize),x1=Math.floor((Math.max(a.x,b.x)+pad)/cellSize);
      for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
        const index=j*1024+k,bin=cells.get(index);
        if(bin)bin.push(reach);else cells.set(index,[reach]);
      }
    }
  }
  function sample(x:number,z:number){
    const reaches=cells.get(key(x,z));if(!reaches)return;
    let score=Infinity,selected:Reach|undefined,fraction=0,distance=0;
    for(const r of reaches){
      const rx=x-r.a.x,rz=z-r.a.z;
      const t=clamp((rx*r.dx+rz*r.dz)/r.length2,0,1);
      const ox=rx-t*r.dx,oz=rz-t*r.dz;
      const width=mix(r.a.width,r.b.width,t);
      const d2=ox*ox+oz*oz;
      if(d2>=r.influence*r.influence)continue;
      const relative=d2/(width*width);
      if(relative>=score)continue;
      score=relative;selected=r;fraction=t;distance=Math.sqrt(d2);
    }
    if(!selected)return;
    const r=selected,rx=x-r.a.x,rz=z-r.a.z;
    // Intersect the two bounding cross sections. On a curved, steep
    // reach their station varies across the strip; projecting to a
    // single segment direction would tilt one bank below the water.
    const first=rx*r.ax+rz*r.az;
    const last=(rx-r.dx)*r.bx+(rz-r.dz)*r.bz;
    if(first>=0 && last<=0){
      const t=first/(first-last||1);
      fraction=t;
      distance=Math.hypot(rx-t*r.dx,rz-t*r.dz);
    }
    return {level:mix(r.a.level,r.b.level,fraction),width:mix(r.a.width,r.b.width,fraction),distance};
  }
  return {
    height(x:number,z:number,natural:number,fordWeight:number){
      const p=sample(x,z);if(!p)return natural;
      const r=p.distance/p.width;
      // A shallow spring deepens with discharge. Beyond the waterline
      // leave a dry gravel bank, then meet the original eroded hillside.
      const depth=mix(clamp(.35+.15*p.width,.5,3.4),.42,fordWeight);
      const bed=p.level-depth*(1-Math.min(1,r*r))+.40*Math.max(0,p.distance-p.width);
      const blend=1-smooth((p.distance-1.75*p.width-1)/(p.width+12));
      return mix(natural,bed,bed>natural?blend*bankSupport(x,z):blend);
    },
    stage(x:number,z:number){
      const p=sample(x,z);return p && p.distance<=p.width*1.15?p.level:-Infinity;
    },
    step(x:number,z:number,margin:number){
      const reaches=cells.get(key(x,z));if(!reaches)return Infinity;
      let step=Infinity;
      for(const r of reaches){
        if(r.resolution>=step)continue;
        const rx=x-r.a.x,rz=z-r.a.z,t=clamp((rx*r.dx+rz*r.dz)/r.length2,0,1);
        const ox=rx-r.dx*t,oz=rz-r.dz*t;
        const limit=margin+1.75*mix(r.a.width,r.b.width,t)+1;
        if(ox*ox+oz*oz<=limit*limit)step=r.resolution;
      }
      return step;
    },
  };
}

