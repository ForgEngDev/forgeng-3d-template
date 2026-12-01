import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {airportDevelopmentClearance} from "./islandAir.ts";
import {sidewalkCornerBeds} from "./cityPavement.ts";
import {inDistrict} from "./districtFootprint.ts";
import {split} from "./islandRing.ts";
import {grade,segment} from "./math.ts";
import {buildPeninsulaBlock} from "./peninsulaFrontage.ts";
import {districtBuildings} from "./districtBuildings.ts";
import {metroBand,metroCentre} from "./metroZoning.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {Terrain} from "./terrain.ts";
import type {TownSite} from "./townPlan.ts";
import {residentialCourt,streetFrontage} from "./urbanFrontage.ts";
import {corridorDistance} from "./woodland.ts";

const id="bay-meadows";
const horizontal=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
type Node={id:string;point:V3};
type Parcel={nodes:Node[];roads:Road[];polygon:XZ[]};
type Survey={a:number;b:number;streets:Road[];parcels:Parcel[];score:number;focus:V3;gate:Node};

/** Lay out a walkable quarter behind M2. Two public junctions serve all the
 * blocks from the interior, keeping private driveways off the through road. */
export function addPeninsulaQuarter(world:World){
  const r=world.region!,host=r.roads.find(road=>road.id==="island-link-regional-bay");
  const bay=r.settlements?.find(city=>city.id==="bay");
  if(!host||!bay?.boundary||bay.neighborhoods?.some(n=>n.id===id))return;
  const metro=metroCentre(r),program=districtBuildings(r.models,metro);
  const t=new Terrain(world.settings,[...world.earthworks]).enableCache(),airports=r.airports?.airports??[];
  const transport=[...world.roads,...r.roads.filter(road=>road!==host),
    ...(r.islandRail?.lines??[]).map(l=>({points:l.points,width:28})),
    ...(r.transit?.reaches??[]).map(reach=>({points:reach.track,width:24})),
    ...r.trails.map(points=>({points,width:5})),...r.rocks.map(k=>({points:[k.origin,k.origin],width:2*k.length})),
    ...r.sites.map(site=>{const m=r.models[site.model];return {points:[site.origin,site.origin],width:Math.hypot(m.width,m.depth)};})];
  const clear=corridorDistance(transport,20),toHost=corridorDistance([host],30);
  const dry=(x:number,z:number)=>t.base(x,z)>t.waterLevel(x,z)+4&&t.landscape.wetAt(x,z)<.10&&!lakeReserveAt(r.peninsulaLake,x,z);
  const chain=[0];for(let i=1;i<host.points.length;i++)chain.push(chain[i-1]+horizontal(host.points[i],host.points[i-1]));
  function survey(a:number,b:number,cols:number,rows:number,side:number,depth:number):Survey|undefined{
    const start=host!.points[a],end=host!.points[b],length=horizontal(start,end);
    if(length/(chain[b]-chain[a])<.975)return;
    const ux=(end[0]-start[0])/length,uz=(end[2]-start[2])/length,nx=-uz*side,nz=ux*side;
    const grid:Node[][]=[],entry:Node={id:id+"-junction-a",point:start},exit:Node={id:id+"-junction-b",point:end};
    for(let j=0;j<=rows;j++){
      const line:Node[]=[];
      for(let i=0;i<=cols;i++){
        const u=i*length/cols,v=28+j*depth,x=start[0]+u*ux+v*nx,z=start[2]+u*uz+v*nz;
        line.push({id:id+"-"+i+"-"+j,point:[x,t.base(x,z),z]});
      }
      grid.push(line);
    }
    const streets:Road[]=[],edges=new Map<string,Road>();
    let worstGrade=0,worstCut=0;
    function street(p:Node,q:Node,width:number,access=false){
      const key=[p.id,q.id].sort().join("/"),old=edges.get(key);if(old)return old;
      const run=horizontal(p.point,q.point),g=grade(p.point,q.point);
      if(g>Math.min(.075,world.settings.maxRoadGrade))return;
      worstGrade=Math.max(worstGrade,g);
      const steps=Math.ceil(run/8);
      for(let i=0;i<=steps;i++){
        const f=i/steps,x=p.point[0]*(1-f)+q.point[0]*f,z=p.point[2]*(1-f)+q.point[2]*f,y=p.point[1]*(1-f)+q.point[1]*f;
        if(clear(x,z)<12||!access&&toHost(x,z)<9||!dry(x,z)||airportDevelopmentClearance(airports,x,z,22))return;
        const cut=Math.abs(t.height(x,z)-y);
        if(cut>1.65)return;
        worstCut=Math.max(worstCut,cut);
      }
      const road:Road={id:id+"-street-"+streets.length,from:p.id,to:q.id,width,points:[p.point,q.point],maxGrade:g};
      streets.push(road);edges.set(key,road);return road;
    }
    if(!street(entry,grid[0][0],8,true)||!street(exit,grid[0][cols],8,true))return;
    const parcels:Parcel[]=[];
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const corners=[grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]];
      if(side<0)corners.reverse();
      const roads:Road[]=[];
      for(let k=0;k<4;k++){
        const p=corners[k],q=corners[(k+1)%4],avenue=grid[0].includes(p)&&grid[0].includes(q);
        const road=street(p,q,avenue?10.4:6.5);if(!road)return;
        roads.push(road);
      }
      for(let u=0;u<=8;u++)for(let v=0;v<=8;v++){
        const dx=(i+u/8)*length/cols,dz=28+(j+v/8)*depth,x=start[0]+ux*dx+nx*dz,z=start[2]+uz*dx+nz*dz;
        if(clear(x,z)<12||toHost(x,z)<9||!dry(x,z)||airportDevelopmentClearance(airports,x,z,22)||
          r.settlements!.some(city=>inDistrict(city,x,z,9)))return;
      }
      parcels.push({nodes:corners,roads,polygon:corners.map(({point:p}):XZ=>[p[0],p[2]])});
    }
    const score=parcels.length*100-worstGrade*40-worstCut;
    return {a,b,streets,parcels,score,focus:grid[1][Math.floor(cols/2)].point,gate:entry};
  }
  function develop(plan:Survey){
    const sites:TownSite[]=[],walks:V3[][]=[],foundations:Earthwork[]=[],trees:XZ[]=[],gardens:XZ[][]=[],plazas:XZ[][]=[];
    const bank=(x:number,z:number,road:Road)=>segment(x,z,road.points[0],road.points[1]).height;
    const zoning:NonNullable<typeof r.peninsulaBlocks>=[];
    for(const [index,{nodes,roads,polygon}] of plan.parcels.entries()){
      const center:XZ=[polygon.reduce((s,p)=>s+p[0],0)/4,polygon.reduce((s,p)=>s+p[1],0)/4];
      const first=sites.length,main=roads.findIndex(road=>road.width>=10);
      const use=main>=0&&index%2===0?"high-street":metro&&metroBand(metro,center)==="outer"?"garden":"residential";
      const frontage=streetFrontage(id,true,use==="garden",nodes,roads,r.models,bank,{sites,walks,foundations},undefined,(x,z)=>t.base(x,z),.05);
      buildPeninsulaBlock({center,corners:nodes,streets:roads},use,r.models,frontage,undefined,
        (street,key,isMain)=>program(id,street,key,isMain,use,center));
      if(sites.length-first<2)return;
      residentialCourt(center,nodes,roads,frontage.occupied,gardens,plazas,trees);
      zoning.push({district:id,use,polygon});
    }
    if(sites.length>=8)return {...plan,sites,walks,foundations,trees,gardens,plazas,zoning};
  }
  function findSite(){
    const protectedSpans=[...host!.bridges??[],...host!.tunnels??[]];
    for(const [cols,rows] of [[5,2],[4,2],[3,2],[5,1],[2,2],[4,1],[3,1],[2,1]]){
      for(const [width,depth] of [[78,74],[65,60]]){
        const feasible:Survey[]=[];
        // M2 is already surveyed at roughly ten-metre intervals. An exit can
        // fit between two steep faces a single sample apart.
        for(let a=2;a<chain.length-2;a++){
          if(chain[a]<45)continue;
          const b=chain.findIndex(s=>s>=chain[a]+cols*width);
          if(b<0||chain.at(-1)!-chain[b]<45||protectedSpans.some(([lo,hi])=>hi>=a-2&&lo<=b+2))continue;
          for(const side of [-1,1]){
            const plan=survey(a,b,cols,rows,side,depth);
            if(plan)feasible.push(plan);
          }
        }
        for(const plan of feasible.sort((a,b)=>b.score-a.score)){
          const district=develop(plan);if(district)return district;
        }
      }
    }
  }
  const district=findSite();if(!district)return;
  const {a,b,streets,parcels,focus,gate,sites,walks,foundations,trees,gardens,plazas,zoning}=district;
  const cuts=new Map([[a,gate.id],[b,id+"-junction-b"]]);
  r.roads.splice(r.roads.indexOf(host),1,...split(host,cuts));r.roads.push(...streets);
  const boundary=new Map<Road,[number,number,number,number]>();
  for(const parcel of parcels)parcel.roads.forEach((road,i)=>{
    const p=parcel.polygon[i],q=parcel.polygon[(i+1)%4];
    if(!boundary.delete(road))boundary.set(road,[p[0],p[1],q[0],q[1]]);
  });
  // The bay retains its station and service area. The separate group of
  // blocks is a named neighbourhood in that municipality.
  bay.boundary.push(...boundary.values());
  const c=Math.cos(bay.yaw),s=Math.sin(bay.yaw);
  for(const [x,z] of boundary.values()){
    const dx=x-bay.center[0],dz=z-bay.center[2];
    bay.halfWidth=Math.max(bay.halfWidth,Math.abs(dx*c+dz*s));
    bay.halfDepth=Math.max(bay.halfDepth,Math.abs(dz*c-dx*s));
  }
  (bay.neighborhoods??=[]).push({id,name:"Rečne livade",focus});
  (r.peninsulaBlocks??=[]).push(...zoning);r.gardens.push(...gardens);r.plazas.push(...plazas);r.trees.push(...trees);
  for(const road of streets)world.earthworks.push({id:road.id,kind:"road",points:road.points,halfWidth:road.width/2+3.2,blend:5,operation:"cut-fill"});
  world.earthworks.push(...sidewalkCornerBeds(streets),...foundations);
  const finished=new Terrain(world.settings,world.earthworks).enableCache();
  for(const [i,site] of sites.entries()){
    // The original path is the grade design for its earthwork. Survey the
    // finished path into separate points so measuring it never changes that grade.
    walks[i]=walks[i].map(([x,,z]):V3=>[x,finished.surface(x,z),z]);
    site.origin[1]=walks[i][0][1]+.07-r.models[site.model].entryHeight;
  }
  const later=r.settlements!.slice(r.settlements!.indexOf(bay)+1);
  const at=r.sites.length-later.reduce((sum,city)=>sum+city.count,0);
  r.walks.splice(at,0,...walks);r.sites.splice(at,0,...sites);bay.count+=sites.length;
}
