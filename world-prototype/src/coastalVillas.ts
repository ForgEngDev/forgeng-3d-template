import {coastalVilla} from "../../src/scene/coastalVillaData.ts";
import type {TownModel} from "./townArchitecture.ts";
import {townEntrance} from "./townJoinery.ts";

export function coastalVillas():TownModel[]{
  return [0,1,2].map(variant=>{
    const {width,depth,shell,detail,entry}=coastalVilla(variant);
    const wall=shell.find(part=>part.id==="rear-wall")!,door=shell.find(part=>part.id==="entry-door")!;
    const span=door.size[0],top=wall.center[1]+wall.size[1]/2;
    const sill=door.center[1]-door.size[1]/2,head=door.center[1]+door.size[1]/2;
    const aperture=shell.filter(part=>part!==wall&&part!==door);
    for(const side of [-1,1])aperture.push({...wall,id:wall.id+"/"+side,
      center:[side*(width+span)/4,wall.center[1],wall.center[2]],size:[(width-span)/2,wall.size[1],wall.size[2]]});
    aperture.push({...wall,id:wall.id+"/head",center:[0,(top+head)/2,wall.center[2]],size:[span,top-head,wall.size[2]]});
    const joinery=townEntrance(door.id,[-span/2,sill,door.center[2]],[1,0,0],[0,0,1],span,door.size[1],false);
    return {family:"coastalVilla",facade:"",floors:2,width,depth,entry,entryHeight:0,exit:[0,-1],
      near:[...aperture,...detail,...joinery.colliders],far:[...aperture,...detail.filter(p=>!p.id.includes("mullion")&&!p.id.includes("garage-slat"))],
      skyline:aperture,skins:[],entries:joinery.entries};
  });
}
