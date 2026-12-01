import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {sidewalkCornerBeds} from "./cityPavement.ts";
import {districtBuildings} from "./districtBuildings.ts";
import {employmentFrontier,metroBand,metroCentre} from "./metroZoning.ts";
import {formations,split} from "./islandRing.ts";
import {grade,segment} from "./math.ts";
import {buildPeninsulaBlock,type PeninsulaUse} from "./peninsulaFrontage.ts";
import {connectPeninsulaDistricts,distance,peninsulaQuarters,surveyPeninsulaDistricts,type DistrictBlock} from "./peninsulaDistrictSurvey.ts";
import {clearTowerApproaches,quarterSkyline,type TowerGroup} from "./peninsulaSkyline.ts";
import {Terrain} from "./terrain.ts";
import type {TownSite} from "./townPlan.ts";
import {residentialCourt,streetFrontage} from "./urbanFrontage.ts";

type Development={sites:TownSite[];walks:V3[][];foundations:Earthwork[];gardens:XZ[][];plazas:XZ[][];trees:XZ[];use:PeninsulaUse};

/** Build the southern metropolitan districts after surveying the airport,
 * intercity railway and motorway, when their rights of way are known. */
export function addPeninsulaDistricts(world:World){
  const r=world.region,cities=r?.settlements;
  if(!r||!cities||!r.peninsulaBlocks?.length||r.peninsulaBlocks.some(b=>peninsulaQuarters.some(q=>q.id===b.district)))return;
  const t=new Terrain(world.settings,world.earthworks.slice()).enableCache();
  const survey=surveyPeninsulaDistricts(world,t);
  const developments=new Map<DistrictBlock,Development>();
  const stationPoints=(r.islandRail?.stations??[]).map(s=>s.access);
  const centre=metroCentre(r),program=districtBuildings(r.models,centre),freight=employmentFrontier(r.roads,centre);
  const streetHeight=(x:number,z:number,street:Road)=>segment(x,z,street.points[0],street.points[1]).height;
  const develop=(b:DistrictBlock,highrise?:TowerGroup)=>{
    const [x,z]=b.center,id=peninsulaQuarters[b.district].id;
    if(!cities.some(c=>id.startsWith(c.id+"-")))return;
    const avenue=b.streets.some(s=>s.width>=10),station=stationPoints.some(p=>Math.hypot(x-p[0],z-p[2])<370);
    const band=centre?metroBand(centre,b.center):"urban";
    const use:PeninsulaUse=highrise?"business":freight(id,b.center)?"employment":
      station?"station-mixed":band==="core"?"business":band==="outer"?
        avenue&&(id==="bay-south-shore"||b.streets.some(s=>s.width>=13))?"high-street":"garden":
        avenue?"high-street":"residential";
    const d:Development={sites:[],walks:[],foundations:[],gardens:[],plazas:[],trees:[],use};
    const frontage=streetFrontage(id,true,use==="garden",b.corners,b.streets,r.models,streetHeight,d,undefined,(x,z)=>t.base(x,z),.05,1.8);
    buildPeninsulaBlock(b,use,r.models,frontage,highrise,(street,key,main)=>program(id,street,key,main,use,b.center));
    if(!d.sites.length)return;
    if(use!=="garden")residentialCourt(b.center,b.corners,b.streets,frontage.occupied,d.gardens,d.plazas,d.trees);
    return d;
  };
  for(const b of survey.blocks){
    const frontage=develop(b);
    if(frontage)developments.set(b,frontage);
  }
  const {blocks,links}=connectPeninsulaDistricts(world,t,survey,[...developments.keys()]);
  // A block that carries housing can still be too steep for a single tower
  // floor plate. Establish district centres only among connected, feasible lots.
  const fitsTower=(block:DistrictBlock)=>clearTowerApproaches(block,r.airports?.airports??[]) &&
    !!develop(block,{floors:22})?.sites.some(s=>r.models[s.model].family==="tower");
  for(const [block,group] of quarterSkyline(blocks,stationPoints,fitsTower)){
    const frontage=develop(block,group);
    if(frontage?.sites.some(s=>r.models[s.model].family==="tower"))developments.set(block,frontage);
  }
  const roads=new Set<Road>(),cuts=new Map<Road,Map<number,string>>();
  for(const b of blocks)for(const road of b.streets)roads.add(road);
  for(const [i,{from,to,gate,district,flyover}] of links.entries()){
    if(flyover){roads.add(flyover);continue;}
    if(gate && gate.index!==0 && gate.index!==gate.road.points.length-1){
      const points=cuts.get(gate.road)??new Map();points.set(gate.index,gate.id);cuts.set(gate.road,points);
    }
    roads.add({id:peninsulaQuarters[district].id+"-access-"+i,from:from.id,to:to.id,points:[from.point,to.point],width:8,
      maxGrade:grade(from.point,to.point)});
  }
  for(const [host,nodes] of cuts){
    const parts=split(host,nodes);
    parts.slice(1).forEach((p,i)=>p.id=host.id+"-urban-leg-"+(i+1));
    r.roads.splice(r.roads.indexOf(host),1,...parts);
  }
  r.roads.push(...roads);
  for(const rd of roads){
    if(rd.bridges?.length)world.earthworks.push(...formations(rd));
    else world.earthworks.push({id:rd.id,kind:"road",points:rd.points,halfWidth:rd.width/2+3.2,blend:4,operation:"cut-fill"});
  }
  world.earthworks.push(...sidewalkCornerBeds([...roads]));
  const initialCount=cities.reduce((s,c)=>s+c.count,0);
  let at=r.sites.length-initialCount;
  const entries:{site:TownSite;index:number}[]=[];
  for(const city of cities){
    at+=city.count;
    for(const [district,q] of peninsulaQuarters.entries()){
      if(!q.id.startsWith(city.id+"-"))continue;
      const local=blocks.filter(b=>b.district===district);
      if(!local.length)continue;
      const boundary=new Map<Road,[number,number,number,number]>(),sites:TownSite[]=[],walks:V3[][]=[];
      for(const b of local){
        const d=developments.get(b)!;
        // The frontage compiler numbers its foundations per collection.
        // Bind them to this block so mutable terrain edit IDs remain unique.
        const key=b.corners[0].id;
        for(const edit of d.foundations)world.earthworks.push({...edit,id:edit.id+"-"+key});
        sites.push(...d.sites);walks.push(...d.walks);
        r.gardens.push(...d.gardens);r.plazas.push(...d.plazas);r.trees.push(...d.trees);
        r.peninsulaBlocks.push({district:q.id,use:d.use,polygon:b.polygon});
        for(let i=0;i<4;i++){
          const road=b.streets[i],a=b.polygon[i],c=b.polygon[(i+1)%4];
          if(!boundary.delete(road))boundary.set(road,[a[0],a[1],c[0],c[1]]);
        }
      }
      (city.boundary??=[]).push(...boundary.values());
      const c=Math.cos(city.yaw),s=Math.sin(city.yaw);
      for(const [x,z] of boundary.values()){
        const dx=x-city.center[0],dz=z-city.center[2];
        city.halfWidth=Math.max(city.halfWidth,Math.abs(dx*c+dz*s));city.halfDepth=Math.max(city.halfDepth,Math.abs(dz*c-dx*s));
      }
      const mean:V3=[local.reduce((n,b)=>n+b.center[0],0)/local.length,0,local.reduce((n,b)=>n+b.center[1],0)/local.length];
      const focus=local.flatMap(b=>b.corners).reduce((a,b)=>distance(a.point,mean)<distance(b.point,mean)?a:b).point;
      (city.neighborhoods??=[]).push({id:q.id,name:q.name,focus});
      r.sites.splice(at,0,...sites);r.walks.splice(at,0,...walks);
      for(const [i,site] of sites.entries())entries.push({site,index:at+i});
      city.count+=sites.length;at+=sites.length;
    }
  }
  const finished=new Terrain(world.settings,world.earthworks).enableCache();
  for(const {site,index} of entries){
    const walk=r.walks[index].map(([x,,z]):V3=>[x,finished.surface(x,z),z]);
    r.walks[index]=walk;site.origin[1]=walk[0][1]+.07-r.models[site.model].entryHeight;
  }
}
