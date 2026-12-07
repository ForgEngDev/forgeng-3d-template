import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import {insideCapeCore,capeCoreLocal,capeCorePoint} from "./capeCoreStreets.ts";
import {terraceGrade} from "./capeCoreTerraces.ts";
import {CAPE_WALK_LIFT,cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {Road,V3,World,XZ} from "./contracts.ts";
import {clamp,grade,inside,mix,polygonsOverlap,random,seedOf,segment} from "./math.ts";
import type {PeninsulaBlock} from "./peninsulaPlan.ts";
import {Terrain} from "./terrain.ts";
import {compileTownModel,type TownModel} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

export const gardenHeightsId="cape-garden-heights";
const prefix=gardenHeightsId+"-";
export const gardenHeightsStreets={
  orchard:"Orchard Crescent",linden:"Linden Lane",rise:"Garden Rise",corner:"Juniper Close",grove:"Grove Lane",
  alder:"Alder Lane",pear:"Pear Tree Lane",meadow:"Meadow Lane",
} as const;
export const gardenHeightsSite=(site:TownSite)=>site.civicParcel?.startsWith(prefix)??false;
type Tree={point:XZ;kind:"hornbeam"|"alderB"|"poplar";size:number};
export interface CapeGardenHeights {
  blocks:PeninsulaBlock[];
  trees:Tree[];
  focus:V3;
  publicRealm?:import("./capeGardenPublicRealm.ts").GardenPublicRealm;
}

const apartments=[
  [3,"family","l","#d9c8a9"],[4,"compact","rectangle","#a7b7ad"],
  [5,"family","l","#cfac98"],[6,"compact","rectangle","#bcc4cb"],
] as const;
export function gardenHeightsModels(){
  return apartments.map(([floors,preset,form,tint],index)=>compileTownModel(
    getBuildingsApi().generateCatalog(preset,6800+index,{family:"residential",floors,form,clearance:350,slope:0,basement:false,attic:false,yard:false}),
    "plain",{includeFoundation:true,catalogFacade:true,facadeTint:tint}));
}

type Knot=[u:number,v:number,height?:number]|string;
type Street=keyof typeof gardenHeightsStreets;
const routes:{name:Street;width:number;knots:Knot[]}[]=[
  {name:"orchard",width:8.8,knots:["cape-south-avenue-extension-0",[-709,495],[-685,522],[-653,534],[-615,530],
    "cape-3-17~1",[-530,544],[-469,577],[-393,620],[-314,638],[-232,641],[-155,620],[-86,602],[-5,604],
    [64,587],[117,551],[155,502],[179,461],[194,411],[196,359,44.2],[181,312,47],[152,281,50.6],"cape-core-grid-2-4"]},
  {name:"linden",width:7.2,knots:["cape-south-avenue-extension-3",[-371,511],[-376,563],[-393,620]]},
  {name:"rise",width:7.2,knots:["cape-south-avenue-extension-5",[-118,515],[-137,565],[-155,620]]},
  {name:"corner",width:7.2,knots:["cape-south-avenue-extension-7",[126,486],[155,502]]},
  {name:"grove",width:7.2,knots:[[-155,620],[-150,651],[-136,677],"cape-7-19"]},
  {name:"alder",width:6.8,knots:["cape-south-avenue-extension-2",[-501,503],[-488,543],[-469,577]]},
  {name:"pear",width:6.8,knots:["cape-south-avenue-extension-4",[-249,518],[-258,568],[-248,608],[-232,641]]},
  {name:"meadow",width:6.8,knots:["cape-south-avenue-extension-6",[-12,508],[-22,549],[-5,604]]},
];

const xz=([x,,z]:V3):XZ=>[x,z];
const distance=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const point=(a:V3,b:V3,t:number):V3=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
const limits=([u,v]:XZ)=>u>=-768&&u<=249&&v>=177&&v<=760&&(v>470||u>114);
const horizontal=(x:number,z:number):V3=>[x,0,z];

function bounds(p:XZ[]){
  const xs=p.map(([x])=>x),zs=p.map(([,z])=>z);
  return {w:Math.min(...xs),e:Math.max(...xs),n:Math.min(...zs),s:Math.max(...zs)};
}
function obstacle(polygon:XZ[]){return {polygon,...bounds(polygon)};}
type Obstacle=ReturnType<typeof obstacle>;
function nearby(a:Obstacle,b:Obstacle,gap:number){
  return a.w<b.e+gap&&a.e>b.w-gap&&a.n<b.s+gap&&a.s>b.n-gap;
}
function occupied(poly:XZ[],obstacles:Obstacle[],gap:number){
  const shape=obstacle(poly);
  return obstacles.some(o=>nearby(shape,o,gap)&&polygonsOverlap(poly,o.polygon,gap));
}
function box(site:TownSite,halfWidth:number,halfDepth:number):XZ[]{
  return ([[-halfWidth,-halfDepth],[halfWidth,-halfDepth],[halfWidth,halfDepth],[-halfWidth,halfDepth]] as XZ[])
    .map(([x,z])=>sitePoint(site,x,z));
}
function roadArea(a:V3,b:V3,r:number,end=.5):XZ[]{
  const length=distance(a,b),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
  return ([[-end,-r],[length+end,-r],[length+end,r],[-end,r]] as XZ[])
    .map(([u,v])=>[a[0]+dx*u-dz*v,a[2]+dz*u+dx*v]);
}

const frontageRoad=(road:Road)=>road.id.startsWith(prefix)||
  road.id.startsWith("cape-core-south-avenue-extension-outer-")||
  ["cape-core-2-3_2-4","cape-core-south-avenue-cross-7","cape-core-south-avenue-extension-cross-7"].includes(road.id);

export function applyCapeGardenHeights(world:World){
  if(!world.region?.capeCorePreview||world.region.capeGardenHeights)return;
  const r=world.region;
  const anchorPoints=new Map<string,V3>();
  for(const road of r.roads)if(road.points.length>1){
    anchorPoints.set(road.from,road.points[0]);anchorPoints.set(road.to,road.points.at(-1)!);
  }
  if(routes.some(route=>route.knots.some(knot=>typeof knot==="string"&&!anchorPoints.has(knot))))return;

  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const points=new Map<string,V3>(anchorPoints);
  const knots=(knot:Knot)=>{
    if(typeof knot==="string")return knot;
    const [u,v,height]=knot,node=prefix+u+"_"+v;
    if(!points.has(node)){
      const [x,,z]=capeCorePoint(u,v,0);
      points.set(node,[x,height??terrain.surface(x,z),z]);
    }
    return node;
  };
  const streets=routes.flatMap(({name,width,knots:control})=>{
    const nodes=control.map(knots);
    return nodes.slice(1).map((to,index):Road=>{
      const from=nodes[index],a=points.get(from)!,b=points.get(to)!;
      return {id:prefix+name+"-"+index,from,to,points:[a,b],width,sidewalkWidth:3.1,
        maxGrade:grade(a,b),markCentreLine:name==="orchard"};
    });
  });
  const siteObstacles=r.sites.flatMap(site=>{
    const model=r.models[site.model], [u,v]=capeCoreLocal(xz(site.origin));
    if(!model||u< -860||u>330||v<100||v>845)return [];
    return [obstacle(box(site,model.width/2+1.1,model.depth/2+1.1))];
  });
  const corridors:Obstacle[]=[];
  for(const road of [...world.roads,...r.roads,...streets]){
    const radius=road.width/2+(road.motorway?19:isCityStreet(road.id)?cityWalkWidth(road):3.2);
    for(const [i,b] of road.points.slice(1).entries()){
      const a=road.points[i];
      if(distance(a,b)<.01)continue;
      const [u,v]=capeCoreLocal(xz(point(a,b,.5)));
      if(u< -920||u>370||v<65||v>910)continue;
      corridors.push(obstacle(roadArea(a,b,radius)));
    }
  }
  for(const line of r.islandRail?.lines??[])for(const [i,b] of line.points.slice(1).entries()){
    const a=line.points[i],[u,v]=capeCoreLocal(xz(point(a,b,.5)));
    if(u< -920||u>370||v<65||v>910||distance(a,b)<.01)continue;
    corridors.push(obstacle(roadArea(a,b,12)));
  }

  const catalogBase=r.models.length,models=gardenHeightsModels();
  const houses=[...new Set(r.sites.filter(site=>site.civicParcel?.startsWith("cape-waterfront-homes-")).map(site=>site.model))].sort((a,b)=>a-b);
  const houseModels=houses.length?houses:r.models.flatMap((model,i)=>model.family==="house"&&model.width<22?[i]:[]);
  if(!houseModels.length)return;
  r.models.push(...models);
  r.roads.push(...streets);
  for(const road of streets)world.earthworks.push({id:road.id,kind:"road",points:road.points,
    halfWidth:road.width/2+cityWalkWidth(road)+.55,pavementPriority:road.width/2+.8,
    pavementHalfWidth:road.width/2+.8,surfaceStep:1,blend:5.5,operation:"cut-fill"});
  const frontage=r.roads.filter(frontageRoad);
  const junctions=new Map<string,number>();
  for(const {from,to} of r.roads)for(const node of [from,to])junctions.set(node,(junctions.get(node)??0)+1);
  const blocks:PeninsulaBlock[]=[],trees:Tree[]=[],treeSpots:XZ[]=[];
  const rng=random(seedOf(world.settings.seed,gardenHeightsId));
  function tree(p:XZ,size:number){
    const [x,z]=p;
    if(!limits(capeCoreLocal(p))||insideCapeCore(p)||
      occupied([[x-1,z-1],[x+1,z-1],[x+1,z+1],[x-1,z+1]],corridors,.55)||
      occupied([[x-2,z-2],[x+2,z-2],[x+2,z+2],[x-2,z+2]],siteObstacles,1.4)||
      treeSpots.some(([X,Z])=>Math.hypot(X-x,Z-z)<6))return;
    treeSpots.push(p);
    const roll=rng();
    trees.push({point:p,size,kind:roll<.48?"hornbeam":roll<.86?"alderB":"poplar"});
  }
  const gardens:XZ[]=[],newPads:Obstacle[]=[];
  function addSite(road:Road,station:number,side:number,slot:number,house:boolean){
    const [a,b]=road.points,length=distance(a,b),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
    const nx=-dz*side,nz=dx*side,p=point(a,b,station/length);
    const index=house?houseModels[slot%houseModels.length]:catalogBase+slot%models.length,m=r.models[index];
    const yaw=Math.atan2(-nz,-nx)-Math.atan2(m.exit[1],m.exit[0]);
    const streetDepth=Math.abs(m.exit[0])*m.width+Math.abs(m.exit[1])*m.depth;
    const streetWidth=Math.abs(m.exit[1])*m.width+Math.abs(m.exit[0])*m.depth;
    const walkEdge=road.width/2+cityWalkWidth(road);
    const setback=house?6+(slot%3)*1.25:4+(slot%3)*.9;
    const offset=walkEdge+setback+streetDepth/2;
    const centre:XZ=[p[0]+nx*offset,p[2]+nz*offset];
    const id=prefix+road.id.replace(/^cape-(?:garden-heights-|core-)/,"")+"-"+(side<0?"a":"b")+"-"+slot;
    const site:TownSite={origin:[centre[0],0,centre[1]],yaw,model:index,civicParcel:id,frontStreet:road.id,suburban:house};
    const pad=box(site,m.width/2+1.15,m.depth/2+1.15);
    const clearance=box(site,m.width/2+1.6,m.depth/2+1.6);
    if(clearance.some(c=>!limits(capeCoreLocal(c))||insideCapeCore(c))||
      occupied(clearance,corridors,1.6)||occupied(clearance,siteObstacles,2.6))return;
    const gradeSamples=[...pad,centre].map(([x,z])=>terrain.surface(x,z));
    const floor=clamp(gradeSamples.at(-1)!,p[1]-.25,p[1]+1.12);
    if(gradeSamples.some(h=>Math.abs(floor-h)>5.6||h<world.settings.water+1.5))return;
    site.origin[1]=floor-m.entryHeight;
    const entry=sitePoint(site,...m.entry),projection=segment(entry[0],entry[1],a,b),along=point(a,b,projection.t);
    const curb:XZ=[along[0]+nx*walkEdge,along[2]+nz*walkEdge];
    const curbY=along[1]+CAPE_WALK_LIFT;
    const landingRun=Math.min(.85,Math.hypot(curb[0]-entry[0],curb[1]-entry[1])*.35);
    const dirX=(curb[0]-entry[0])/(Math.hypot(curb[0]-entry[0],curb[1]-entry[1])||1);
    const dirZ=(curb[1]-entry[1])/(Math.hypot(curb[0]-entry[0],curb[1]-entry[1])||1);
    const landingPt:V3=[entry[0]+dirX*landingRun,floor,entry[1]+dirZ*landingRun];
    const walk:V3[]=landingRun>.25?[[entry[0],floor,entry[1]],landingPt,[curb[0],curbY,curb[1]]]:[[entry[0],floor,entry[1]],[curb[0],curbY,curb[1]]];
    const walkWidth=house?1.75:2.05;
    if(!road.surveyedSidewalk)site.frontage={points:walk,width:walkWidth};
    r.sites.push(site);r.walks.push(walk);
    const reserved=obstacle(clearance);
    siteObstacles.push(reserved);newPads.push(reserved);
    const {w,e,n,s}=bounds(pad);
    world.earthworks.push({id,kind:"pad",points:[[centre[0],floor-.075,centre[1]]],footprint:pad,
      halfWidth:Math.max(centre[0]-w,e-centre[0]),halfDepth:Math.max(centre[1]-n,s-centre[1]),
      blend:3.7,surfaceStep:1,operation:"cut-fill"});
    if(road.surveyedSidewalk){
      const sideOf=([x,y,z]:V3,k:number):V3=>[x+dx*k,y,z+dz*k];
      const doorEnd=walk[0],landEnd=walk.length===3?walk[1]:walk[0],curbEnd=walk.at(-1)!;
      if(walk.length===3){
        const flat=[sideOf(doorEnd,-.92),sideOf(doorEnd,.92),sideOf(landEnd,.92),sideOf(landEnd,-.92)];
        const ramp=[sideOf(curbEnd,-.92),sideOf(curbEnd,.92),sideOf(landEnd,.92),sideOf(landEnd,-.92)];
        (r.capeCoreAprons??=[]).push(flat,ramp);
        world.earthworks.push(terraceGrade(id+"-walk-f0",flat[0],flat[1],flat[2],.7),
          terraceGrade(id+"-walk-f1",flat[0],flat[2],flat[3],.7),
          terraceGrade(id+"-walk-0",ramp[0],ramp[1],ramp[2],.7),
          terraceGrade(id+"-walk-1",ramp[0],ramp[2],ramp[3],.7));
      }else{
        const apron=[sideOf(curbEnd,-.92),sideOf(curbEnd,.92),sideOf(doorEnd,.92),sideOf(doorEnd,-.92)];
        (r.capeCoreAprons??=[]).push(apron);
        world.earthworks.push(terraceGrade(id+"-walk-0",apron[0],apron[1],apron[2],.7),
          terraceGrade(id+"-walk-1",apron[0],apron[2],apron[3],.7));
      }
    }else{
      world.earthworks.push({id:id+"-walk",kind:"access",
        points:walk.map(([x,y,z],idx):V3=>[x,idx===walk.length-1?along[1]:y-.075,z]),
        halfWidth:walkWidth/2+.60,blend:1.9,operation:"cut-fill"});
    }
    const yard=box(site,m.width/2+(house?4.3:3.2),m.depth/2+(house?5.8:3.6));
    blocks.push({district:gardenHeightsId,use:house?"garden":"residential",polygon:yard});
    for(const shift of [-1,1]){
      const alongYard=shift*(streetWidth/2+2.9),behind=streetDepth/2+4.6+(slot%2)*1.5;
      gardens.push([centre[0]+dx*alongYard+nx*behind,centre[1]+dz*alongYard+nz*behind]);
    }
  }
  for(const road of frontage){
    const [a,b]=road.points;
    if(!a||!b||road.points.length!==2)continue;
    const length=distance(a,b),[u,v]=capeCoreLocal(xz(point(a,b,.5)));
    const old=!road.id.startsWith(prefix);
    const min=(junctions.get(road.from)??0)>2?14:9,max=length-((junctions.get(road.to)??0)>2?14:9);
    if(max<min)continue;
    const count=Math.max(1,Math.floor((max-min)/26)+1);
    for(const side of [-1,1])for(let i=0;i<count;i++){
      const slot=(i+Math.abs(Math.round(u*3+v)))%29;
      const house=!old&&(road.id.startsWith(prefix+"grove")||v>590&&side===1||
        u< -610||slot%4<(road.id.startsWith(prefix+"orchard")?2:1));
      addSite(road,count===1?(min+max)/2:mix(min,max,i/(count-1)),side,slot,house);
    }
  }
  for(const p of gardens)tree(p,5.9+rng()*2.5);
  const copses: [u:number,v:number,east:number,south:number][]=[
    [-715,575,66,80],[-636,623,45,88],[-489,663,64,60],[-317,708,108,47],
    [-142,691,84,63],[-9,670,108,69],[112,628,72,68],[211,534,39,108],
    [225,381,20,108],[238,250,24,60],[-258,529,69,39],[-447,518,38,47],[34,529,66,34],
  ];
  for(const [u,v,east,south] of copses)
    for(let j=-south;j<=south;j+=9)for(let i=-east;i<=east;i+=9){
      if((i/east)**2+(j/south)**2>1||rng()<.20)continue;
      tree(xz(capeCorePoint(u+i+(rng()-.5)*5,v+j+(rng()-.5)*5,0)),5.3+rng()*4.3);
    }
  r.trees=r.trees.filter(p=>!limits(capeCoreLocal(p))||!newPads.some(o=>
    p[0]>=o.w&&p[0]<=o.e&&p[1]>=o.n&&p[1]<=o.s&&inside(p,o.polygon)));
  r.capeGardenHeights={blocks,trees,focus:capeCorePoint(-167,488,113)};
}
