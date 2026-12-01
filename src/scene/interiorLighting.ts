import type {Scene,SpotLight,InstancedMesh} from 'forgeng';
import type {Building} from './building';
import {interiorLampPlan} from './interiorData';
import {setInstance} from './instances';
import {partMatrix} from './buildingData';
import {FORGENG_LIGHT_CAPACITY} from '../vendor/forgeng/runtime/renderer/light-capacity.js';
import {EXTERIOR_LIGHT_LIMIT} from './lightingPlan.ts';
import {prepareLampGlow,type LampMaterial} from './lampGlow.ts';
import {selectTowerLamps,towerVisitCircuits,towerLitWindows} from './superTallInterior.ts';
import {ceilingBouncePlan} from './ceilingBounce.ts';
type RuntimeLight=SpotLight&{setIntensity(v:number):void;setEnabled(v:boolean):void;setShadowParticipation(v:boolean):void;setRoomBounceData(data:Float32Array|null):void};
export class InteriorLighting {
 private lights:RuntimeLight[]=[];private mesh!:InstancedMesh;private offMesh!:InstancedMesh;private model?:Building['model'];
 private lamps:ReturnType<typeof interiorLampPlan>=[];private key='';private scene!:Scene;
 private nightWindows!:InstancedMesh;
 private ceilingBounce=new Map<string,Float32Array>();
 async build(scene:Scene){
  this.scene=scene;
  this.mesh=await scene.add.instancedMesh('cube',2048,1).name('interior-ceiling-lamps').build();this.mesh.setInstanceCount(0);
  const material=this.mesh.getMaterial() as LampMaterial;
  material.setRoughness(.6);material.setMetallic(0);prepareLampGlow(scene,material,[1,.91,.78]);
  this.offMesh=await scene.add.instancedMesh('cube',2048,1).name('interior-ceiling-lamps-off').build();this.offMesh.setInstanceCount(0);
  const off=this.offMesh.getMaterial() as LampMaterial;off.setRoughness(.6);off.setMetallic(0);off.setEmissive(0);
  this.nightWindows=await scene.add.instancedMesh('cube',128,1).castShadows(false).name('occupied-window-lod').build();this.nightWindows.setInstanceCount(0);
  const windowMaterial=this.nightWindows.getMaterial() as LampMaterial;prepareLampGlow(scene,windowMaterial,[1,.82,.55]);windowMaterial.setBloomEnabled(false);windowMaterial.setEmissive(.65);windowMaterial.setMetallic(0);windowMaterial.setRoughness(.6);
 }
 update(building:Building){
  if(this.model!==building.model){
   const lamps=interiorLampPlan(building.model);
   if(lamps.length>6000)throw new Error('Previše sobnih svetiljki za model.');
   this.model=building.model;this.lamps=lamps;this.ceilingBounce=ceilingBouncePlan(building.model,lamps);this.key='';
   while(this.lights.length<Math.min(lamps.length,FORGENG_LIGHT_CAPACITY-1-EXTERIOR_LIGHT_LIMIT)){
    const light=this.scene.add.spotLight({position:[0,-100,0],direction:[0,-1,0],intensity:0,color:[1,.91,.78],range:4,innerAngle:76,outerAngle:88}) as RuntimeLight;
    light.setEnabled(false);light.setShadowParticipation(false);this.lights.push(light);
   }
  }
  const tower=building.model.family==='supertall';
  const visit=tower&&building.walkingPosition&&building.walkingLevel!==null?towerVisitCircuits(building.model,building.walkingPosition,building.walkingLevel):null;
  const key=[building.mode,building.lod,building.selectedLevel,building.walkingLevel,building.groups.basement,building.groups.ground,building.groups.upper,building.separation,building.interiorLights,building.night,building.roomLights.revision,visit?.join(',')].join('|');
  if(key===this.key)return;this.key=key;
  const budget=FORGENG_LIGHT_CAPACITY-1-EXTERIOR_LIGHT_LIMIT;
  const candidates=tower?selectTowerLamps(this.lamps,budget,building.walkingLevel??building.selectedLevel):this.lamps;
  const windows=tower&&building.night&&building.lod>0&&building.canSimplify?towerLitWindows(building.model,new Set(candidates.filter(l=>building.roomLights.isOn(l.id)).map(l=>l.id))):[];
  windows.forEach((p,i)=>setInstance(this.nightWindows,i,partMatrix(p,0),[.45,.36,.23,1]));this.nightWindows.setInstanceCount(windows.length);
  const visible=candidates.filter(l=>building.mode!=='frame'&&building.lod===0&&(building.selectedLevel===null||l.level===building.selectedLevel)&&(building.walkingLevel===null||Math.abs(l.level-building.walkingLevel)<=1)&&building.groups[l.level<0?'basement':l.level===0?'ground':'upper']);
  // Room identity and floor visibility are stable while the camera rotates.
  const visibleIds=new Set(visible.map(l=>l.id));
  let onCount=0,offCount=0;
  visible.forEach(l=>{const on=building.roomLights.isOn(l.id)&&building.separation===0;setInstance(on?this.mesh:this.offMesh,on?onCount++:offCount++,partMatrix({id:l.id,kind:'frame',variant:0,center:[l.position[0],l.position[1]+.055,l.position[2]],size:[.3,.05,.3]},building.separation),on?[1,.94,.85,1]:[.65,.65,.62,1]);});
  const lampMaterial=this.mesh.getMaterial() as LampMaterial;
  lampMaterial.setBloomEnabled(!tower);lampMaterial.setEmissive(onCount?(tower?2:6):0);
  this.mesh.setInstanceCount(building.mode==='complete'?onCount:0);this.offMesh.setInstanceCount(building.mode==='complete'?offCount:0);
  // Logical room states and visible fixtures cover the whole model. GPU slots
  // are bounded; prioritize the inspected/walked floor, never camera yaw.
  const focus=building.walkingLevel??building.selectedLevel??0;
  const assigned=visit?visit.map(id=>this.lamps.find(l=>l.id===id)!).filter(Boolean):this.lamps.length<=budget?this.lamps:[...visible].sort((a,b)=>Math.abs(a.level-focus)-Math.abs(b.level-focus)||a.level-b.level||a.id.localeCompare(b.id)).slice(0,budget);
  const shadowIds=new Set(visit??[focus,focus+1].map(level=>assigned.find(l=>l.level===level)?.id));
  this.lights.forEach((light,i)=>{const l=assigned[i];light.setRoomBounceData(l?this.ceilingBounce.get(l.id)??null:null);light.setEnabled(!!l&&visibleIds.has(l.id)&&building.roomLights.isOn(l.id)&&building.separation===0);light.setShadowParticipation(!!building.night&&!!l&&shadowIds.has(l.id));if(!l)return;light.setPosition(...l.position);light.setRange(l.range);light.setIntensity(l.intensity);light.setConeAngles(l.innerAngle,l.outerAngle);light.setAttenuation(...l.attenuation);});
 }
 destroy(){this.mesh.destroy();this.offMesh.destroy();this.nightWindows.destroy();this.lights.forEach(l=>l.setEnabled(false));}
}
