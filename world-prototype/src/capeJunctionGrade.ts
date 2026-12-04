import type {Earthwork,V3} from "./contracts.ts";
import {mix,smooth} from "./math.ts";

type Arm={id:string;dx:number;dz:number;grade:number;length:number;width:number};
type Junction={point:V3;radius:number;gx:number;gz:number};

/** Fit a single surface through each surveyed junction and the slopes of its approaches. */
export function capeJunctionGrades(edits:Earthwork[]){
  const nodes=new Map<string,{point:V3;arms:Arm[]}>();
  for(const edit of edits){
    if(edit.kind!=="road"||edit.points.length<2||edit.pavementPriority===undefined||!edit.id.startsWith("cape-core-"))continue;
    const {points}=edit;
    for(const [p,q] of [[points[0],points[1]],[points.at(-1)!,points.at(-2)!]]){
      const length=Math.hypot(q[0]-p[0],q[2]-p[2]);
      if(length<.01)continue;
      const key=p.map(n=>Math.round(n*1000)).join(",");
      const node=nodes.get(key)??{point:p,arms:[]};
      node.arms.push({id:edit.id,dx:(q[0]-p[0])/length,dz:(q[2]-p[2])/length,
        grade:(q[1]-p[1])/length,length,width:edit.pavementPriority});
      nodes.set(key,node);
    }
  }
  const byRoad=new Map<string,Junction[]>();
  for(const {point,arms} of nodes.values()){
    if(arms.length<2)continue;
    const [a,b]=arms;
    if(arms.length===2&&a.dx*b.dx+a.dz*b.dz<-.99&&Math.min(a.length,b.length)<30)continue;
    let xx=0,xz=0,zz=0,xy=0,zy=0;
    for(const {dx,dz,grade} of arms){
      xx+=dx*dx;xz+=dx*dz;zz+=dz*dz;xy+=dx*grade;zy+=dz*grade;
    }
    const det=xx*zz-xz*xz;
    const gx=det>.02?(zz*xy-xz*zy)/det:xy/arms.length;
    const gz=det>.02?(xx*zy-xz*xy)/det:zy/arms.length;
    const limit=Math.max(1,Math.hypot(gx,gz)/.18);
    const junction={point,radius:Math.max(...arms.map(arm=>arm.width))+1.5,gx:gx/limit,gz:gz/limit};
    for(const {id} of arms){
      const list=byRoad.get(id);
      if(list)list.push(junction);else byRoad.set(id,[junction]);
    }
  }
  return byRoad;
}

export function capeJunctionHeight(junctions:Junction[]|undefined,x:number,z:number,grade:number){
  let total=0,height=0,coverage=0;
  for(const {point:[px,py,pz],radius,gx,gz} of junctions??[]){
    const dx=x-px,dz=z-pz;
    const weight=1-smooth((Math.hypot(dx,dz)-radius)/24);
    total+=weight;height+=weight*(py+gx*dx+gz*dz);
    coverage=Math.max(coverage,weight);
  }
  return total>0?mix(grade,height/total,coverage):grade;
}
