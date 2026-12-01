import type { V3 } from "./contracts.ts";
import type { Terrain } from "./terrain.ts";
import { fieldNoise,smooth } from "./math.ts";

// Choose a walkable grassy bench beside the ascent, with an open downhill view.
export function trailMeadow(path:V3[],terrain:Terrain){
  let best:V3|undefined,score=-Infinity;
  for(let i=Math.max(1,Math.floor(path.length*.4));i<path.length-1;i++){
    const a=path[i],b=path[i+1],run=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(run<1)continue;
    for(const side of [-1,1]){
      const dx=side*(a[2]-b[2])/run,dz=side*(b[0]-a[0])/run;
      let prev=a[1],ok=true;
      for(let j=1;j<=21;j++){
        const x=a[0]+j*dx,z=a[2]+j*dz,h=terrain.surface(x,z);
        if(Math.abs(h-prev)>.31 || h<terrain.waterLevel(x,z)+1){ok=false;break;}
        prev=h;
      }
      const x=a[0]+21*dx,z=a[2]+21*dz;
      if(!ok || terrain.biome(x,z)!=="grass")continue;
      const n=terrain.surfaceNormal(x,z),value=n[1]*260+prev*.15;
      if(value>score){best=[x,prev,z];score=value;}
    }
  }
  return best;
}
export function meadowOpening(point:V3|undefined,x:number,z:number){
  if(!point || Math.abs(x-point[0])>48 || Math.abs(z-point[2])>48)return 0;
  const dx=x-point[0],dz=z-point[2];
  return 1-smooth((Math.hypot((dx+.4*dz)/1.3,dz-.3*dx)-13)/17);
}

// Prevailing maritime air reaches the southeast lowlands first. The central
// ridge shelters northwest scrub. Local drainage softens the rain shadow.
export function islandClimate(x:number,z:number,height:number,wet:number,seed:number){
  const variation=fieldNoise(x/620,z/620,seed+641);
  const warmth=1-smooth((height-70)/165);
  const dry=smooth((-z-.18*x-660)/1200+variation*.32)*warmth*(1-.88*wet);
  const tropical=smooth((.55*x+.83*z-2440)/1500+variation*.38)*warmth;
  return {dry,tropical};
}

export function climateViews(t:Terrain,occupied:(x:number,z:number)=>boolean){
  const views:Partial<Record<"dry"|"tropical",V3>>={},best={dry:0,tropical:0};
  for(let z=-3400;z<3500;z+=120)for(let x=-400;x<6900;x+=120){
    const y=t.base(x,z);if(y<t.waterLevel(x,z)+2 || y>115 || occupied(x,z))continue;
    const n=t.gridNormal(x,z);if(n[1]<.95)continue;
    const climate=islandClimate(x,z,y,t.landscape.wetAt(x,z),t.seed);
    for(const key of ["dry","tropical"] as const){
      const score=climate[key]*(.7+.18*n[1]+.12*(1-Math.abs(24-y)/115));
      if(score>best[key]){best[key]=score;views[key]=[x,y,z];}
    }
  }
  return views;
}

// Aspect, valley moisture and wind exposure move the boundaries across contours.
export function exposure(height:number,nx:number,nz:number,patch:number,wet:number) {
  return smooth((height-105)/460 + .65*nx-.42*nz + .33*patch-.68*wet);
}
export function meadow(height:number,slope:number,open:number,patch:number,wet:number){
  return smooth((open+.40*patch-.20)/.62)*(1-smooth((slope-.24)/.45))*
    (1-.80*wet)*smooth((height-12)/65);
}
