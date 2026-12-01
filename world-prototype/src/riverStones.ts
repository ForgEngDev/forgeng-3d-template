import type {Terrain} from "./terrain.ts";
import type {Outcrop} from "./outcrops.ts";
import {random} from "./math.ts";

export interface RiverStone {channel:number;along:number;across:number;rock:Outcrop}
export function riverStones(t:Terrain){
  const rng=random(t.seed+6083),stones:RiverStone[]=[];
  for(const [channel,points] of t.landscape.channels.entries()){
    let along=0,next=18+rng()*44;
    for(let i=1;i+1<points.length;i++){
      const p=points[i],a=points[i-1],b=points[i+1];
      along+=Math.hypot(p.x-a.x,p.z-a.z);
      if(along<next || p.level<t.settings.water+2)continue;
      next=along+19+rng()*64;
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if((a.level-b.level)/len<.012)continue;
      const side=rng()<.5?-1:1;
      for(let trial=0;trial<4;trial++){
        const across=side*p.width*(.59+.16*trial);
        const x=p.x-across*dz/len,z=p.z+across*dx/len;
        const y=t.surface(x,z),depth=p.level-y;
        if(depth<.10||depth>1.5||t.landscape.inFord(x,z))continue;
        const height=depth*1.5+.28+rng()*.48;
        const rock:Outcrop={origin:[x,y,z],yaw:Math.atan2(dz,dx)+rng(),height,
          length:height*(1.4+rng()),width:height*(.9+.55*rng()),dx:0,dz:0,variant:Math.floor(rng()*4)};
        rock.source=rock.origin;
        stones.push({channel,along,across,rock});break;
      }
    }
  }
  return stones;
}
