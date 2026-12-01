import type {Region} from "./region.ts";
import type {Road,XZ} from "./contracts.ts";
import {cityWalkWidth,subtract} from "./cityPavement.ts";
import {excavation,clip} from "./excavationMesh.ts";
import {inside,polygonsOverlap} from "./math.ts";
import {blockArea,indexPeninsulaPlan} from "./peninsulaPlan.ts";
import {sitePoint} from "./townPlan.ts";

type Finish="concrete"|"pavers"|"service"|"passage";
type Surface={kind:Finish;polygon:XZ[];west:number;east:number;north:number;south:number};
export type BlockAlley={block:number;from:XZ;to:XZ;startRoad:string;endRoad?:string;width:number;district:string;use:string;buildings:number;through:boolean;kind:"passage"|"service";polygon:XZ[];bays?:XZ[][]};
export type BlockCourt={block:number;beds:XZ[][]};
type Edge={a:XZ;b:XZ;road?:Road};
type Obstacle=ReturnType<typeof excavation>;
const closed=new Set(["park","lakeside","civic","station"]);
const mid=(loop:XZ[]):XZ=>loop.reduce<XZ>((sum,p)=>[sum[0]+p[0]/loop.length,sum[1]+p[1]/loop.length],[0,0]);
const mix=(a:XZ,b:XZ,t:number):XZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const edgeKey=(a:XZ,b:XZ)=>[a.join(","),b.join(",")].sort().join("/");
const line=(a:XZ,b:XZ,width:number):XZ[]=>{
  const run=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[1]-a[1])*width/(2*run),dz=(a[0]-b[0])*width/(2*run);
  return [[a[0]+dx,a[1]+dz],[b[0]+dx,b[1]+dz],[b[0]-dx,b[1]-dz],[a[0]-dx,a[1]-dz]];
};
function constrain(p:XZ[],cut:Obstacle){
  for(const {nx,nz,limit} of cut.planes)p=clip(p,nx,nz,limit);
  return p;
}
function insetBlock(edges:Edge[],polygon:XZ[]){
  const cut=excavation(polygon);
  for(const [i,plane] of cut.planes.entries()){
    const road=edges[i].road;
    // Meet the back of the curb mesh, leaving its carriageway and corners to the street.
    plane.limit-=(road?road.width/2+cityWalkWidth(road)-.25:.45)*Math.hypot(plane.nx,plane.nz);
  }
  return {cut,inner:constrain(polygon,cut)};
}
function inRoad(a:XZ,b:XZ,r:Road){
  const [p,q]=r.points,dx=q[0]-p[0],dz=q[2]-p[2],len=Math.hypot(dx,dz);
  return [a,b].every(v=>{
    const u=((v[0]-p[0])*dx+(v[1]-p[2])*dz)/len;
    return u>=-.2&&u<=len+.2&&Math.abs((v[0]-p[0])*dz-(v[1]-p[2])*dx)<.2*len;
  });
}
function firstHit(a:XZ,b:XZ,obstacles:Obstacle[],margin:number){
  const dx=b[0]-a[0],dz=b[1]-a[1];
  let nearest=1;
  for(const o of obstacles){
    if(Math.max(a[0],b[0])+margin<o.xmin||Math.min(a[0],b[0])-margin>o.xmax||
       Math.max(a[1],b[1])+margin<o.zmin||Math.min(a[1],b[1])-margin>o.zmax)continue;
    let lo=0,hi=nearest;
    for(const {nx,nz,limit} of o.planes){
      const rate=nx*dx+nz*dz,slack=limit+margin*Math.hypot(nx,nz)-nx*a[0]-nz*a[1];
      if(Math.abs(rate)<1e-9){if(slack<0){lo=2;break;}continue;}
      if(rate>0)hi=Math.min(hi,slack/rate);else lo=Math.max(lo,slack/rate);
      if(lo>hi)break;
    }
    if(lo<=hi)nearest=lo;
  }
  return nearest;
}
/** Run through a gap between occupied plates. Where the opposite street is
 * blocked, a pedestrian spur may end at the edge of a planted or building court. */
type Ground=Pick<import("./terrain.ts").Terrain,"surface"|"waterLevel">;
type Route=Omit<BlockAlley,"district"|"use"|"buildings"|"block">;
function followsGrade(lane:Route,ground:Ground){
  const {from,to}=lane,dx=to[0]-from[0],dz=to[1]-from[1],run=Math.hypot(dx,dz),steps=Math.ceil(run/2);
  const maxRise=(lane.kind==="service"?.11:.125)*run/steps;
  let h=ground.surface(...from);
  for(let i=1;i<=steps;i++){
    const x=from[0]+dx*i/steps,z=from[1]+dz*i/steps,y=ground.surface(x,z);
    if(Math.abs(y-h)>maxRise||y<ground.waterLevel(x,z)+.25)return false;
    h=y;
  }
  for(const bay of lane.bays??[]){
    const levels=bay.map(p=>ground.surface(...p));
    if(Math.max(...levels)-Math.min(...levels)>.55)return false;
  }
  return true;
}
function surveyLane(edges:Edge[],insideBlock:Obstacle,obstacles:Obstacle[],service:boolean,ground?:Ground){
  const candidates:{score:number;route:Route}[]=[];
  for(const [i,e] of edges.entries()){
    if(!e.road)continue;
    for(const f of [.50,.33,.67,.22,.78,.43,.57,.14,.86,.27,.73]){
      const a=mix(e.a,e.b,f),vx=e.b[0]-e.a[0],vz=e.b[1]-e.a[1],run=Math.hypot(vx,vz);
      const ex=vx/run,ez=vz/run;
      // Merged downtown blocks can have two separately addressed street
      // segments on one side. Shoot across to the parallel opposite frontage.
      let other=-1,nearest=Infinity,target:XZ|undefined;
      for(const [j,edge] of edges.entries()){
        const sx=edge.b[0]-edge.a[0],sz=edge.b[1]-edge.a[1],dot=ex*sx+ez*sz;
        if(dot>-.7*Math.hypot(sx,sz))continue;
        const u=-((edge.a[0]-a[0])*ex+(edge.a[1]-a[1])*ez)/dot;
        if(u<.04||u>.96)continue;
        const end=mix(edge.a,edge.b,u),d=Math.hypot(end[0]-a[0],end[1]-a[1]);
        if(d<nearest){other=j;target=end;nearest=d;}
      }
      if(other<0||!target)continue;
      const opposite=edges[other],b=target,dist=nearest;
      const dx=(b[0]-a[0])/dist,dz=(b[1]-a[1])/dist;
      // The entry and exit planes follow the actual curb at skew intersections.
      const edgeDistance=(n:number)=>{const {nx,nz,limit}=insideBlock.planes[n];return (limit-nx*a[0]-nz*a[1])/(nx*dx+nz*dz);};
      const s=edgeDistance(i)-.15,t=edgeDistance(other)+.15;
      if(!Number.isFinite(s+t)||t-s<15)continue;
      const from:XZ=[a[0]+s*dx,a[1]+s*dz],end:XZ=[a[0]+t*dx,a[1]+t*dz];
      for(const width of service?[4.8,3]:[3]){
        const hit=firstHit(from,end,obstacles,width/2+.35),through=!!opposite.road&&hit>=.999;
        if(!through && hit>=.999)continue;
        const length=(t-s)*hit;
        if(length<(through?15:Math.max(17,(t-s)*.40)))continue;
        const score=length+(through?100:0)+(width>3?50:0)-15*Math.abs(f-.5);
        const to=mix(from,end,hit),poly=line(from,to,width);
        let bays:XZ[][]|undefined;
        if(!through&&width>3){
          // Widen a service spur to a hammerhead only where a delivery van
          // can turn between the buildings. Its two wings abut the lane.
          if(length<19)continue;
          const right=(along:number,offset:number):XZ=>[to[0]+dx*along-dz*offset,to[1]+dz*along+dx*offset];
          if(firstHit(right(-3,-4),right(-3,4),obstacles,3.0)<.999)continue;
          bays=[-1,1].map(side=>[right(-5.8,width/2*side),right(-5.8,6.4*side),right(0,6.4*side),right(0,width/2*side)]);
          if(bays.flat().some(p=>insideBlock.planes.some(({nx,nz,limit})=>p[0]*nx+p[1]*nz>limit)))continue;
        }
        // A lane aligned with one skew edge can otherwise peek across the corner of the next street.
        if(poly.some(p=>insideBlock.planes.some(({nx,nz,limit},j)=>j!==i&&j!==other&&nx*p[0]+nz*p[1]>limit+.5*Math.hypot(nx,nz))))continue;
        candidates.push({score,route:{from,to,width,through,bays,startRoad:e.road.id,endRoad:through?opposite.road?.id:undefined,
          kind:width>3?"service":"passage",polygon:poly}});
      }
    }
  }
  return candidates.sort((a,b)=>b.score-a.score).find(c=>!ground||followsGrade(c.route,ground))?.route;
}
function softCourts(inner:XZ[],lots:XZ[][],holes:XZ[][],coverage:number,use:string){
  if(use==="business" || coverage>.40)return;
  const housing=use==="residential",sparse=coverage<.22;
  if(!housing&&!sparse)return;
  const [a,b]=inner,dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(length<.01)return;
  const ux=dx/length,uz=dz/length;
  const us=inner.map(p=>(p[0]-a[0])*ux+(p[1]-a[1])*uz),vs=inner.map(p=>(p[1]-a[1])*ux-(p[0]-a[0])*uz);
  const u0=Math.min(...us),v0=Math.min(...vs),w=Math.max(...us)-u0,h=Math.max(...vs)-v0;
  const at=(x:number,y:number):XZ=>[a[0]+(u0+w*x)*ux-(v0+h*y)*uz,a[1]+(u0+w*x)*uz+(v0+h*y)*ux];
  // Fit gardens into real vacant parts of the block. Leave clearance for
  // circulation along the side walls and around the outside of each garden.
  const budget=blockArea(inner)*(sparse?(housing?.38:.32):.18);
  let planted=holes.reduce((sum,p)=>sum+blockArea(p),0);
  for(const factor of [.50,.39,.29,.21])for(const aspect of [1,1.65,.66]){
    const hw=factor*.5*Math.sqrt(aspect),hd=factor*.5/Math.sqrt(aspect);
    for(const x of [.50,.29,.71,.39,.61,.20,.80])for(const z of [.50,.29,.71,.39,.61,.20,.80]){
      if(planted>budget*.80)return;
      const lawn=[at(x-hw,z-hd),at(x+hw,z-hd),at(x+hw,z+hd),at(x-hw,z+hd)],area=blockArea(lawn);
      if(area>budget-planted+3||lawn.some(p=>!inside(p,inner))||
        lots.some(p=>polygonsOverlap(p,lawn,1.7))||holes.some(p=>polygonsOverlap(p,lawn,2.8)))continue;
      holes.push(lawn);planted+=area;
    }
  }
}
const cache=new WeakMap<Region,ReturnType<typeof build>>();
export function invalidateBlockGround(region:Region){cache.delete(region);}
export function planBlockGround(region:Region){
  let plan=cache.get(region);
  if(!plan){plan=build(region);cache.set(region,plan);}
  return plan;
}
export function surveyBlockGround(r:Region,ground:Ground){
  const fitted:BlockCourt[]=[];
  const plan=build(r,ground,fitted);
  if(!r.blockCourts){
    r.blockCourts=fitted;
    for(const court of fitted){
      const bed=court.beds.find(p=>blockArea(p)>100);
      if(bed)r.trees.push(mid(bed));
    }
  }
  r.blockAlleys=plan.alleys;cache.set(r,plan);
}
function build(r:Region,ground?:Ground,fitted?:BlockCourt[]){
  const surfaces:Surface[]=[],alleys:BlockAlley[]=[];
  if(!r.peninsulaBlocks?.length)return {surfaces,alleys};
  const {blocks,locate}=indexPeninsulaPlan(r),gardens=new Map<typeof blocks[number],XZ[][]>();
  for(const g of r.gardens){const b=locate(...mid(g));if(b){const list=gardens.get(b)??[];list.push(g);gardens.set(b,list);}}
  const roads=new Map(r.roads.filter(s=>s.points.length===2&&!s.motorway&&!s.bridges?.length&&!s.tunnels?.length)
    .map(s=>[s.id,s]));
  const edgesByKey=new Map([...roads.values()].map(s=>[edgeKey([s.points[0][0],s.points[0][2]],[s.points[1][0],s.points[1][2]]),s]));
  function add(kind:Finish,polygon:XZ[],holes:XZ[][]){
    let parts=[polygon];
    for(const hole of holes)parts=parts.flatMap(p=>subtract(p,hole));
    for(const polygon of parts){
      if(polygon.length<3||blockArea(polygon)<.05)continue;
      const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
      surfaces.push({kind,polygon,west:Math.min(...xs),east:Math.max(...xs),north:Math.min(...zs),south:Math.max(...zs)});
    }
  }
  const approved=new Map(r.blockAlleys?.map(l=>[l.block,l]));
  const planted=new Map(r.blockCourts?.map(c=>[c.block,c.beds]));
  for(const [index,b] of blocks.entries()){
    if(closed.has(b.use)||!b.buildings.length||b.polygon.length<3||b.buildings.some(m=>m.site.civicParcel))continue;
    const members=b.buildings,addresses=[...new Set(members.map(m=>roads.get(m.site.frontStreet??"")).filter((v):v is Road=>!!v))];
    const edges=b.polygon.map((a,i):Edge=>{const end=b.polygon[(i+1)%b.polygon.length];return {a,b:end,
      road:edgesByKey.get(edgeKey(a,end))??addresses.find(r=>inRoad(a,end,r))};});
    if(!edges.some(e=>e.road))continue;
    const {inner,cut:blockCut}=insetBlock(edges,b.polygon);
    if(inner.length<3||blockArea(inner)<10)continue;
    const lots=members.flatMap(m=>m.outlines);
    const holes=(gardens.get(b)??[]).slice();
    if(b.use==="garden" || b.use==="residential"&&members.length===1&&b.footprint/b.area<.13){
      // A house keeps its back garden. Its doorstep, return around the side
      // wall and short drive all belong to the same street address.
      for(const {site,family} of members){
        const m=r.models[site.model],road=roads.get(site.frontStreet??"");
        if(!road)continue;
        const pad=family==="house"?1.15:2.5,hw=m.width/2+pad,hd=m.depth/2+pad;
        const yard=[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([x,z])=>sitePoint(site,x,z));
        add("concrete",constrain(yard,blockCut),holes);
        const entry=sitePoint(site,...m.entry),[p,q]=road.points;
        const vx=q[0]-p[0],vz=q[2]-p[2],f=Math.max(0,Math.min(1,((entry[0]-p[0])*vx+(entry[1]-p[2])*vz)/(vx*vx+vz*vz)));
        const target:XZ=[p[0]+f*vx,p[2]+f*vz];
        if(Math.hypot(entry[0]-target[0],entry[1]-target[1])>1)
          add("pavers",constrain(line(entry,target,family==="house"?2.8:4.2),blockCut),holes);
      }
      continue;
    }
    if(r.blockCourts)holes.push(...planted.get(index)??[]);
    else{
      const start=holes.length;
      softCourts(inner,lots,holes,b.footprint/blockArea(inner),b.use);
      if(holes.length>start)fitted?.push({block:index,beds:holes.slice(start)});
    }
    add(["business","high-street","station-mixed"].includes(b.use)?"pavers":"concrete",inner,holes);
    for(const {site,family} of members){
      if(family!=="industrial"&&family!=="workshop")continue;
      const m=r.models[site.model],hw=m.width/2+3,hd=m.depth/2+3.5;
      add("service",constrain([[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([u,v])=>sitePoint(site,u,v)),blockCut),holes);
    }
    const lane=r.blockAlleys&&!ground?approved.get(index):surveyLane(edges,blockCut,[...lots,...holes].map(p=>excavation(p)),b.use!=="residential",ground);
    if(lane){
      alleys.push({...lane,block:index,district:b.district,use:b.use,buildings:members.length});
      add(lane.kind,constrain(lane.polygon,blockCut),[]);
      for(const bay of lane.bays??[])add(lane.kind,bay,[]);
    }
  }
  return {surfaces,alleys};
}
export type BlockGround=ReturnType<typeof planBlockGround>;
