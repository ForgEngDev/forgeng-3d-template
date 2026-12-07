import type {V3,Road} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {Plant} from "./planting.ts";
import type {QuayBox} from "./quayVista.ts";
import {frontage} from "./quayFrontage.ts";

type Segment={a:V3;b:V3};
export class StreetGrid<T>{
  private cells=new Map<string,T[]>();
  add(item:T,x0:number,z0:number,x1:number,z1:number){
    for(let z=Math.floor(z0/32);z<=Math.floor(z1/32);z++)for(let x=Math.floor(x0/32);x<=Math.floor(x1/32);x++){
      const key=x+","+z,items=this.cells.get(key);
      if(items)items.push(item);else this.cells.set(key,[item]);
    }
  }
  at(x:number,z:number){return this.cells.get(Math.floor(x/32)+","+Math.floor(z/32))??[];}
}
export function station(x:number,z:number,{a,b}:Segment){
  const dx=b[0]-a[0],dz=b[2]-a[2];
  return Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));
}
const district=(id:string)=>id.split("-")[0];
function urban(road:Road){
  return !road.motorway&&!road.bridges?.length&&!road.tunnels?.length&&
    /^(cape|bay|terraces|east|gardens|north|south|town)-/.test(road.id);
}
const fraction=(x:number)=>x-Math.floor(x);
function variation(x:number,z:number){return fraction(Math.sin(Math.round(x)*.173+Math.round(z)*.357)*43758.5453);}
export function cityCanopy(region:Region|undefined,plants:Plant[]){
  if(!region)return plants;
  const grid=new StreetGrid<Segment&{half:number;width:number}>();
  for(const road of region.roads.filter(urban))for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],half=road.width/2,width=road.sidewalkWidth??4.6,pad=half+width+1.6;
    grid.add({a,b,half,width},Math.min(a[0],b[0])-pad,Math.min(a[2],b[2])-pad,Math.max(a[0],b[0])+pad,Math.max(a[2],b[2])+pad);
  }
  return plants.map((p):Plant=>{
    if(p.kind!=="palm"&&p.kind!=="hornbeam")return p;
    const [x,y,z]=p.origin;
    const roadside=grid.at(x,z).some(edge=>{
      const {a,b,half,width}=edge,f=station(x,z,edge),offset=Math.hypot(x-a[0]-(b[0]-a[0])*f,z-a[2]-(b[2]-a[2])*f);
      return Math.abs(y-a[1]-f*(b[1]-a[1]))<1.7&&(offset>half+.25&&offset<half+width+1.6||half>7&&offset<1.8);
    });
    if(!roadside)return p;
    const v=variation(x,z),grove=.5+.5*Math.sin(x*.032+Math.sin(z*.041)*2);
    const kind=v<.15+.22*grove?"palm":grove>.67?"oak":grove<.25?"beech":"hornbeam";
    return {...p,kind,scale:Math.max(p.scale,kind==="palm"?9.4+v*3:11+grove*2.8+v*2.3)};
  });
}

// Each frontage is anchored at its own surveyed entrance. The projecting
// fabric stays above door and head height, even at its outside edge.
export function cityFronts(region:Region){
  const roads=new Map(region.roads.filter(urban).map(r=>[r.id,r]));
  const plants:Plant[]=[];
  const groups=new Map<string,QuayBox[]>(),views=new Map<string,{road:Road;score:number}>();
  for(const site of region.sites){
    const road=roads.get(site.frontStreet??""),m=region.models[site.model];
    if(!road||!m?.entry||m.family==="supertall"||/^(G2|D3|Cape North Avenue (13|14)-)/.test(site.civicParcel??""))continue;
    const [x,,z]=site.origin,v=variation(x,z);
    if(v>(m.family==="house"?.13:.53))continue;
    const [u,w]=m.entry,h=m.entryHeight;
    const faces=[
      {gap:Math.abs(w+m.depth/2),angle:0,half:m.width/2,along:u},
      {gap:Math.abs(w-m.depth/2),angle:Math.PI,half:m.width/2,along:u},
      {gap:Math.abs(u+m.width/2),angle:-Math.PI/2,half:m.depth/2,along:w},
      {gap:Math.abs(u-m.width/2),angle:Math.PI/2,half:m.depth/2,along:w},
    ];
    const face=faces.sort((a,b)=>a.gap-b.gap)[0];
    if(face.gap>1.8||face.half-Math.abs(face.along)<1.25)continue;
    const f=frontage(frontage(site.origin,site.yaw).point(u,h,w),site.yaw+face.angle);
    const block=district(road.id),boxes=groups.get(block)??[];groups.set(block,boxes);
    const place=(du:number,dy:number,dw:number,width:number,height:number,depth:number,tint:string,pitch=0)=>{
      boxes.push({center:f.point(du,dy,dw),size:[width,height,depth],yaw:f.yaw,tint,pitch});
    };
    const span=Math.min(face.half*.92,2*(face.half-Math.abs(face.along)-.18),m.family==="house"?4.1:8.7);
    const palette=["#98714f","#687d65","#ae6c54","#627e89","#aa946c"];
    const color=palette[Math.floor(variation(z,x)*palette.length)];
    const depth=m.family==="house"?.95:1.65;
    place(0,3.07,-depth*.45,span,.16,depth,color,-.09);
    place(0,2.93,-depth*.94,span,.20,.09,color);
    if(v<.23&&span>5)for(const side of [-1,1])place(side*span*.43,2.89,-.43,.08,.13,.9,"#4b5351");
    if(m.floors>=2&&v>.28&&span>4){
      // A planted upper ledge uses the canopy supports; the walk below stays open.
      const offset=(v>.40?1:-1)*span*.27;
      place(offset,3.31,-.48,2.1,.32,.72,"#947d65");
      for(const du of [-.58,.04,.64])plants.push({kind:du===.04?"oleander":"scrub",
        origin:f.point(offset+du,3.48,-.48),yaw:v*19+du,scale:.63+v*.4,dryness:v*.15});
    }
    const score=road.width+(m.family==="house"?0:3)+v;
    if(road.points.length===2&&score>(views.get(block)?.score??-Infinity))views.set(block,{road,score});
  }
  return {groups:[...groups.values()],views,plants};
}
export function cityCamera(region:Region){
  const {views}=cityFronts(region);
  const roads=["cape","bay","terraces","east","gardens","north","south","town"].map(k=>views.get(k)?.road??region.roads.find(r=>urban(r)&&district(r.id)===k&&r.points.length===2)).filter((r):r is Road=>!!r);
  if(!roads.length)return;
  return (seconds:number)=>{
    const road=roads[Math.min(roads.length-1,Math.floor(Math.max(0,seconds)/10))], [a,b]=road.points;
    const dist=Math.hypot(a[0]-b[0],a[2]-b[2]),forward=Math.min(.79,.18+45/Math.max(1,dist));
    const point=(t:number,h:number):V3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+h,a[2]+(b[2]-a[2])*t];
    const eye=point(.18,3.6),look=point(forward,2.7);
    const side=Math.min(road.width*.28,4.8);
    for(const p of [eye,look]){
      p[0]-=(b[2]-a[2])/Math.max(1,dist)*side;
      p[2]+=(b[0]-a[0])/Math.max(1,dist)*side;
    }
    return {eye,look};
  };
}
import type {XZ} from "./contracts.ts";

// In districts with narrow sidewalks, plant on the landward side. Verify all
// nearby footprints and road edges, not only the lot which supplied the road.
export function cityPocketTrees(region:Region,ground:(x:number,z:number)=>number){
  const buildings=new StreetGrid<{origin:V3;c:number;s:number;w:number;d:number}>();
  const edges=new StreetGrid<Segment&{margin:number}>(),used=new StreetGrid<XZ>();
  for(const site of region.sites){
    const m=region.models[site.model];if(!m)continue;
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw),w=m.width/2,d=m.depth/2;
    const [x,,z]=site.origin,extent=Math.hypot(w,d)+6;
    buildings.add({origin:site.origin,c,s,w,d},x-extent,z-extent,x+extent,z+extent);
  }
  for(const road of region.roads)for(let j=1;j<road.points.length;j++){
    const a=road.points[j-1],b=road.points[j],margin=road.width/2+(urban(road)?road.sidewalkWidth??(road.width>=17?5.8:road.width>=10?4.6:3.2):2);
    edges.add({a,b,margin},Math.min(a[0],b[0])-margin,Math.min(a[2],b[2])-margin,Math.max(a[0],b[0])+margin,Math.max(a[2],b[2])+margin);
  }
  const remember=(p:XZ)=>used.add(p,p[0]-9,p[1]-9,p[0]+9,p[1]+9);
  for(const p of region.trees??[])remember(p);
  const access=new StreetGrid<Segment>();
  for(const lane of region.walks??[])for(let j=1;j<lane.length;j++){
    const a=lane[j-1],b=lane[j];
    access.add({a,b},Math.min(a[0],b[0])-3,Math.min(a[2],b[2])-3,Math.max(a[0],b[0])+3,Math.max(a[2],b[2])+3);
  }
  const plants:Plant[]=[];
  for(const road of region.roads){
    if(!urban(road)||road.points.length!==2||road.pullout||road.driveway||road.driveways?.length)continue;
    const [a,b]=road.points,len=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(len<36)continue;
    const dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len,walk=road.sidewalkWidth??(road.width>=17?5.8:road.width>=10?4.6:3.2);
    const seed=variation(a[0]+b[0],a[2]+b[2]);
    for(const side of [-1,1])for(let u=15+seed*9+(side+1)*2;u<len-15;u+=22+seed*9){
      const v=variation(u+a[0],side+b[2]);
      const offset=(road.width/2+walk+2.2+v*2.1)*side;
      const x=a[0]+dx*u-dz*offset,z=a[2]+dz*u+dx*offset;
      const distance=(seg:Segment)=>{
        const f=station(x,z,seg);
        return Math.hypot(x-seg.a[0]-(seg.b[0]-seg.a[0])*f,z-seg.a[2]-(seg.b[2]-seg.a[2])*f);
      };
      if(used.at(x,z).some(q=>Math.hypot(q[0]-x,q[1]-z)<8.5)||edges.at(x,z).some(edge=>distance(edge)<edge.margin+.1)||
        access.at(x,z).some(seg=>distance(seg)<2.5))continue;
      let nearLot=false;
      const overlaps=buildings.at(x,z).some(h=>{
        const xx=x-h.origin[0],zz=z-h.origin[2],gap=Math.hypot(Math.max(0,Math.abs(xx*h.c+zz*h.s)-h.w),Math.max(0,Math.abs(zz*h.c-xx*h.s)-h.d));
        if(gap<25)nearLot=true;
        return gap<4.8;
      });
      if(overlaps||!nearLot)continue;
      const y=ground(x,z);
      if(!Number.isFinite(y)||Math.abs(y-a[1]-(b[1]-a[1])*u/len)>1.15)continue;
      remember([x,z]);
      plants.push({kind:v<.16?"palm":v>.67?"oak":"hornbeam",origin:[x,y,z],scale:10.7+3*v,yaw:v*5.9,dryness:v*.18});
    }
  }
  return plants;
}
