import {airportDevelopmentClearance} from "./islandAir.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import {districtBuildings} from "./districtBuildings.ts";
import {employmentFrontier,metroCentre,metroBand} from "./metroZoning.ts";
import {historicFrontage} from "./historicFrontage.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {polygonsOverlap,seedOf,segment} from "./math.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {peninsulaQuarters} from "./peninsulaDistrictSurvey.ts";
import type {PeninsulaBlock} from "./peninsulaPlan.ts";
import {Terrain} from "./terrain.ts";
import type {TownSite} from "./townPlan.ts";
import {streetFrontage} from "./urbanFrontage.ts";
import {corridorDistance} from "./woodland.ts";

const quarters=new Set(["cape","gardens","east","bay","bay-meadows",...peninsulaQuarters.map(q=>q.id)]);
const edgeKey=(a:XZ,b:XZ)=>[a.join(","),b.join(",")].sort().join("/");
const xz=(p:V3):XZ=>[p[0],p[2]];
const box=(p:XZ[])=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];

function* frontageStrips(length:number,road:Road){
  // Start with the whole street. A stream, junction or steeper shoulder
  // can clip just one end; survey shorter lots along the same sidewalk.
  const left=Math.max(8,road.width/2+cityWalkWidth(road)+1.5),right=length-left,midpoint=length/2;
  const intervals=[[left,right],[left,midpoint-.6],[midpoint+.6,right],
    [left,left+(right-left)*.70],[right-(right-left)*.70,right]];
  for(const [startAt,endAt] of intervals){
    if(endAt-startAt<16)continue;
    for(const depth of [39,31,25,21])yield {startAt,endAt,depth,whole:startAt===left&&endAt===right};
  }
  // A bend or intersecting road may occupy both corners of the street.
  // Sample individual infill parcels behind the remaining stretch of curb.
  for(let startAt=left;startAt+18<=right;startAt+=9)
    for(const width of [31,23,18]){
      const endAt=startAt+width;if(endAt>right)continue;
      for(const depth of [31,25,21])yield {startAt,endAt,depth,whole:false};
    }
}

/** Complete the opposite frontage of connected district streets where a
 * whole block cannot fit between the curb and the next terrain constraint. */
export function addEstuaryFrontage(world:World,waterfrontReserves:XZ[][]=[]){
  const r=world.region,blocks=r?.peninsulaBlocks;
  if(!r||!blocks?.length||!r.settlements?.length||world.earthworks.some(e=>
    e.id.includes("-estuary-front-")||/^(?:cape|east|gardens|bay)(?:-[a-z-]+)?-infill-\d+-pad-/.test(e.id)))return;
  const t=new Terrain(world.settings,world.earthworks.slice()).enableCache();
  const edges=new Map<string,{district:string;a:XZ;b:XZ;count:number}>();
  const occupied=[...blocks.map(b=>b.polygon),...(r.gardens??[]),...(r.plazas??[]),...waterfrontReserves]
    .map(polygon=>({polygon,bounds:box(polygon)}));
  for(const block of blocks)for(let i=0;i<block.polygon.length;i++){
    const a=block.polygon[i],b=block.polygon[(i+1)%block.polygon.length],key=edgeKey(a,b),edge=edges.get(key);
    if(edge)edge.count++;else edges.set(key,{district:block.district,a,b,count:1});
  }
  const roads=new Map(r.roads.filter(q=>q.points.length===2).map(q=>[edgeKey(xz(q.points[0]),xz(q.points[1])),q]));
  const clear=corridorDistance([...world.roads,...r.roads,
    ...(r.islandRail?.lines??[]).map(q=>({points:q.points,width:30})),
    ...(r.transit?.reaches??[]).map(q=>({points:q.track,width:25})),...r.trails.map(points=>({points,width:6})),
    ...r.rocks.map(q=>({points:[q.origin,q.origin],width:q.length*2})),
    ...r.sites.map(s=>({points:[s.origin,s.origin],width:Math.hypot(r.models[s.model].width,r.models[s.model].depth)}))],20);
  const centre=metroCentre(r),program=districtBuildings(r.models,centre),freight=employmentFrontier(r.roads,centre);
  const streetside=(x:number,z:number,road:Road)=>segment(x,z,road.points[0],road.points[1]).height;
  const byCity=new Map<string,{sites:TownSite[];walks:V3[][]}>();
  const additions={sites:new Set<TownSite>(),blocks:new Set<PeninsulaBlock>()};
  const dry=(x:number,z:number)=>t.base(x,z)>t.waterLevel(x,z)+3.5&&t.landscape.wetAt(x,z)<.095&&
    !airportDevelopmentClearance(r.airports?.airports??[],x,z,24)&&!lakeReserveAt(r.peninsulaLake,x,z);
  function register(cityId:string,lots:{sites:TownSite[];walks:V3[][];foundations:Earthwork[]}){
    const added=byCity.get(cityId)??{sites:[],walks:[]};byCity.set(cityId,added);
    added.sites.push(...lots.sites);added.walks.push(...lots.walks);
    for(const site of lots.sites)additions.sites.add(site);
    world.earthworks.push(...lots.foundations);
  }
  for(const {district,lots} of historicFrontage(world,t,(a,b)=>roads.get(edgeKey(a,b)),
    (x,z)=>dry(x,z)?clear(x,z):-Infinity,program,waterfrontReserves))register(district.split("-")[0],lots);
  const frontages=[...edges.entries()].filter(([,edge])=>edge.count===1&&quarters.has(edge.district))
    .map(([key,{district,a,b}])=>({district,a,b,street:roads.get(key)}));
  // Survey the public streets linking adjacent quarters as well. They can
  // serve two frontages between their junctions without new access on M2.
  for(const street of r.roads){
    const district=peninsulaQuarters.find(q=>street.id.startsWith(q.id+"-access-"))?.id;
    if(!district||street.points.length!==2||street.bridges?.length||street.tunnels?.length)continue;
    const a=xz(street.points[0]),b=xz(street.points[1]);
    frontages.push({district,a,b,street},{district,a:b,b:a,street});
  }
  for(const {district,a,b,street} of frontages){
    if(!street||street.motorway||street.bridges?.length||street.tunnels?.length)continue;
    // Mapped blocks wind towards their interior. Reverse the exposed edge so
    // the left-hand frontage addresses the other side of the same sidewalk.
    const dx=a[0]-b[0],dz=a[1]-b[1],length=Math.hypot(dx,dz);
    if(length<33)continue;
    const point=(u:number,v:number):XZ=>[b[0]+(dx*u-dz*v)/length,b[1]+(dz*u+dx*v)/length];
    const granted:[number,number][]=[];
    for(const {startAt,endAt,depth,whole} of frontageStrips(length,street)){
      if(granted.some(([lo,hi])=>startAt<hi&&endAt>lo))continue;
      const run=endAt-startAt;
      const polygon=[point(startAt,0),point(endAt,0),point(endAt,depth),point(startAt,depth)];
      const bounds=box(polygon);
      if(occupied.some(p=>p.bounds[0]<bounds[2]&&p.bounds[2]>bounds[0]&&p.bounds[1]<bounds[3]&&p.bounds[3]>bounds[1]&&
        polygonsOverlap(polygon,p.polygon)))continue;
      const verge=street.width/2+cityWalkWidth(street);
      let feasible=true;
      const samples=Math.max(8,Math.ceil(run/7));
      for(let i=0;i<=samples&&feasible;i++)for(let j=0;j<=5;j++){
        const [x,z]=point(startAt+run*i/samples,verge+(depth-verge)*j/5);
        if(!dry(x,z)||clear(x,z)<2.85){feasible=false;break;}
      }
      if(!feasible)continue;
      // The rear and two sides are property boundaries, used solely for
      // setbacks. Every accepted entrance must face edge 0, the real road.
      const corners=polygon.map(([x,z])=>({point:[x,t.base(x,z),z] as V3}));
      const boundary={...street,width:0},sides=[street,boundary,boundary,boundary];
      const lots={sites:[] as TownSite[],walks:[] as V3[][],foundations:[] as Earthwork[]};
      // Leave a little grade tolerance for sampling the final triangular
      // terrain where the entrance path meets the sidewalk.
      const mid=point((startAt+endAt)*.5,depth*.5),band=centre?metroBand(centre,mid):undefined;
      const use=freight(district,mid)?"employment":band==="core"?"business":street.width>=10?"high-street":
        band==="outer"?"garden":"residential";
      const garden=use==="garden";
      const frontage=streetFrontage(district+"-estuary-front-"+street.id+"-"+polygon[0].join(","),true,garden,corners,sides,r.models,
        streetside,lots,clear,(x,z)=>t.base(x,z),.043);
      let start=2,index=0;
      while(start+5<run){
        const key=seedOf(street.id,"opposite-"+index++);
        const pool=program(district,street,key,true,use,mid);
        let accepted=false;
        for(const m of new Set(pool)){
          const span=Math.abs(m.exit[0])*m.depth+Math.abs(m.exit[1])*m.width;
          if(start+span>run-2||garden&&m.floors>3)continue;
          if(!frontage.place(r.models.indexOf(m),0,(start+span/2)/run,cityWalkWidth(street)+2))continue;
          start+=span+3;accepted=true;break;
        }
        if(!accepted)start+=2;
      }
      if(!lots.sites.length)continue;
      granted.push([startAt,endAt]);
      occupied.push({polygon,bounds});
      const block={district,use,polygon};
      blocks.push(block);additions.blocks.add(block);
      const city=r.settlements.find(c=>c.id===district||district.startsWith(c.id+"-"))!;
      register(city.id,lots);
      const c=Math.cos(city.yaw),s=Math.sin(city.yaw);
      for(let k=0;k<4;k++){
        const p=polygon[k],q=polygon[(k+1)%4],x=p[0]-city.center[0],z=p[1]-city.center[2];
        (city.boundary??=[]).push([p[0],p[1],q[0],q[1]]);
        city.halfWidth=Math.max(city.halfWidth,Math.abs(x*c+z*s));city.halfDepth=Math.max(city.halfDepth,Math.abs(z*c-x*s));
      }
      if(whole)break;
    }
  }
  if(!byCity.size)return;
  const finished=new Terrain(world.settings,world.earthworks).enableCache();
  let cursor=r.sites.length-r.settlements.reduce((n,c)=>n+c.count,0);
  for(const city of r.settlements){
    cursor+=city.count;
    const added=byCity.get(city.id);if(!added)continue;
    for(const [i,site] of added.sites.entries()){
      const walk=added.walks[i].map(([x,,z]):V3=>[x,finished.surface(x,z),z]);
      added.walks[i]=walk;
      site.origin[1]=walk[0][1]+.07-r.models[site.model].entryHeight;
    }
    r.sites.splice(cursor,0,...added.sites);r.walks.splice(cursor,0,...added.walks);
    cursor+=added.sites.length;city.count+=added.sites.length;
  }
  return additions;
}
