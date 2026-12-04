import type {V3,World,XZ} from "./contracts.ts";
import {capeCoreLocal,capeCorePoint,capeCoreYaw,capeCrownBlocks,capeCrownBuildingPlots,capeCrownHeight,capeCrownSquare} from "./capeCoreStreets.ts";
import {applyCapeStreetBlock,terraceGrade} from "./capeCoreTerraces.ts";
import {CAPE_WALK_LIFT,subtract} from "./cityPavement.ts";
import {clamp} from "./math.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import {compileTownModel,type TownModel} from "./townArchitecture.ts";
import {capeCoreCatalogModel,placeCapeStreetBuilding} from "./capeCoreBuildings.ts";
import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import {SKYLINE_PRESETS} from "../../src/scene/families.ts";

const landmarkId="Crown Landmark";
export const capeCrownIds=new Set([landmarkId,...capeCrownBuildingPlots.keys()]);
export const isCapeCrownParcel=(id:string)=>capeCrownIds.has(id);

const crownPlots=[...capeCrownBuildingPlots.values()];
const radiusU=Math.max(...crownPlots.map(plot=>Math.abs(plot.zoningU-capeCrownSquare.u)));
const radiusV=Math.max(...crownPlots.map(plot=>Math.abs(plot.zoningV-capeCrownSquare.v)));
const heightBands=[
  {limit:.65,floors:35,form:"stepped"},
  {limit:.79,floors:29,form:"u"},
  {limit:.90,floors:24,form:"rectangle"},
  {limit:1.04,floors:19,form:"u"},
  {limit:Infinity,floors:14,form:"rectangle"},
] as const;

function buildingModelIndex(u:number,v:number){
  // Normalize the two axes so the long side of the district also tapers to its edge.
  const distance=Math.hypot((u-capeCrownSquare.u)/radiusU,(v-capeCrownSquare.v)/radiusV);
  return 1+heightBands.findIndex(band=>distance<band.limit);
}

export function capeCrownModels(){
  const {preset,seed,family,form,floors}=SKYLINE_PRESETS[0];
  return [
    compileTownModel(getBuildingsApi().generateCatalog(preset,seed,{family,form,floors,basement:false,slope:0,clearance:350,
      attic:false,yard:false}),"vhjldck"),
    ...heightBands.map(({floors,form})=>capeCoreCatalogModel(floors,form)),
  ];
}

const xz=([x,,z]:V3):XZ=>[x,z];
function courtStations(min:number,max:number,values:number[]){
  return [min-.14,...values.filter(value=>value>min+.015&&value<max-.015).sort((a,b)=>a-b)
    .filter((value,i,all)=>!i||value-all[i-1]>.015),max+.14];
}

function applyCrownSquare(world:World,model:TownModel,index:number):V3[]{
  const region=world.region!,{u,v,west,east,north,south,front}=capeCrownSquare;
  const plates=model.envelope!.plates;
  const xs=plates.flat().map(([x])=>x),zs=plates.flat().map(([,z])=>z);
  const minX=Math.min(...xs),maxX=Math.max(...xs),orbitU=u+4-(minX+maxX)/2;
  const site:TownSite={origin:capeCorePoint(orbitU,v,0),model:index,yaw:capeCoreYaw,civicParcel:landmarkId};
  const entry=sitePoint(site,...model.entry),[du,dv]=capeCoreLocal(entry);
  const roadAxis=capeCoreLocal(xz(front[0].points[0]))[0];
  const y=capeCrownHeight(roadAxis,dv)+CAPE_WALK_LIFT;
  site.frontStreet=front[dv<0?0:1].id;
  site.origin[1]=y-model.entryHeight;
  region.sites.push(site);
  const footprints=plates.map(plate=>plate.map(p=>sitePoint(site,...p)));
  const landing=([[du-.07,dv-1.55],[du+.82,dv-1.55],[du+.82,dv+1.55],[du-.07,dv+1.55]] as XZ[])
    .map(([x,z])=>xz(capeCorePoint(x,z,0)));
  const padWest=orbitU+minX-1.2,padEast=orbitU+maxX+1.2;
  const padNorth=v+Math.min(...zs)-1.2,padSouth=v+Math.max(...zs)+1.2;
  const inset=roadAxis-east;
  const blend=(at:number,lo:number,hi:number)=>at-inset*clamp(1-(at-lo)/6,0,1)+inset*clamp(1-(hi-at)/6,0,1);
  const pad=(at:number,min:number,max:number,padMin:number,padMax:number)=>
    clamp(Math.min((at-min)/(padMin-min),(max-at)/(max-padMax)),0,1);
  const grade=(x:number,z:number)=>{
    const terrainU=blend(clamp(x,west,east),west,east),terrainV=blend(clamp(z,north,south),north,south);
    const base=capeCrownHeight(terrainU,terrainV)+CAPE_WALK_LIFT;
    const weight=pad(x,west,east,padWest,padEast)*pad(z,north,south,padNorth,padSouth);
    const path=x>=du?clamp(3.4-Math.abs(z-dv),0,1)*clamp((east-x)/.7,0,1):0;
    return base+(y-base)*Math.max(weight,path);
  };
  const us=courtStations(west,east,[west+6,padWest,du,padEast,east-.7,east-6]);
  const vs=courtStations(north,south,[north+6,padNorth,padSouth,south-6,dv-3.4,dv-2.4,0,dv,dv+2.4,dv+3.4]);
  const points=vs.map(z=>us.map(x=>capeCorePoint(x,z,grade(x,z))));
  for(let row=1;row<vs.length;row++)for(let col=1;col<us.length;col++){
    const a=points[row-1][col-1],b=points[row-1][col],c=points[row][col],d=points[row][col-1];
    for(const [triangle,[p,q,r]] of [[a,b,c],[a,c,d]].entries()){
      const work=terraceGrade(`cape-core-crown-square-${row}-${col}-${triangle}`,p,q,r,.36);
      world.earthworks.push(work);
      let free=[work.footprint!];
      for(const cut of [...footprints,landing])free=free.flatMap(poly=>subtract(poly,cut));
      const [x0,y0,z0]=work.points[0],[gx,gz]=work.gradient!;
      for(const poly of free)
        region.capeCoreAprons!.push(poly.map(([x,z])=>[x,y0+.11+(x-x0)*gx+(z-z0)*gz,z]));
    }
  }
  region.capeCoreAprons!.push(landing.map(([x,z])=>[x,y,z]));
  for(const [p,plate] of footprints.entries())for(const [k,[x,z]] of plate.entries()){
    const [a,b]=plate[(k+1)%plate.length],dx=a-x,dz=b-z;
    region.furniture.push({id:`cape-core-crown-foundation-${p}-${k}`,kind:"foundation",variant:0,
      center:[(x+a)/2,y-1.35,(z+b)/2],size:[Math.hypot(dx,dz),2.7,.24],
      yaw:Math.atan2(dz,dx),tint:"#969b96"});
  }
  return [[entry[0],y,entry[1]],capeCorePoint(east+1.1,dv,y)];
}

export function applyCapeCrown(world:World):V3[][]{
  const region=world.region!;
  if(!region.models.some(model=>model.family==="supertall"))return [];
  const models=capeCrownModels(),first=region.models.length;
  region.models.push(...models);
  const walks=[applyCrownSquare(world,models[0],first)];
  for(const block of capeCrownBlocks){
    const sites=Array.from({length:4},(_,lot)=>{
      const id=block.id+(lot+1);
      const plot=capeCrownBuildingPlots.get(id)!;
      const modelIndex=buildingModelIndex(plot.zoningU,plot.zoningV);
      const placement=placeCapeStreetBuilding(id,models[modelIndex],plot,capeCrownHeight);
      region.sites.push({...placement.site,model:first+modelIndex});
      walks.push([placement.door,placement.sidewalk]);
      return placement;
    });
    const westInset=block.westAvenue?block.westAvenue.width/2+block.westAvenue.sidewalkWidth!:block.westInset;
    applyCapeStreetBlock(world,{...block,west:block.west+westInset-block.westInset,westInset},sites,capeCrownHeight);
  }
  return walks;
}
