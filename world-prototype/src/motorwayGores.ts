import type {Road,V3,XZ} from "./contracts.ts";
import type {MotorwayRoute} from "./motorwayNetwork.ts";
import {roadSections} from "./highwayStructures.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";

type Slice={a:V3;b:V3;s:number;width:number};
export type Gore={slices:Slice[];road:Road};
const mix=(a:V3,b:V3,t:number):V3=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
const plan=(p:V3):XZ=>[p[0],p[2]];

/** Sweep between the actual pavement edges. Include every knot from both
 * polylines, including the exact station where the two edges first separate. */
function goreBetween(left:V3[],right:V3[],dx:number,dz:number,side:number):Slice[]{
  const origin=left[0],station=(p:V3)=>(p[0]-origin[0])*dx+(p[2]-origin[2])*dz;
  function ordered(edge:V3[]){
    const result=[{p:edge[0],s:station(edge[0])}];
    for(const p of edge.slice(1)){
      const s=station(p);
      if(s<=result.at(-1)!.s+.001)break;
      result.push({p,s});
    }
    return result;
  }
  const a=ordered(left),b=ordered(right),lo=Math.max(a[0].s,b[0].s),hi=Math.min(a.at(-1)!.s,b.at(-1)!.s);
  function sample(edge:typeof a,s:number){
    const i=edge.findIndex(p=>p.s>=s);
    if(i<=0)return edge[0].p;
    return mix(edge[i-1].p,edge[i].p,(s-edge[i-1].s)/(edge[i].s-edge[i-1].s));
  }
  const knots=[...new Set([...a,...b].map(p=>p.s).filter(s=>s>=lo&&s<=hi))].sort((x,y)=>x-y);
  const slices:Slice[]=[];
  let prev:Slice|undefined;
  for(const s of knots){
    const p=sample(a,s),q=sample(b,s),width=side*((q[2]-p[2])*dx-(q[0]-p[0])*dz);
    const next={a:p,b:q,s,width};
    if(prev&&width>0){
      const at=(w:number)=>{
        const t=(w-prev!.width)/(width-prev!.width);
        return {a:mix(prev!.a,p,t),b:mix(prev!.b,q,t),s:prev!.s+(s-prev!.s)*t,width:w};
      };
      if(!slices.length)slices.push(prev.width<0?at(0):prev);
      if(width>=6){if(prev.width<6)slices.push(at(6));break;}
      slices.push(next);
    }else if(width<=0)slices.length=0;
    prev=next;
  }
  return slices;
}
function rampEdges(road:Road,node:string){
  const points=road.from===node?road.points:[...road.points].reverse();
  const sections=roadSections(points);
  const edge=(offset:number)=>sections.slice(0,42).map(({p,nx,nz}):V3=>[p[0]+nx*offset,p[1]+.035,p[2]+nz*offset]);
  return {edge,sections};
}

export function motorwayGores(roads:Road[],route?:MotorwayRoute){
  const gores:Gore[]=[],edgeLines:XZ[][]=[];
  for(const exit of route?.exits??[]){
    const {road,side,node,station}=exit,arm=road.motorwayRamp;
    if(!arm)continue;
    const axis=side*(arm.entering?1:-1),f=route!.frame(station),{edge}=rampEdges(road,node);
    const sign=side*axis,half=road.width/2;
    const delta=(s:number)=>axis*((s-station+1.5*route!.length)%route!.length-.5*route!.length);
    const knots=route!.stations.filter(s=>delta(s)>=-.001&&delta(s)<=130).sort((a,b)=>delta(a)-delta(b));
    const main=knots.map(s=>{
      const m=route!.frame(s),off=side*(m.halfWidth+route!.auxiliary(s,side));
      return [m.p[0]-m.dz*off,m.p[1]+motorwayCrossfall(off)+.035,m.p[2]+m.dx*off] as V3;
    });
    if(main.length<2)continue;
    const slices=goreBetween(main,edge(-sign*half),f.dx*axis,f.dz*axis,sign);
    if(slices.length>=2)gores.push({slices,road});
    // Continue the outside stripe onto the mainline asphalt through the
    // overlap. Inlay the stripe only where the old shoulder marking is open.
    const l=edge(sign*(half-.30)),r=edge(sign*(half-.10));
    for(let i=1;i<Math.min(l.length,21);i++)edgeLines.push([l[i-1],r[i-1],r[i],l[i]].map(plan));
  }
  for(const trunk of roads.filter(r=>r.motorwayCode)){
    for(const node of [trunk.from,trunk.to]){
      const start=node===trunk.from?trunk.points[0]:trunk.points.at(-1)!;
      const next=node===trunk.from?trunk.points[1]:trunk.points.at(-2)!;
      const len=Math.hypot(start[0]-next[0],start[2]-next[2]),dx=(start[0]-next[0])/len,dz=(start[2]-next[2])/len;
      const lateral=(p:V3)=>(p[2]-start[2])*dx-(p[0]-start[0])*dz;
      for(const incoming of [true,false]){
        const pair=roads.filter(r=>r.motorwayRamp&&(incoming?r.to===node:r.from===node))
          .map(road=>({road,...rampEdges(road,node)})).sort((a,b)=>lateral(a.sections[0].p)-lateral(b.sections[0].p));
        if(pair.length!==2)continue;
        const [a,b]=pair,slices=goreBetween(a.edge(a.road.width/2),b.edge(-b.road.width/2),dx,dz,1);
        if(slices.length>=2)gores.push({slices,road:a.road});
      }
    }
  }
  return {gores,edgeLines};
}
