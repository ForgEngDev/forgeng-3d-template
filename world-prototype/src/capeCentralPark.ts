import {capeCorePoint} from "./capeCoreStreets.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";
import type {Road,V3,World,XZ} from "./contracts.ts";
import {segment} from "./math.ts";
import {parkBenches} from "./publicGardens.ts";
import {Terrain} from "./terrain.ts";
import {capeLakeCenter} from "./lakeBasin.ts";
import {accessIntervals} from "./fences.ts";
import type {ProtectionRun} from "./motorwayProtection.ts";

export const capeCentralParkId="cape-central-park",capeCentralParkName="Cape Central Park";
export const capeCentralLakeId="cape-central-lake";

interface ParkWalk { points:V3[]; width:number; paved?:boolean }
export interface CapeCentralPark {
  boundary:XZ[];
  focus:V3;
  lake:V3;
  shoreline:XZ[];
  walks:ParkWalk[];
  meadows:{center:XZ;radii:XZ}[];
}

// The park follows the urban edge, the A1 verge, and the inside of the railway curve.
const boundary:XZ[]=[
  [113,-99],[113,-463],[119,-750],[121,-1075],[346,-1068],[360,-1055],
  [367,-835],[374,-620],[383,-470],[390,-330],[400,-200],[410,-100],
];
export const capeParkWalkLift=.06;
interface Alignment {width:number;points:XZ[];entrance?:{road:string;reach:number}}
const paths:Alignment[]=[
  // The existing lake is the anchor for both loops. Shared endpoints join at grade.
  {width:3.4,points:[[260,-484],[302,-512],[346,-506],[374,-476],[381,-418],
    [376,-362],[363,-330],[343,-285],[284,-258],[248,-307],[235,-376],[237,-429],[260,-484]]},
  {width:4.2,points:[[260,-484],[267,-519],[222,-548],[191,-645],[167,-751],[164,-839],
    [177,-957],[195,-1019],[238,-1045],[288,-1035],[321,-992],[321,-919],
    [302,-852],[307,-772],[326,-691],[325,-624],[324,-550],[302,-512]]},
  {width:3,points:[[191,-645],[231,-628],[275,-602],[325,-624]]},
  {width:3,points:[[164,-839],[208,-827],[260,-821],[302,-852]]},
  {width:4.2,points:[[112.9,-452],[131,-474],[157,-494],[187,-498],[224,-495],[260,-484]],
    entrance:{road:"cape-core-north-avenue-extension-cross-7",reach:68}},
  {width:3.6,points:[[288,-98.1],[285,-120],[250,-134],[214,-163],[195,-208],[225,-245],[284,-258]],
    entrance:{road:"cape-core-3-0_4-0",reach:63}},
  {width:3,points:[[363,-330],[375,-257],[357,-192],[318,-155],[259,-151],[214,-163]]},
];

const meadows=[
  {center:[232,-914],radii:[38,62]},
  {center:[247,-706],radii:[35,54]},
  {center:[284,-207],radii:[35,35]},
] satisfies {center:XZ;radii:XZ}[];

function position([u,v]:XZ):XZ{
  const [x,,z]=capeCorePoint(u,v,0);
  return [x,z];
}

function smoothWalk({points,width}:{points:XZ[];width:number},terrain:Terrain):ParkWalk{
  const closed=points[0][0]===points.at(-1)![0]&&points[0][1]===points.at(-1)![1];
  const curve:V3[]=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[i-1]??(closed?points[points.length-2]:points[i]);
    const b=points[i],c=points[i+1],d=points[i+2]??(closed?points[1]:c);
    const count=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/4);
    for(let j=0;j<count;j++){
      const t=j/count;
      const [x,z]=position([0,1].map(k=>b[k]+.5*t*((c[k]-a[k])+t*((2*a[k]-5*b[k]+4*c[k]-d[k])+
        t*(3*b[k]-a[k]-3*c[k]+d[k])))) as XZ);
      curve.push([x,terrain.surface(x,z),z]);
    }
  }
  const [x,z]=position(points.at(-1)!);
  curve.push([x,terrain.surface(x,z),z]);
  return {points:curve,width};
}

function gradeEntrance(walk:ParkWalk,road:Road,reach:number){
  const [x,,z]=walk.points[0];
  const crosses=road.points.slice(1).map((end,i)=>segment(x,z,road.points[i],end));
  const start=crosses.reduce((best,hit)=>hit.distance<best.distance?hit:best).height+CAPE_WALK_LIFT-capeParkWalkLift;
  let length=0;
  const graded=walk.points.flatMap(([x,y,z],i)=>{
    if(i)length+=Math.hypot(x-walk.points[i-1][0],z-walk.points[i-1][2]);
    return length<=reach||length-reach<5?[{point:[x,y,z] as V3,length}]:[];
  });
  const end=graded.at(-1)!;
  return graded.map(({point:[x,,z],length}):V3=>[x,start+(end.point[1]-start)*length/end.length,z]);
}

function lakeOutline(terrain:Terrain,[x,z]:XZ):XZ[]{
  return Array.from({length:64},(_,i)=>{
    const angle=2*Math.PI*i/64,dx=Math.cos(angle),dz=Math.sin(angle);
    let u=x,v=z;
    for(let step=1;step<=112;step++){
      const nextX=x+dx*step,nextZ=z+dz*step;
      if(terrain.surface(nextX,nextZ)>=terrain.waterLevel(nextX,nextZ))break;
      u=nextX;v=nextZ;
    }
    return [u,v];
  });
}

export function applyCapeCentralPark(world:World){
  const region=world.region;
  if(!region?.capeCorePreview||region.capeCentralPark)return;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const [x,z]=capeLakeCenter,water=terrain.waterLevel(x,z);
  if(terrain.surface(x,z)>=water)return;
  const walks=paths.map(alignment=>{
    const walk=smoothWalk(alignment,terrain),entry=alignment.entrance;
    const road=entry&&region.roads.find(r=>r.id===entry.road);
    if(road&&entry){
      const points=gradeEntrance(walk,road,entry.reach);
      world.earthworks.push({id:`cape-park-entry-${entry.road}`,kind:"road",points,
        halfWidth:walk.width/2+1,pavementPriority:walk.width/2+1,blend:7,surfaceStep:1,operation:"cut-fill"});
    }
    return walk;
  });
  const finished=new Terrain(world.settings,world.earthworks).enableCache();
  for(const walk of walks)for(const point of walk.points)point[1]=finished.surface(point[0],point[2]);
  for(const [walkIndex,fractions] of [[0,[.08,.31,.49,.72,.92]],[1,[.28,.48,.64,.84]],[2,[.43]]] as const){
    const walk=walks[walkIndex];
    for(const [i,fraction] of fractions.entries()){
      const at=Math.round((walk.points.length-1)*fraction),[x,,z]=walk.points[at];
      const a=walk.points[at-1],b=walk.points[at+1],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      const along:XZ=[dx/length,dz/length],offset=walk.width/2+2;
      const point:XZ=[x+along[1]*offset,z-along[0]*offset];
      if(finished.surface(...point)<finished.waterLevel(...point)+.4)continue;
      parkBenches(`cape-park-${walkIndex}-${i}`,region.furniture,(x,z)=>finished.surface(x,z))(point,along);
    }
  }
  const [fx,fz]=position([244,-588]);
  region.capeCentralPark={
    boundary:boundary.map(position),focus:[fx,terrain.surface(fx,fz),fz],lake:[x,water,z],
    shoreline:lakeOutline(terrain,[x,z]),walks,meadows,
  };
}

export function inCapeParkMeadow(park:CapeCentralPark,[u,v]:XZ,margin=0){
  return park.meadows.some(({center,radii})=>((u-center[0])/(radii[0]+margin))**2+
    ((v-center[1])/(radii[1]+margin))**2<1);
}

export function capeParkFence(park:CapeCentralPark|undefined,terrain:Terrain,roads:Pick<Road,"points"|"width">[]=[]):ProtectionRun[]{
  if(!park)return [];
  const outline=park.boundary;
  // Offset inside the park to clear the city sidewalk and align corner posts.
  const slopes=outline.map(([x,z],i)=>{
    const [xx,zz]=outline[(i+1)%outline.length],length=Math.hypot(xx-x,zz-z);
    return [-(zz-z)/length,(xx-x)/length] as XZ;
  });
  const line=outline.map(([x,z],i):XZ=>{
    const a=slopes[(i+slopes.length-1)%slopes.length],b=slopes[i];
    const scale=1.20/(1+a[0]*b[0]+a[1]*b[1]);
    return [x+(a[0]+b[0])*scale,z+(a[1]+b[1])*scale];
  });
  const runs:ProtectionRun[]=[];
  let perimeter=0;
  for(const [i,[ax,az]] of line.entries()){
    const [bx,bz]=line[(i+1)%line.length],dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
    const [nx,nz]=slopes[i],a:XZ=[ax,az],b:XZ=[bx,bz];
    const gates=park.walks.filter(walk=>accessIntervals(a,b,walk).length)
      .flatMap(walk=>accessIntervals(a,b,{points:walk.points,width:walk.width+2}));
    for(const road of roads)gates.push(...accessIntervals(a,b,{points:road.points,width:road.width+2}));
    gates.sort((a,b)=>a.from-b.from);
    const panel=(from:number,to:number)=>{
      const span=(to-from)*length;
      if(span<.08)return;
      const count=Math.ceil(span/2.8);
      const posts=Array.from({length:count+1},(_,k)=>{
        const fraction=from+(to-from)*k/count,x=ax+dx*fraction,z=az+dz*fraction;
        return {p:[x,terrain.surface(x,z),z] as V3,nx,nz,station:perimeter+length*fraction};
      });
      runs.push({id:"Cape Central Park/fence/"+i,kind:"fence",posts});
    };
    let cursor=0;
    for(const {from,to} of gates){panel(cursor,from);cursor=Math.max(cursor,to);}
    panel(cursor,1);
    perimeter+=length;
  }
  return runs;
}
