import {isTree} from "../src/planting.ts";

export function openingTreeGroups(plants){
  const trees=new Map();
  for(const plant of plants){
    if(!isTree(plant.kind))continue;
    let group=trees.get(plant.kind);
    if(!group){group=[];trees.set(plant.kind,group);}
    const dry=plant.dryness??0;
    group.push(...plant.origin,-plant.yaw,plant.scale,.88+.30*dry,.90-.10*dry,.85-.12*dry);
  }
  return Array.from(trees,([tree,sites])=>({tree,sites:Float32Array.from(sites)}));
}
