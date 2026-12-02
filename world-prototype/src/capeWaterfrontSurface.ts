import type {Road,V3,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {MeshData} from "./geometry.ts";
import type {WalkPatch} from "./cityWalkGrid.ts";
import type {Solid} from "../../src/scene/physics.ts";
import {pavedStrip} from "./motorwayPavement.ts";
import {motorwayPaintLayout as atlas} from "./motorwayPaintLayout.ts";
import {capeWaterfrontMotorwayRamp} from "./capeParkMotorwayLink.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";

export const waterfrontAvenuePrefix="cape-waterfront-avenue-";
export const waterfrontMedianWidth=4.2;
export const waterfrontLandWalk=3.2;
export const waterfrontSeaWalk=4.8;
export const waterfrontWalkRise=.18;
export const waterfrontSeaWalkRise=.23;
export const waterfrontParapetWidth=.36;
export const waterfrontParapetHeight=.80;
export const capeWaterfrontAvenue=(road:Road)=>Boolean(road.id?.startsWith(waterfrontAvenuePrefix));

const curbWidth=.22,medianRise=.20,asphaltRise=.035;
const empty=():MeshData=>({positions:[],normals:[],uvs:[],indices:[]});
const xz=([x,,z]:V3):XZ=>[x,z];
const distance=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
type Section={point:V3;nx:number;nz:number;station:number;half:number;inset:number;cityWalk?:number;coast:number};
type Sweep={a:Section;b:Section;landOpening:boolean;medianOpening:boolean};
type Window=[number,number];
const position=(s:Section,lateral:number,y:number):V3=>{
  const side=Math.sign(lateral);
  let offset=lateral-side*Math.min(1,Math.abs(lateral)/s.half)*s.inset;
  if(s.cityWalk!==undefined){
    const blend=1-s.coast,walk=lateral<0?waterfrontSeaWalk:waterfrontLandWalk;
    const depth=Math.max(0,Math.abs(lateral)-s.half);
    offset+=side*(s.cityWalk-walk)*(depth/walk)*blend;
    // Match the surveyed city's asphalt and kerbs and bring the beach
    // parapet down to its promenade before reaching the city intersection.
    const walkRise=lateral<0?waterfrontSeaWalkRise:waterfrontWalkRise;
    const crest=lateral<-s.half&&y>waterfrontSeaWalkRise+.5?waterfrontParapetHeight:0;
    y-=(y>asphaltRise?walkRise-CAPE_WALK_LIFT+crest:asphaltRise)*blend;
  }
  return [s.point[0]+s.nx*offset,s.point[1]+y,s.point[2]+s.nz*offset];
};
function interpolate(a:Section,b:Section,station:number):Section{
  const f=(station-a.station)/(b.station-a.station);
  return {point:a.point.map((v,i)=>v+f*(b.point[i]-v)) as V3,
    nx:a.nx+f*(b.nx-a.nx),nz:a.nz+f*(b.nz-a.nz),station,half:a.half,inset:a.inset+f*(b.inset-a.inset),
    cityWalk:a.cityWalk,coast:a.coast+f*(b.coast-a.coast)};
}
const corners=(a:Section,b:Section,left:number,right:number,y:number):V3[]=>
  [position(a,left,y),position(a,right,y),position(b,right,y),position(b,left,y)];

function layout(roads:Road[]){
  const avenue=roads.filter(capeWaterfrontAvenue);
  if(!avenue.length)return;
  const half=avenue[0].width/2,median=waterfrontMedianWidth/2;
  const points:V3[]=[],nodes=new Map<string,number>();
  for(const road of avenue){
    const shared=points.length>0&&distance(points.at(-1)!,road.points[0])<.001;
    nodes.set(road.from,points.length-Number(shared));
    points.push(...(shared?road.points.slice(1):road.points));
    nodes.set(road.to,points.length-1);
  }
  const continuation=roads.find(r=>r.to===avenue[0].from&&r.width===avenue[0].width&&r.boulevard);
  let station=0;
  const sections=points.map((point,i):Section=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],length=distance(a,b)||1;
    if(i)station+=distance(points[i-1],point);
    const f=Math.min(1,station/22),coast=f*f*(3-2*f);
    const inset=continuation?0:half*.325*(1-coast);
    return {point,nx:(a[2]-b[2])/length,nz:(b[0]-a[0])/length,station,half,inset,
      coast,cityWalk:continuation?.sidewalkWidth};
  });
  const end=avenue.at(-1)!.to;
  const joined=roads.filter(r=>capeWaterfrontMotorwayRamp(r)&&(r.from===end||r.to===end));
  const land:Window[]=[],middle:Window[]=joined.length===2?[[0,13]]:[[0,13],[station-13,station]];
  for(const feeder of roads.filter(r=>!capeWaterfrontAvenue(r))){
    if(capeWaterfrontMotorwayRamp(feeder))continue;
    for(const start of [true,false]){
      const index=nodes.get(start?feeder.from:feeder.to);
      if(index===undefined)continue;
      const s=sections[index],p=start?feeder.points[0]:feeder.points.at(-1)!;
      const q=start?feeder.points[1]:feeder.points.at(-2)!;
      const run=distance(p,q),dx=(q[0]-p[0])/run,dz=(q[2]-p[2])/run;
      const side=dx*s.nx+dz*s.nz;
      if(side<.28)continue;
      const normal=Math.max(.45,side),along=dx*s.nz-dz*s.nx;
      const reach=feeder.width/2/normal+1.1;
      const add=(target:Window[],left:number,right:number)=>{
        const u=left*along/normal,v=right*along/normal;
        target.push([s.station+Math.min(u,v)-reach,s.station+Math.max(u,v)+reach]);
      };
      add(land,half-.36,half+waterfrontLandWalk);
      add(middle,-median,median);
    }
  }
  const ends=[...new Set([...land,...middle].flat())].sort((a,b)=>a-b);
  const sweeps:Sweep[]=[];
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    const split=[a.station,...ends.filter(s=>s>a.station&&s<b.station),b.station];
    for(let j=1;j<split.length;j++){
      const lo=split[j-1],hi=split[j],mid=(lo+hi)*.5;
      if(hi-lo<.00001)continue;
      sweeps.push({a:interpolate(a,b,lo),b:interpolate(a,b,hi),
        landOpening:land.some(([l,r])=>mid>l&&mid<r),medianOpening:middle.some(([l,r])=>mid>l&&mid<r)});
    }
  }
  return {half,median,sweeps};
}

export function capeWaterfrontWalkView(roads:Road[]):{point:V3;ahead:V3}|undefined{
  const design=layout(roads);
  if(!design)return;
  const {half,sweeps}=design,last=sweeps.at(-1)?.b.station??0;
  const station=last*.53;
  const sample=(s:number)=>{
    const span=sweeps.find(({b})=>s<=b.station)!;
    return interpolate(span.a,span.b,s);
  };
  if(last<55)return;
  const point=position(sample(station),-half-1.85,waterfrontSeaWalkRise);
  const ahead=position(sample(station-24),-half+6.0,1.12);
  return {point,ahead};
}

function face(mesh:MeshData,a:V3,b:V3,c:V3,d:V3){
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
  const x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0];
  const length=Math.hypot(x,y,z);
  if(length<.000001)return;
  const first=mesh.positions.length/3;
  for(const p of [a,b,c,d]){
    mesh.positions.push(...p);mesh.normals.push(x/length,y/length,z/length);
    mesh.uvs.push(Math.abs(z)>Math.abs(x)?p[0]:p[2],p[1]);
  }
  mesh.indices.push(first,first+1,first+2,first,first+2,first+3);
}

function plane([a,b,c]:V3[]){
  const x=b[0]-a[0],z=b[2]-a[2],u=c[0]-a[0],v=c[2]-a[2],det=x*v-z*u;
  if(Math.abs(det)<.0000001)return;
  return {x:a[0],z:a[2],h:a[1],gx:((b[1]-a[1])*v-(c[1]-a[1])*z)/det,
    gz:(x*(c[1]-a[1])-u*(b[1]-a[1]))/det};
}

export function capeWaterfrontSurface(roads:Road[],terrain:Terrain){
  const design=layout(roads);
  if(!design)return;
  const {half,median,sweeps}=design,sea=-half-waterfrontSeaWalk,land=half+waterfrontLandWalk;
  const asphalt=empty(),walk=empty(),green=empty(),concrete=empty(),curbs=empty();
  const ownership:XZ[][]=[],pavement:XZ[][]=[],terrainCuts:{outline:XZ[];x:number;z:number;gx:number;gz:number;floor:number;roof:number}[]=[];
  function groundCut(footprint:V3[]){
    ownership.push(footprint.map(xz));
    for(const [i,j,k] of [[0,1,2],[0,2,3]]){
      const triangle=[footprint[i],footprint[j],footprint[k]],s=plane(triangle);
      if(s)terrainCuts.push({outline:triangle.map(xz),x:s.x,z:s.z,gx:s.gx,gz:s.gz,floor:s.h-.20,roof:s.h+100});
    }
  }
  for(const [index,{a,b,landOpening,medianOpening}] of sweeps.entries()){
    const band=(mesh:MeshData,left:number,right:number,y:number,u?:number,v?:number)=>{
      const p=corners(a,b,left,right,y),s=a.station/atlas.period,t=b.station/atlas.period;
      pavedStrip(mesh,p,undefined,u===undefined||v===undefined?undefined:
        [[u/atlas.width,s],[v/atlas.width,s],[v/atlas.width,t],[u/atlas.width,t]]);
    };
    const wall=(mesh:MeshData,off:number,top:number,bottom:number,side:number)=>{
      const u=position(a,off,top),v=position(b,off,top),p=position(a,off,bottom),q=position(b,off,bottom);
      if(side>0)face(mesh,u,p,q,v);else face(mesh,v,q,p,u);
    };
    const cap=(left:number,right:number,y:number,opening:boolean)=>{
      const p=position(a,left,y),q=position(a,right,y);
      const low=position(a,left,asphaltRise),high=position(a,right,asphaltRise);
      if(opening)face(curbs,q,high,low,p);else face(curbs,p,low,high,q);
    };
    const prior=sweeps[index-1];
    if(prior&&prior.medianOpening!==medianOpening)cap(-median,median,medianRise-.014,medianOpening);
    if(prior&&prior.landOpening!==landOpening)cap(half,land,waterfrontWalkRise,landOpening);
    for(const side of [-1,1]){
      // The dashed divider stays between two lanes on each carriageway.
      const open=medianOpening||side>0&&landOpening,outer=side*half;
      const stripe=side>0&&landOpening?atlas.openEdge:atlas.edge;
      band(asphalt,side*median,side*(half-.34),asphaltRise,
        atlas.main+1,atlas.main+(open?4.24:8.11));
      band(asphalt,side*(half-.34),outer,asphaltRise,stripe-.14,stripe+.20);
    }
    if(medianOpening)band(asphalt,-median,median,asphaltRise,atlas.main+1.12,atlas.main+4.24);
    else{
      band(green,-median+curbWidth,median-curbWidth,medianRise-.018);
      for(const side of [-1,1]){
        const edge=side*median,inside=side*(median-curbWidth);
        band(curbs,edge,inside,medianRise);
        wall(curbs,edge,medianRise,asphaltRise,side);
        wall(curbs,inside,medianRise,medianRise-.025,-side);
      }
    }
    if(landOpening)band(asphalt,half,land,asphaltRise,atlas.main+1.12,atlas.main+4.24);
    else{
      band(walk,half+curbWidth,land,waterfrontWalkRise);
      band(curbs,half,half+curbWidth,waterfrontWalkRise);
      wall(curbs,half,waterfrontWalkRise,asphaltRise,-1);
    }
    band(walk,sea+waterfrontParapetWidth,-half-curbWidth,waterfrontSeaWalkRise);
    band(curbs,-half-curbWidth,-half,waterfrontSeaWalkRise);
    wall(curbs,-half,waterfrontSeaWalkRise,asphaltRise,1);
    const crest=waterfrontSeaWalkRise+waterfrontParapetHeight;
    band(concrete,sea,sea+waterfrontParapetWidth,crest);
    wall(concrete,sea+waterfrontParapetWidth,crest,waterfrontSeaWalkRise,1);
    const toe=(s:Section,edge:number,side:number,y:number):V3=>{
      const top=position(s,edge,y),[x,,z]=position(s,edge+side*.06,0);
      top[1]=Math.min(top[1]-.03,terrain.surface(x,z)-.06);
      return top;
    };
    // Continue the seaward face down to the beach, closing the slit under
    // the raised walk. The inland face follows the foot of the bank.
    face(concrete,position(b,sea,crest),toe(b,sea,-1,waterfrontSeaWalkRise),
      toe(a,sea,-1,waterfrontSeaWalkRise),position(a,sea,crest));
    const shoulder=landOpening?asphaltRise:waterfrontWalkRise;
    face(concrete,position(a,land,shoulder),toe(a,land,1,shoulder),toe(b,land,1,shoulder),position(b,land,shoulder));
    const footprint=corners(a,b,sea,land,asphaltRise);
    groundCut(footprint);
    pavement.push(corners(a,b,-half,landOpening?land:half,asphaltRise).map(xz));
  }
  return {asphalt,walk,green,concrete,curbs,ownership,pavement,terrainCuts};
}

export function capeWaterfrontWalking(roads:Road[]){
  const design=layout(roads);
  const patches:WalkPatch[]=[],walls:Solid[]=[];
  if(!design)return {patches,walls};
  const {half,median,sweeps}=design,sea=-half-waterfrontSeaWalk,land=half+waterfrontLandWalk;
  for(const {a,b,landOpening,medianOpening} of sweeps){
    const add=(left:number,right:number,y:number)=>{
      const quad=corners(a,b,left,right,y);
      for(const [i,j,k] of [[0,1,2],[0,2,3]]){
        const triangle=[quad[i],quad[j],quad[k]],s=plane(triangle);
        if(s)patches.push({...s,polygon:triangle.map(xz)});
      }
    };
    add(sea+waterfrontParapetWidth,-half,waterfrontSeaWalkRise);
    add(half,land,landOpening?asphaltRise:waterfrontWalkRise);
    add(-half,-median,asphaltRise);
    add(median,half,asphaltRise);
    add(-median,median,medianOpening?asphaltRise:medianRise-.018);
    const outline=corners(a,b,sea,sea+waterfrontParapetWidth,waterfrontSeaWalkRise);
    const parapetHeight=waterfrontParapetHeight*(a.cityWalk===undefined?1:(a.coast+b.coast)*.5);
    for(const [i,j,k] of [[0,1,2],[0,2,3]]){
      const triangle=[outline[i],outline[j],outline[k]],s=plane(triangle);
      if(s&&parapetHeight>.08)walls.push({id:"waterfront-parapet-"+walls.length,points:triangle.map(xz),origin:[s.x,s.z],
        bottom:s.h-.05,top:s.h+parapetHeight,slopeX:s.gx,slopeZ:s.gz});
    }
  }
  return {patches,walls};
}
