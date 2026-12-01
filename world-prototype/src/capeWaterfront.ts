import {capeWaterfrontParkJoin,capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";
import {capeCoreLocal,capeCorePoint} from "./capeCoreStreets.ts";
import {addCapeWaterfrontRamps} from "./capeWaterfrontRamps.ts";
import {smoothSportsRoad} from "./capeSportsDistrict.ts";
import {waterfrontAvenuePrefix,waterfrontLandWalk,waterfrontMedianWidth,waterfrontSeaWalk} from "./capeWaterfrontSurface.ts";
import {clamp,grade,smooth} from "./math.ts";
import {Terrain} from "./terrain.ts";
import type {Road,V3,World,XZ} from "./contracts.ts";

export const capeWaterfrontId="cape-waterfront";
export const capeWaterfrontName="Palm Avenue";

export interface CapeWaterfront {
  focus:V3;
  bounds:V3[];
  palms:V3[];
  medianLights:{point:V3;normal:XZ}[];
}

const width=20.4;
const carriageway=(width-waterfrontMedianWidth)/2,offset=waterfrontMedianWidth/2+carriageway/2;
const citySidewalk=3.15;
const cityEdgeIds=[
  "cape-core-north-avenue-extension-cross-0","cape-core-north-avenue-cross-0",
  ...Array.from({length:6},(_,i)=>"cape-core-west-outer-perimeter-"+i),
  "cape-core-south-avenue-cross-0","cape-core-south-avenue-extension-cross-0",
];
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
function stations(points:V3[]){
  const runs=[0];
  for(let i=1;i<points.length;i++)runs.push(runs[i-1]+distance(points[i-1],points[i]));
  return runs;
}

function frame(points:V3[],runs:number[],at:number){
  const i=Math.max(1,runs.findIndex(s=>s>=at));
  const a=points[i-1],b=points[i],length=runs[i]-runs[i-1],t=clamp((at-runs[i-1])/length,0,1);
  const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
  return {point:a.map((n,k)=>n+(b[k]-n)*t) as V3,normal:[-dz,dx] as XZ};
}

function surveyAvenue(terrain:Terrain,start:V3,end:V3){
  const [cityU]=capeCoreLocal([start[0],start[2]]);
  const controls:XZ[]=[
    [cityU,-518],[-727,-564],[-724,-596],[-708,-619],[-678,-636],[-642,-641],
    [-600,-633],[-558,-636],[-518,-648],[-476,-661],[-437,-671],[-398,-688],
    [-360,-714],[-324,-753],[-285,-801],[-247,-833],[-206,-839],[-169,-849],
    [-134,-876],[-98,-911],[-60,-941],[-20,-968],[24,-993],[64,-1014],
  ];
  const points=smoothSportsRoad([start,...controls.map(([u,v])=>capeCorePoint(u,v,0)),end]);
  const runs=stations(points),last=points.length-1;
  const ground=points.map(([x,,z])=>Math.max(terrain.surface(x,z),terrain.waterLevel(x,z)+3.8));
  const profile=ground.map((_,i)=>{
    let sum=0,weight=0;
    for(let j=Math.max(0,i-6);j<=Math.min(last,i+6);j++){
      const w=Math.max(0,1-Math.abs(runs[j]-runs[i])/32);
      sum+=w*ground[j];weight+=w;
    }
    return sum/weight;
  });
  profile[0]=start[1];profile[last]=end[1];
  // Anchor existing intersection grades and tame the coastal undulations.
  for(let pass=0;pass<3;pass++){
    for(let i=1;i<last;i++){
      const delta=(runs[i]-runs[i-1])*.066;
      profile[i]=clamp(profile[i],profile[i-1]-delta,profile[i-1]+delta);
    }
    for(let i=last-1;i>0;i--){
      const delta=(runs[i+1]-runs[i])*.066;
      profile[i]=clamp(profile[i],profile[i+1]-delta,profile[i+1]+delta);
    }
  }
  for(let i=0;i<=last;i++)points[i]=[points[i][0],profile[i],points[i][2]];
  return {points,runs};
}

function continueAlongCity(world:World,edge:Road[]){
  const region=world.region!,first=edge[0].to;
  const [oldU,startV]=capeCoreLocal([edge[0].points[1][0],edge[0].points[1][2]]);
  const lastPoint=edge.at(-1)!.points.at(-1)!,endV=capeCoreLocal([lastPoint[0],lastPoint[2]])[1];
  const centerU=oldU-offset,reach=width/2+citySidewalk;
  const nodes=new Map<string,V3>();
  const place=(node:string,[x,y,z]:V3)=>{
    const [u,v]=capeCoreLocal([x,z]);
    nodes.set(node,capeCorePoint(u-offset,v,y));
  };
  for(const road of edge){
    place(road.from,road.points[0]);
    place(road.to,road.points.at(-1)!);
  }
  const widened=new Set(edge.map(r=>r.id));
  const regraded=new Map<string,Road>();
  for(const road of region.roads){
    const start=nodes.get(road.from),end=nodes.get(road.to);
    if(!start&&!end)continue;
    road.points=road.points.map((p,i)=>i===0&&start?start:i===road.points.length-1&&end?end:p);
    road.maxGrade=Math.max(...road.points.slice(1).map((p,i)=>grade(road.points[i],p)));
    if(widened.has(road.id)){
      road.width=width;
      road.sidewalkWidth=citySidewalk;
      road.boulevard={medianWidth:waterfrontMedianWidth};
    }else road.surveyedSidewalk=false;
    regraded.set(road.id,road);
  }

  // Remove the former outer kerb's retaining structures and ground strips
  // where the seaward carriageway now runs.
  const inCorridor=([x,z]:XZ,margin=0)=>{
    const [u,v]=capeCoreLocal([x,z]);
    return Math.abs(u-centerU)<reach+margin&&v>startV-margin&&v<endV+margin;
  };
  const benchRoad=(id:string)=>id.includes("-bench-")?id.split("-bench-")[0]:undefined;
  region.furniture=region.furniture.filter(part=>{
    const road=benchRoad(part.id);
    return !road||!regraded.has(road)||!inCorridor([part.center[0],part.center[2]],part.size[0]/2);
  });
  region.capeCoreAprons=region.capeCoreAprons?.filter(apron=>!apron.some(([x,,z])=>inCorridor([x,z])));
  world.earthworks=world.earthworks.filter(edit=>{
    const road=benchRoad(edit.id);
    return !road||!regraded.has(road)||!edit.footprint?.some(p=>inCorridor(p));
  });
  for(const edit of world.earthworks){
    const road=regraded.get(edit.id);
    if(!road)continue;
    edit.surfaceStep=1;
    if(widened.has(road.id)){
      edit.points=road.points;
      edit.halfWidth=reach+.1;
      edit.pavementHalfWidth=reach;
      edit.pavementPriority=reach;
      edit.blend=11;
      continue;
    }
    // Ease the cross streets from a level junction into their surveyed slopes.
    const forward=nodes.has(road.from);
    const [a,b]=forward?road.points:[...road.points].reverse();
    const length=distance(a,b),flat=reach,transition=12;
    const slope=(b[1]-a[1])/(length-flat-transition/2);
    const profile=[0,flat,flat+3,flat+6,flat+9,flat+transition,length].map((s):V3=>{
      const run=Math.max(0,s-flat),ramp=Math.min(run,transition);
      const y=a[1]+slope*(ramp*ramp/(2*transition)+run-ramp),t=s/length;
      return [a[0]+t*(b[0]-a[0]),y,a[2]+t*(b[2]-a[2])];
    });
    edit.points=forward?profile:profile.reverse();
  }
  return nodes.get(first)!;
}

export function applyCapeWaterfront(world:World){
  if(!world.region?.capeCentralPark||world.region.capeWaterfront)return;
  const region=world.region,parkJoin=capeWaterfrontParkJoin.id;
  const gateway=region.roads.find(capeWaterfrontParkRoad);
  const cityEdge=cityEdgeIds.flatMap(id=>region.roads.find(r=>r.id===id)??[]);
  if(!gateway||cityEdge.length!==cityEdgeIds.length)return;
  const city=cityEdge[0],start=continueAlongCity(world,cityEdge),end=gateway.points.at(-1)!;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const {points,runs}=surveyAvenue(terrain,start,end);
  const reach=width/2+waterfrontSeaWalk+.15;
  const last=points.length-1,total=runs[last],id=waterfrontAvenuePrefix+0;
  region.roads.push({id,from:city.to,to:parkJoin,points,width,sidewalkWidth:waterfrontLandWalk,markCentreLine:true,
    boulevard:{medianWidth:waterfrontMedianWidth},maxGrade:Math.max(...points.slice(1).map((p,i)=>grade(points[i],p)))});
  world.earthworks.push({id,kind:"road",points,halfWidth:reach,pavementPriority:reach-.1,
    pavementHalfWidth:reach-.1,blend:9,surfaceStep:1,operation:"cut-fill"});
  const a=points[last-1],d=distance(a,end),dx=(end[0]-a[0])/d,dy=(end[1]-a[1])/d,dz=(end[2]-a[2])/d;
  const terminal=(dir:number)=>({
    point:[end[0]-dz*dir*offset,end[1],end[2]+dx*dir*offset] as V3,
    tangent:[dir*dx,dir*dy,dir*dz] as V3,node:parkJoin,
  });

  // Keep the park approach flush with the avenue across its full width.
  {
    const p=end;
    const reverse=gateway.to===parkJoin,path=reverse?[...gateway.points].reverse():gateway.points;
    const run=stations(path),span=run.at(-1)!,first=run[1];
    const ux=(path[1][0]-p[0])/first,uz=(path[1][2]-p[2])/first;
    const across=Math.abs(dx*uz-dz*ux);
    const meeting=Math.min(span*.35,(width/2+waterfrontLandWalk)/Math.max(.45,across)+3);
    const alongGrade=dy*(dx*ux+dz*uz);
    const count=Math.ceil(span/2);
    const ground=Array.from({length:count+1},(_,i):V3=>{
      const s=span*i/count,[x,forming,z]=frame(path,run,s).point,level=p[1]+s*alongGrade;
      const y=level+(forming-level)*smooth((s-meeting)/Math.min(40,span-meeting));
      return [x,y,z];
    });
    for(const earthwork of world.earthworks.filter(e=>e.id===gateway.id)){
      earthwork.points=reverse?[...ground].reverse():ground;
      earthwork.surfaceStep=1;
    }
  }
  addCapeWaterfrontRamps(world,terminal(-1),terminal(1),carriageway);
  const palms:V3[]=[],medianLights:CapeWaterfront["medianLights"]=[];
  for(let s=21;s<total-15;s+=17){
    const {point}=frame(points,runs,s);
    palms.push([point[0],point[1]+.17,point[2]]);
    const lampStation=s+7;
    if(Math.round((s-21)/17)%2===0&&lampStation<total-13){
      const {point,normal}=frame(points,runs,lampStation);
      medianLights.push({point:[point[0],point[1]+.17,point[2]],normal});
    }
  }
  const {point:focus}=frame(points,runs,total/2);
  region.capeWaterfront={focus,bounds:[...points.filter((_,i)=>i%12===0),points[last]],palms,medianLights};
}
