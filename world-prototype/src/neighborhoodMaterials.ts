import type {V3} from "./contracts.ts";
import { bakeGround, type GroundFields } from "./groundBake.ts";
import type {BlockGround} from "./blockGround.ts";
import {motorwayAsphalt} from "./motorwayAsphalt.ts";
import type { PlantSurface } from "./plantModels.ts";
import { applyTreeFinish } from "./treeMaterials.ts";
import { installObalaKtx2Support } from "./ktx2Support.ts";
import { isTreesTextureRole, treesMaterialRole, type BotanicalMaterialController, type ObalaTreeFinish } from "./treesAdapter.ts";
import type { Scene, StandardMesh } from "forgeng";
import {isAssetNetworkError,retryAsset} from "./assetRetry.ts";
import {
  BuildingTextures,
  DEFAULT_TEXTURES,
} from "../../src/scene/textures.ts";
import colorUrl from "./assets/asphalt/color.webp?url";
import normalUrl from "./assets/asphalt/normal.webp?url";
import ormUrl from "./assets/asphalt/orm.webp?url";

interface MapView {
  texture: GPUTexture;
  view: GPUTextureView;
  sampler: GPUSampler;
}
interface RoadMaterial {
  setAlbedoTexture(view: GPUTextureView): void;
  setNormalTexture(view: GPUTextureView): void;
  setAOTexture(view: GPUTextureView): void;
  setMetallicRoughnessTexture(view: GPUTextureView): void;
  setTextureSampler(sampler: GPUSampler): void;
  setUvTransform(scale: number[]): void;
  setNormalStrength(value: number): void;
  setAOIntensity(value: number): void;
  setMetallic(value: number): void;
  setRoughness(value: number): void;
}

async function load(scene: Scene) {
  const ktx2Ready = installObalaKtx2Support(scene).some((t) => t !== "rgba8");
  const finishes = new BuildingTextures();
  finishes.initialize(scene);
  const manager = (
    scene.getEngine() as unknown as {
      textureManager: {
        load(
          url: string,
          options: { srgb: boolean; generateMipmaps: boolean },
        ): Promise<MapView>;
      };
    }
  ).textureManager;
  const urls = import.meta.glob<string>("./assets/landscape/*.webp", {
    eager: true,
    query: "?url",
    import: "default",
  });
  const ktx2Urls = import.meta.glob<string>("./assets/landscape/*.ktx2", {
    eager: true,
    query: "?url",
    import: "default",
  });
  const asphaltKtx2 = import.meta.glob<string>("./assets/asphalt/*.ktx2", {
    eager: true,
    query: "?url",
    import: "default",
  });
  const loadMap=(url:string,srgb:boolean)=>retryAsset(()=>manager.load(
    new URL(url,location.href).href,{srgb,generateMipmaps:true},
  ));
  const landscapeMap=(name:string,srgb:boolean)=>loadMap(
    (ktx2Ready && ktx2Urls["./assets/landscape/"+name+".ktx2"]) || urls["./assets/landscape/"+name+".webp"],
    srgb,
  );
  async function maskedAtlas(name:string,tiles:number) {
    const suffix="./assets/landscape/"+name+"-mips.webp";
    const [map,blob]=await Promise.all([loadMap(urls["./assets/landscape/"+name+".webp"],true),retryAsset(async()=>{
      const response=await fetch(urls[suffix]);
      if(!response.ok)throw Error("Mip nivoi vegetacije: HTTP "+response.status);
      return response.blob();
    })]);
    const sheet=await createImageBitmap(blob,{premultiplyAlpha:"none",colorSpaceConversion:"none"});
    try {
      const queue=scene.getEngine().getDevice().queue;
      let y=0;
      for(let size=sheet.width,level=1;size>=tiles*2;size=Math.floor(size/2),level++){
        queue.copyExternalImageToTexture({source:sheet,origin:[0,y]}, {texture:map.texture,mipLevel:level},[size,size]);
        y+=size;
      }
    } finally {sheet.close();}
    return map;
  }
  const groundMaps = (kind: string) =>
    Promise.all(
      ["color", "normal", "orm"].map((map, i) =>
        landscapeMap(kind + "-" + map, i === 0),
      ),
    );
  const forestMaps = (suffix:string) => Promise.all([
    landscapeMap("forest-color" + suffix, true), landscapeMap("forest-normal" + suffix, false),
  ]);
  const [asphalt, grass, sand, flower, outcrop, forestOverview, meadowCover] = await Promise.all([
    Promise.all(
      [
        (ktx2Ready && asphaltKtx2["./assets/asphalt/color.ktx2"]) || colorUrl,
        (ktx2Ready && asphaltKtx2["./assets/asphalt/normal.ktx2"]) || normalUrl,
        (ktx2Ready && asphaltKtx2["./assets/asphalt/orm.ktx2"]) || ormUrl,
      ].map((url,i)=>loadMap(url,i===0)),
    ),
    groundMaps("grass"),
    groundMaps("sand"),
    landscapeMap("flower",true),
    Promise.all([landscapeMap("face-color",true),landscapeMap("face-normal",false)]),
    forestMaps("-overview"),
    landscapeMap("meadow-cover",false),
    retryAsset(()=>finishes.prepare({ floor: DEFAULT_TEXTURES.floor, facade: "", roof: "" })),
    retryAsset(()=>finishes.prepareTimber()),
    retryAsset(()=>finishes.prepareTerrace()),
  ]);
  type FallbackPlantMaps = {
    bark: Awaited<ReturnType<typeof landscapeMap>>;
    boxwood: Awaited<ReturnType<typeof landscapeMap>>;
    hornbeamBark: [Awaited<ReturnType<typeof landscapeMap>>, Awaited<ReturnType<typeof landscapeMap>>];
    canopy: [Awaited<ReturnType<typeof maskedAtlas>>, Awaited<ReturnType<typeof landscapeMap>>];
    crowns: Awaited<ReturnType<typeof maskedAtlas>>;
    botanical: Awaited<ReturnType<typeof maskedAtlas>>;
  };
  let fallbackPlants: FallbackPlantMaps | undefined;
  let fallbackPlantsLoading: Promise<FallbackPlantMaps> | undefined;
  const ensureFallbackPlants = () => {
    if (!fallbackPlantsLoading) {
      fallbackPlantsLoading = Promise.all([
        landscapeMap("bark", true),
        landscapeMap("boxwood", true),
        Promise.all([landscapeMap("hornbeam-bark-color",true),landscapeMap("hornbeam-bark-normal",false)]),
        Promise.all([maskedAtlas("hornbeam-canopy-color",2),landscapeMap("hornbeam-canopy-normal",false)]),
        maskedAtlas("woodland-crowns",3),
        maskedAtlas("botanical",8),
      ]).then(([bark, boxwood, hornbeamBark, canopy, crowns, botanical]) => {
        fallbackPlants = { bark, boxwood, hornbeamBark, canopy, crowns, botanical };
        return fallbackPlants;
      });
    }
    return fallbackPlantsLoading;
  };
  let interiorReady: Promise<void> | undefined;
  const ensureInterior = () => {
    if (!interiorReady) {
      interiorReady = retryAsset(() => finishes.prepareInterior()).catch((error) => {
        interiorReady = undefined;
        throw error;
      });
    }
    return interiorReady;
  };
  const exterior = new Map<string, Promise<BuildingTextures>>();
  return {
    finishes,
    ensureInterior,
    makeMotorwayAsphalt:()=>motorwayAsphalt(scene.getEngine().getDevice(),asphalt.map(map=>map.view)),
    forExterior(role: "roof" | "floor", id: string) {
      const key = role + "/" + id;
      let entry = exterior.get(key);
      if (!entry) {
        const textures = new BuildingTextures("continuous");
        textures.initialize(scene);
        entry = retryAsset(()=>textures.prepare({ facade: "", floor: "", roof: "", [role]: id }))
          .then(() => textures)
          .catch((error) => {
            if(isAssetNetworkError(error)){
              console.warn("Spoljna tekstura nije učitana, koristi se osnovni materijal",key,error);
              return textures;
            }
            exterior.delete(key);
            throw error;
          });
        exterior.set(key, entry);
      }
      return entry;
    },
    loadForestDetail: () => forestMaps(""),
    bakeLandscape(mask: Uint8Array<ArrayBuffer>, geology:Uint8Array<ArrayBuffer>, paths:V3[][], forest = forestOverview, origin?: readonly [number,number,number?], fields?:GroundFields,blocks?:BlockGround,orbit=false) {
      return bakeGround(scene.getEngine().getDevice(),mask,geology,paths,[grass[0].view,sand[0].view,outcrop[0].view,forest[0].view],
        [grass[1].view,sand[1].view,outcrop[1].view,forest[1].view],origin,fields,blocks,orbit);
    },
    applyRock(mesh:StandardMesh) {
      const mat=mesh.getMaterial() as RoadMaterial;
      mat.setAlbedoTexture(outcrop[0].view);
      mat.setNormalTexture(outcrop[1].view);
      mat.setTextureSampler(outcrop[0].sampler);
      mat.setNormalStrength(.58);
      mat.setRoughness(.93);
      (mesh as StandardMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
    },
    applyLandscape(mesh:StandardMesh,ground:ReturnType<typeof bakeGround>) {
      const material=mesh.getMaterial() as RoadMaterial;
      material.setAlbedoTexture(ground.color);
      material.setNormalTexture(ground.normal);
      material.setNormalStrength(0.56);
      // Opt into the masked detail sample in ground-detail-shader.ts.
      material.setRoughness(.92361);
      const terrainMaterial=material as RoadMaterial & {setEmissiveTexture(view:GPUTextureView):void;setEmissive(intensity:number):void};
      terrainMaterial.setEmissiveTexture(meadowCover.view);
      terrainMaterial.setEmissive(0);
      material.setTextureSampler(ground.sampler);
      (material as RoadMaterial & {setUvTransform(scale:number[],offset:number[]):void}).setUvTransform([ground.scale,ground.scale],ground.offset);
      (mesh as StandardMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
    },
    applyPlant(mesh: StandardMesh, role: NonNullable<PlantSurface["texture"]>, treesMaterials?: BotanicalMaterialController, treesFinish?: ObalaTreeFinish) {
      if (isTreesTextureRole(role) || (role !== "flower" && treesMaterials)) {
        if (!treesMaterials) throw Error("Trees API material controller unavailable");
        const finish: ObalaTreeFinish | undefined = isTreesTextureRole(role) ? treesFinish : role;
        const matRole = isTreesTextureRole(role)
          ? treesMaterialRole(role)
          : (role === "bark" || role === "hornbeam-bark") ? "bark" : "foliage";
        treesMaterials.apply(mesh, matRole, finish);
        return;
      }
      if (role === "flower") {
        const material = mesh.getMaterial() as RoadMaterial;
        material.setAlbedoTexture(flower.view);
        material.setTextureSampler(flower.sampler);
        applyTreeFinish(mesh, role);
        (mesh as StandardMesh & { refreshMaterialBindings(): void }).refreshMaterialBindings();
        return;
      }
      const applyFallback = (maps: FallbackPlantMaps) => {
        const map = { botanical: maps.botanical, bark: maps.bark, boxwood: maps.boxwood, crown: maps.crowns, "hornbeam-bark": maps.hornbeamBark[0], canopy: maps.canopy[0] }[role];
        const material = mesh.getMaterial() as RoadMaterial;
        material.setAlbedoTexture(map.view);
        material.setTextureSampler(map.sampler);
        applyTreeFinish(mesh, role);
        if (role === "hornbeam-bark" || role === "canopy") {
          material.setNormalTexture((role === "hornbeam-bark" ? maps.hornbeamBark : maps.canopy)[1].view);
          material.setNormalStrength(role === "hornbeam-bark" ? 0.8 : 0.38);
        }
        if (role === "boxwood" || role === "canopy" || role === "crown" || role === "botanical") {
          const cutout = mesh as StandardMesh & {
            setAlphaCutoff(v: number): void;
            setTransparentShadowMode(mode: "alpha-test", cutoff: number): void;
          };
          const cutoff = role === "boxwood" ? 0.38 : 0.16;
          cutout.setAlphaCutoff(cutoff);
          cutout.setTransparentShadowMode("alpha-test", cutoff);
        }
        (mesh as StandardMesh & { refreshMaterialBindings(): void }).refreshMaterialBindings();
      };
      if (fallbackPlants) applyFallback(fallbackPlants);
      else void ensureFallbackPlants().then(applyFallback);
    },
    applyGround(
      mesh: StandardMesh,
      kind: "asphalt" | "grass" | "sand",
      uvScale: number,
    ) {
      const material = mesh.getMaterial() as RoadMaterial;
      const [color, normal, orm] = { asphalt, grass, sand }[kind];
      material.setAlbedoTexture(color.view);
      material.setNormalTexture(normal.view);
      material.setAOTexture(orm.view);
      material.setMetallicRoughnessTexture(orm.view);
      material.setMetallic(0);
      material.setRoughness(1);
      material.setNormalStrength(0.55);
      material.setAOIntensity(0.65);
      material.setTextureSampler(color.sampler);
      material.setUvTransform([uvScale, uvScale]);
      (
        mesh as unknown as { refreshMaterialBindings(): void }
      ).refreshMaterialBindings();
    },
  };
}
const cache = new WeakMap<Scene, ReturnType<typeof load>>();
export function neighborhoodMaterials(scene: Scene) {
  let entry = cache.get(scene);
  if (!entry) {
    entry = load(scene).catch((error) => {
      cache.delete(scene);
      throw error;
    });
    cache.set(scene, entry);
  }
  return entry;
}
