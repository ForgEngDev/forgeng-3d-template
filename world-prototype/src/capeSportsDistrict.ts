import {generateCatalog} from "../../src/scene/catalogData.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {capeCoreLocal,capeCorePoint as at,capeCoreYaw} from "./capeCoreStreets.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {grade} from "./math.ts";
import type {SignPanel} from "./motorwaySign.ts";
import {Terrain} from "./terrain.ts";
import {compileTownModel} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

export const capeSportsId="cape-sports-district",capeSportsName="Cape Sports District";
export const capeSportsAccess="sports-district-access";
export interface CapeSportsDistrict {
  bounds:XZ[];
  focus:V3;
  track:V3[];
  trackLines:V3[][];
  courts:XZ[][];
  field:XZ[];
  trainingFields?:XZ[][];
  stadium?:XZ[][];
  market?:XZ[];
  monument?:XZ[];
  markings:XZ[][];
  hardscape:XZ[][];
  garageSpaces:number;
}
const xz=([x,,z]:V3):XZ=>[x,z];
export const sportsPolygon=(u0:number,u1:number,v0:number,v1:number):XZ[]=>[[u0,v0],[u1,v0],[u1,v1],[u0,v1]].map(([u,v])=>xz(at(u,v,0)));
export const sportsLevel=(v:number)=>19.10+(-305-v)*.0048;
const polygon=sportsPolygon,level=sportsLevel;
const garages=[
  {id:"cape-sports-station-garage",name:"Station Garage",seed:932,floors:3,u:533,v:-328},
  {id:"cape-sports-arena-garage",name:"Arena Garage",seed:937,floors:4,u:533,v:-391},
];
export const capeSportsGarageIds=new Set(garages.map(g=>g.id));
let garageCatalog:ReturnType<typeof makeGarages>|undefined;
function makeGarages(){
  return garages.map(({seed,floors})=>{
    const catalog=generateCatalog("large",seed,{family:"parkingGarage",floors,form:"rectangle",basement:false,
      basementFloors:0,slope:0,clearance:350,attic:false,yard:false});
    const model=compileTownModel(catalog,"plain",{includeFoundation:true});
    return {model,spaces:catalog.parkingSpaces?.length??0};
  });
}
export function capeSportsModels(){return (garageCatalog??=makeGarages()).map(g=>g.model);}

export function formedPad(id:string,u0:number,u1:number,v0:number,v1:number,height:number,blend:number,fall=0):Earthwork{
  const footprint=polygon(u0,u1,v0,v1),[x,,z]=at((u0+u1)/2,(v0+v1)/2,height);
  return {id:`cape-sports-${id}`,kind:"pad",footprint,points:[[x,height,z]],operation:"cut-fill",blend,surfaceStep:2,
    halfWidth:Math.max(...footprint.map(p=>Math.abs(p[0]-x))),halfDepth:Math.max(...footprint.map(p=>Math.abs(p[1]-z))),
    gradient:[-Math.sin(capeCoreYaw)*fall,Math.cos(capeCoreYaw)*fall]};
}

export function smoothSportsRoad(knots:V3[]){
  const result:V3[]=[];
  for(let i=0;i<knots.length-1;i++){
    const a=knots[i-1]??knots[i],b=knots[i],c=knots[i+1],d=knots[i+2]??c;
    const count=Math.ceil(Math.hypot(c[0]-b[0],c[2]-b[2])/6);
    for(let j=0;j<count;j++){
      const t=j/count,coord=(k:0|2)=>b[k]+.5*t*((c[k]-a[k])+t*((2*a[k]-5*b[k]+4*c[k]-d[k])+t*(3*b[k]-a[k]-3*c[k]+d[k])));
      result.push([coord(0),b[1]+(c[1]-b[1])*t,coord(2)]);
    }
  }
  result.push(knots.at(-1)!);
  return result;
}
const smoothRoad=smoothSportsRoad;

function athleticsLoop(u:number,v:number,height:number,radius:number){
  const straight=42.2,points:V3[]=[];
  for(const side of [1,-1])for(let i=0;i<=24;i++){
    const a=(side===1?0:Math.PI)+i*Math.PI/24;
    points.push(at(u+radius*Math.cos(a),v+side*straight+radius*Math.sin(a),height));
  }
  return [...points,points[0]];
}

function compactBridgeSeats(world:World){
  const rail=world.region?.islandRail?.lines.find(line=>line.id==="regional");
  if(!rail?.structures)return;
  const retaining=new Set(rail.retainingAbutments??[]);
  for(let i=1;i<rail.points.length-1;i++){
    const p=rail.points[i], [u,v]=capeCoreLocal(xz(p));
    if(u<435||u>475||v<30||v>125)continue;
    const a=rail.structures[i-1],b=rail.structures[i];
    if(a==="viaduct"&&b==="formation"||b==="viaduct"&&a==="formation")retaining.add(i);
  }
  rail.retainingAbutments=[...retaining].sort((a,b)=>a-b);
}

export function applyCapeSportsDistrict(world:World){
  const region=world.region,park=region?.capeCentralPark;
  if(!region||!park||region.capeSportsDistrict)return;
  const connection=region.roads.find(r=>r.id==="cape-core-station-avenue-2");
  const rail=region.islandRail?.lines.find(line=>line.id==="regional");
  if(!connection||!rail?.structures)return;
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  const route:V3[]=[[379,12,17],[391,32,15.6],[400,54,13.7],[418,73,11.8],[445,78,9.7],
    [470,77,7.9],[492,60,7],[507,28,6.6],[509,-10,7.8],[501,-62,10.3],[495,-118,13],
    [496,-178,15.8],[498,-238,18.1],[498,-295,level(-295)]];
  const roads:Road[]=[];
  const addRoad=(id:string,from:string,to:string,points:V3[],width=7.4)=>{
    roads.push({id,from,to,points,width,sidewalkWidth:2.65,markCentreLine:true,surveyedSidewalk:points.length===2,
      maxGrade:Math.max(...points.slice(1).map((b,i)=>grade(points[i],b)))});
    world.earthworks.push({id,points,kind:"road",halfWidth:width/2+2.65,pavementPriority:width/2+2.4,
      pavementHalfWidth:width/2+2.4,blend:14,surfaceStep:2,operation:"cut-fill"});
  };
  const arrival=smoothRoad([connection.points.at(-1)!,...route.map(([u,v,h])=>at(u,v,h))]);
  addRoad(capeSportsAccess,connection.to,"cape-sports-gate",arrival);
  const ends=[-295,-365,-434,-493,-562,-604,-626];
  const roadNode=(i:number)=>i===0?"cape-sports-gate":i===5?"cape-sports-return":`cape-sports-node-${i}`;
  for(let i=1;i<ends.length;i++)addRoad(`cape-sports-drive-${i}`,roadNode(i-1),roadNode(i),
    [at(498,ends[i-1],level(ends[i-1])),at(498,ends[i],level(ends[i]))]);
  addRoad("cape-sports-turnaround-west",roadNode(6),"cape-sports-turn-east",[at(498,-626,level(-626)),at(517,-626,level(-626))]);
  addRoad("cape-sports-turnaround-east","cape-sports-turn-east","cape-sports-turn-upper",[at(517,-626,level(-626)),at(517,-604,level(-604))]);
  addRoad("cape-sports-turnaround-north","cape-sports-turn-upper","cape-sports-return",[at(517,-604,level(-604)),at(498,-604,level(-604))]);
  region.roads.push(...roads);

  // Grade the developed strip in one gentle slope, then seat each building on
  // a small level slab. The higher headland and the slope toward A1 remain green.
  world.earthworks.push(formedPad("public-terrace",506,654,-647,-266,level(-456.5),26,-.0048));
  const trackLevel=20.0;
  world.earthworks.push(formedPad("athletics-plate",558,653,-589,-408,trackLevel,5));
  world.earthworks.push(formedPad("courts-plate",534,653,-647,-596,level(-625),6));
  const hardscape=[polygon(552,655,-588,-409),polygon(537,650,-641,-614)];
  region.plazas.push(polygon(552,566,-638,-267),polygon(564,655,-411,-389),polygon(559,650,-385,-374),
    polygon(559,650,-317,-309),polygon(505,556,-598,-589),polygon(537,650,-617,-609));

  const sign=(id:string,label:string,detail:string,u:number,v:number,h:number,yaw=capeCoreYaw+Math.PI/2)=>{
    region.furniture.push({id,kind:"frame",variant:0,center:at(u,v,h),size:[Math.min(7.4,label.length*.39),.83,.075],yaw,
      tint:"#e2ddd0",signFace:{kind:"station",label,detail}} as SignPanel);
  };
  const models=capeSportsModels(),first=region.models.length;
  region.models.push(...models);
  for(const [i,g] of garages.entries()){
    const m=models[i],y=level(g.v),site:TownSite={origin:at(g.u,g.v,y-m.entryHeight),yaw:capeCoreYaw-Math.PI/2,
      model:first+i,civicParcel:g.id,frontStreet:`cape-sports-drive-${i+1}`};
    // The vehicle portal is on the generated front facade. The side pedestrian door opens on the shared square.
    world.earthworks.push(formedPad(g.id,g.u-m.depth/2-.6,g.u+m.depth/2+.6,g.v-m.width/2-.6,g.v+m.width/2+15,y-.012,3));
    hardscape.push(polygon(g.u-m.depth/2,g.u+m.depth/2,g.v-m.width/2,g.v+m.width/2+14));
    const v=g.v+m.width/2-10.5;
    region.plazas.push(polygon(502,g.u-m.depth/2+.035,v-3.25,v+3.25),polygon(g.u+m.depth/2,g.u+m.depth/2+8,g.v-m.width/2-3,g.v+7));
    region.plazas.push(polygon(g.u-m.depth/2+7,555,g.v-m.width/2-3,g.v-m.width/2+.04));
    region.sites.push(site);
    const [dx,dz]=sitePoint(site,0,-m.depth/2-.09);
    const [u,station]=capeCoreLocal([dx,dz]);
    sign(g.id+"-name",g.name,`${garageCatalog![i].spaces} spaces · ${g.floors} levels`,u,station,y+3.4);
  }

  const part=(id:string,kind:BuildingPart["kind"],u:number,v:number,y:number,w:number,d:number,h:number,tint:string)=>
    region.furniture.push({id:`cape-sports-${id}`,kind,variant:0,center:at(u,v,y),size:[w,h,d],yaw:capeCoreYaw,tint});
  const hall=(id:string,label:string,detail:string,u0:number,u1:number,v0:number,v1:number,height:number,color:string)=>{
    const u=(u0+u1)/2,v=(v0+v1)/2,w=u1-u0,d=v1-v0,y=level(v);
    world.earthworks.push(formedPad(id,u0-1,u1+1,v0-1,v1+1,y-.015,4));
    hardscape.push(polygon(u0-6,u1,v0,v1));
    region.plazas.push(polygon(561,u0+.04,v-10,v+10));
    part(id+"-slab","foundation",u,v,y-.16,w+.35,d+.35,.34,"#a2a4a0");
    part(id+"-roof","roofing",u,v,y+height,w+.8,d+.8,.57,"#324d58");
    part(id+"-upper-roof","roofing",u+.7,v,y+height+.44,w-9,d-8,.41,"#657981");
    for(const side of [-1,1]){
      part(id+"-end-"+side,"wall",u,v+side*d/2,y+height/2,w,.42,height,color);
      part(id+"-glass-end-"+side,"frame",u,v+side*(d/2+.23),y+height-1.68,w-7,.09,1.65,"#507989");
    }
    part(id+"-back","wall",u1,v,y+height/2,.44,d,height,color);
    part(id+"-front-head","wall",u0,v,y+(3.5+height)/2,.44,d,height-3.5,color);
    for(const side of [-1,1])part(id+"-front-wall-"+side,"wall",u0,v+side*(d/4+2.4),y+1.75,.44,d/2-4.8,3.5,color);
    part(id+"-entrance","frame",u0+.85,v,y+1.65,.09,9.6,3.3,"#558190");
    part(id+"-canopy","roofing",u0-3,v,y+3.55,6.2,20,.29,"#3d5d63");
    for(let k=0;k<=d-2;k+=3.5)part(id+"-rib-"+k,"column",u0-.23,v0+1+k,y+height-1.7,.42,.17,2.1,"#dfe1d8");
    for(const side of [-1,1])part(id+"-porch-"+side,"column",u0-5.8,v+side*8.2,y+1.74,.28,.32,3.48,"#667b7e");
    sign(id+"-name",label,detail,u0-.265,v,y+4.45);
  };
  hall("aquatics","Cape Aquatic Centre","Indoor pool · Main entrance",575,641,-309,-268,8.3,"#c1c3b4");
  hall("arena","Cape Arena","Sports hall · Main entrance",575,649,-373,-324,10.6,"#c9b8a0");
  const field=polygon(574,636,-550,-449),track=athleticsLoop(605,-499,trackLevel,40.55);
  const trackLines=Array.from({length:7},(_,i)=>athleticsLoop(605,-499,trackLevel,37.04+i*1.17));
  const courts=[polygon(539,572,-639,-616),polygon(577,610,-639,-616),polygon(615,648,-639,-616)];
  const markings:XZ[][]=[];
  const stripe=(u:number,v:number,du:number,dv:number)=>markings.push(polygon(u-du/2,u+du/2,v-dv/2,v+dv/2));
  function rectangle(u0:number,u1:number,v0:number,v1:number,width=.12){
    for(const u of [u0,u1])stripe(u,(v0+v1)/2,width,v1-v0);
    for(const v of [v0,v1])stripe((u0+u1)/2,v,u1-u0,width);
  }
  rectangle(574,636,-550,-449);stripe(605,-499.5,62,.14);
  for(const v of [-545,-454])rectangle(585,625,v-4,v+4);
  for(let i=0;i<28;i++){
    const a=2*Math.PI*i/28,b=2*Math.PI*(i+1)/28;
    const v=([r,t]:[number,number])=>xz(at(605+r*Math.cos(t),-499.5+r*Math.sin(t),trackLevel));
    markings.push([v([9.08,a]),v([9.21,a]),v([9.21,b]),v([9.08,b])]);
  }
  for(let i=0;i<3;i++){
    const m=555.5+38*i;
    rectangle(m-14,m+14,-635,-620);stripe(m,-627.5,.13,15);
    for(const side of [-1,1]){
      part(`court-${i}-post-${side}`,"column",m,-627.5+side*8.1,level(-625)+.64,.12,.12,1.28,"#4a626c");
      part(`field-light-${i}-${side}`,"column",605+side*49,-557+i*57,trackLevel+4.3,.23,.23,8.6,"#728188");
      part(`field-lamp-${i}-${side}`,"frame",605+side*49,-557+i*57,trackLevel+8.66,.94,.43,.22,"#dde3de");
    }
  }
  for(let u=494.8;u<501.6;u+=.8)stripe(u,-595,.36,3.6);
  for(const v of [-543,-523,-503,-483,-463])for(let i=0;i<3;i++)part(`stand-${v}-${i}`,"stairs",554-i*.55,v,trackLevel+.15+i*.28,.65,13.5,.30,"#b7bbb4");
  for(let v=-274;v>=-635;v-=13){
    const u=v<-401&&v>-584?664:657;
    region.trees.push(xz(at(u,v,0)));
    if(v>-396)region.trees.push(xz(at(568,v+2,0)));
    if(v<-402)region.trees.push(xz(at(533,v-3,0)));
  }
  for(const [u,v] of [[463,-300],[469,-365],[460,-438],[448,-527],[465,-648],
    [673,-283],[680,-361],[682,-483],[680,-573],[663,-657]]){
    for(const [du,dv] of [[0,0],[6,12],[-5,16],[8,24]])region.trees.push(xz(at(u+du,v+dv,0)));
  }
  // This grade-separated path passes between R1 piers and ties into the park loop.
  const [px,,pz]=at(325,-624,0),parkLevel=ground.surface(px,pz);
  const foot=[[325,-624],[360,-623],[395,-617],[428,-609],[465,-601],[486,-595],
    [498,-595],[518,-595],[552,-594]].map(([u,v])=>at(u,v,0));
  const path=smoothRoad(foot).map((point):V3=>{
    const [u]=capeCoreLocal(xz(point));
    const fraction=Math.min(1,(u-325)/168),ease=Math.min(1,Math.max(0,(u-483)/10));
    point[1]=parkLevel+(level(-595)-parkLevel)*(fraction+ease*(1-fraction));
    return point;
  });
  world.earthworks.push({id:"cape-sports-park-link",kind:"road",points:path,halfWidth:2.75,pavementPriority:2.45,
    blend:9,surfaceStep:2,operation:"cut-fill"});
  park.walks.push({points:path,width:4.2,paved:true});
  compactBridgeSeats(world);
  region.capeSportsDistrict={bounds:polygon(476,670,-656,-252),focus:at(571,-455,20),track,trackLines,courts,field,markings,hardscape,
    garageSpaces:garageCatalog!.reduce((n,g)=>n+g.spaces,0)};
}
