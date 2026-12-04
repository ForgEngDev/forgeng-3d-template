import type {Scene,InstancedMesh} from "forgeng";
import {TEXTURE_CATALOG} from "../../src/scene/textureCatalog.ts";
import {applySurface,rgb} from "../../src/scene/materials.ts";
import {facadeColor} from "./exteriorMaterials.ts";
import {acquireFacadeMaterial,isSolidFacade} from "./proceduralFacade.ts";
import {curtainAtlas,curtainFinish,landmarkFinish} from "./curtainAtlas.ts";
import {windowAtlas} from "./windowAtlas.ts";
import {facadeRoughness,uploadCityReflection} from "./cityReflection.ts";
import type {ReflectionPacket} from "./reflectionPacket.ts";
import {applyTreeFinish} from "./treeMaterials.ts";
import botanical from "./assets/landscape/botanical.webp?url";
import woodland from "./assets/landscape/woodland-crowns.webp?url";
import asphalt from "./assets/arrival/asphalt.webp?url";
import paving from "./assets/arrival/paving.webp?url";
const urls:Record<string,string>={asphalt,paving,botanical,crown:woodland};
interface Maps {
  setAlbedoTexture(view:GPUTextureView):void;setEmissiveTexture(view:GPUTextureView):void;
  setTextureSampler(s:GPUSampler):void;setUvTransform(v:number[]):void;
  setAlbedo(r:number,g:number,b:number,a:number):void;
}
export type {ReflectionPacket} from "./reflectionPacket.ts";
export function openingMaterials(scene:Scene,probe:()=>Promise<ReflectionPacket>,signal:AbortSignal){
  const engine=scene.getEngine() as ReturnType<Scene["getEngine"]>&{textureManager:{
    load(url:string,options:{srgb:boolean;generateMipmaps:boolean}):Promise<{view:GPUTextureView;sampler:GPUSampler}>}};
  const atlases=new Map<string,ReturnType<typeof curtainAtlas>>();
  let reflection:Promise<GPUTexture>|undefined;
  let mineral:ReturnType<typeof acquireFacadeMaterial>|undefined;
  async function prepare(mesh:InstancedMesh,finish:string){
    if(finish==="plain")return;
    const material=mesh.getMaterial() as Maps;
    if(isSolidFacade(finish)){
      mineral??=acquireFacadeMaterial(engine.getDevice());
      const [r,g,b]=rgb(facadeColor(finish));
      material.setAlbedo(r,g,b,1);
      mineral.apply(mesh);
      return;
    }
    if(["glass","villa-glazing","street-glazing",curtainFinish,landmarkFinish].includes(finish)){
      reflection??=probe().then(p=>uploadCityReflection(engine.getDevice(),p.field,p.volumes));
      const texture=await reflection;
      signal.throwIfAborted();
      const metallic=finish===landmarkFinish?.127:finish===curtainFinish?.126:finish==="street-glazing"?.122:finish==="villa-glazing"?.124:.12;
      applySurface(mesh,{color:"#ffffff",metallic,roughness:facadeRoughness});
      material.setEmissiveTexture(texture.createView());
      if(finish===curtainFinish||finish===landmarkFinish||finish==="street-glazing"){
        let atlas=atlases.get(finish);
        if(!atlas){
          const device=engine.getDevice();
          atlas=finish==="street-glazing"?windowAtlas(device):curtainAtlas(device,finish===landmarkFinish);
          atlases.set(finish,atlas);
        }
        material.setAlbedoTexture(atlas.view);material.setTextureSampler(atlas.sampler);
      }
    }else{
      const id=finish;
      const leaf=id==="botanical"||id==="crown";
      const file=urls[id];
      if(!file)return;
      const map=await engine.textureManager.load(new URL(file,location.href).href,{srgb:true,generateMipmaps:true});
      signal.throwIfAborted();
      material.setAlbedoTexture(map.view);material.setTextureSampler(map.sampler);
      const pitch=TEXTURE_CATALOG.find(m=>m.id===id)?.metres??[2.1,2.1];
      if(!leaf)material.setUvTransform([1/pitch[0],1/pitch[1]]);
      else {
        applyTreeFinish(mesh,id);
        const cutout=mesh as InstancedMesh & {setAlphaCutoff(v:number):void;setTransparentShadowMode(mode:string,v:number):void};
        cutout.setAlphaCutoff(.16);cutout.setTransparentShadowMode("alpha-test",.16);
      }
    }
    (mesh as InstancedMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
  }
  return {prepare,dispose(){
    mineral?.release();mineral=undefined;
    if(reflection)void reflection.then(t=>t.destroy()).catch(()=>{});
    for(const atlas of atlases.values())atlas.texture.destroy();atlases.clear();
  }};
}
