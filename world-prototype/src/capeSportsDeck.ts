import {capeDirectCrossover,capeLandwardRamp,capeSeawardRamp,capeSportsLandLink,capeSportsSeawardFork} from "./capeSportsRoads.ts";
import type {Road,V3,XZ} from "./contracts.ts";

export type CapeDeckSection={p:V3;nx:number;nz:number};
type DeckStrip={road:Road;polygon:XZ[];height:number;bounds:[number,number,number,number]};
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
export const capeDeckPoint=(s:CapeDeckSection,offset:number):XZ=>[s.p[0]+s.nx*offset,s.p[2]+s.nz*offset];

// Clip a longitudinal edge against a convex swept strip in plan. Height is
// checked separately so the lower road never opens the parapet of an overpass.
function coveredEdge(a:XZ,b:XZ,polygon:XZ[]):[number,number]|undefined{
  let first=0,last=1;
  for(let i=0;i<polygon.length;i++){
    const [x,z]=polygon[i],[xx,zz]=polygon[(i+1)%polygon.length];
    const cross=([u,v]:XZ)=>(xx-x)*(v-z)-(zz-z)*(u-x);
    const from=cross(a),to=cross(b);
    if(from<=1e-7&&to<=1e-7)continue;
    if(from>1e-7&&to>1e-7)return;
    const at=from/(from-to);
    if(to>from)last=Math.min(last,at);else first=Math.max(first,at);
    if(last-first<1e-6)return;
  }
  return [first,last];
}

export function capeSportsDeckLayout(roads:Road[]){
  const crossover=roads.find(capeDirectCrossover);
  if(!crossover)return;
  const landLinks=roads.filter(capeSportsLandLink);
  const centre=[...landLinks,crossover];
  const ramps=roads.filter(r=>capeLandwardRamp(r)||
    capeSeawardRamp(r)&&(r.from===capeSportsSeawardFork||r.to===capeSportsSeawardFork));
  const sections=new Map<Road,CapeDeckSection[]>();
  for(const road of [...centre,...ramps]){
    const list=road.points.map((p,i)=>{
      const a=road.points[Math.max(0,i-1)],b=road.points[Math.min(i+1,road.points.length-1)];
      const length=distance(a,b);
      return {p,nx:(a[2]-b[2])/length,nz:(b[0]-a[0])/length};
    });
    if(road.motorwayRamp){
      // The ramp ends on one lane of a wider road. Share that road's exact
      // perpendicular section whether the ramp arrives at it or leaves it.
      for(const [node,i] of [[road.from,0],[road.to,list.length-1]] as const){
        const anchor=centre.find(r=>r.from===node||r.to===node);
        if(!anchor)continue;
        const receiver=sections.get(anchor)![anchor.from===node?0:anchor.points.length-1],s=list[i];
        const sign=Math.sign(s.nx*receiver.nx+s.nz*receiver.nz)||1;
        s.nx=receiver.nx*sign;s.nz=receiver.nz*sign;
      }
    }
    sections.set(road,list);
  }
  const strips:DeckStrip[]=[];
  const groundPavement:{road:Road;a:CapeDeckSection;b:CapeDeckSection;polygon:XZ[]}[]=[];
  const quad=(a:CapeDeckSection,b:CapeDeckSection,half:number):XZ[]=>[
    capeDeckPoint(a,-half),capeDeckPoint(a,half),capeDeckPoint(b,half),capeDeckPoint(b,-half)];
  for(const [road,path] of sections){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],polygon=quad(a,b,road.width/2);
      const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
      strips.push({road,polygon,height:(a.p[1]+b.p[1])/2,bounds:[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)]});
      if(landLinks.length&&(centre.includes(road)||capeLandwardRamp(road))){
        const ramp=road.motorwayRamp,mouth=ramp&&(ramp.entering?i:path.length-i)<=21;
        if(!mouth&&![...road.bridges??[],...road.tunnels??[]].some(([a,b])=>i>a&&i<=b))
          groundPavement.push({road,a,b,polygon});
      }
    }
  }
  function neighbours(road:Road,a:CapeDeckSection,b:CapeDeckSection){
    const pad=road.width*.5+.75;
    const loX=Math.min(a.p[0],b.p[0])-pad,hiX=Math.max(a.p[0],b.p[0])+pad;
    const loZ=Math.min(a.p[2],b.p[2])-pad,hiZ=Math.max(a.p[2],b.p[2])+pad;
    const height=(a.p[1]+b.p[1])/2;
    return strips.filter(({road:other,bounds:[x0,x1,z0,z1],height:y})=>other!==road&&Math.abs(height-y)<1.0&&
      x1>=loX&&x0<=hiX&&z1>=loZ&&z0<=hiZ);
  }
  function exposed(road:Road,a:CapeDeckSection,b:CapeDeckSection,offset:number,margin=0):[number,number][]{
    const nearby=neighbours(road,a,b);
    const covers=(margin?[offset-margin,offset,offset+margin]:[offset]).flatMap(lateral=>{
      const first=capeDeckPoint(a,lateral),last=capeDeckPoint(b,lateral);
      return nearby.flatMap(s=>{const hit=coveredEdge(first,last,s.polygon);return hit?[hit]:[];});
    });
    const result:[number,number][]=[];let start=0;
    for(const [lo,hi] of covers.sort((p,q)=>p[0]-q[0])){
      if(lo>start+1e-6)result.push([start,lo]);
      start=Math.max(start,hi);
    }
    if(start<1-1e-6)result.push([start,1]);
    return result;
  }
  const start=centre.find(r=>!centre.some(other=>other.to===r.from))??crossover;
  const stations=new Map(centre.map(r=>[r,distance(start.points[0],r.points[0])]));
  return {sections,neighbours,exposed,stations,groundPavement,hasLandLinks:landLinks.length>0};
}
