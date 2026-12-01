import type {Road,V3} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";

interface RoadView {point:V3; ahead:V3; distance:number; raised:boolean}
export type RoadViews=Partial<Record<"ring"|"interchange"|"a4-west"|"a4-east"|"bridge"|"tunnel"|"drive",RoadView>>;

export function roadViews(roads:Road[],terrain:Terrain):RoadViews{
  const main=roads.filter(r=>r.motorway&&!r.motorwayCode),views:RoadViews={};
  if(!main.length)return views;
  function lane(road:Road,i:number):V3 {
    const p=road.points[i],a=road.points[Math.max(0,i-1)],b=road.points[Math.min(road.points.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
    return [p[0]-3.5*dz/len,p[1],p[2]+3.5*dx/len];
  }
  function view(r:Road,i:number,j:number,distance:number,raised:boolean):RoadView{
    return {point:lane(r,i),ahead:lane(r,j),distance,raised};
  }
  const longest=main.reduce((a,b)=>a.points.length>b.points.length?a:b);
  let bestBridge=-Infinity,bestBore=0,bestCross=-Infinity;
  // Nearby lower-road stations locate genuine grade separations. Prefer the
  // crossing served by a slip road when picking the interchange viewpoint.
  const links=new Map<string,V3[]>(),cell=32;
  for(const road of roads.filter(r=>!r.motorway&&r.id.startsWith("island-link-")))for(const p of road.points){
    const key=Math.floor(p[0]/cell)+","+Math.floor(p[2]/cell);
    const pts=links.get(key)??[];pts.push(p);links.set(key,pts);
  }
  const rampEnds=roads.filter(r=>r.id.startsWith("ring-ramp-")).flatMap(r=>[r.points[0],r.points.at(-1)!]);
  function crossesLink(q:V3){
    for(let j=Math.floor((q[2]-12)/cell);j<=Math.floor((q[2]+12)/cell);j++)
      for(let i=Math.floor((q[0]-12)/cell);i<=Math.floor((q[0]+12)/cell);i++)
        if(links.get(i+","+j)?.some(p=>Math.hypot(p[0]-q[0],p[2]-q[2])<12 && q[1]-p[1]>3))return true;
    return false;
  }
  for(const r of main){
    for(const [a,b] of r.bridges??[]){
      const i=Math.floor((a+b)/2),p=r.points[i];
      const adjacent=Math.min(b,i+1);
      const water=terrain.base(p[0],p[2])<terrain.waterLevel(p[0],p[2]);
      const score=(water?1000:0)+Math.min(b-a,60);
      if(score>bestBridge){bestBridge=score;views.bridge=view(r,i,adjacent,180,true);}
      for(let k=a+1;k<b;k++){
        const q=r.points[k];
        if(!crossesLink(q))continue;
        const rampDistance=rampEnds.reduce((best,p)=>Math.min(best,Math.hypot(p[0]-q[0],p[2]-q[2])),Infinity);
        const score= -Math.min(rampDistance,1000)+(b-a)*.1;
        if(score>bestCross){bestCross=score;views.interchange=view(r,k,k+1,245,true);}
      }
    }
    for(const [a,b] of r.tunnels??[]){
      if(b-a<=bestBore)continue;
      bestBore=b-a;views.tunnel=view(r,a,Math.min(a+2,b),95,true);
    }
  }
  const i=longest.points.findIndex((_,i)=>i>2 && i<longest.points.length-2 &&
    ![...(longest.tunnels??[]),...(longest.bridges??[])].some(([a,b])=>i>=a-1 && i<=b+1));
  if(i>=0)views.ring=view(longest,i,i+2,480,false);
  for(const id of ["a4-west","a4-east"] as const){
    const ramps=roads.filter(r=>r.motorwayRamp&&(r.from===id||r.to===id));
    const flyover=ramps.find(r=>r.bridges?.some(([a,b])=>b-a>35));
    if(!flyover)continue;
    const [a,b]=flyover.bridges!.reduce((a,b)=>a[1]-a[0]>=b[1]-b[0]?a:b);
    const middle=Math.floor((a+b)/2);
    views[id]=view(flyover,middle,middle+1,450,true);
  }
  return views;
}
