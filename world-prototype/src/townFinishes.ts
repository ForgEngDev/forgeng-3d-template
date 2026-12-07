import {rgb} from "../../src/scene/materials.ts";
import {seedOf} from "./math.ts";
import {quayFinish} from "./quayDistrict.ts";
import {facadeColor,facades} from "./exteriorMaterials.ts";
import type {TownModel} from "./townArchitecture.ts";
import type {TownSite} from "./townPlan.ts";

const [brick,darkBrick,stone,concrete]=facades;
export const wallMaterials:readonly string[]=facades;
const roofTiles=["uekndggo","tk4gcgldy","uekoaezo","tlolfgwfw"];
const mineralTones=["#ffefe1","#f0d3ae","#f6bfa8","#d8ddd1","#e3d5c2","#f9ebd8"].map(rgb);
const masonryTones=["#fffaf1","#e6d7c9","#edc6a6","#d9d7d0"].map(rgb);
const flatRoofs=["#595d5a","#777b73","#777068","#887d70","#586467"].map(rgb);

/** Neighbours on a street share a supply of local stone, brick and roofing.
 * Individual rebuilds break up a row without changing its whole palette. */
export function townFinish(model:TownModel,site:TownSite){
  const [x,,z]=site.origin,parcel=seedOf(Math.round(x*4),String(Math.round(z*4)));
  const street=seedOf(site.frontStreet??"", "construction");
  const collection=parcel%5===0?parcel:street;
  if(site.civicParcel){
    const waterfront=quayFinish(site.civicParcel);
    return {wall:model.facade,tile:undefined,wash:waterfront?.wash??[1,1,1],roof:waterfront?.roof??flatRoofs[0]};
  }
  const terraces=site.frontStreet?.startsWith("terraces");
  let wall=model.facade;
  if(site.frontStreet && model.facade && model.family!=="tower" && model.family!=="supertall"){
    const local=model.family==="industrial"?[brick,brick,concrete,darkBrick]:model.family==="university"?[stone,brick]:
      terraces?[stone,brick,stone,concrete,stone]:[brick,stone,concrete,brick,darkBrick];
    wall=local[collection%local.length];
  }
  const tones=wall===stone?mineralTones:masonryTones;
  const tile=site.frontStreet&&model.family==="house"?roofTiles[((collection>>>8)+(terraces?0:1))%roofTiles.length]:undefined;
  return {wall,tile,wash:tones[(parcel>>>9)%tones.length],roof:flatRoofs[(parcel>>>17)%flatRoofs.length]};
}

export function townFacadeTint(finish:ReturnType<typeof townFinish>){
  const base=rgb(facadeColor(finish.wall));
  return base.map((value,i)=>value*(.3+.7*finish.wash[i]));
}
