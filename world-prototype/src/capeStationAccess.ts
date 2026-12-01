import {capeCoreLocal,capeCorePoint as at} from "./capeCoreStreets.ts";
import {capeParking} from "./capeStationParking.ts";
import {capeSportsAccess} from "./capeSportsDistrict.ts";
import type {Road,V3,World} from "./contracts.ts";
import {grade,mix} from "./math.ts";
import {regionalDeckHalfWidth,viaductSoffitDepth} from "./regionalRailTrack.ts";

const prefix="cape-station-link-";
export const capeStationAccessSurface=(road:Road)=>road.id.startsWith(prefix)||
  road.id===capeSportsAccess||road.id===capeSportsAccess+"-section-1";
export const capeStationParkingAccess=(road:Road)=>road.id.startsWith(prefix+"parking-");
const parkNode="cape-station-park-junction",shoreNode="cape-station-shore-junction";
const parkingNode="cape-station-parking-junction",sportsNode="cape-station-sports-junction";
const local=([x,y,z]:V3):V3=>{
  const [u,v]=capeCoreLocal([x,z]);
  return [u,v,y];
};

type Knot=[station:number,height:number,gradient:number];
function profile(a:Knot,b:Knot,station:number){
  const length=b[0]-a[0],t=(station-a[0])/length,q=1-t;
  return a[1]*(1+2*t)*q*q+b[1]*(3-2*t)*t*t+length*t*q*(q*a[2]-t*b[2]);
}

function sample(knots:Knot[],point:(station:number,height:number)=>V3):V3[]{
  const path:V3[]=[];
  for(let i=1;i<knots.length;i++){
    const a=knots[i-1],b=knots[i],count=Math.ceil((b[0]-a[0])/3.5);
    for(let j=0;j<count;j++){
      const station=mix(a[0],b[0],j/count);
      path.push(point(station,profile(a,b,station)));
    }
  }
  const last=knots.at(-1)!;
  return [...path,point(last[0],last[1])];
}

/** Extend the two existing streets and reuse the coastal road bed under R1. */
export function applyCapeStationAccess(world:World){
  const region=world.region;
  if(!region?.capeSportsDistrict||region.roads.some(r=>r.id===prefix+"park-underpass"))return;
  const roads=region.roads;
  const park=roads.find(r=>r.id==="cape-core-3-0_4-0");
  const shore=roads.find(r=>r.id==="cape-core-3-2_4-2");
  const avenue=roads.find(r=>r.id==="cape-core-station-avenue-3");
  const sports=roads.find(r=>r.id===capeSportsAccess);
  const rail=region.islandRail?.lines.find(l=>l.id==="regional");
  if(!park||!shore||!avenue||!sports||!rail?.structures)return;

  const [parkStart,shoreStart]=[park.points.at(-1)!,shore.points.at(-1)!];
  const [parkU,parkV,parkY]=local(parkStart),[shoreU,shoreV,shoreY]=local(shoreStart);
  const u=local(capeParking.streetJunction)[0];
  const parkYAtJunction=13.38,shoreYAtJunction=16.38;
  const parkJunction=at(u,parkV,parkYAtJunction),shoreJunction=at(u,shoreV,shoreYAtJunction);
  const railIndex=rail.points.findIndex((b,i)=>{
    if(i===0)return false;
    const [bu,bv]=local(b);
    return bu>410&&bu<460&&bv<=parkV&&local(rail.points[i-1])[1]>parkV;
  });
  const sportsLocal=sports.points.map(local);
  const westTie=sportsLocal.findIndex(([u,v])=>u>=438&&v>70&&v<82);
  const eastTie=sportsLocal.findIndex(([u,v])=>u>485&&v<-92);
  if(railIndex<2||railIndex+2>=rail.points.length||westTie<2||eastTie<=westTie)return;
  const a=local(rail.points[railIndex-1]),b=local(rail.points[railIndex]);
  const railU=mix(a[0],b[0],(parkV-a[1])/(b[1]-a[1]));
  const low=Math.min(a[2],b[2])-viaductSoffitDepth-5.40;
  const [eastU,eastV,eastY]=sportsLocal[eastTie];
  const parkPath=sample([[u,parkYAtJunction,-.128],[railU-7.5,low,-.018],
    [railU+9.5,low,0],[eastU,eastY,.038]],(station,y)=>{
    const turn=railU+13;
    const v=station<=turn?parkV:profile([turn,parkV,0],[eastU,eastV,0],station);
    return at(station,v,y);
  });
  parkPath[0]=parkJunction;
  parkPath[parkPath.length-1]=sports.points[eastTie];

  const [westU,westV,westY]=sportsLocal[westTie];
  const [nextU,nextV,nextY]=sportsLocal[westTie+1];
  const shorePath=sample([[u,shoreYAtJunction,-.148],[westU,westY,(nextY-westY)/(nextU-westU)]],
    (station,y)=>at(station,profile([u,shoreV,0],[westU,westV,(nextV-westV)/(nextU-westU)],station),y));
  shorePath[0]=shoreJunction;
  shorePath[shorePath.length-1]=sports.points[westTie];

  const approach=(start:Road,startU:number,v:number,y:number,end:V3,knots:Knot[])=>{
    const path=sample([[startU,start.points.at(-1)![1],-grade(start.points[0],start.points.at(-1)!)],...knots,
      [u,y,v<0?-.128:-.148]],(station,height)=>at(station,v,height));
    path[0]=start.points.at(-1)!;
    path[path.length-1]=end;
    return path;
  };
  const forecourt=(end:V3)=>{
    const [,v,y]=local(end),side=Math.sign(v);
    const centre=capeParking.streetJunction;
    const edge=capeParking.crossPoint(side*(capeParking.crossEdge+1.5));
    const [,edgeV,edgeY]=local(edge);
    const tangent=(edgeY-centre[1])/Math.abs(edgeV);
    const path=sample([[0,centre[1],tangent],[Math.abs(edgeV),edgeY,tangent],[Math.abs(v),y,0]],
      (station,height)=>at(u,side*station,height));
    path[0]=centre;
    path[path.length-1]=end;
    return path;
  };
  const access:Road[]=[];
  const add=(id:string,from:string,to:string,points:V3[],width:number,sidewalkWidth:number,markCentreLine=true)=>{
    access.push({id,from,to,points,width,sidewalkWidth,markCentreLine,
      maxGrade:Math.max(...points.slice(1).map((b,i)=>grade(points[i],b)))});
  };
  add(prefix+"park-street",park.to,parkNode,approach(park,parkU,parkV,parkYAtJunction,parkJunction,
    [[parkU+14,parkY-1.61,-.157]]),park.width,1.6);
  add(prefix+"shore-street",shore.to,shoreNode,approach(shore,shoreU,shoreV,shoreYAtJunction,shoreJunction,[]),shore.width,1.6);
  add(prefix+"park-underpass",parkNode,sportsNode,parkPath,park.width,2.0);
  add(prefix+"parking-park",parkingNode,parkNode,forecourt(parkJunction),capeParking.crossWidth,1.65,false);
  add(prefix+"parking-shore",parkingNode,shoreNode,forecourt(shoreJunction),capeParking.crossWidth,1.65,false);
  add(prefix+"parking-aisle",avenue.to,parkingNode,[avenue.points.at(-1)!,capeParking.streetJunction],capeParking.aisleWidth,0,false);
  add(sports.id,shoreNode,sportsNode,[...shorePath,...sports.points.slice(westTie+1,eastTie+1)],sports.width,sports.sidewalkWidth!);
  add(sports.id+"-section-1",sportsNode,sports.to,sports.points.slice(eastTie),sports.width,sports.sidewalkWidth!);

  // Place both concrete bridge seats beyond the sidewalks. The original R1
  // railhead stays at its surveyed level, and no pier lands in the street.
  const first=railIndex-2,last=railIndex+1;
  for(let i=first;i<last;i++)rail.structures[i]="viaduct";
  rail.piers.fill(false,first,last+1);
  rail.retainingAbutments=[...new Set([...(rail.retainingAbutments??[]),first,last])].sort((x,y)=>x-y);
  rail.roadUnderpassSpans=[...(rail.roadUnderpassSpans??[]),[first,last]];
  region.roads=roads.filter(r=>r!==sports).concat(access);
  world.earthworks=world.earthworks.filter(edit=>edit.id!==sports.id);
  for(const road of access){
    if(road.id===prefix+"parking-aisle")continue;
    const halfWidth=road.width/2+(road.sidewalkWidth??0);
    world.earthworks.push({id:road.id,kind:"road",points:road.points,halfWidth,pavementPriority:halfWidth-.12,
      pavementHalfWidth:halfWidth-.12,blend:road.id===prefix+"shore-street"?16:9,surfaceStep:1,operation:"cut-fill"});
  }
  // Keep the natural slopes below the deck where they meet its abutments.
  // A cut-only cap leaves the lower road formation at its own grade.
  world.earthworks.push({id:prefix+"rail-bridge-ground",kind:"road",
    points:rail.points.slice(first,last+1).map(([x,y,z]):V3=>[x,y-viaductSoffitDepth+.21,z]),
    halfWidth:regionalDeckHalfWidth+.25,blend:5,surfaceStep:1,cutOnly:true,pavementCeiling:true,operation:"cut-fill"});
}
