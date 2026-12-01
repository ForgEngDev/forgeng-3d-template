import type { Scene,DirectionalLight,LightingFacadeSnapshot } from "forgeng";
import type {BuildingPart} from './buildingData.ts';
const suns=new WeakMap<Scene,DirectionalLight>();
const daylight=new WeakMap<Scene,LightingFacadeSnapshot>();
const nightState=new WeakMap<Scene,boolean>();
const towerState=new WeakMap<Scene,boolean>();
/** Public Lighting facade methods in the pinned runtime, missing from its older declarations. */
interface EnvironmentControls {
 setIBLIntensity(v:number):unknown;setSkyboxIntensity(v:number):unknown;
 setSkyboxAutoFallbackWhenNoEnv(v:boolean):unknown;setSkyboxUseFallback(v:boolean):unknown;setSkyboxFallbackColor(r:number,g:number,b:number):unknown;
 configureShadows(v:{quality:number;primaryShadowOnly:boolean;maxShadowLights:number;preferredCasterId:null}):unknown;
}

/**
 * Warm sun with a broad neutral/cool sky fill. Fixed world-space shadow bounds
 * are fitted when the model changes, so orbiting cannot drag a shadow over it.
 */
export function setupLight(scene: Scene): void {
  // Fill belongs to indirect light; shadowed sunlight must not leak through solids.
  scene.getRenderApi().setAmbientLight(0.86, 0.91, 1.0, 0.16);

  const sun=scene.add.directionalLight({
    // Afternoon sun reaches the uncanopied windows; the old steep southern
    // direction put the ground-floor glazing entirely under balcony shadows.
    direction: [-0.55, -0.65, 0.65],
    target: [0, 1.75, 0],
    autoUpdateTarget: false,
    intensity: 2.5,
    color: [1, 0.96, 0.90],
    autoExtent:false,shadowExtent:35,shadowMapSize:4096,shadowNear:.1,shadowFar:250,shadowDistance:100,
  });
  suns.set(scene,sun);
  const shadows=scene.getRenderApi().lightingSettings.shadows;
  shadows.strength=1;shadows.softness=1.5;
  scene.getRenderApi().updateShadowSettings();
  daylight.set(scene,scene.getRenderApi().Lighting.getSnapshot());nightState.set(scene,false);
}
export function setNight(scene:Scene,night:boolean,tower=false):void {
 if(nightState.get(scene)===night&&towerState.get(scene)===tower)return;
 const sun=suns.get(scene),saved=daylight.get(scene);if(!sun||!saved)return;
 const api=scene.getRenderApi(),lighting=api.Lighting as unknown as EnvironmentControls;
 (sun as DirectionalLight&{setEnabled(v:boolean):void}).setEnabled(!night);
 const env=saved.environment;
 api.setAmbientLight(...(night?[.35,.48,.75] as const:tower?[.98,.97,.94] as const:env.ambientColor),night?(tower?.035:.012):tower?.22:env.ambientIntensity);
 lighting.setIBLIntensity(night?0:env.iblIntensity);
 lighting.setSkyboxIntensity(night?1:env.skyboxIntensity);
 lighting.setSkyboxAutoFallbackWhenNoEnv(night?false:env.skyboxAutoFallbackWhenNoEnv);
 lighting.setSkyboxUseFallback(night||env.skyboxUseFallback);
 lighting.setSkyboxFallbackColor(...(night?[.003,.006,.014] as const:env.skyboxFallbackColor));
 lighting.configureShadows({quality:night?2:saved.shadows.quality,primaryShadowOnly:!night,maxShadowLights:night?4:1,preferredCasterId:null});
 nightState.set(scene,night);
 towerState.set(scene,tower);
}
export function updateLightBounds(scene:Scene,parts:BuildingPart[]){
 const sun=suns.get(scene);if(!sun)return;
 let minY=Infinity,maxY=-Infinity,radius=12;
 for(const p of parts){if(p.kind==='terrain')continue;minY=Math.min(minY,p.center[1]-p.size[1]/2);maxY=Math.max(maxY,p.center[1]+p.size[1]/2);radius=Math.max(radius,Math.abs(p.center[0])+p.size[0]/2,Math.abs(p.center[2])+p.size[2]/2);}
 radius=Math.max(radius,(maxY-minY)/2)*1.7;
 sun.shadowExtent=radius;sun.shadowDistance=radius*3;sun.shadowFar=radius*7;sun.setTarget(0,(minY+maxY)/2,0);sun.update();
 scene.getRenderApi().lightingSettings.shadows.setCascadeCoverageDistance(radius*4);
 scene.getRenderApi().updateShadowSettings();
}

