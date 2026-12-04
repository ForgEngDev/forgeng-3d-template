import type {V3,WorldBuildingPart,XZ} from "./contracts.ts";
import {box,empty,inclinedBeam} from "./railMeshPrimitives.ts";

export const sidewalkGuardColor="#3c4b54";
const guardHeight=1.10,guardWidth=.085,setback=.105,minimumDrop=.55;

export function sidewalkGuards(){
  const mesh=empty(),colliders:WorldBuildingPart[]=[];
  const posts=new Set<string>();
  const key=(p:V3)=>p.map(n=>Math.round(n*50)).join(",");
  function edge(a:V3,b:V3,inward:XZ,drop:(x:number,y:number,z:number)=>number,requiredDrop=minimumDrop){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    if(length<.12)return;
    const steps=Math.ceil(length/.60);
    const point=(t:number):V3=>[a[0]+dx*t,a[1]+dy*t,a[2]+dz*t];
    function panel(first:number,last:number){
      const start=point(first),end=point(last),run=(last-first)*length;
      if(run<.12)return;
      for(const p of [start,end]){p[0]+=inward[0]*setback;p[2]+=inward[1]*setback;}
      const rail=(p:V3,lift:number):V3=>[p[0],p[1]+lift,p[2]];
      inclinedBeam(mesh,rail(start,guardHeight),rail(end,guardHeight),guardWidth,.075);
      for(const lift of [.39,.73])inclinedBeam(mesh,rail(start,lift),rail(end,lift),.052,.05);
      const bays=Math.ceil(run/1.9),ux=dx/length,uz=dz/length;
      for(let i=0;i<=bays;i++){
        const ratio=i/bays;
        const p:V3=[start[0]+dx*(last-first)*ratio,start[1]+dy*(last-first)*ratio,start[2]+dz*(last-first)*ratio];
        const id=key(p);
        if(posts.has(id))continue;
        posts.add(id);
        const half=.039;
        box(mesh,[p[0]-ux*half,p[2]-uz*half],[p[0]+ux*half,p[2]+uz*half],2*half,
          p[1]+guardHeight-.025,p[1]-.04);
      }
      colliders.push({id:`sidewalk-guard-${colliders.length}`,kind:"wall",variant:0,
        center:[(start[0]+end[0])/2,(start[1]+end[1])/2+(guardHeight-.10)/2,(start[2]+end[2])/2],
        size:[run+.035,guardHeight+.10,guardWidth],yaw:Math.atan2(dz,dx),shearYx:dy/length});
    }
    let first=-1;
    for(let i=0;i<steps;i++){
      const p=point((i+.5)/steps);
      const exposed=drop(...p)>=requiredDrop;
      if(exposed&&first<0)first=i;
      if(!exposed&&first>=0){panel(first/steps,i/steps);first=-1;}
    }
    if(first>=0)panel(first/steps,1);
  }
  return {mesh,colliders,edge};
}
