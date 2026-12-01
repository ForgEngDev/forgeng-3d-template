import type {Scene,InstancedMesh} from 'forgeng';
import type {Building} from './building.ts';
import {setInstance} from './instances.ts';
import {partMatrix,type Vec3} from './buildingData.ts';
import {prepareLampGlow,type LampMaterial} from './lampGlow.ts';
import {selectTowerLamps} from './superTallInterior.ts';

export class RoomSwitchRenderer {
 private plate!:InstancedMesh;private rocker!:InstancedMesh;private guide!:InstancedMesh;private key='';private model?:Building['model'];
 async build(scene:Scene){
  this.plate=await scene.add.instancedMesh('cube',2048,1).castShadows(false).name('room-switch-plates').build();
  this.rocker=await scene.add.instancedMesh('cube',2048,1).castShadows(false).name('room-switch-rockers').build();
  this.guide=await scene.add.instancedMesh('cube',2048,1).castShadows(false).name('room-switch-guide-dots').build();
  for(const m of [this.plate,this.rocker,this.guide]){m.setInstanceCount(0);const mat=m.getMaterial() as LampMaterial;mat.setMetallic(0);mat.setRoughness(.55);}
  const mat=this.guide.getMaterial() as LampMaterial;prepareLampGlow(scene,mat,[1,.55,.2]);mat.setBloomEnabled(false);mat.setEmissive(.3);
 }
 update(b:Building){
  const key=[b.roomLights.revision,b.separation,b.lod,b.mode,b.layers.wall,b.groups.ground,b.groups.upper,b.groups.basement,b.selectedLevel,b.walkingLevel].join('|');if(this.model===b.model&&this.key===key)return;this.model=b.model;this.key=key;
  const candidates=b.model.family==='supertall'?selectTowerLamps(b.roomLights.definitions,256,b.walkingLevel??b.selectedLevel):b.roomLights.definitions;
  const defs=candidates.filter(s=>b.lod===0&&b.mode!=='frame'&&b.layers.wall&&b.groups[s.group]&&(b.selectedLevel===null||s.level===b.selectedLevel)&&(b.walkingLevel===null||Math.abs(s.level-b.walkingLevel)<=1)&&!(b.mode==='cutaway'&&s.cutawayHidden));
  defs.forEach((s,i)=>{
   const on=b.roomLights.isOn(s.roomId),normal=s.normal;
   const draw=(mesh:InstancedMesh,offset:number,y:number,width:number,height:number,depth:number,color:number[])=>{
    const center=s.position.map((v,axis)=>v+normal[axis]*offset+(axis===1?y:0)) as Vec3;
    setInstance(mesh,i,partMatrix({id:s.id,kind:'frame',variant:0,center,yaw:s.yaw,size:s.axis==='x'?[width,height,depth]:[depth,height,width]},b.separation),color);
   };
   draw(this.plate,0,0,.086,.086,.018,[.8,.79,.75,1]);
   draw(this.rocker,.014,on?-.008:.008,.055,.052,.012,on?[.94,.93,.88,1]:[.55,.57,.58,1]);
   draw(this.guide,.022,-.032,.007,.003,.003,[1,.55,.2,1]);
  });
  for(const mesh of [this.plate,this.rocker,this.guide])mesh.setInstanceCount(defs.length);
 }
 destroy(){this.plate.destroy();this.rocker.destroy();this.guide.destroy();}
}
