import type {Road,V3,World,XZ} from "./contracts.ts";
import {airportClearance,airportRoadConflict} from "./islandAir.ts";
import {formations,split} from "./islandRing.ts";
import {ruralAlignment} from "./ruralAlignment.ts";
import {metroUnderpass} from "./valleyUnderpass.ts";
import {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";

type Tie={road:Road;i:number;point:V3;node?:string;directions?:XZ[]};
const horizontal=(p:V3,q:V3)=>Math.hypot(q[0]-p[0],q[2]-p[2]);

function junctionSites(roads:Road[],spacing=46):Tie[]{
  const sites:Tie[]=[];
  for(const road of roads){
    const structures=[...road.bridges??[],...road.tunnels??[]];
    let previous:V3|undefined;
    for(let i=2;i<road.points.length-2;i++){
      const point=road.points[i];
      if(structures.some(([a,b])=>i>=a&&i<=b||
        Math.min(horizontal(point,road.points[a]),horizontal(point,road.points[b]))<12))continue;
      if(previous&&horizontal(point,previous)<spacing)continue;
      sites.push({road,i,point});
      previous=point;
    }
  }
  return sites;
}

/** A regional T junction leaves the host across its verge; both endpoints
 * share the survey point and elevation of the road that remains in service. */
function across(t:Tie,target:V3):XZ{
  if(t.node){
    const run=horizontal(t.point,target);
    return [(target[0]-t.point[0])/run,(target[2]-t.point[2])/run];
  }
  const a=t.road.points[t.i-1],b=t.road.points[t.i+1],run=horizontal(a,b);
  const nx=-(b[2]-a[2])/run,nz=(b[0]-a[0])/run;
  const sign=(target[0]-t.point[0])*nx+(target[2]-t.point[2])*nz>=0?1:-1;
  return [nx*sign,nz*sign];
}

function streetEntrances(roads:Road[]):Tie[]{
  const candidates=new Map<string,Tie>();
  for(const road of roads)if(/^terraces-(inland|heights)-/.test(road.id)){
    for(const [i,node,neighbor] of [[0,road.from,1],[road.points.length-1,road.to,road.points.length-2]] as const){
      const point=road.points[i],next=road.points[neighbor],run=horizontal(point,next);
      if(!run)continue;
      const t=candidates.get(node)??{road,i,point,node,directions:[]};
      t.directions!.push([(next[0]-point[0])/run,(next[2]-point[2])/run]);
      candidates.set(node,t);
    }
  }
  return [...candidates.values()].filter(t=>t.directions!.length<4);
}

export function addValleyRoads(world:World){
  const region=world.region!;
  const artery="island-link-cross-island";
  if(!region.roads.some(r=>r.id===artery))return;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const sites=corridorDistance([
    ...region.sites.map(s=>({points:[s.origin,s.origin],width:Math.hypot(region.models[s.model].width,region.models[s.model].depth)})),
    ...region.trails.map(points=>({points,width:4})),
    ...region.rocks.map(r=>({points:[r.origin,r.origin],width:2*r.length})),
    ...(region.islandRail?.stations??[]).map(s=>({points:[s.point,s.platform],width:25})),
  ],18);
  const airports=region.airports?.airports??[];
  const lines=region.islandRail?.lines??[];
  const metro=lines.filter(l=>l.kind==="metro").map(l=>l.points);
  const railEdges=lines.flatMap(l=>l.points.slice(1).map((end,i)=>({
    points:[l.points[i],end],width:16,structure:l.structures?.[i]??"viaduct",
    pier:l.piers[i+1]&&(l.kind!=="metro"||Math.min(l.points[i][1]-l.ground[i],end[1]-l.ground[i+1])>2.4),
  })));
  const fixedRail=corridorDistance(railEdges.filter(e=>e.structure==="cut"||e.structure==="formation"),15);
  const separatedRail=corridorDistance(railEdges.filter(e=>e.structure==="tunnel"||e.structure==="viaduct"),15);
  const piers=corridorDistance(railEdges.filter(e=>e.pier&&e.structure==="viaduct")
    .map(e=>({points:[e.points[1],e.points[1]],width:2.5})),12);
  const clearRail=(x:number,z:number,y:number)=>fixedRail(x,z)>6&&piers(x,z)>7&&separatedRail(x,z,{y,tolerance:9.5})>6;
  function connect(id:string,local:(r:Road)=>boolean,underpass=false,city=false){
    const spacing=underpass?22:46;
    const cross=junctionSites(region.roads.filter(r=>r.id.startsWith(artery)),spacing);
    const locals=junctionSites(region.roads.filter(local),spacing);
    if(city)locals.push(...streetEntrances(region.roads));
    const pairs:{start:Tie;end:Tie;cost:number}[]=[];
    for(const start of cross)for(const end of locals){
      const d=horizontal(start.point,end.point),rise=Math.abs(end.point[1]-start.point[1]);
      if(d<80||d>1350||rise>d*.075)continue;
      const direction=across(end,start.point);
      if(end.directions?.some(([dx,dz])=>dx*direction[0]+dz*direction[1]>.55))continue;
      pairs.push({start,end,cost:d+5*rise});
    }
    pairs.sort((a,b)=>a.cost-b.cost);
    const roads=[...region.roads,...world.roads],otherRoads=corridorDistance(roads,22);
    const mouths=new Map<Tie,ReturnType<typeof corridorDistance>>();
    function mouth(t:Tie){
      let near=mouths.get(t);
      if(near)return near;
      const [x,,z]=t.point;
      const edges:Pick<Road,"points"|"width">[]=[];
      for(const road of roads)if(road!==t.road&&(!t.node||road.from!==t.node&&road.to!==t.node)){
        const reach=25+road.width/2;
        for(let i=1;i<road.points.length;i++){
          const a=road.points[i-1],b=road.points[i];
          if(x>=Math.min(a[0],b[0])-reach&&x<=Math.max(a[0],b[0])+reach&&
             z>=Math.min(a[2],b[2])-reach&&z<=Math.max(a[2],b[2])+reach)edges.push({points:[a,b],width:road.width});
        }
      }
      near=corridorDistance(edges,12);mouths.set(t,near);
      return near;
    }
    // A port road and an inland feeder can run parallel for a long way. Try
    // junctions spread along both, so an obstacle at one mouth doesn't veto a valley.
    const tried:{start:Tie;end:Tie}[]=[];
    for(const {start,end} of pairs){
      if(tried.some(t=>horizontal(t.start.point,start.point)<(underpass?26:55)&&horizontal(t.end.point,end.point)<(underpass?30:90)))continue;
      tried.push({start,end});
      if(tried.length>(underpass?650:45))break;
      const entry=across(start,end.point),exit=across(end,start.point);
      const clear=(x:number,z:number)=>{
        if(sites(x,z)<6||airportClearance(airports,x,z,10)||piers(x,z)<=7||fixedRail(x,z)<=6)return false;
        if(!underpass&&!clearRail(x,z,terrain.height(x,z)))return false;
        return otherRoads(x,z)>8||Math.hypot(x-start.point[0],z-start.point[2])<18&&mouth(start)(x,z)>8||
          Math.hypot(x-end.point[0],z-end.point[2])<18&&mouth(end)(x,z)>8;
      };
      if(!clear(start.point[0],start.point[2])||!clear(end.point[0],end.point[2]))continue;
      const surface=ruralAlignment({start:{point:start.point,direction:entry},
        end:{point:end.point,direction:[-exit[0],-exit[1]]},
        ground:(x,z)=>terrain.height(x,z),water:world.settings.water,limit:Math.min(.085,world.settings.maxRoadGrade),allowed:clear});
      if(!surface||surface.points.some(([x,y,z])=>y<terrain.waterLevel(x,z)+.9||Math.abs(y-terrain.height(x,z))>5.5))continue;
      const profile:Pick<Road,"points"|"maxGrade"|"tunnels">|undefined=underpass?
        metroUnderpass(surface.points,metro,terrain,world.settings.maxRoadGrade):surface;
      if(!profile||profile.points.some(([x,y,z])=>!clearRail(x,z,y)))continue;
      const from=id+"-main",to=end.node??id+"-local";
      const branch:Road={id,from,to,width:7.2,points:profile.points,maxGrade:profile.maxGrade,tunnels:profile.tunnels};
      if(airports.some(field=>airportRoadConflict(field,branch)))continue;
      for(const [t,node] of [[start,from],[end,to]] as const){
        if(t.node)continue;
        const sections=split(t.road,new Map([[t.i,node]]));
        sections[1].id=t.road.id+"-"+id.slice("island-link-".length);
        region.roads.splice(region.roads.indexOf(t.road),1,...sections);
      }
      region.roads.push(branch);
      world.earthworks.push(...formations(branch));
      return true;
    }
  }
  connect("island-link-west-valley",r=>/^island-link-north($|-section)/.test(r.id));
  const east=(r:Road)=>r.id.startsWith("island-link-northern-shore")||
    /^island-link-terraces($|-inland$|-heights$)/.test(r.id);
  if(!connect("island-link-terrace-valley",east,false,true)&&metro.length)
    connect("island-link-terrace-valley",east,true);
}
