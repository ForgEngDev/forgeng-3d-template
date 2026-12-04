import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {capeCoreLocal,capeCorePoint,capeCoreStreets,capeCoreYaw} from "./capeCoreStreets.ts";
import {terraceGrade} from "./capeCoreTerraces.ts";
import {capeParking} from "./capeStationParking.ts";
import {CAPE_WALK_LIFT,subtract} from "./cityPavement.ts";
import {inside} from "./math.ts";
import type {SignPanel} from "./motorwaySign.ts";
import {Terrain} from "./terrain.ts";
import {compileTownModel,type TownModel} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

const institutions=[
  {id:"cape-theatre",label:"Cape Theatre",detail:"Performing arts",family:"theater",floors:2,
    style:"expressive",facade:"vjqifhu",seed:527,u:315,v:-57,level:25.45,yaw:-Math.PI/2},
  {id:"cape-assembly",label:"Cape Assembly",detail:"City chambers · Public gallery",family:"assembly",floors:3,
    style:"classical",facade:"sexkaitb",seed:603,u:315,v:57,level:25.65,yaw:-Math.PI/2},
  {id:"cape-post-office",label:"Cape Post Office",detail:"Postal services",family:"office",floors:2,
    style:"auto",facade:"uehgfgag",seed:544,u:367,v:-38,level:18.92,yaw:-Math.PI/2},
  {id:"cape-police",label:"Cape Police Station",detail:"Public reception",family:"office",floors:3,
    style:"auto",facade:"vhjldck",seed:713,u:367,v:38,level:18.92,yaw:Math.PI/2},
] as const;
export const capeStationDistrictIds=new Set<string>(institutions.map(({id})=>id));
const xz=([x,,z]:V3):XZ=>[x,z];
const point=(u:number,v:number,h:number)=>capeCorePoint(u,v,h);
export const capeStationDistrictOverview=point(361,0,26);
export const capeStationDistrictOutline=([ [306,-88],[415,-88],[415,88],[306,88] ] as XZ[])
  .map(([u,v])=>xz(point(u,v,0)));
const surveyedApproach=capeCoreStreets.filter(road=>road.id.startsWith("cape-core-station-avenue-")).map(road=>{
  const [a,b]=road.points;
  return {road,a,b,from:capeCoreLocal(xz(a))[0],to:capeCoreLocal(xz(b))[0]};
});
const roadside=(u:number)=>{
  const {road,a,b,from,to}=surveyedApproach.find(section=>u<=section.to)??surveyedApproach.at(-1)!;
  const t=road.boulevard?.taper;
  const widen=t?Math.max(0,Math.min(1,(u-from-t.start)/(t.end-t.start))):0;
  const edge=road.width/2+(t?(t.endWidth-road.width)*widen/2:0)+road.sidewalkWidth!;
  return {edge,h:a[1]+(b[1]-a[1])*(u-from)/(to-from)+CAPE_WALK_LIFT};
};

let models:TownModel[]|undefined;
export function capeStationDistrictModels(){
  return models??=institutions.map(({family,floors,style,facade,seed})=>compileTownModel(
    getBuildingsApi().generateCatalog("compact",seed,{family,floors,form:"rectangle",institutionStyle:style,
      basement:false,slope:0,clearance:350,attic:false,yard:false}),facade,{includeFoundation:true}));
}

export function applyCapeStationDistrict(world:World):V3[][]{
  const region=world.region!;
  if(!region.models.some(model=>model.family==="supertall"))return [];
  const models=capeStationDistrictModels(),first=region.models.length,paving=region.capeCoreAprons!;
  region.models.push(...models);
  const placements=institutions.map(({id,label,detail,u,v,level,yaw},i)=>{
    const model=models[i],angle=capeCoreYaw+yaw,site:TownSite={origin:point(u,v,0),yaw:angle,model:first+i,civicParcel:id};
    const entry=sitePoint(site,...model.entry);
    site.origin[0]+=site.origin[0]-entry[0];
    site.origin[2]+=site.origin[2]-entry[1];
    site.origin[1]=level-model.entryHeight;
    const outline=model.envelope!.plates.map(plate=>plate.map(p=>sitePoint(site,...p)));
    const door=point(u,v,level);
    const [ex,ez]=model.entry;
    const towardU=Math.cos(yaw)*ex-Math.sin(yaw)*ez,towardV=Math.sin(yaw)*ex+Math.cos(yaw)*ez;
    const run=Math.hypot(towardU,towardV);
    const [sx,,sz]=point(u+towardU/run*.32,v+towardV/run*.32,level);
    const sign:SignPanel={id:id+"-name",kind:"frame",variant:0,center:[sx,level+3.05,sz],
      size:[Math.min(8.2,label.length*.41+.8),1.08,.10],yaw:angle+(Math.abs(ex)>Math.abs(ez)?Math.PI/2:Math.PI),
      tint:"#e0dacd",signFace:{kind:"station",label,detail}};
    region.furniture.push(sign);
    return {site,door,outline};
  });
  const ground=(id:string,vertices:V3[],holes:XZ[][]=[],blend=3)=>{
    for(const [i,[a,b,c]] of [[vertices[0],vertices[1],vertices[2]],[vertices[0],vertices[2],vertices[3]]].entries()){
      const edit=terraceGrade("cape-station-district-"+id+"-"+i,a,b,c,blend);
      world.earthworks.push(edit);
      const [x,y,z]=edit.points[0],[gx,gz]=edit.gradient!;
      let visible=[edit.footprint!];
      for(const hole of holes)visible=visible.flatMap(p=>subtract(p,hole));
      paving.push(...visible.map(p=>p.map(([u,v]):V3=>[u,y+.11+gx*(u-x)+gz*(v-z),v])));
    }
  };
  const box=(u0:number,u1:number,v0:number,v1:number,h:number)=>
    [point(u0,v0,h),point(u1,v0,h),point(u1,v1,h),point(u0,v1,h)];
  const connector=(id:string,u0:number,u1:number,side:number,end:number,h:number)=>{
    const a=roadside(u0),b=roadside(u1);
    ground(id,[point(u0,side*(a.edge-.13),a.h-.012),point(u1,side*(b.edge-.13),b.h-.012),
      point(u1,side*(end+.10),h),point(u0,side*(end+.10),h)]);
  };
  const walks:V3[][]=[];
  const natural=new Terrain(world.settings,[]).enableCache();
  region.trees=region.trees.filter(p=>{
    if(!inside(p,capeStationDistrictOutline))return true;
    const [,v]=capeCoreLocal(p);
    return Math.abs(v)<14;
  });
  for(const [index,{site,door,outline}] of placements.entries()){
    const {id,u,v,level}=institutions[index],side=Math.sign(v),upper=index<2;
    const u0=upper?309.2:351.8,u1=upper?348.7:383.5;
    const inner=upper?26:24,outer=upper?86:72;
    const v0=side<0?-outer:inner,v1=side<0?-inner:outer;
    const landing=upper?box(u-.7,u+.06,v-1.45,v+1.45,level):
      box(u-1.45,u+1.45,Math.min(v-side*.7,v+side*.06),Math.max(v-side*.7,v+side*.06),level);
    ground(id,box(u0,u1,v0,v1,level),[...outline,landing.map(xz)],3.7);
    paving.push(landing);
    for(const edge of [u0,u1]){
      const segments=Math.ceil((v1-v0)/7);
      for(let s=0;s<segments;s++){
        const a=v0+(v1-v0)*s/segments,b=v0+(v1-v0)*(s+1)/segments;
        const [x,,z]=point(edge+(edge===u0?-.18:.18),(a+b)/2,0);
        const naturalHeight=natural.surface(x,z),rise=naturalHeight-level;
        if(Math.abs(rise)<.70)continue;
        const top=rise>0?naturalHeight+.18:level+.55;
        const base=Math.min(naturalHeight,level)-.45;
        region.furniture.push({id:`${id}-retaining-${edge===u0?"city":"station"}-${s}`,kind:"foundation",variant:0,
          center:[x,(top+base)/2,z],size:[b-a+.01,top-base,.33],yaw:capeCoreYaw+Math.PI/2,tint:"#aa9e8b"});
      }
    }
    connector(id+"-avenue",upper?314.8:361.9,upper?320.4:368.1,side,inner,level);
    if(!upper){
      // Define the second pedestrian approach from the civic court to the station sidewalk.
      const a=point(371.8,side*(inner+.14),level),b=capeParking.point(10.4,side*10.54);
      const [x,y,z]=b,du=x-a[0],dv=z-a[2],run=Math.hypot(du,dv);
      const dx=-dv/run*1.08,dz=du/run*1.08;
      ground(id+"-station-walk",[[a[0]+dx,a[1],a[2]+dz],[a[0]-dx,a[1],a[2]-dz],
        [x-dx,y-.009,z-dz],[x+dx,y-.009,z+dz]]);
    }
    const forecourtPoint=upper?point(312.1,v,level):point(u,side*30,level);
    region.sites.push(site);
    walks.push([door,forecourtPoint]);
    const bedU=upper?313:377,bedV=side*(upper?83:68);
    const bed=box(bedU-1.4,bedU+1.4,bedV-1.4,bedV+1.4,level).map(xz);
    region.capeCoreBeds!.push(bed);
    const tree=xz(point(bedU,bedV,level));
    region.trees.push(tree);
    if(upper){
      const [x,,z]=point(bedU,bedV-side*2.4,level);
      region.furniture.push({id:id+"-bench",kind:"paving",variant:0,center:[x,level+.23,z],
        size:[2.35,.45,.55],yaw:capeCoreYaw+Math.PI/2,tint:"#917963"});
    }
  }
  return walks;
}
