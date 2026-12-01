import {cityWalkWidth,sidewalkCornerBeds} from "./cityPavement.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import type {IslandRailLine} from "./islandRail.ts";
import {unit,xz} from "./islandRailAlignment.ts";
import {formations} from "./islandRing.ts";
import {mix} from "./math.ts";
import {motorwayConnection,motorwayDesign} from "./motorwayProfile.ts";
import {Terrain} from "./terrain.ts";

const avenueId="cape-13-10_cape-14-10-avenue";
const northFrontage="cape-13-10_cape-13-9";
const coastalFrontage="cape-13-9_cape-14-9";
const removedStreets=new Set([
  "cape-13-11_cape-14-11", "cape-13-8_cape-13-9", northFrontage,
]);
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const grade=(a:V3,b:V3)=>(b[1]-a[1])/run(a,b);
const chainage=(points:V3[])=>points.reduce<number[]>((s,p,i)=>{
  if(i)s.push(s[i-1]+run(points[i-1],p));
  return s;
},[0]);

function crossing(road:Road,rail:V3[],stop:V3){
  let length=0,nearest=Infinity,result:{chain:number;center:XZ;railhead:number;angle:number}|undefined;
  for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2],roadRun=run(a,b);
    for(let j=1;j<rail.length;j++){
      const p=rail[j-1],q=rail[j],vx=q[0]-p[0],vz=q[2]-p[2];
      const cross=dx*vz-dz*vx;
      if(Math.abs(cross)<.001)continue;
      const px=p[0]-a[0],pz=p[2]-a[2],u=(px*vz-pz*vx)/cross,v=(px*dz-pz*dx)/cross;
      if(u<0||u>1||v<0||v>1)continue;
      const center:XZ=[mix(a[0],b[0],u),mix(a[2],b[2],u)];
      const distance=Math.hypot(center[0]-stop[0],center[1]-stop[2]);
      if(distance>=nearest)continue;
      nearest=distance;
      result={chain:length+u*roadRun,center,railhead:mix(p[1],q[1],v),angle:Math.abs(cross)/(roadRun*run(p,q))};
    }
    length+=roadRun;
  }
  return result;
}

/** Use one continuous vertical alignment on both sides of the road graph seam. */
function raiseCoastalBridge(road:Road,upstream:Road,rail:V3[],stop:V3,terrain:Terrain){
  const cross=crossing(road,rail,stop);
  if(!cross)return false;
  const prefix=chainage(upstream.points),seam=prefix.at(-1)!;
  const start=Math.max(1,prefix.findIndex(s=>s>=seam-285)-1);
  const east=upstream.points.slice(start,-1),west=road.points;
  if(!east.length||west.length<3)return false;
  const path=[...east,...west],chain=chainage(path),at=chain[east.length]+cross.chain;
  const limit=motorwayDesign.maxGrade;
  const envelope=(road.width/2+7)/Math.max(.55,cross.angle);
  const floor=path.map((p,i)=>Math.abs(chain[i]-at)<=envelope?cross.railhead+8.45:p[1]-.10);
  const first=path[0],last=path.at(-1)!;
  const heights=motorwayConnection(path,floor,chain,limit,
    {height:first[1],grade:grade(upstream.points[start-1],first)},
    {height:last[1],grade:grade(path.at(-2)!,last)});
  if(heights.some((y,i)=>Math.abs(chain[i]-at)<=envelope&&y<cross.railhead+7.65))return false;
  const fit=(r:Road,i:number,from:number)=>{
    r.points=r.points.map((p,k):V3=>k<i?p:[p[0],heights[from+k-i],p[2]]);
    r.maxGrade=limit;
    const original=r.bridges??[],novel:boolean[]=r.points.slice(1).map((b,k)=>{
      if(r.tunnels?.some(([lo,hi])=>k>=lo&&k<hi))return false;
      if(original.some(([lo,hi])=>k>=lo&&k<hi))return true;
      if(k<i)return false;
      const a=r.points[k],x=(a[0]+b[0])/2,z=(a[2]+b[2])/2;
      const surface=terrain.base(x,z);
      return (a[1]+b[1])/2>surface+6.4;
    });
    r.bridges=[];
    for(let k=0;k<novel.length;k++)if(novel[k]){
      const a=k;
      while(novel[k+1])k++;
      r.bridges.push([a,k+1]);
    }
  };
  fit(upstream,start,0);
  fit(road,0,east.length);
  road.bridgePierClearance=[{center:cross.center,radius:18}];
  return true;
}

function avenueBridge(road:Road,rail:V3[],stop:V3){
  const cross=crossing(road,rail,stop);
  if(!cross)return false;
  const [from,to]=[road.points[0],road.points.at(-1)!];
  const firstIsWest=from[0]<to[0];
  const [west,east]=firstIsWest?[from,to]:[to,from];
  const distance=run(west,east),samples=Math.ceil(distance/3.2);
  const curve:V3[]=Array.from({length:samples+1},(_,i)=>{
    const s=i/samples,q=1-s;
    const height=q*q*(1+2*s)*west[1]+s*s*(3-2*s)*east[1]+distance*q*s*(q*.01+s*.064);
    return [mix(west[0],east[0],s),height,mix(west[2],east[2],s)];
  });
  const crossingFromWest=(firstIsWest?cross.chain:distance-cross.chain);
  const last=Math.ceil((crossingFromWest+24)/distance*samples);
  if(last>=samples||curve.some((p,i)=>Math.abs(i/samples*distance-crossingFromWest)<=11&&p[1]<cross.railhead+7.65))return false;
  road.points=firstIsWest?curve:curve.reverse();
  road.bridges=[firstIsWest?[0,last]:[samples-last,samples]];
  road.bridgePierClearance=[{center:cross.center,radius:14}];
  road.maxGrade=Math.max(...road.points.slice(1).map((p,i)=>Math.abs(grade(road.points[i],p))));
  return true;
}

/** The city avenue carries both sides of the grid across the lowered railway. */
export function applyCapeStationRoads(world:World,rail:IslandRailLine,stop:number):boolean{
  const region=world.region,station=rail.points[stop];
  if(!region||!station)return false;
  const roads=region.roads,avenue=roads.find(r=>r.id===avenueId),highway=roads.find(r=>r.id==="ring-coastal");
  const upstream=highway&&roads.find(r=>r.motorway&&r.to===highway.from);
  if(!avenue||!highway||!upstream)return false;
  if(avenue.bridgePierClearance?.length)return true;
  // Only relocate the nearby ends of streets. Leave the rest of the city grid
  // in place and reserve the railway strip before connecting the side streets.
  const railWindow=rail.points.slice(Math.max(0,stop-62),stop+71);
  const node=(id:string)=>{
    const road=roads.find(r=>r.from===id||r.to===id);
    return road&&(road.from===id?road.points[0]:road.points.at(-1));
  };
  const west=node("cape-13-10"),inner=node("cape-13-9"),east=node("cape-14-10"),far=node("cape-15-10");
  if(!west||!inner||!east||!far)return false;
  const corridor=unit(xz(west),xz(east));
  const nodes=new Map<string,V3>([
    ["cape-13-10",[west[0]-17*corridor[0],25.1,west[2]-17*corridor[1]]],
    ["cape-13-9",[inner[0]-14,17.35,inner[2]-3.2]],
    ["cape-14-10",[east[0],19.4,east[2]]],
    ["cape-15-10",[far[0],13.0,far[2]]],
  ]);
  const avenueFrom=nodes.get(avenue.from),avenueTo=nodes.get(avenue.to);
  if(!avenueFrom||!avenueTo)return false;
  const avenuePlan={...avenue,points:[avenueFrom,avenueTo]};
  if(!avenueBridge(avenuePlan,railWindow,station))return false;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  if(!raiseCoastalBridge(highway,upstream,railWindow,station,terrain))return false;
  const changed:Road[]=[highway,upstream];
  const retiredIds=new Set<string>(removedStreets);
  const changedCorners=new Set<string>();
  region.roads=roads.filter(road=>{
    if(removedStreets.has(road.id)){
      changedCorners.add(road.from);changedCorners.add(road.to);
      return false;
    }
    const from=nodes.get(road.from),to=nodes.get(road.to);
    if(!from&&!to)return true;
    changedCorners.add(road.from);changedCorners.add(road.to);
    const ends:[V3,V3]=[from??road.points[0],to??road.points.at(-1)!];
    if(road.id===coastalFrontage){
      // Keep access to the buildings east of the tracks. End the street
      // before the railway strip, using its existing horizontal alignment.
      const outside=road.from==="cape-13-9"?1:0;
      const start=road.points[outside],end=road.points[1-outside];
      const terminal:V3=[mix(start[0],end[0],.74),mix(start[1],end[1],.74),mix(start[2],end[2],.74)];
      if(outside)road.from="cape-station-coastal-frontage-end";
      else road.to="cape-station-coastal-frontage-end";
      ends[1-outside]=terminal;
    }
    if(road===avenue)Object.assign(road,avenuePlan);
    else{
      road.points=[...ends];
      road.maxGrade=Math.abs(grade(...ends));
    }
    changed.push(road);
    return true;
  });
  for(const site of region.sites)if(site.frontStreet===northFrontage)site.frontStreet="cape-12-9_cape-13-9";
  const beds:Earthwork[]=[];
  for(const road of changed){
    retiredIds.add(road.id);
    retiredIds.add(road.id+"-deck-clearance");
    retiredIds.add(road.id+"-pavement");
    beds.push(...formations(road).map(edit=>road.motorway?edit:{...edit,halfWidth:road.width/2+cityWalkWidth(road),blend:5}));
  }
  for(const corner of changedCorners)retiredIds.add(corner+"-sidewalk-corner");
  beds.push(...sidewalkCornerBeds(region.roads).filter(edit=>retiredIds.has(edit.id)));
  world.earthworks=world.earthworks.filter(edit=>!retiredIds.has(edit.id)).concat(beds);
  return true;
}
