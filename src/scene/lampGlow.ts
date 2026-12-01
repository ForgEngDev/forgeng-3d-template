import type {Scene,PostFxFacade} from 'forgeng';

/** Public runtime material/facade methods omitted by the pinned declarations. */
export interface LampMaterial {
 setMetallic(v:number):void;setRoughness(v:number):void;
 setEmissive(v:number):void;setBloomEnabled(v:boolean):void;
 setEmissiveColor(engine:ReturnType<Scene['getEngine']>,r:number,g:number,b:number):void;
}
export function prepareLampGlow(scene:Scene,material:LampMaterial,color:readonly [number,number,number]){
 // Strength alone multiplies the engine's default black emissive texture.
 // This public setter supplies the color and refreshes the material binding.
 material.setEmissiveColor(scene.getEngine(),...color);
 material.setBloomEnabled(true);
 material.setEmissive(0);
}
const bloomState=new WeakMap<Scene,boolean>();
export function updateLampBloom(scene:Scene,enabled:boolean){
 if(bloomState.get(scene)===enabled)return;
 const post=scene.getRenderApi().PostFx as PostFxFacade&{configureBloom(settings:{strength:number;threshold:number;radius:number}):unknown};
 if(!bloomState.has(scene))post.configureBloom({strength:.75,threshold:1.25,radius:.65});
 post.enableBloom(enabled);
 bloomState.set(scene,enabled);
}
