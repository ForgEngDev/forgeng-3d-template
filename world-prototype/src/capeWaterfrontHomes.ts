import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import {capeCoreLocal,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import {capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";
import {capeWaterfrontAvenue,waterfrontLandWalk} from "./capeWaterfrontSurface.ts";
import {clamp,grade,inside,mix,random,seedOf,segment} from "./math.ts";
import {plantRadius} from "./planting.ts";
import {Terrain} from "./terrain.ts";
import {compileTownModel,townCourtResidences,type TownModel} from "./townArchitecture.ts";
import type {TownSite} from "./townPlan.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {addCapeGardenCourt} from "./capeGardenCourts.ts";

const prefix="cape-waterfront-homes-";
const cityStreet="cape-core-north-avenue-extension-";
const outerV=-563.2;
const villaCounts=[3,5,5,3,3,5,4,4];
const xz=([x,,z]:V3):XZ=>[x,z];
const local=(p:V3)=>capeCoreLocal(xz(p));
const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const box=(a:number,b:number,c:number,d:number):XZ[]=>
  [capeCorePoint(a,b,0),capeCorePoint(c,b,0),capeCorePoint(c,d,0),capeCorePoint(a,d,0)].map(xz);
const maxGrade=(points:V3[])=>Math.max(...points.slice(1).map((p,i)=>grade(points[i],p)));

export interface CapeVillaGardens {
  paving:XZ[][];
  pools:XZ[][];
  shrubs:XZ[];
  trees?:GardenTree[];
}
type GardenTree={point:XZ;kind:"hornbeam"|"alderB"|"palm"|"poplar";size:number};

const designs=[
  {preset:"family",floors:2,seed:5125,tint:"#d6c7aa"},
  {preset:"large",floors:2,seed:1744,tint:"#aebdc1"},
  {preset:"compact",floors:1,seed:2918,tint:"#dedad0"},
  {preset:"family",floors:2,seed:6432,tint:"#c19a88"},
];
export const capeWaterfrontHome=(site:TownSite)=>site.civicParcel?.startsWith(prefix)??false;

function house({preset,floors,seed,tint}:typeof designs[number]){
  const catalog=getBuildingsApi().generateCatalog(preset,seed,{family:"attachedGarage",floors,basement:false,
    slope:0,clearance:350,attic:false,yard:true});
  const model=compileTownModel(catalog,"plain",{includeFoundation:true,catalogFacade:true,facadeTint:tint});
  const wall=catalog.walls.find(w=>w.id==="L0:garage:front")!;
  const opening=wall.openings[0];
  return {model,garage:{u:(opening.offset+opening.width/2-catalog.width/2)/1000,
    v:(wall.at-catalog.depth/2)/1000,width:opening.width/1000}};
}

let houses:ReturnType<typeof house>[]|undefined;
const homeDesigns=()=>houses??=designs.map(house);
export const capeWaterfrontHomeModels=()=>homeDesigns().map(({model})=>model);

export function capeCourtBuildingModels(models:readonly TownModel[],seed:number){
  const garage=models.find(model=>model.family==="garageRow");
  if(!garage)throw Error("Garden Courts need the garage row catalog model");
  const withoutApproach=(parts:typeof garage.near)=>parts.filter(part=>!part.id.startsWith("vehicle:approach:"));
  // Each model transfers its mesh buffers separately.
  return [{...structuredClone(garage),near:withoutApproach(garage.near),
    far:withoutApproach(garage.far),skyline:withoutApproach(garage.skyline)},...townCourtResidences(seed)];
}

function meeting(road:Road){
  const i=road.points.findIndex(p=>local(p)[1]<=outerV);
  if(i<=0)return;
  const a=road.points[i-1],b=road.points[i];
  const [ua,va]=local(a),[ub,vb]=local(b);
  const t=(outerV-va)/(vb-va);
  return {i,point:capeCorePoint(mix(ua,ub,t),outerV,mix(a[1],b[1],t))};
}

function divide(road:Road,{point,i}:NonNullable<ReturnType<typeof meeting>>,node:string,id:string){
  const a=road.points.slice(0,i),b=road.points.slice(i);
  if(run(a.at(-1)!,point)>.001)a.push(point);else a[a.length-1]=point;
  if(run(b[0],point)>.001)b.unshift(point);else b[0]=point;
  return [{...road,to:node,points:a,maxGrade:maxGrade(a)},{...road,id,from:node,points:b,maxGrade:maxGrade(b)}];
}

function lotPad(id:string,u:number,v:number,y:number,halfWidth:number,halfDepth:number,blend:number,gradient?:XZ):Earthwork{
  return {id,kind:"pad",points:[capeCorePoint(u,v,y)],yaw:-capeCoreYaw,halfWidth,halfDepth,
    surfaceStep:1,blend,gradient,operation:"cut-fill"};
}

const cos=Math.cos(capeCoreYaw),sin=Math.sin(capeCoreYaw);
const gradient=(across:number,along:number):XZ=>[across*cos-along*sin,across*sin+along*cos];
type Lot={west:number;east:number;streetV:number;sign:number;back:number};
type VillaLot=Lot&{id:string;driveU:number;driveGap:number;walkU:number;front:number;hardscape:XZ[][]};

function gardenTrees({id,west,east,streetV,sign,back,front,hardscape}:VillaLot):GardenTree[]{
  const rng=random(seedOf(id,"garden trees"));
  const [south,north]=[streetV+sign*front,streetV+sign*back].sort((a,b)=>a-b);
  const exclusions=hardscape.map(polygon=>{
    const corners=polygon.map(capeCoreLocal),u=corners.map(p=>p[0]),v=corners.map(p=>p[1]);
    return {west:Math.min(...u),east:Math.max(...u),south:Math.min(...v),north:Math.max(...v)};
  });
  const candidates:{u:number;v:number;priority:number}[]=[];
  const compact=east-west<29,grid=compact?3.1:4.6,margin=compact?1.85:2.55;
  for(let v=south+margin,row=0;v<north-margin;v+=grid,row++){
    for(let u=west+margin+(row%2)*grid*.28;u<east-margin;u+=grid){
      const x=u+(rng()-.5)*1.25,z=v+(rng()-.5)*1.25;
      const edge=Math.min(x-west,east-x,z-south,north-z);
      candidates.push({u:x,v:z,priority:edge+rng()*5});
    }
  }
  const planted:{u:number;v:number;radius:number;tree:GardenTree}[]=[];
  const limit=Math.min(19,Math.round(6+(east-west)*.27));
  const species=["hornbeam","alderB","palm","poplar"] as const;
  const open=(u:number,v:number,radius:number)=>{
    if(Math.min(u-west,east-u,v-south,north-v)<radius+.26)return false;
    if(exclusions.some(p=>Math.hypot(Math.max(p.west-u,0,u-p.east),
      Math.max(p.south-v,0,v-p.north))<radius+.28))return false;
    return planted.every(p=>Math.hypot(p.u-u,p.v-v)>p.radius+radius+.15);
  };
  for(const {u,v} of candidates.sort((a,b)=>a.priority-b.priority)){
    if(planted.length>=limit)break;
    let kind:GardenTree["kind"]=species[Math.floor(rng()*species.length)],size=compact?5.2+rng()*1.9:5.8+rng()*2.45;
    let radius=plantRadius(kind,size);
    if(!open(u,v,radius)){
      kind="poplar";size=compact?5.5+rng()*1.3:6.6+rng()*1.35;radius=plantRadius(kind,size);
      if(!open(u,v,radius))continue;
    }
    planted.push({u,v,radius,tree:{point:xz(capeCorePoint(u,v,0)),kind,size}});
  }
  return planted.map(({tree})=>tree);
}

function villaLot(world:World,gardens:CapeVillaGardens,lot:Lot,road:Road,height:(u:number,v:number)=>number,
    block:number,slot:number,modelOffset:number):VillaLot{
  const {west,east,streetV,sign,back}=lot;
  const region=world.region!,designs=homeDesigns(),id=prefix+block+"-"+slot;
  const firstPaving=gardens.paving.length;
  const order=(block+slot)%designs.length;
  const modelIndex=designs.findIndex((_,index)=>designs[(index+order)%designs.length].model.width+6<=east-west);
  const index=(order+modelIndex+designs.length)%designs.length;
  const {model,garage}=designs[modelIndex<0?2:index];
  const front=road.width/2+cityWalkWidth(road)+1.1;
  const houseAt=front+clamp(back-front-model.depth-14.8,5.7,10.5);
  const shift=Math.min(2.2,(east-west-model.width-6)*.15);
  const centerU=(west+east)/2+(slot%2===0?-shift:shift);
  const v=(s:number)=>streetV+s*sign;
  const rectangle=(u0:number,s0:number,u1:number,s1:number)=>box(Math.min(u0,u1),Math.min(v(s0),v(s1)),
    Math.max(u0,u1),Math.max(v(s0),v(s1)));
  const level=height(centerU,v(houseAt)),threshold=level+model.entryHeight;
  const site:TownSite={origin:capeCorePoint(centerU,v(houseAt),level),yaw:capeCoreYaw+(sign<0?Math.PI:0),
    model:modelOffset+(modelIndex<0?2:index),civicParcel:id,frontStreet:road.id,suburban:true};
  world.earthworks.push({...lotPad(id+"-foundation",centerU,v(houseAt),level,model.width/2+1.55,model.depth/2+1.25,2.7),
    buildingPlinth:true});
  const driveU=centerU+sign*garage.u,driveWidth=garage.width+.35;
  const start=road.width/2-.13,door=houseAt+garage.v+.025,streetY=height(driveU,streetV);
  const slope=(threshold-.028-streetY)/(door-start);
  world.earthworks.push(lotPad(id+"-drive",driveU,v((start+door)/2),streetY+slope*(door-start)/2,
    driveWidth/2,(door-start)/2,1.1,gradient(0,sign*slope)));
  const drive=rectangle(driveU-driveWidth/2,start,driveU+driveWidth/2,door);
  (road.driveways??=[]).push({mouth:xz(capeCorePoint(driveU,v(road.width/2),0)),width:driveWidth,footprints:[drive]});
  gardens.paving.push(drive);

  const walkU=centerU-sign*(model.width/2+1.88),entryU=centerU+sign*model.entry[0];
  const entry=houseAt+model.entry[1],landing=entry+1.5,walkStart=front-1.15;
  gardens.paving.push(rectangle(walkU-.76,walkStart,walkU+.76,landing+.82),
    rectangle(walkU,landing-.8,entryU+sign*.88,landing+.8),
    rectangle(entryU-.88,entry-.02,entryU+.88,landing+.78));
  const walkY=height(walkU,streetV)+.15,turnY=threshold-.028;
  const walkSlope=(turnY-walkY)/(landing-walkStart);
  world.earthworks.push(lotPad(id+"-side-walk",walkU,v((walkStart+landing)/2),(walkY+turnY)/2,
    .8,(landing-walkStart)/2,.28,gradient(0,walkSlope*sign)));
  world.earthworks.push(lotPad(id+"-door-landing",(entryU+walkU)/2,v(landing-.25),turnY,
    Math.abs(walkU-entryU)/2+.2,1.12,1));
  world.earthworks.push(lotPad(id+"-door-sill",entryU,v((entry+landing)/2),turnY,.9,(landing-entry)/2+.08,1));
  region.walks.push([
    capeCorePoint(entryU,v(entry),threshold),capeCorePoint(entryU,v(landing),threshold),
    capeCorePoint(walkU,v(landing),threshold),capeCorePoint(walkU,v(walkStart),walkY),
  ]);

  const poolAt=houseAt+model.depth/2+7.5,poolU=centerU+sign*1.8;
  const poolY=height(poolU,v(poolAt)),halfLength=Math.min(5.3,(east-west)/2-4.1),halfWater=2.04;
  const deck=halfLength+1.55,deckNear=poolAt-3.55,deckFar=poolAt+4.75;
  const pool=rectangle(poolU-halfLength,poolAt-halfWater,poolU+halfLength,poolAt+halfWater);
  gardens.pools.push(pool);
  world.earthworks.push(lotPad(id+"-pool-deck",poolU,v((deckNear+deckFar)/2),poolY,deck,(deckFar-deckNear)/2,2.4));
  gardens.paving.push(
    rectangle(poolU-deck,deckNear,poolU+deck,poolAt-halfWater),
    rectangle(poolU-deck,poolAt+halfWater,poolU+deck,deckFar),
    rectangle(poolU-deck,poolAt-halfWater,poolU-halfLength,poolAt+halfWater),
    rectangle(poolU+halfLength,poolAt-halfWater,poolU+deck,poolAt+halfWater),
    rectangle(entryU-.92,landing,entryU+.92,deckNear+.18),
    rectangle(entryU-sign*.7,deckNear-.72,poolU,deckNear+.78));
  const part=(name:string,kind:BuildingPart["kind"],u:number,s:number,y:number,w:number,h:number,d:number,tint:string)=>{
    region.furniture.push({id:id+"-"+name,kind,variant:0,center:capeCorePoint(u,v(s),y),size:[w,h,d],yaw:capeCoreYaw,tint});
  };
  part("pool-water","floor",poolU,poolAt,poolY-.19,halfLength*2,.035,halfWater*2,"#279ca9");
  for(const dir of [-1,1]){
    part("pool-long-"+dir,"foundation",poolU,poolAt+dir*(halfWater+.03),poolY-.51,halfLength*2+.24,1.14,.24,"#d4d5c9");
    part("pool-short-"+dir,"foundation",poolU+dir*(halfLength+.03),poolAt,poolY-.51,.24,1.14,halfWater*2-.16,"#d4d5c9");
    part("lounger-base-"+dir,"frame",poolU+dir*1.05,poolAt+3.68,poolY+.16,.75,.25,1.86,"#53615e");
    part("lounger-"+dir,"paving",poolU+dir*1.05,poolAt+3.68,poolY+.32,.77,.13,1.87,"#ede2cb");
  }
  part("pool-floor","foundation",poolU,poolAt,poolY-1.1,halfLength*2,.14,halfWater*2,"#609b9b");
  region.sites.push(site);
  const roof=rectangle(centerU-model.width/2-.76,houseAt-model.depth/2-.72,
    centerU+model.width/2+.76,houseAt+model.depth/2+.72);
  return {...lot,id,driveU,driveGap:driveWidth/2+.38,walkU,front,hardscape:[roof,pool,...gardens.paving.slice(firstPaving)]};
}

export function applyCapeWaterfrontHomes(world:World){
  const region=world.region;
  if(!region?.capeWaterfront||region.sites.some(capeWaterfrontHome))return;
  const coast=region.roads.find(capeWaterfrontAvenue),park=region.roads.find(capeWaterfrontParkRoad);
  if(!coast||!park)return;
  const coastMeeting=meeting(coast),parkMeeting=meeting(park);
  if(!coastMeeting||!parkMeeting)return;
  const numbered=[0,1,2,3,"crown-axis",4,5,6,7];
  const incoming=numbered.map(i=>region.roads.find(r=>r.id===cityStreet+(i==="crown-axis"?i:"cross-"+i)));
  if(incoming.some(r=>!r))return;
  const sides=incoming as Road[],levels=[coastMeeting.point[1],22.5,23.2,22.4,24.7,27.9,25,22.3,parkMeeting.point[1]];
  const inner=sides.map(r=>r.points.at(-1)!);
  const outer=inner.map((p,i)=>capeCorePoint(local(p)[0],outerV,levels[i]));
  outer[0]=coastMeeting.point;outer[outer.length-1]=parkMeeting.point;
  const node=(i:number)=>prefix+"junction-"+i;
  region.roads.splice(region.roads.indexOf(coast),1,...divide(coast,coastMeeting,node(0),"cape-waterfront-avenue-1"));
  const parkIndex=region.roads.indexOf(park);
  const [courtParkRoad,parkLink]=divide(park,parkMeeting,node(outer.length-1),park.id+"-homes");
  courtParkRoad.courtSidewalk=-1;
  region.roads.splice(parkIndex,1,courtParkRoad,parkLink);
  const cityRoads=sides.slice(0,-1).map((side,i)=>region.roads.find(r=>r.from===side.to&&r.to===sides[i+1].to)!);
  // The former city boundary now runs through the public frontage and across new streets.
  const benchIds=cityRoads.map(r=>r.id+"-bench-");
  const formerBench=(id:string)=>benchIds.some(prefix=>id.startsWith(prefix));
  region.furniture=region.furniture.filter(part=>!formerBench(part.id));
  world.earthworks=world.earthworks.filter(edit=>!formerBench(edit.id));
  const rims=cityRoads.map(road=>{
    const [a,v]=local(road.points[0]),[b]=local(road.points[1]);
    return {lo:Math.min(a,b),hi:Math.max(a,b),v:v-road.width/2-cityWalkWidth(road)};
  });
  region.capeCoreAprons=region.capeCoreAprons?.filter(outline=>!rims.some(({lo,hi,v})=>
    outline.every(p=>{const [u,z]=local(p);return u>lo&&u<hi&&z<v+.01&&z>v-.69;})&&
    outline.some(p=>Math.abs(local(p)[1]-v+.68)<.01)));
  const outsideCrossing=(p:V3)=>run(p,coastMeeting.point)>6.5;
  region.capeWaterfront.palms=region.capeWaterfront.palms.filter(outsideCrossing);
  region.capeWaterfront.medianLights=region.capeWaterfront.medianLights.filter(({point})=>outsideCrossing(point));

  function street(id:string,from:string,to:string,a:V3,b:V3,width=7.2,median?:number){
    const r:Road={id:prefix+id,from,to,points:[a,b],width,maxGrade:grade(a,b),
      sidewalkWidth:3.6,markCentreLine:true,boulevard:median?{medianWidth:median}:undefined};
    const half=width/2;
    world.earthworks.push({id:r.id,kind:"road",points:r.points,halfWidth:half+3.75,
      pavementPriority:half+1,pavementHalfWidth:half+1,surfaceStep:1,blend:7,operation:"cut-fill"});
    region!.roads.push(r);
    return r;
  }
  for(let i=1;i<sides.length-1;i++){
    const prior=sides[i];
    street("cross-"+i,prior.to,node(i),inner[i],outer[i],prior.width,prior.boulevard?.medianWidth).courtSidewalk=0;
  }
  const gardens:CapeVillaGardens={paving:[],pools:[],shrubs:[]};
  const lots:VillaLot[]=[],bounds:XZ[][]=[];
  const sourceGround=new Terrain(world.settings,[...world.earthworks]).enableCache();
  const keepClear=region.roads.filter(r=>r.motorway||r.motorwayRamp||capeWaterfrontAvenue(r)).flatMap(road=>{
    const clearance=road.width/2+(capeWaterfrontAvenue(road)?waterfrontLandWalk+5:18);
    return road.points.slice(1).map((b,j)=>({a:road.points[j],b,clearance}));
  });
  const safeDepth=(west:number,east:number)=>{
    const width=east-west,samples=Math.ceil(width/3);
    for(let depth=54;depth>=37;depth--){
      const corners=Array.from({length:samples+1},(_,i)=>mix(west,east,i/samples)).flatMap(u=>
        [outerV-8,outerV-depth/2,outerV-depth].map(v=>capeCorePoint(u,v,0)));
      if(corners.every(([x,,z])=>sourceGround.surface(x,z)>sourceGround.waterLevel(x,z)+1.2&&
        keepClear.every(({a,b,clearance})=>segment(x,z,a,b).distance>=clearance)))return depth;
    }
    return 0;
  };
  const modelOffset=region.models.length;
  region.models.push(...capeWaterfrontHomeModels());
  const courtModels=capeCourtBuildingModels(region.models,seedOf(world.settings.seed,"city")>>>0);
  const courtGarage=region.models.length;
  region.models.push(...courtModels);
  const courtResidences=courtModels.slice(1).map((_,i)=>courtGarage+i+1);
  for(let i=0;i<inner.length-1;i++){
    const a=outer[i],b=outer[i+1],c=inner[i+1],d=inner[i];
    const collector=street("local-"+i,node(i),node(i+1),a,b);
    const city=cityRoads[i];
    const [nearU,innerV]=local(d),[farU]=local(c),[leftU]=local(a),[rightU]=local(b);
    const west=Math.max(nearU,leftU)+(i===0?coast.width/2+waterfrontLandWalk:sides[i].width/2+3.6)+1.75;
    const east=Math.min(farU,rightU)-(i===inner.length-2?park.width/2+1.7:sides[i+1].width/2+3.6)-1.75;
    const front=outerV+collector.width/2+cityWalkWidth(collector)+1.1,back=innerV-city.width/2-cityWalkWidth(city)-1.1;
    const height=(u:number,v:number)=>{
      const along=(v-outerV)/(innerV-outerV);
      const road=mix(a[1],b[1],(u-leftU)/(rightU-leftU)),town=mix(d[1],c[1],(u-nearU)/(farU-nearU));
      return mix(road,town,along);
    };
    const accessWest=i%2===1,accessId=prefix+"cross-"+(accessWest?i:i+1);
    const access=region.roads.find(r=>r.id===accessId)!;
    collector.courtSidewalk=1;
    city.courtSidewalk=-1;
    const other=region.roads.find(r=>r.id===prefix+"cross-"+(accessWest?i+1:i));
    addCapeGardenCourt(world,i,courtGarage,west,east,collector,city,access,accessWest,height,other,courtResidences,
      i===inner.length-2?courtParkRoad:undefined);
    bounds.push(box(west,front,east,back));
    // The villas now face Garden Drive from the coastal side. Each parcel stops
    // short of the curved promenade, motorway approaches and the shoreline.
    const count=villaCounts[i],start=leftU+(i===0?37:3.3),end=rightU-(i===inner.length-2?10:3.3);
    const fractions=i===0?[0,.40,.70,1]:Array.from({length:count+1},(_,slot)=>slot/count);
    for(let slot=0;slot<count;slot++){
      const west=mix(start,end,fractions[slot])+.38,east=mix(start,end,fractions[slot+1])-.38;
      const depth=safeDepth(west,east);
      if(!depth)throw Error("No land between Garden Drive and the coastal corridor for villa "+i+"/"+slot);
      const u=(west+east)/2,v=outerV-(depth+8)/2;
      const street=(u:number)=>mix(a[1],b[1],(u-leftU)/(rightU-leftU));
      const [x,,z]=capeCorePoint(u,outerV-depth,0),rear=sourceGround.surface(x,z);
      const fall=clamp((rear-street(u))/depth,-.115,.08);
      const land=(u:number,v:number)=>street(u)+(outerV-v)*fall;
      world.earthworks.push(lotPad(prefix+"yard-"+i+"-"+slot,u,v,land(u,v),(east-west)/2,(depth-8)/2,2.1,
        gradient((b[1]-a[1])/(rightU-leftU),-fall)));
      bounds.push(box(west,outerV-depth,east,outerV-8));
      lots.push(villaLot(world,gardens,{west,east,streetV:outerV,sign:-1,back:depth},collector,land,i,slot,modelOffset));
    }
  }
  gardens.trees=lots.flatMap(gardenTrees);
  region.capeVillaGardens=gardens;
  region.trees=region.trees.filter(p=>!bounds.some(outline=>inside(p,outline)));
  region.rocks=region.rocks.filter(r=>!bounds.some(outline=>inside(xz(r.origin),outline)));
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  for(const {west,east,streetV,sign,back,front,driveU,driveGap,walkU,id} of lots){
    const v=(s:number)=>streetV+sign*s;
    let segment=0;
    const wall=(u:number,s:number,U:number,S:number)=>{
      const a=capeCorePoint(u,v(s),0),b=capeCorePoint(U,v(S),0),length=run(a,b);
      if(length<.2)return;
      const count=Math.ceil(length/5.8);
      const yaw=Math.atan2(b[2]-a[2],b[0]-a[0]);
      for(let j=0;j<count;j++){
        const p=xz(capeCorePoint(mix(u,U,j/count),v(mix(s,S,j/count)),0));
        const q=xz(capeCorePoint(mix(u,U,(j+1)/count),v(mix(s,S,(j+1)/count)),0));
        const h=ground.surface(...p),g=ground.surface(...q);
        region.furniture.push({id:id+"-wall-"+segment++,kind:"wall",variant:0,
          center:[(p[0]+q[0])/2,(h+g)/2+.32,(p[1]+q[1])/2],size:[length/count,.82,.24],
          yaw,shearYx:(g-h)/(length/count),tint:"#c1b9a8"});
      }
    };
    const gates:[[number,number],[number,number]]=[[driveU,driveGap],[walkU,1.05]];
    gates.sort((a,b)=>a[0]-b[0]);
    wall(west,front,gates[0][0]-gates[0][1],front);
    wall(gates[0][0]+gates[0][1],front,gates[1][0]-gates[1][1],front);
    wall(gates[1][0]+gates[1][1],front,east,front);
    wall(west,back,east,back);wall(west,front,west,back);wall(east,front,east,back);
    for(const [gate,half] of gates)for(const side of [-1,1]){
      const p=xz(capeCorePoint(gate+side*(half+.18),v(front),0));
      region.furniture.push({id:id+"-pier-"+gate+"-"+side,kind:"wall",variant:0,
        center:[p[0],ground.surface(...p)+.54,p[1]],size:[.39,1.21,.39],yaw:capeCoreYaw,tint:"#d7cbb5"});
    }
    for(let s=front+4.2;s<back-1.2;s+=2.1){
      gardens.shrubs.push(xz(capeCorePoint(west+1.1,v(s),0)),xz(capeCorePoint(east-1.1,v(s),0)));
    }
    for(let u=west+2;u<east-1.4;u+=2.1)gardens.shrubs.push(xz(capeCorePoint(u,v(back-1.1),0)));
  }
}
