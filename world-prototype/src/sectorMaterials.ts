import type {InstancedMesh,Scene} from "forgeng";
import {rgb,applySurface} from "../../src/scene/materials.ts";
import {setInstance} from "../../src/scene/instances.ts";
import {neighborhoodMaterials} from "./neighborhoodMaterials.ts";
import {readIslandSoil} from "./islandSoil.ts";
import {acquireFacadeMaterial,cityCurbColor,sidewalkConcreteColor} from "./proceduralFacade.ts";
import {sidewalkGuardColor} from "./sidewalkGuards.ts";
import {motorwayFenceMaterial} from "./motorwayFenceMaterial.ts";
import {regionalTrackbedMaterial} from "./regionalTrackbedMaterial.ts";
import {tunnelMaterials} from "./tunnelLighting.ts";
import {civicPavers} from "./exteriorMaterials.ts";
import {GroundDetail} from "./groundDetail.ts";
import type {OpeningHeightfield} from "./sectorBackdrop.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import {setRoadPaintDepth} from "./roadPaintDepth.ts";

export type SectorLayer="terrain"|keyof PackedSurfaces;
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);

const colors:Partial<Record<SectorLayer,string>>={
  shoulders:"#b6a995",sidewalks:sidewalkConcreteColor,waterfrontWalk:"#ddd3c2",sidewalkJoints:"#67727a",curbs:cityCurbColor,sidewalkGuards:sidewalkGuardColor,
  access:"#c6bda7",marks:"#e9d9a0",cityCrossings:"#e5e4db",waterfrontConcrete:"#b7b3a6",structures:"#b6b4aa",
  tunnelExterior:"#a9a79c",roadDividers:"#b6b4aa",tunnelDividers:"#bab3a1",safetyRail:"#9ca5aa",railBallast:"#807c70",
  railOverhead:"#626c6d",railSteel:"#777e80",railConcrete:"#c1b9aa",railCanopies:"#719791",tunnelLights:"#fff0c6",
  gardens:"#bdc39c",plazas:"#eee7d9",park:"#e4d7bb",sportsTrack:"#ad6351",sportsCourts:"#61888d",sportsField:"#cfdfab",
  sportsPaint:"#fff5de",sportsStone:"#a7aaa4",villaPaving:"#bcb8ab",
};
export const openingShadows=new Set<SectorLayer>(["structures","roadDividers","tunnelLining","tunnelDividers","safetyRail","sidewalkGuards","railConcrete","railCanopies"]);
export const openingHidden=new Set<SectorLayer>(["parcels","zones","rejected","streetBed"]);

export async function sectorMaterials(scene:Scene,url:URL,signal:AbortSignal,field:OpeningHeightfield,changed:()=>void){
  const [materials,{cover,geology}]=await Promise.all([neighborhoodMaterials(scene),readIslandSoil(url,signal)]);
  signal.throwIfAborted();
  const trails=field.trails??[];
  const landscape=materials.bakeLandscape(cover,geology,trails,undefined,undefined,undefined,field.groundBlocks);
  const groundDetail=new GroundDetail(materials,cover,geology,trails,landscape,scene.getEngine().getDevice(),changed);
  const device=scene.getEngine().getDevice();
  const waterfront=new URLSearchParams(location.search).get("finish")!=="original";
  let mineral:ReturnType<typeof acquireFacadeMaterial>|undefined;
  let sidewalk:ReturnType<typeof acquireFacadeMaterial>|undefined;
  let road:ReturnType<typeof materials.makeMotorwayAsphalt>|undefined;
  let track:ReturnType<typeof regionalTrackbedMaterial>|undefined;
  let fence:ReturnType<typeof motorwayFenceMaterial>|undefined;
  let bore:ReturnType<typeof tunnelMaterials>|undefined;

  async function apply(mesh:InstancedMesh,layer:SectorLayer){
    const color=!waterfront&&layer==="waterfrontWalk"?"#d8d5cd":!waterfront&&layer==="waterfrontConcrete"?"#b4b2a9":colors[layer]??"#ffffff";
    const tint=rgb(color);
    mesh.setColor(1,1,1,1);
    setInstance(mesh,0,identity,[tint[0],tint[1],tint[2],1]);
    applySurface(mesh,{color,roughness:.82,metallic:0});
    setRoadPaintDepth(mesh,layer);
    switch(layer){
      case "terrain":case "railEarth":materials.applyLandscape(mesh,landscape);break;
      case "roads":materials.applyGround(mesh,"asphalt",1/2.1);break;
      case "shoulders":case "park":materials.applyGround(mesh,"sand",layer==="park"?.65:.75);break;
      case "railBallast":materials.applyGround(mesh,"sand",3);break;
      case "gardens":materials.applyGround(mesh,"grass",.4);break;
      case "motorwayAsphalt":case "waterfrontAsphalt":case "tunnelAsphalt":
        (road??=materials.makeMotorwayAsphalt()).apply(mesh,layer==="tunnelAsphalt",layer==="waterfrontAsphalt"&&waterfront);
        if(layer==="tunnelAsphalt")(bore??=tunnelMaterials(device)).apply(mesh,false);
        break;
      case "sidewalks":(sidewalk??=acquireFacadeMaterial(device,"sidewalk")).apply(mesh);break;
      case "waterfrontWalk":case "railConcrete":{
        materials.finishes.apply(mesh,"utilityFloor");
        const mat=mesh.getMaterial() as {setParallaxSettings(v:number,a:number,b:number,c:number):void;setNormalStrength(v:number):void;setRoughness(v:number):void};
        mat.setParallaxSettings(0,12,40,4);
        if(waterfront&&layer==="waterfrontWalk"){mat.setNormalStrength(.68);mat.setRoughness(.89);}
        break;
      }
      case "plazas":{
        const finish=await materials.forExterior("floor",civicPavers);
        signal.throwIfAborted();
        finish.apply(mesh,"floor");
        break;
      }
      case "tunnelLining":(bore??=tunnelMaterials(device)).apply(mesh,true);break;
      case "waterfrontConcrete":if(!waterfront)break;
      case "structures":case "tunnelExterior":case "roadDividers":case "tunnelDividers":
        (mineral??=acquireFacadeMaterial(device)).apply(mesh,true);
        if(layer==="tunnelDividers")(bore??=tunnelMaterials(device)).apply(mesh,false);
        break;
      case "boundaryFence":(fence??=motorwayFenceMaterial(device)).apply(mesh);break;
      case "railTrackbed":(track??=regionalTrackbedMaterial(device)).apply(mesh);break;
      case "safetyRail":case "railOverhead":case "railSteel":
        applySurface(mesh,{color,metallic:layer==="safetyRail"?.58:.48,roughness:layer==="safetyRail"?.38:.47});break;
      case "sidewalkGuards":applySurface(mesh,{color,metallic:.38,roughness:.55});break;
      case "tunnelLights":(mesh.getMaterial() as {setEmissive(v:number):void}).setEmissive(2.1);break;
    }
  }
  return {apply,groundDetail,dispose(){groundDetail.destroy();landscape.destroy();mineral?.release();sidewalk?.release();road?.destroy();track?.destroy();fence?.destroy();bore?.destroy();}};
}
