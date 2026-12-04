import {coastalVilla} from "../../src/scene/coastalVillaData.ts";
import type {TownModel} from "./townArchitecture.ts";

export function coastalVillas():TownModel[]{
  return [0,1,2].map(variant=>{
    const {width,depth,shell,detail,entry}=coastalVilla(variant);
    return {family:"coastalVilla",facade:"",floors:2,width,depth,entry,entryHeight:0,exit:[0,-1],
      near:[...shell,...detail],far:[...shell,...detail.filter(p=>!p.id.includes("mullion")&&!p.id.includes("garage-slat"))],
      skyline:shell,skins:[]};
  });
}
