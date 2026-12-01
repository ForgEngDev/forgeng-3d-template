import type {V3} from "./contracts.ts";
import {sitePoint} from "./townPlan.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";

export interface WalkView {point:V3; ahead:V3}
type Walkable = (x:number,z:number) => boolean;

export function boulevardView(region:Region, terrain:Terrain, clear:Walkable):WalkView|undefined {
  const city=region.settlements?.find(s=>s.id==="cape");
  if(!city)return;
  const stops=region.streetFixtures?.stops??[];
  const anchors=stops.length?stops:region.streetFixtures?.signals??[];
  const central=[...anchors].sort((a,b)=>
    Math.hypot(a.origin[0]-city.focus[0],a.origin[2]-city.focus[2])-
    Math.hypot(b.origin[0]-city.focus[0],b.origin[2]-city.focus[2]));
  for(const {origin,yaw} of central){
    const dx=Math.cos(yaw),dz=Math.sin(yaw);
    for(const along of [-7,7,-10,10]){
      const x=origin[0]+along*dx+dz*.45,z=origin[2]+along*dz-dx*.45;
      if(!clear(x,z))continue;
      const advance=-Math.sign(along)*13;
      const ax=origin[0]+advance*dx+dz*3.1,az=origin[2]+advance*dz-dx*3.1;
      return {point:[x,terrain.surface(x,z),z],ahead:[ax,terrain.surface(ax,az)+1.85,az]};
    }
  }
}

export function houseFrontageView(region:Region,terrain:Terrain,clear:Walkable):WalkView|undefined{
  const city=region.settlements?.find(s=>s.id==="cape");
  if(!city)return;
  const houses=region.sites.filter(site=>{
    const model=region.models[site.model];
    return model.family==="house" && model.floors===1;
  }).sort((a,b)=>Math.hypot(a.origin[0]-city.focus[0],a.origin[2]-city.focus[2])-
                  Math.hypot(b.origin[0]-city.focus[0],b.origin[2]-city.focus[2]));
  for(const site of houses){
    const model=region.models[site.model],entry=sitePoint(site,...model.entry);
    const lead=sitePoint(site,model.entry[0]+model.exit[0],model.entry[1]+model.exit[1]);
    const dx=lead[0]-entry[0],dz=lead[1]-entry[1];
    for(const side of [4.0,-4.0,0]){
      const x=entry[0]+8*dx-side*dz,z=entry[1]+8*dz+side*dx;
      // On an L-shaped house an unobstructed pavement can still look into a
      // side wing. Walk the approach up to the doorstep before choosing it.
      if(![0,.25,.5,.75,.88].every(t=>clear(x+t*(entry[0]-x),z+t*(entry[1]-z))))continue;
      return {point:[x,terrain.surface(x,z),z],ahead:[entry[0],site.origin[1]+model.entryHeight+1.30,entry[1]]};
    }
  }
}

export function headwaterView(terrain:Terrain, clear:Walkable):WalkView|undefined {
  let best:WalkView|undefined,bestScore=Infinity;
  for(const channel of terrain.landscape.channels){
    let length=0;
    for(let i=1;i+1<channel.length;i++){
      const p=channel[i],a=channel[i-1],dx=p.x-a.x,dz=p.z-a.z,span=Math.hypot(dx,dz);
      length+=span;
      if(length>95)break;
      if(length<7 || span<.01)continue;
      const downstream=channel[Math.min(channel.length-1,i+2)];
      for(const side of [-1,1]){
        const offset=p.width+3.0;
        const x=p.x-side*dz/span*offset,z=p.z+side*dx/span*offset;
        const y=terrain.surface(x,z);
        if(y<=terrain.settings.water+.25 || y<=terrain.waterLevel(x,z)+.12)continue;
        const aim:V3=[.45*downstream.x+.55*p.x,.45*downstream.level+.55*p.level+.20,.45*downstream.z+.55*p.z];
        const score=p.width+.02*length+.16*Math.abs(y-p.level-1)+12*(1-terrain.surfaceNormal(x,z)[1]);
        if(score>=bestScore)continue;
        let visible=true;
        for(let j=1;j<8;j++){
          const t=j/8;
          if(terrain.surface(x+(aim[0]-x)*t,z+(aim[2]-z)*t)>y+1.8+(aim[1]-y-1.8)*t-.05){
            visible=false;break;
          }
        }
        if(visible && clear(x,z)){best={point:[x,y,z],ahead:aim};bestScore=score;}
      }
    }
  }
  return best;
}
