import type {V3} from "./contracts.ts";
import type {Plant,PlantKind} from "./planting.ts";
import type {PlantSurface} from "./plantModels.ts";
import type {Region} from "./region.ts";
import type {Solid} from "../../src/scene/physics.ts";
import {StreetGrid,station} from "./cityStreets.ts";

type Band={lo:number;hi:number;r:number};
type Tree={plant:Plant;bands:Band[];radius:number};
const slice=.0625, headroom=2.55;
type Route={a:V3;b:V3;width:number};

// Intersect triangle edges with horizontal slices. A wide bough over a
// sidewalk must not turn the narrow stem under it into a full-height cylinder.
export function treeBands(models:readonly PlantSurface[],treeKind:(k:PlantKind)=>boolean){
  const species=new Map<PlantKind,Map<number,number>>();
  for(const {kind,mesh,far,texture} of models){
    if(!treeKind(kind)||far||texture==="crown")continue;
    const bands=species.get(kind)??new Map<number,number>();species.set(kind,bands);
    const p=mesh.positions,ix=mesh.indices,count=ix?.length??p.length/3;
    for(let i=0;i+2<count;i+=3){
      const a=3*(ix?.[i]??i),b=3*(ix?.[i+1]??i+1),c=3*(ix?.[i+2]??i+2);
      const low=Math.min(p[a+1],p[b+1],p[c+1]),high=Math.max(p[a+1],p[b+1],p[c+1]);
      for(let k=Math.floor(low/slice);k<=Math.floor(high/slice);k++){
        const bottom=k*slice,top=bottom+slice;
        let radius=bands.get(k)??0;
        function edge(u:number,v:number){
          const y=p[u+1],dy=p[v+1]-y;
          if(y>=bottom&&y<=top)radius=Math.max(radius,Math.hypot(p[u],p[u+2]));
          if(!dy)return;
          for(const h of [bottom,top]){
            const t=(h-y)/dy;
            if(t>0&&t<1)radius=Math.max(radius,Math.hypot(p[u]+(p[v]-p[u])*t,p[u+2]+(p[v+2]-p[u+2])*t));
          }
        }
        edge(a,b);edge(b,c);edge(c,a);bands.set(k,radius);
      }
    }
  }
  return new Map([...species].map(([kind,bands])=>[kind,[...bands].map(([k,r])=>{
    const y=Math.max(Math.abs(k*slice),Math.abs((k+1)*slice));
    // Enclose a .20 radian sway in any horizontal direction.
    const dy=r*.2+y*.02;
    return {lo:k*slice-dy,hi:(k+1)*slice+dy,r:r+y*.2};
  })]));
}

export function protectedStreets(region:Region|undefined,paths:readonly (readonly V3[])[]=[],hotel?:{step(t:number):unknown;actors:{position:V3}[]}){
  const grid=new StreetGrid<Route>();
  function add(a:V3,b:V3,width:number){
    // Index small pieces so diagonal roads do not cover the whole district.
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]),n=Math.max(1,Math.ceil(length/32));
    let start=a;
    for(let i=1;i<=n;i++){
      const f=i/n,end:V3=i===n?b:[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
      const r={a:start,b:end,width};
      grid.add(r,Math.min(start[0],end[0])-width,Math.min(start[2],end[2])-width,Math.max(start[0],end[0])+width,Math.max(start[2],end[2])+width);
      start=end;
    }
  }
  for(const path of [...region?.walks??[],...paths])for(let j=1;j<path.length;j++)add(path[j-1],path[j],.62);
  for(const road of region?.roads??[]){
    if(road.motorway||road.bridges?.length||road.tunnels?.length||!road.surveyedSidewalk&&!/^(cape|bay|terraces|east|gardens|south|north|town)-/.test(road.id))continue;
    const walk=road.sidewalkWidth??(road.width>=17?5.8:road.width>=10?4.6:3.2);
    for(let j=1;j<road.points.length;j++){
      const a=road.points[j-1],b=road.points[j],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      if(len<.1)continue;
      for(const side of [-1,1]){
        const d=(road.width/2+walk-.95)*side/len;
        const offset=(p:V3):V3=>[p[0]-dz*d,p[1]+.15,p[2]+dx*d];
        add(offset(a),offset(b),.9);
      }
    }
  }
  if(hotel){
    hotel.step(0);
    let prev=hotel.actors.map(a=>[...a.position] as V3);
    for(let i=1;i<224;i++){
      hotel.step(i*.25);
      const next=hotel.actors.map(a=>[...a.position] as V3);
      next.forEach((p,j)=>{if(i===1||Math.hypot(p[0]-prev[j][0],p[2]-prev[j][2])>.005)add(prev[j],p,.73);});
      prev=next;
    }
    hotel.step(0);
  }
  return grid;
}

function touchesRoute(tree:Tree,path:Route){
  const {plant:{origin:[x,y,z],scale},bands}=tree,{a,b,width}=path,t=station(x,z,path);
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len2=dx*dx+dz*dz;
  for(const {lo,hi,r} of bands){
    // Clip the segment to the vertical overlap first (sloping sidewalks).
    let start=0,end=1;
    if(dy){
      const f1=(y+lo*scale-headroom-a[1])/dy,f2=(y+hi*scale-a[1])/dy;
      start=Math.max(0,Math.min(f1,f2));end=Math.min(1,Math.max(f1,f2));
      if(start>end)continue;
    }else if(a[1]>y+hi*scale||a[1]+headroom<y+lo*scale)continue;
    const f=len2?Math.min(end,Math.max(start,t)):0;
    if(Math.hypot(x-a[0]-f*dx,z-a[2]-f*dz)<r*scale+width)return true;
  }
  return false;
}

export class WalkingTrees {
  trees:Plant[]=[];
  private cells=new StreetGrid<Tree>();
  select(groups:Map<PlantKind,Plant[]>,models:readonly PlantSurface[],routes:StreetGrid<Route>,treeKind:(k:PlantKind)=>boolean){
    const profiles=treeBands(models,treeKind),selected=new Map(groups);
    for(const [kind,plants] of groups){
      const bands=profiles.get(kind);
      if(!bands?.length)continue;
      const radius=Math.max(...bands.map(b=>b.r)),kept:Plant[]=[];
      const forms=[1,.78,.57,.43].map(width=>({
        width,
        bands:width===1?bands:bands.map(b=>({
          ...b,
          lo:b.lo+b.r*.2*(1-width),
          r:b.r*width,
        })),
      }));
      for(const plant of plants){
        const [x,,z]=plant.origin,r=radius*plant.scale;
        const candidates=new Set<Route>();
        for(let j=Math.floor((z-r)/32);j<=Math.floor((z+r)/32);j++)for(let i=Math.floor((x-r)/32);i<=Math.floor((x+r)/32);i++)
          for(const route of routes.at(i*32,j*32))candidates.add(route);
        const nearby=[...candidates];
        let placed=false;
        for(const form of forms){
          if(form.width!==1&&plant.streetRow!=="sidewalk")break;
          const specimen=form.width===1?plant:{...plant,widthFactor:form.width};
          const item={plant:specimen,bands:form.bands,radius:r*form.width};
          if(nearby.some(route=>touchesRoute(item,route)))continue;
          kept.push(specimen);this.trees.push(specimen);
          this.cells.add(item,x-item.radius-2,z-item.radius-2,x+item.radius+2,z+item.radius+2);
          placed=true;
          break;
        }
        // Surveyed sidewalk tree pits must never be left empty; keep a compact pruned street specimen.
        if(!placed&&plant.streetRow==="sidewalk"){
          const fallback=forms[2];
          const specimen={...plant,widthFactor:fallback.width};
          const item={plant:specimen,bands:fallback.bands.filter(b=>b.hi*plant.scale>headroom||b.r*plant.scale<.45),radius:r*fallback.width};
          kept.push(specimen);this.trees.push(specimen);
          this.cells.add(item,x-item.radius-2,z-item.radius-2,x+item.radius+2,z+item.radius+2);
        }
      }
      selected.set(kind,kept);
    }
    return selected;
  }
  blocks(x:number,z:number,y:number,radius:number,height:number){
    return this.cells.at(x,z).some(({plant:p,bands})=>{
      const d=Math.hypot(x-p.origin[0],z-p.origin[2])-radius;
      return bands.some(b=>d<b.r*p.scale&&y<p.origin[1]+b.hi*p.scale&&y+height>p.origin[1]+b.lo*p.scale);
    });
  }
  solids(x:number,z:number,y:number,height:number){
    const solids:Solid[]=[];
    for(const {plant:p,bands,radius} of this.cells.at(x,z)){
      const [px,py,pz]=p.origin,d=Math.hypot(x-px,z-pz);
      if(d>radius+1.5)continue;
      for(const b of bands){
        const bottom=py+b.lo*p.scale,top=py+b.hi*p.scale,r=b.r*p.scale/Math.cos(Math.PI/12);
        if(bottom>y+height+.6||top<y-.65||d>r+1.5)continue;
        solids.push({id:"tree",bottom,top,points:Array.from({length:12},(_,i)=>[px+r*Math.cos(i*Math.PI/6),pz+r*Math.sin(i*Math.PI/6)])});
      }
    }
    return solids;
  }
}
