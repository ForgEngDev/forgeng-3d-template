import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {inside} from "./math.ts";
import {buildPeninsulaBlock,peninsulaEnvelopes,type PeninsulaUse} from "./peninsulaFrontage.ts";
import type {Terrain} from "./terrain.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import {streetFrontage} from "./urbanFrontage.ts";
import type {districtBuildings} from "./districtBuildings.ts";

const historic=new Set(["cape","east","gardens","bay","bay-meadows"]);
const bounds=(poly:XZ[])=>[Math.min(...poly.map(p=>p[0])),Math.min(...poly.map(p=>p[1])),
  Math.max(...poly.map(p=>p[0])),Math.max(...poly.map(p=>p[1]))];
type Lots={sites:TownSite[];walks:V3[][];foundations:Earthwork[]};

/** Subdivide vacant street frontages amongst retained buildings. Survey
 * against the recorded footprints, final entrance paths and public space;
 * their existing floor area counts against the same zoning envelope. */
export function historicFrontage(world:World,terrain:Terrain,streetAt:(a:XZ,b:XZ)=>Road|undefined,
  clear:(x:number,z:number)=>number,program:ReturnType<typeof districtBuildings>,waterfrontReserves:XZ[][]=[]){
  const r=world.region!,developments:{district:string;lots:Lots}[]=[];
  const reservations:{polygon:XZ[];extent:number[]}[]=[];
  const reserve=(polygon:XZ[])=>reservations.push({polygon,extent:bounds(polygon)});
  for(const polygon of [...(r.gardens??[]),...(r.plazas??[]),...waterfrontReserves])reserve(polygon);
  for(const [i,site] of r.sites.entries()){
    const m=r.models[site.model],w=m.width/2,d=m.depth/2;
    const plates=m.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]];
    const [left,front,right,back]=bounds(plates.flat());
    reserve([[left-2.5,front-2.5],[right+2.5,front-2.5],[right+2.5,back+2.5],[left-2.5,back+2.5]]
      .map(([x,z])=>sitePoint(site,x,z)));
    const walk=r.walks[i];
    for(let k=1;k<walk.length;k++){
      const a=walk[k-1],b=walk[k],run=Math.hypot(b[0]-a[0],b[2]-a[2]);if(!run)continue;
      const nx=2.2*(a[2]-b[2])/run,nz=2.2*(b[0]-a[0])/run;
      reserve([[a[0]+nx,a[2]+nz],[b[0]+nx,b[2]+nz],[b[0]-nx,b[2]-nz],[a[0]-nx,a[2]-nz]]);
    }
  }
  for(const [i,block] of (r.peninsulaBlocks??[]).entries()){
    if(!historic.has(block.district)||!Object.hasOwn(peninsulaEnvelopes,block.use))continue;
    const {polygon,district}=block,use=block.use as PeninsulaUse;
    const streets:Road[]=[];
    for(let k=0;k<polygon.length;k++){
      const road=streetAt(polygon[k],polygon[(k+1)%polygon.length]);
      if(!road||road.motorway||road.bridges?.length||road.tunnels?.length)break;
      streets.push(road);
    }
    if(streets.length!==polygon.length)continue;
    const corners=polygon.map(([x,z])=>({id:x+","+z,point:[x,terrain.surface(x,z),z] as V3}));
    const center:XZ=[polygon.reduce((s,p)=>s+p[0],0)/polygon.length,polygon.reduce((s,p)=>s+p[1],0)/polygon.length];
    const [w,n,e,s]=bounds(polygon),existing={footprint:0,floorArea:0};
    for(const site of r.sites){
      const [x,,z]=site.origin;if(x<w||x>e||z<n||z>s||!inside([x,z],polygon))continue;
      const m=r.models[site.model],area=m.envelope?.footprint??m.width*m.depth;
      existing.footprint+=area;existing.floorArea+=m.envelope?.grossFloorArea??area*m.floors;
    }
    const lots:Lots={sites:[],walks:[],foundations:[]};
    const frontage=streetFrontage(district+"-infill-"+i,true,use==="garden",corners,streets,r.models,
      (x,z)=>terrain.surface(x,z),lots,clear,(x,z)=>terrain.base(x,z),.04);
    for(const {polygon:obstacle,extent} of reservations)
      if(extent[0]<e&&extent[2]>w&&extent[1]<s&&extent[3]>n)frontage.reserve(obstacle);
    const admitsHouse=use==="garden"||use==="residential";
    buildPeninsulaBlock({center,corners,streets},use,r.models,frontage,undefined,(road,key,main)=>{
      const candidates=program(district,road,key,main,use,center);
      return admitsHouse?candidates:candidates.filter(m=>m.family!=="house");
    },existing);
    if(lots.sites.length)developments.push({district,lots});
  }
  return developments;
}
