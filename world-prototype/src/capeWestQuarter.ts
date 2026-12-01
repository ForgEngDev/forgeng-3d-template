import type {V3,World} from "./contracts.ts";
import {capeSideDistricts,capeSideBuildingPlots,capeWestBlocks,capeWestBuildingPlots,capeWestHeight} from "./capeCoreStreets.ts";
import {capeCoreCatalogModel,placeCapeStreetBuilding} from "./capeCoreBuildings.ts";
import {applyCapeStreetBlock} from "./capeCoreTerraces.ts";

const designs=[
  [6,"rectangle","#ddd4bf"],
  [8,"l","#bd907a"],
  [10,"u","#a7b6a1"],
  [12,"rectangle","#a5b6c0"],
  [14,"stepped","#c9957e"],
  [16,"u","#d9c1a1"],
] as const;

const blocks=[
  [0,2,1,0],
  [1,3,2,5],
  [2,5,1,4],
  [1,4,3,5],
  [0,5,2,3],
  [1,3,0,2],
  [2,0,0,1],
  [1,3,2,0],
  [0,2,1,3],
  [3,1,2,0],
  [2,3,0,1],
  [0,2,1,0],
];
const sideLayouts=[
  [1,3,0,2],
  [0,2,1,3],
  [2,0,3,1],
  [3,1,2,0],
];

export function capeWestModels(){
  return designs.map(([floors,form,tint])=>capeCoreCatalogModel(floors,form,tint));
}

export function applyCapeWestQuarter(world:World):V3[][]{
  const region=world.region!;
  if(!region.models.some(model=>model.family==="supertall"))return [];
  const models=capeWestModels(),first=region.models.length;
  region.models.push(...models);
  const walks:V3[][]=[];
  const districts=[
    {blocks:capeWestBlocks,plots:capeWestBuildingPlots,heightAt:capeWestHeight,layouts:blocks},
    ...capeSideDistricts.map(({blocks,heightAt},side)=>({
      blocks,plots:capeSideBuildingPlots,heightAt,layouts:blocks.map((_,i)=>sideLayouts[(i+side*2)%sideLayouts.length]),
    })),
  ];
  for(const {blocks,plots,heightAt,layouts} of districts){
    for(const [i,block] of blocks.entries()){
      const sites=layouts[i].map((index,lot)=>{
        const id=block.id+(lot+1);
        const plot=plots.get(id)!;
        const placement=placeCapeStreetBuilding(id,models[index],plot,heightAt);
        region.sites.push({...placement.site,model:first+index});
        walks.push([placement.door,placement.sidewalk]);
        return placement;
      });
      applyCapeStreetBlock(world,block,sites,heightAt);
    }
  }
  return walks;
}
