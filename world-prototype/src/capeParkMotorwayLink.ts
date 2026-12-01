import {capeCorePoint} from "./capeCoreStreets.ts";
import type {Earthwork,Road,V3,World} from "./contracts.ts";
import {grade} from "./math.ts";

export const capeWaterfrontParkJoin={id:"cape-waterfront-park-junction",u:106,v:-1040,y:6.1};
export const capeWaterfrontParkRoad=(road:Road)=>road.id.startsWith("cape-waterfront-park-");
export const capeWaterfrontMotorwayRamp=(road:Road)=>!!road.motorwayRamp&&road.id.startsWith("ring-ramp-cape-waterfront-");
const cityEnd="cape-north-avenue-extension-7",roadId="cape-waterfront-park-edge";
const at=capeCorePoint;
const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const maxGrade=(points:V3[])=>Math.max(...points.slice(1).map((p,i)=>grade(points[i],p)));
const road=(id:string,from:string,to:string,points:V3[]):Road=>({id,from,to,points,width:7.2,
  sidewalkWidth:.8,markCentreLine:true,maxGrade:maxGrade(points)});

function sampledGrade(knots:V3[]){
  const points=[knots[0]];
  for(let i=1;i<knots.length;i++){
    const a=knots[i-1],b=knots[i],steps=Math.ceil(run(a,b)/6);
    for(let j=1;j<=steps;j++)points.push(a.map((n,k)=>n+(b[k]-n)*j/steps) as V3);
  }
  return points;
}

function formation(road:Road):Earthwork{
  const half=road.width/2;
  return {id:road.id,kind:"road",points:road.points,halfWidth:half+.85,pavementHalfWidth:half+.4,
    pavementPriority:half+.5,blend:road.motorwayRamp?8:5.5,surfaceStep:1,operation:"cut-fill"};
}

export function applyCapeParkMotorwayLink(world:World){
  const region=world.region;
  if(!region?.capeCentralPark||region.roads.some(r=>r.id===roadId))return;
  const from=region.roads.find(r=>r.id==="cape-core-north-avenue-extension-cross-7"&&r.to===cityEnd)?.points.at(-1);
  if(!from)return;
  const join=capeWaterfrontParkJoin,joinPoint=at(join.u,join.v,join.y);
  const edge=road(roadId,cityEnd,join.id,sampledGrade([from,at(106,-503,10.45),at(106,-587,11.1),at(106,-650,9.25),
    at(106,-710,6.5),at(106,-770,4.9),at(106,-813,4.95),at(106,-860,6.45),at(106,-915,8.12),at(106,-985,7.72),joinPoint]));
  region.roads.push(edge);
  world.earthworks.push(formation(edge));
}
