import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import {capeCoreHeight,capeCoreLocal,capeCorePlots,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import type {Road,V3,XZ} from "./contracts.ts";
import {compileTownModel,type TownModel,type TownPart} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";

type Spec=[floors:number,form:"rectangle"|"u"|"l"|"stepped"];
const specs={
  tall:[44,"stepped"],high:[36,"u"],middle:[28,"rectangle"],inner:[22,"stepped"],low:[16,"rectangle"],
  ridge:[12,"l"],north:[10,"u"],neighborhood:[8,"rectangle"],east:[9,"rectangle"],town:[7,"l"],
  court:[5,"u"],coast:[4,"rectangle"],station:[3,"rectangle"],
} satisfies Record<string,Spec>;
type ModelKey=keyof typeof specs;
const designs:Record<string,ModelKey|ModelKey[]>={
  C:["high","middle","tall","middle"],G:["tall","middle","high","middle"],
  D:["inner","low","inner","low"],E:["inner","low","inner","low"],
  H:"north",I:"neighborhood",J:"ridge",K:"north",
  L:["east","town","east","town"],M:["court","station","court","coast"],
  N:["east","town","east","town"],O:["court","coast","court","coast"],
  P:"neighborhood",Q:"town",R:"court",S:"court",
};

export function capeCoreModelKey(id:string){
  if(!capeCorePlots.has(id))return;
  const choice=designs[id[0]];
  return Array.isArray(choice)?choice[Number(id[1])-1]:choice;
}

export function capeCoreModel(id:string){
  const key=capeCoreModelKey(id);
  if(!key)return undefined;
  const [floors,form]=specs[key];
  return capeCoreCatalogModel(floors,form);
}

export function capeCoreCatalogModel(floors:number,form:Spec[1],facadeTint=""){
  const catalog=getBuildingsApi().generateCatalog("large",921,{family:floors>=12?"tower":"office",floors,form,urbanGrid:"6x4",
    slope:0,clearance:350,basement:true,basementFloors:2,attic:false,yard:false});
  const model=compileTownModel(catalog,"plain",{includeFoundation:true,includeBasement:true,catalogFacade:true,facadeTint});
  const halfW=model.width/2,halfD=model.depth/2;
  model.envelope!.plates=[[[-halfW,-halfD],[halfW,-halfD],[halfW,halfD],[-halfW,halfD]]];
  // Keep the visible basement face in every LOD. The cladding wraps the
  // exterior only and leaves the actual basement rooms and stairs open.
  const w=halfW+.34,d=halfD+.34,thickness=.20,depth=8.1,y=model.entryHeight-depth/2;
  const shell:TownPart[]=[];
  for(const side of [-1,1]){
    shell.push({id:`plinth-x-${side}`,kind:"foundation",group:"foundation",variant:0,
      center:[side*(w-thickness/2),y,0],size:[thickness,depth,2*d-2*thickness],tint:"#a2a5a0"});
    shell.push({id:`plinth-z-${side}`,kind:"foundation",group:"foundation",variant:0,
      center:[0,y,side*(d-thickness/2)],size:[2*w,depth,thickness],tint:"#a2a5a0"});
  }
  model.near.push(...shell);
  model.far.push(...shell);
  model.skyline.push(...shell);
  return model;
}

export function capeCoreFootprint(site:TownSite,model:TownModel):XZ[]{
  const w=model.width/2+.34,d=model.depth/2+.34;
  return ([[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]).map(p=>sitePoint(site,...p));
}

export function placeCapeCoreModel(id:string,model:TownModel){
  return placeCapeStreetBuilding(id,model,capeCorePlots.get(id)!);
}

type StreetPlot={
  u:number;v:number;lower:boolean;road:Road;
  block:{north:number;south:number;northInset:number;southInset:number};
};

export function placeCapeStreetBuilding(id:string,model:TownModel,{u,v,block,lower,road}:StreetPlot,heightAt=capeCoreHeight){
  const yaw=capeCoreYaw+(lower?Math.PI:0);
  const site:TownSite={origin:capeCorePoint(u,v,0),yaw,model:0,civicParcel:id,frontStreet:road.id};
  const [x,z]=sitePoint(site,...model.entry),[doorU]=capeCoreLocal([x,z]);
  const edge=lower?block.south:block.north;
  const streetAxis=edge+(lower?block.southInset:-block.northInset);
  const level=heightAt(doorU,streetAxis)+CAPE_WALK_LIFT;
  site.origin[1]=level-model.entryHeight;
  const door:V3=[x,level,z];
  const sidewalk=capeCorePoint(doorU,edge+(lower?1.15:-1.15),level);
  const footprints=[capeCoreFootprint(site,model)];
  return {site,door,sidewalk,footprints};
}
