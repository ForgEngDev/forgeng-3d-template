import type {Scene,SpotLight,PointLight,InstancedMesh} from 'forgeng';
import type {Building} from './building';
import {exteriorLampPlan,type ExteriorLamp} from './lightingPlan.ts';
import {setInstance} from './instances';
import {partMatrix,type Vec3} from './buildingData.ts';
import {prepareLampGlow,type LampMaterial} from './lampGlow.ts';
type LocalLight=(SpotLight|PointLight)&{setEnabled(v:boolean):void;setIntensity(v:number):void;setShadowParticipation(v:boolean):void};
export class ExteriorLighting {
 private scene!:Scene;private model?:Building['model'];private lamps:ExteriorLamp[]=[];
 private lights:LocalLight[]=[];private body!:InstancedMesh;private lens!:InstancedMesh;private key='';
 async build(scene:Scene){
  this.scene=scene;
  this.body=await scene.add.instancedMesh('cube',512,1).castShadows(false).name('outdoor-lamp-housings').build();
  this.lens=await scene.add.instancedMesh('cube',256,1).castShadows(false).name('outdoor-lamp-lenses').build();
  for(const mesh of [this.body,this.lens]){mesh.setInstanceCount(0);const mat=mesh.getMaterial() as LampMaterial;mat.setMetallic(mesh===this.body?.65:0);mat.setRoughness(mesh===this.body?.42:.3);}
  prepareLampGlow(scene,this.lens.getMaterial() as LampMaterial,[1,.80,.54]);
 }
 update(b:Building){
  if(this.model!==b.model){
   for(const light of this.lights){light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}
   this.model=b.model;this.lamps=exteriorLampPlan(b.model);this.key='';
   this.lights=[];
  }
  const key=[b.mode,b.lod,b.groups.ground,b.groups.upper,b.groups.yard,b.selectedLevel,b.walkingLevel,b.interiorLights,b.night,b.separation].join('|');if(key===this.key)return;this.key=key;
  const visible=this.lamps.filter(l=>b.mode!=='frame'&&(b.lod===0||b.model.family==='supertall')&&b.groups[l.group]&&(b.selectedLevel===null||l.level===b.selectedLevel)&&!(b.mode==='cutaway'&&l.cutawayHidden));
  const ids=new Set(visible.map(l=>l.id));
  const focus=b.walkingLevel??b.selectedLevel??0;
  const assigned=[...visible.filter(l=>l.type==='spot').sort((a,b)=>Math.abs(a.level-focus)-Math.abs(b.level-focus)||a.id.localeCompare(b.id)).slice(0,8),...visible.filter(l=>l.type==='point').slice(0,4)];
  for(const light of this.lights){light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}
   this.lights=assigned.map(l=>{
    const config={position:l.position,color:[1,.80,.54] as Vec3,intensity:l.intensity,range:l.range};
    const light=(l.type==='spot'?this.scene.add.spotLight({...config,direction:l.direction,innerAngle:30,outerAngle:62}):this.scene.add.pointLight(config)) as LocalLight;
    light.setEnabled(false);light.setShadowParticipation(false);light.setAttenuation(1,.25,l.type==='point'?.2:.09);return light;
   });
  const on=b.interiorLights&&b.separation===0;let bodyCount=0;
  const add=(mesh:InstancedMesh,i:number,center:Vec3,size:Vec3,color:number[])=>setInstance(mesh,i,partMatrix({id:'lamp',kind:'frame',variant:0,center,size},0),color);
  visible.forEach((l,i)=>{
   if(l.type==='point'){
    add(this.body,bodyCount++,[l.position[0],l.baseY+.37,l.position[2]],[.09,.74,.09],[.025,.035,.045,1]);
    add(this.body,bodyCount++,[l.position[0],l.position[1]+.10,l.position[2]],[.22,.04,.22],[.025,.035,.045,1]);
   }else add(this.body,bodyCount++,[l.position[0],l.position[1]+.11,l.position[2]],l.axis==='x'?[.22,.12,.16]:[.16,.12,.22],[.025,.035,.045,1]);
   // The diffuser sits below its cap, with exposed sides, not inside the housing.
   add(this.lens,i,l.position,l.type==='point'?[.16,.16,.16]:l.axis==='x'?[.18,.10,.13]:[.13,.10,.18],on?[1,.8,.54,1]:[.25,.25,.22,1]);
  });
  this.body.setInstanceCount(bodyCount);this.lens.setInstanceCount(visible.length);(this.lens.getMaterial() as LampMaterial).setEmissive(on?8:0);
  this.lights.forEach((light,i)=>{const l=assigned[i];light.setEnabled(on&&ids.has(l.id));light.setShadowParticipation(b.night&&l.shadow);});
 }
 destroy(){for(const l of this.lights){l.setEnabled(false);this.scene.getRenderApi().unregisterLight(l);}this.body.destroy();this.lens.destroy();}
}
