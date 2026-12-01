import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {inDistrict} from "./districtFootprint.ts";
import {airportDevelopmentClearance} from "./islandAir.ts";
import {sidewalkCornerBeds} from "./cityPavement.ts";
import {clamp,grade,noise,polygonsOverlap,seedOf,segment} from "./math.ts";
import {Terrain} from "./terrain.ts";
import type {TownSite} from "./townPlan.ts";
import {streetFrontage,residentialCourt} from "./urbanFrontage.ts";
import {buildPeninsulaBlock} from "./peninsulaFrontage.ts";
import {districtBuildings} from "./districtBuildings.ts";
import {metroBand,metroCentre} from "./metroZoning.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {corridorDistance} from "./woodland.ts";

interface End {id:string;point:V3}
const xz=(p:V3):XZ=>[p[0],p[2]];
const key=(a:string,b:string)=>a<b?a+"/"+b:b+"/"+a;
const coords=(ax:number,az:number,bx:number,bz:number)=>key(ax+","+az,bx+","+bz);
const length=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

/** Where a town meets dry, gently rising land, continue its existing street
 * corners out into new blocks. Two neighboring blocks inherit one junction
 * and the street between them, even where the edge of the town curves. */
export function extendCityStreets(world:World,localSites:number,phase:"cities"|"peninsula"="cities"){
  const r=world.region!,cities=r.settlements!,terrain=new Terrain(world.settings,[...world.earthworks]).enableCache();
  const metro=metroCentre(r),program=districtBuildings(r.models,metro);
  const peninsula=phase==="peninsula", secondary=["east","bay","gardens"];
  const rural=r.roads.filter(q=>peninsula?!secondary.some(id=>q.id.startsWith(id+"-")):
    !q.id.startsWith("cape-")&&!q.id.startsWith("terraces-"));
  const reserves=[...rural,...world.roads,...r.trails.map(points=>({points,width:4})),
    ...r.rocks.map(rock=>({points:[rock.origin,rock.origin],width:2*rock.length}))];
  if(peninsula){
    for(const line of r.islandRail?.lines??[])reserves.push({points:line.points,width:24});
    for(const reach of r.transit?.reaches??[])reserves.push({points:reach.track,width:20});
  }
  const clearance=corridorDistance(reserves,32);
  const baseRoads=new Map(r.roads.filter(rd=>rd.points.length===2).map(rd=>{
    const [a,b]=rd.points;return [coords(a[0],a[2],b[0],b[2]),rd];
  }));
  let offset=localSites;
  for(const city of cities){
    offset+=city.count;
    if(!(peninsula?secondary.includes(city.id):city.id==="cape"||city.id==="terraces")||!city.boundary)continue;
    const station=r.islandRail?.stations.find(s=>s.id===city.id);
    const original=new Map(city.boundary.map(edge=>[coords(...edge),edge]));
    const outward=new Map<string,XZ>(),allRoads=new Map<string,Road>();
    const oldEdges=city.boundary.flatMap((edge)=>{
      const road=baseRoads.get(coords(...edge));if(!road)return [];
      const reverse=road.points[0][0]!==edge[0]||road.points[0][2]!==edge[1];
      const a={id:reverse?road.to:road.from,point:road.points[reverse?1:0]};
      const b={id:reverse?road.from:road.to,point:road.points[reverse?0:1]};
      const d=length(a.point,b.point),dx=(b.point[0]-a.point[0])/d,dz=(b.point[2]-a.point[2])/d;
      for(const node of [a,b]){const sum=outward.get(node.id)??[0,0];sum[0]+=dz;sum[1]-=dx;outward.set(node.id,sum);}
      allRoads.set(key(a.id,b.id),road);return [{a,b}];
    });
    const seed=seedOf(world.settings.seed,city.id+"-growth"),layers=new Map<string,End>();
    const accepted:XZ[][]=[],sites:TownSite[]=[],walks:V3[][]=[],foundations:Earthwork[]=[],formations:Earthwork[]=[];
    function extend(root:End,tier:number):End{
      if(!tier)return root;
      const id=root.id+"~"+tier,cached=layers.get(id);if(cached)return cached;
      const prev=extend(root,tier-1).point,[nx,nz]=outward.get(root.id)!,n=Math.hypot(nx,nz)||1;
      const step=66+11*noise(root.point[0]/430,root.point[2]/430+tier*.3,seed);
      const bend=9*noise(prev[0]/420,prev[2]/420,seed+89);
      const x=prev[0]+(step*nx+bend*nz)/n,z=prev[2]+(step*nz-bend*nx)/n;
      const pt:V3=[x,clamp(terrain.base(x,z),prev[1]-step*.064,prev[1]+step*.064),z];
      const end={id,point:pt};layers.set(id,end);return end;
    }
    function street(a:End,b:End,width:number){
      const label=key(a.id,b.id),existing=allRoads.get(label);if(existing)return existing;
      const road:Road={id:city.id+"-extension-"+allRoads.size,from:a.id,to:b.id,width,points:[a.point,b.point],maxGrade:grade(a.point,b.point)};
      r.roads.push(road);allRoads.set(label,road);
      formations.push({id:road.id,kind:"road",points:road.points,halfWidth:width/2+4.8,blend:7,operation:"cut-fill"});
      return road;
    }
    for(let tier=1;tier<=(peninsula?8:5);tier++)for(const edge of oldEdges){
      const a=extend(edge.a,tier-1),b=extend(edge.b,tier-1);
      if(!allRoads.has(key(a.id,b.id)))continue;
      const farA=extend(edge.a,tier),farB=extend(edge.b,tier),nodes=[b,a,farA,farB];
      const points=nodes.map(n=>n.point),polygon=points.map(xz);
      if(points.some((p,i)=>{
        const q=points[(i+1)%4],e=points[(i+2)%4],run=length(p,q);
        const bend=(q[0]-p[0])*(e[2]-q[2])-(q[2]-p[2])*(e[0]-q[0]);
        return run<42||run>150 ||bend<run*length(q,e)*.46 ||grade(p,q)>.077;
      }))continue;
      const at=(u:number,v:number):V3=>[0,1,2].map(k=>
        (1-v)*(b.point[k]*(1-u)+a.point[k]*u)+v*(farB.point[k]*(1-u)+farA.point[k]*u)) as V3;
      // Sample the whole block, including sidewalks. A street cannot cut
      // across an existing interchange, tidal inlet, trail, or another block.
      let dry=true;
      for(let j=0;j<=6&&dry;j++)for(let i=0;i<=8;i++){
        const [x,y,z]=at(i/8,j/6);
        const natural=terrain.base(x,z);
        // Only the four streets are graded. Keep natural hollows and knolls
        // inside the block and survey each building lot independently.
        const onStreet=i===0||i===8||j===0||j===6;
        if(natural<terrain.waterLevel(x,z)+(peninsula?4:2.8) ||terrain.landscape.wetAt(x,z)>.11||
          lakeReserveAt(r.peninsulaLake,x,z) || peninsula&&airportDevelopmentClearance(r.airports?.airports??[],x,z,22) ||
          (onStreet&&Math.abs(natural-y)>1.8) || clearance(x,z)<14 ||
          j>0&&cities.some(c=>inDistrict(c,x,z,c===city?0:7))){dry=false;break;}
      }
      if(!dry||accepted.some(p=>polygonsOverlap(p,polygon)))continue;
      const roads=nodes.map((n,i)=>street(n,nodes[(i+1)%4],tier===2&&i===2?10.4:6.8));
      for(let i=0;i<4;i++){
        const p=points[i],q=points[(i+1)%4],k=coords(p[0],p[2],q[0],q[2]);
        if(!original.delete(k))original.set(k,[p[0],p[2],q[0],q[2]]);
      }
      const center=at(.5,.5),nearStation=!!station&&length(center,station.point)<400;
      const nearRoot=tier<3||nearStation;
      const curbHeight=(x:number,z:number,road:Road)=>road.id.startsWith(city.id+"-extension-")
        ?segment(x,z,road.points[0],road.points[1]).height:terrain.height(x,z);
      const band=metro?metroBand(metro,xz(center)):undefined;
      const use=band==="core"?"business":nearStation?"station-mixed":band==="urban"?"residential":nearRoot?"residential":"garden";
      const frontage=streetFrontage(city.id+"-outer",true,city.id==="terraces"?!nearRoot:use==="garden",nodes,roads,r.models,curbHeight,
        {sites,walks,foundations},undefined,(x,z)=>terrain.base(x,z),city.id==="terraces"?.15:.05);
      if(city.id==="terraces"){
        (r.gradingBlocks??=[]).push(polygon);
        for(const k of [0,2,1,3])for(const [index,f] of [.26,.60,.80].entries()){
          const mix=noise(center[0]*.019+index,center[2]*.019+k,seed);
          const model=nearRoot?(mix>.2?1:mix<-.3?0:2):(mix>.15?2:mix<-.3?9:10);
          frontage.place(model,k,f,nearRoot?4.8:6.0);
        }
      }else{
        buildPeninsulaBlock({center:xz(center),corners:nodes,streets:roads},use,r.models,frontage,undefined,
          (street,key,main)=>program(city.id,street,key,main,use,xz(center)));
        if(use!=="garden")residentialCourt(xz(center),nodes,roads,frontage.occupied,r.gardens,r.plazas,r.trees);
        (r.peninsulaBlocks??=[]).push({district:city.id,use,polygon});
      }
      accepted.push(polygon);
    }
    if(!accepted.length)continue;
    city.boundary=[...original.values()];
    const c=Math.cos(city.yaw),s=Math.sin(city.yaw);
    for(const [x,z] of city.boundary){
      const dx=x-city.center[0],dz=z-city.center[2];
      city.halfWidth=Math.max(city.halfWidth,Math.abs(dx*c+dz*s));
      city.halfDepth=Math.max(city.halfDepth,Math.abs(-dx*s+dz*c));
    }
    r.sites.splice(offset,0,...sites);r.walks.splice(offset,0,...walks);offset+=sites.length;city.count+=sites.length;
    world.earthworks.push(...formations,...foundations);
    if(peninsula)world.earthworks.push(...sidewalkCornerBeds([...allRoads.values()]));
  }
}
