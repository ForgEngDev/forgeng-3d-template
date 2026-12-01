import type {Scene,InstancedMesh} from 'forgeng';
import {partMatrix,type BuildingPart} from './buildingData.ts';
import {prismGeometry} from './shapes.ts';
import {setInstance} from './instances.ts';
import {surface,rgb,applySurface,type Finish} from './materials.ts';
import {CURTAIN_WALL} from './curtainWall.ts';
export class PartRenderer {
 private meshes=new Map<string,InstancedMesh>();count=0;
 private facadeProfiles=false;
 async build(scene:Scene,capacity=12000,shapes=['cube','hexSolid','hexTaper','gable','ramp','rampReverse','triFloor','roundColumn','dome','arch','vault','pipeHorizontal','pipeElbowUp','pipeElbowDown'],facadeProfiles=false){
  this.facadeProfiles=facadeProfiles;
  const keys=[...shapes,...(facadeProfiles?['cube:curtain','cube:glass','hexSolid:glass']:[])];
  for(const key of keys){const [shape,profile]=key.split(':'),builder=scene.add.instancedMesh(shape==='cube'?'cube':prismGeometry(shape as NonNullable<BuildingPart['shape']>),capacity,1);builder.skipCooperativeYield?.();const mesh=await builder.build();mesh.setColor(1,1,1,1);mesh.setInstanceCount(0);applySurface(mesh,profile==='curtain'?surface('frame'):profile==='glass'?{color:'#fff',metallic:CURTAIN_WALL.metallic,roughness:CURTAIN_WALL.roughness}:{color:'#fff',metallic:.2,roughness:.5});this.meshes.set(key,mesh);}
 }
 render(parts:BuildingPart[],finish:Finish='warm',literal=false){this.count=parts.length;const groups=new Map<string,BuildingPart[]>();for(const p of parts){
  const profile=this.facadeProfiles&&literal?(p.id.startsWith('curtain:')?':curtain':p.tint===CURTAIN_WALL.glass&&/^lod:(hub|wing)/.test(p.id)?':glass':''):'';
  const key=(p.shape??'cube')+profile;if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(p);
 }for(const [key,mesh] of this.meshes){const items=groups.get(key)??[];items.forEach((p,i)=>setInstance(mesh,i,partMatrix(p,0),[...rgb(literal&&p.tint?p.tint:surface(p.kind,finish,p).color),1]));mesh.setInstanceCount(items.length);}}
 destroy(){for(const m of this.meshes.values())m.destroy();this.meshes.clear();}
}
