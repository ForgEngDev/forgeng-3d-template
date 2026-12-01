import type {V3,XZ,World} from "./contracts.ts";
import {Terrain,CORE_WEST,CORE_NORTH,CORE_SIZE} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";

export function ringSurvey(world:World,t:Terrain){
  const r=world.region!;
  const obstacles=corridorDistance([...r.trails.map(points=>({points,width:4})),
    ...r.rocks.map(o=>({points:[o.origin,o.origin],width:2*o.length})),
    ...world.roads,...r.roads.filter(road=>!road.id.startsWith("island-link-")),
    ...r.sites.map(s=>({points:[s.origin,s.origin],width:Math.hypot(r.models[s.model].width,r.models[s.model].depth)}))],65);
  const ford=t.landscape.ford;
  return (x:number,z:number)=>Math.abs(x)>170 || Math.abs(z)>170
    ? obstacles(x,z)>32 && Math.hypot(x-ford.x,z-ford.z)>65 : false;
}

/** Optimize one closed alignment through radial survey transects. Several corridors
 * are considered at each bearing, including short crossings of deep coastal inlets. */
export function coastalAlignment(t:Terrain,clear:(x:number,z:number)=>boolean):XZ[]{
  const sectors=112,bands=55,dr=65,r0=1300;
  const cx=CORE_WEST+CORE_SIZE*.50,cz=CORE_NORTH+CORE_SIZE*.50;
  const nodes:{x:number;z:number;cost:number}[][]=[];
  for(let i=0;i<sectors;i++){
    const a=i/sectors*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a);
    const row=Array.from({length:bands},(_,j)=>{
      const x=cx+dx*(r0+j*dr),z=cz+dz*(r0+j*dr);
      const h=t.base(x,z);
      return {x,z,h,cost:Infinity};
    });
    let edge=bands-1;
    while(edge>0 && row[edge].h<t.settings.water+1.3)edge--;
    const coast=r0+edge*dr;
    for(let j=0;j<bands;j++){
      const p=row[j],inland=coast-r0-j*dr;
      if(p.x<CORE_WEST+85 || p.z<CORE_NORTH+85 || p.x>CORE_WEST+CORE_SIZE-85 || p.z>CORE_NORTH+CORE_SIZE-85 || !clear(p.x,p.z))continue;
      const depth=Math.max(0,t.settings.water-p.h);
      p.cost=Math.abs(inland-355)*.042 + Math.max(0,90-inland)*.14+
        Math.max(0,p.h-t.settings.water-28)*.16+(p.h<=t.settings.water?29+depth*.2:0);
    }
    nodes.push(row);
  }
  // Precompute costs once; multiple possible starting stations share the graph.
  const edges=nodes.map((row,i)=>row.map((b,k)=>{
    const prev=nodes[(i+sectors-1)%sectors],choices:{j:number;cost:number}[]=[];
    if(!Number.isFinite(b.cost))return choices;
    for(let j=Math.max(0,k-4);j<=Math.min(bands-1,k+4);j++){
      const a=prev[j];if(!Number.isFinite(a.cost))continue;
      const len=Math.hypot(b.x-a.x,b.z-a.z),steps=Math.ceil(len/24);
      let ok=true;
      for(let s=1;s<steps;s++)if(!clear(a.x+(b.x-a.x)*s/steps,a.z+(b.z-a.z)*s/steps)){ok=false;break;}
      if(ok)choices.push({j,cost:b.cost+Math.abs(k-j)*4+(k-j)**2*1.5});
    }
    return choices;
  }));
  let best=Infinity,path:number[]=[];
  for(let start=0;start<bands;start++){
    if(!Number.isFinite(nodes[0][start].cost))continue;
    let cost=new Float64Array(bands).fill(Infinity);cost[start]=0;
    const back=new Int16Array(sectors*bands);
    for(let i=1;i<sectors;i++){
      const next=new Float64Array(bands).fill(Infinity);
      for(let k=0;k<bands;k++)for(const e of edges[i][k]){
        const v=cost[e.j]+e.cost;if(v<next[k]){next[k]=v;back[i*bands+k]=e.j;}
      }
      cost=next;
    }
    for(const last of edges[0][start]){
      const total=cost[last.j]+last.cost;if(total>=best)continue;
      best=total;path=Array(sectors);let k=last.j;
      for(let i=sectors-1;i>0;i--){path[i]=k;k=back[i*bands+k];}path[0]=start;
    }
  }
  if(!path.length)return [];
  const raw=path.map((j,i):XZ=>[nodes[i][j].x,nodes[i][j].z]);
  // Round the survey intersections; retain a constrained corner next to an occupied parcel.
  const mid=(a:XZ,b:XZ):XZ=>[(a[0]+b[0])/2,(a[1]+b[1])/2],points:XZ[]=[];
  for(let i=0;i<raw.length;i++){
    const b=raw[i],a=mid(raw[(i+raw.length-1)%raw.length],b),c=mid(b,raw[(i+1)%raw.length]);
    const n=Math.ceil((Math.hypot(a[0]-b[0],a[1]-b[1])+Math.hypot(c[0]-b[0],c[1]-b[1]))/18);
    const bend:XZ[]=[];
    for(let j=0;j<n;j++){const v=j/n,u=1-v;bend.push([u*u*a[0]+2*u*v*b[0]+v*v*c[0],u*u*a[1]+2*u*v*b[1]+v*v*c[1]]);}
    if(bend.every(([x,z])=>clear(x,z))){points.push(...bend);continue;}
    // Beside a constrained parcel, pull the tangent points towards the survey
    // intersection until the rounded corner clears it. Keep both tangencies.
    const line=(p:XZ,q:XZ,f:number):XZ=>[p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];
    function straight(p:XZ,q:XZ){
      const steps=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/18);
      for(let j=0;j<steps;j++)points.push(line(p,q,j/steps));
    }
    let corner:XZ[]=[],entry=b,exit=b;
    for(const ratio of [.8,.6,.4,.25,.12]){
      const p=line(b,a,ratio),q=line(b,c,ratio),segments=Math.max(4,Math.ceil(n*ratio));
      const arc=Array.from({length:segments},(_,j)=>{
        const f=j/segments;return line(line(p,b,f),line(b,q,f),f);
      });
      if(arc.every(([x,z])=>clear(x,z))){entry=p;exit=q;corner=arc;break;}
    }
    straight(a,entry);points.push(...corner);straight(exit,c);
  }
  return points;
}

export const distance=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);

