import type {GeometryData} from "forgeng";
import type {WorldBuildingPart} from "./contracts.ts";
import {seedOf} from "./math.ts";

/** Gather a pair of casements into a single opening. Folded cloth occupies
 * only part of its width, a handspan inside the room behind the glazing. */
export function windowDrapes(panes:WorldBuildingPart[],seed:number){
  const openings=new Map<string,WorldBuildingPart[]>();
  for(const p of panes) {
    if(!p.id.includes(":window-") || (p.level??0)<0)continue;
    const id=p.id.split(":leaf-")[0];
    const group=openings.get(id)??[];
    group.push(p);openings.set(id,group);
  }
  const drapes:WorldBuildingPart[]=[];
  for(const [id,leaves] of openings){
    const h=seedOf(seed,id),pane=leaves[0];
    if(h%100>62)continue;
    const yaw=pane.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
    const [x,y,z]=pane.center,side=pane.glassSide??1;
    const spans=leaves.map(p=>(p.center[0]-x)*c+(p.center[2]-z)*s);
    const left=Math.min(...spans.map((u,i)=>u-leaves[i].size[0]/2));
    const right=Math.max(...spans.map((u,i)=>u+leaves[i].size[0]/2));
    const twoSides=right-left>1.1;
    const palette=["#cfc5b0","#bdb9ac","#cec6b5","#9caa9e"];
    for(const edge of (twoSides?[-1,1]:[(h&16)?1:-1])){
      const width=(right-left)*(.17+((h>>>8)%10)*.01);
      const u=edge<0?left+width/2:right-width/2;
      drapes.push({kind:"frame",variant:0,id:id+"/drape/"+edge,center:[x+c*u+s*side*.24,y+.032,z+s*u-c*side*.24],
        yaw:side>0?yaw:yaw+Math.PI,hideInBasementSection:pane.hideInBasementSection,
        size:[width,pane.size[1]-.045,.055],tint:palette[(h>>>16)%palette.length]});
    }
  }
  return drapes;
}

export function drapeGeometry():GeometryData{
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(let i=0;i<=8;i++){
    const u=i/8,angle=u*Math.PI*4,depth=.5*Math.cos(angle);
    const nx=Math.PI*2*Math.sin(angle),length=Math.hypot(1,nx);
    positions.push(u-.5,-.5+.015*Math.cos(angle),depth,u-.5,.5,depth);
    normals.push(nx/length,0,1/length,nx/length,0,1/length);uvs.push(u,0,u,1);
    if(i)indices.push(i*2-2,i*2,i*2-1,i*2-1,i*2,i*2+1);
  }
  return {positions,normals,uvs,indices};
}

