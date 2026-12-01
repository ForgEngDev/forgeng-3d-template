import type {Road,V3,World} from "./contracts.ts";
import {inDistrict} from "./districtFootprint.ts";
import {airportClearance,airportRoadConflict} from "./islandAir.ts";
import {roundedRail,xz} from "./islandRailAlignment.ts";
import {formations,split} from "./islandRing.ts";
import {islandRoad,type RoadNode} from "./islandRoads.ts";
import {perimeterJunctions,type Settlement} from "./islandSettlements.ts";
import {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";

const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
type Tie=RoadNode & {host?:Road;index?:number};
type Clearance=(x:number,z:number)=>boolean;

function stations(points:V3[]){
  const chain=[0];
  for(let i=1;i<points.length;i++)chain.push(chain[i-1]+distance(points[i-1],points[i]));
  return chain;
}

/** Round the bends before grading the pavement. Preserve the surveyed heights
 * by chainage and both exact junction heights when the curved line is shorter. */
function curveFormation(road:Road,clear:Clearance,t:Terrain){
  if(road.bridges?.length)return false; // These approach roads use the existing estuary bridge.
  const source=road.points,old=stations(source);
  const knots=source.filter((p,i)=>{
    if(!i||i===source.length-1)return true;
    const a=source[i-1],b=source[i+1];
    return Math.abs((p[0]-a[0])*(b[2]-p[2])-(p[2]-a[2])*(b[0]-p[0]))>.012*distance(a,p)*distance(p,b);
  });
  const points=roundedRail(knots.map(xz),clear).map(([x,z]):V3=>[x,0,z]);
  const chain=stations(points),total=chain.at(-1)!,length=old.at(-1)!;
  if(!total)return false;
  const start=source[0][1],end=source.at(-1)![1],cap=Math.min(.079,t.settings.maxRoadGrade);
  // Ease the grade into the existing road crown. This also limits the small
  // gradient changes where the terrain mesh interpolates both junction arms.
  const climb=[0];
  for(let i=1;i<chain.length;i++){
    const mid=(chain[i-1]+chain[i])/2;
    const tie=Math.min(1,Math.min(mid,total-mid)/65);
    climb.push(climb[i-1]+cap*(.18+.82*tie)*(chain[i]-chain[i-1]));
  }
  if(Math.abs(start-end)>climb.at(-1)!)return false;
  let k=1,grade=0;
  for(let i=0;i<points.length;i++){
    const [x,,z]=points[i],s=chain[i]*length/total;
    while(k<source.length-1&&s>old[k])k++;
    const f=(s-old[k-1])/(old[k]-old[k-1]);
    const survey=source[k-1][1]+f*(source[k][1]-source[k-1][1]);
    const reach=climb.at(-1)!-climb[i],ds=i?chain[i]-chain[i-1]:0,previous=i?points[i-1][1]:start;
    const step=i?climb[i]-climb[i-1]:0;
    const y=points[i][1]=Math.max(end-reach,previous-step,Math.min(end+reach,previous+step,survey));
    if(!clear(x,z)||Math.abs(y-t.height(x,z))>9||y<t.waterLevel(x,z)+1)return false;
    if(i)grade=Math.max(grade,Math.abs(y-previous)/ds);
  }
  points[0]=source[0];points[points.length-1]=source.at(-1)!;
  road.points=points;road.maxGrade=grade;
  return true;
}

export function addSouthernRegionalRoad(world:World){
  const region=world.region;
  if(!region?.settlements||region.roads.some(r=>r.id.startsWith("island-link-regional-")))return;
  const cities=region.settlements,roads=region.roads;
  const south=cities.find(c=>c.id==="south"),bay=cities.find(c=>c.id==="bay");
  const east=cities.find(c=>c.id==="east"),cape=cities.find(c=>c.id==="cape");
  const backbone=()=>roads.filter(r=>r.id.startsWith("island-link-cape"));
  if(!backbone().length)return;
  const t=new Terrain(world.settings,world.earthworks.slice()).enableCache();
  const airports=region.airports?.airports??[];
  const occupied=corridorDistance([
    ...region.trails.map(points=>({points,width:5})),
    ...region.rocks.map(r=>({points:[r.origin,r.origin],width:2*Math.max(r.width,r.length)})),
    ...region.sites.map(s=>{
      const m=region.models[s.model];
      return {points:[s.origin,s.origin],width:Math.hypot(m.width,m.depth)};
    }),
    ...(region.transit?.reaches??[]).map(reach=>({points:reach.track,width:13})),
  ],16);
  // Reserve the entire railway formation. Only a buried tunnel with at least
  // 13 m of cover can pass beneath an approach; portals and viaducts stay clear.
  const tracks=region.islandRail?.lines??[];
  const rail=corridorDistance(tracks.map(l=>({points:l.points,width:18})),16);
  const exposed=corridorDistance(tracks.flatMap(l=>l.points.slice(1).flatMap((p,i)=>
    l.structures?.[i]==="tunnel"?[]:[{points:[l.points[i],p],width:18}])),16);
  function permitted(x:number,z:number){
    return occupied(x,z)>6 && !airportClearance(airports,x,z,15) &&
      (rail(x,z)>7||exposed(x,z)>7&&rail(x,z,{y:t.height(x,z),tolerance:13})>7);
  }
  function connect(city:Settlement,id:string,destinations:Tie[]){
    const all=[...world.roads,...roads],gap=corridorDistance(all,16);
    const endpoints=perimeterJunctions(city,roads).filter(s=>s.id!==city.gate.id);
    for(const end of destinations){
      const p=end.point,span=distance(city.center,p);
      if(span>3600)continue;
      const starts=endpoints.slice().sort((a,b)=>distance(a.point,p)-distance(b.point,p)+
        .3*(distance(a.point,city.gate.point)-distance(b.point,city.gate.point))).slice(0,15);
      if(!starts.length)continue;
      const allowed=(x:number,z:number,origins:RoadNode[])=>{
        const toEnd=Math.hypot(x-p[0],z-p[2]);
        if(Math.hypot(x-city.center[0],z-city.center[2])+toEnd>span*1.25+180||!permitted(x,z))return false;
        if(toEnd<21||origins.some(s=>Math.hypot(x-s.point[0],z-s.point[2])<21))return true;
        return gap(x,z)>6.5&&!cities.some(c=>inDistrict(c,x,z,5));
      };
      const road=islandRoad(id,starts,end,t,(x,z)=>allowed(x,z,starts));
      if(!road)continue;
      const chosen=[starts.find(s=>s.id===road.from)!];
      if(!curveFormation(road,(x,z)=>allowed(x,z,chosen),t))continue;
      if(airports.some(field=>airportRoadConflict(field,road)))continue;
      if(road.points.some(([x,y,z])=>rail(x,z,{y,tolerance:13})<7))continue;
      if(end.host&&end.index!==undefined){
        const parts=split(end.host,new Map([[end.index,end.id]]));
        parts[1].id=end.host.id+"-"+city.id+"-bank";
        roads.splice(roads.indexOf(end.host),1,...parts);
      }
      roads.push(road);world.earthworks.push(...formations(road));
      return;
    }
  }
  if(south&&bay){
    // Both approaches use opposite banks of the same existing road bridge.
    const midpoint:V3=[(south.center[0]+bay.center[0])/2,0,(south.center[2]+bay.center[2])/2];
    const crossings=backbone().flatMap(r=>(r.bridges??[]).map(([a,b])=>[r.points[a],r.points[b]]));
    const banks=crossings.sort(([a],[b])=>distance(a,midpoint)-distance(b,midpoint))[0];
    if(banks){
      banks.sort((a,b)=>distance(a,south.center)-distance(b,south.center));
      for(const [i,city] of [south,bay].entries()){
        const bank=banks[i],toward=city.center,offset=Math.min(i?560:220,.35*distance(bank,toward))/distance(bank,toward);
        const aim:V3=[bank[0]+offset*(toward[0]-bank[0]),0,bank[2]+offset*(toward[2]-bank[2])];
        const id="island-link-regional-"+city.id;
        const ends:Tie[]=[];
        for(const host of backbone()){
          let last:V3|undefined;
          for(let j=4;j<host.points.length-4;j++){
            const p=host.points[j];
            if(distance(p,aim)>1000||last&&distance(last,p)<100 ||
              [...host.bridges??[],...host.tunnels??[]].some(([a,b])=>j>=a-4&&j<=b+4))continue;
            last=p;ends.push({host,index:j,id:id+"-junction",point:p});
          }
        }
        connect(city,id,ends.sort((a,b)=>distance(a.point,aim)-distance(b.point,aim)).slice(0,10));
      }
    }
  }
  if(east&&cape){
    const ends=perimeterJunctions(cape,roads).sort((a,b)=>distance(a.point,east.center)-distance(b.point,east.center));
    connect(east,"island-link-regional-cape",ends.slice(0,24));
  }
}
