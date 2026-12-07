import {optimizeRendering} from './performanceOptions.ts';
import {instanceCapacity} from './frameFinish.ts';
import {surface,rgb,applySurface,joinerySurface,type JoineryMaterial,type Finish} from "./materials.ts";
import type {BuildingTextures} from './textures';
import type { InstancedMesh, StandardMesh, Scene } from "forgeng";
import type { PartGroup, ViewMode } from "./buildingData";
import { leafMatrix, visiblePaneSlice, type JoineryPiece, type OperableOpening } from "./joineryData.ts";
import type { OpeningController } from "./openingController";
import { setInstance,setInstanceMatrix } from "./instances.ts";
import {CURTAIN_WALL} from './curtainWall.ts';
export interface JoineryView {
  finish:Finish; mode:ViewMode; groups:Record<PartGroup,boolean>; separation:number;
  enabled:boolean; glass:boolean; selected:string; level:number|null;
  walkingLevel?:number|null;
  joineryMaterial:JoineryMaterial; textures:BuildingTextures;
}
const COLORS={door:[.64,.43,.27],sash:[.79,.83,.78],hardware:[.27,.35,.38]};
type OpaqueKind=keyof typeof COLORS;
type OpaquePiece=JoineryPiece&{kind:OpaqueKind};
const GROUPS=['leaves','construction-sash','hardware'] as const;
type OpaqueGroup=typeof GROUPS[number];
const KINDS_BY_GROUP={leaves:['door','sash'],'construction-sash':['sash'],hardware:['hardware']} as const;
const MAX_PIECES_PER_KIND=20000;
/** Single optical interface at Z=0 with Obala's dark, slightly translucent, reflective architectural glazing (roughness 0.17317 triggers Obala WGSL optics). */
const CLEAR_GLASS={albedo:[.10,.15,.19,.68] as const,roughness:.17317,metallic:.121,transmission:.38,ior:1.52};
function glassPaneGeometry(){
  // Local +Z of leafMatrix points inward (window opening direction), so -Z faces outward toward the sky for crisp IBL reflections.
  return {
    positions:[-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],
    normals:[0,0,-1,0,0,-1,0,0,-1,0,0,-1],
    uvs:[0,0,1,0,1,1,0,1],
    indices:[0,2,1,0,3,2],
  };
}
function applyGlassMaterial(mesh:StandardMesh,style:'clear'|'curtain',reflection?:{view:GPUTextureView;sampler:GPUSampler}|null){
  const material=(mesh as unknown as {getMaterial?:()=>{setAlbedo(r:number,g:number,b:number,a:number):void;setRoughness(v:number):void;setMetallic(v:number):void;setTransmission(v:number):void;setIOR(v:number):void;setEmissiveTexture?(v:GPUTextureView):void;setTextureSampler?(s:GPUSampler):void}}).getMaterial?.();
  if(!material)return;
  if(style==='curtain'){
    const tint=rgb(CURTAIN_WALL.glass);
    material.setAlbedo(tint[0],tint[1],tint[2],CURTAIN_WALL.opacity);
    material.setRoughness(CURTAIN_WALL.roughness);material.setMetallic(CURTAIN_WALL.metallic);
    material.setTransmission(CURTAIN_WALL.transmission);material.setIOR(CLEAR_GLASS.ior);
  }else{
    material.setAlbedo(...CLEAR_GLASS.albedo);
    material.setRoughness(CLEAR_GLASS.roughness);material.setMetallic(CLEAR_GLASS.metallic);
    material.setTransmission(CLEAR_GLASS.transmission);material.setIOR(CLEAR_GLASS.ior);
  }
  if(reflection){
    material.setEmissiveTexture?.(reflection.view);
    material.setTextureSampler?.(reflection.sampler);
    (mesh as unknown as {refreshMaterialBindings?:()=>void}).refreshMaterialBindings?.();
  }
}
export class JoineryRenderer {
  private meshes=new Map<OpaqueGroup,InstancedMesh>();
  private capacities=new Map<OpaqueGroup,number>();
  private pending=new Map<OpaqueGroup,{mesh:InstancedMesh;capacity:number}>();
  private lastDefinitions?:OperableOpening[];private lastPieces?:JoineryPiece[];private lastView='';
  private animated=new Map<string,{angle:number;apply:((angle:number)=>void)[]}>();
  private disposed=false;
  private panes:StandardMesh[]=[];
  private paneStyles=new WeakMap<StandardMesh,string>();
  private reflection:{view:GPUTextureView;sampler:GPUSampler}|null=null;
  private scene!:Scene;
  visibleCount=0;
  setReflection(reflection:{view:GPUTextureView;sampler:GPUSampler}|null):void {
    this.reflection=reflection;
    for(const pane of this.panes)applyGlassMaterial(pane,(this.paneStyles.get(pane) as 'clear'|'curtain')??'clear',reflection);
  }
  async build(scene:Scene):Promise<void> {
    this.scene=scene;
    for(const group of GROUPS) {
      const capacity=optimizeRendering?1:KINDS_BY_GROUP[group].length*MAX_PIECES_PER_KIND;
      const builder=scene.add.instancedMesh("cube",capacity,1).name("joinery-"+group);
      const mesh=await builder.build();
      mesh.setColor(1,1,1,1);
      mesh.setInstanceCount(0);this.meshes.set(group,mesh);this.capacities.set(group,capacity);
    }
  }
  async ensureCapacity(pieces:JoineryPiece[],isCurrent:()=>boolean=()=>true):Promise<void> {
    const counts={door:0,sash:0,hardware:0,glass:0};
    for(const piece of pieces)counts[piece.kind]++;
    for(const group of GROUPS){
      const kinds=KINDS_BY_GROUP[group];
      for(const kind of kinds)if(counts[kind]>MAX_PIECES_PER_KIND)throw new Error('Previše delova stolarije: '+kind);
      const count=kinds.reduce((total,kind)=>total+counts[kind],0);
      if(count<=(this.pending.get(group)?.capacity??this.capacities.get(group)??0))continue;
      const capacity=instanceCapacity(count),builder=this.scene.add.instancedMesh('cube',capacity,1).name('joinery-'+group);
      builder.skipCooperativeYield?.();const mesh=await builder.build();mesh.setInstanceCount(0);mesh.setColor(1,1,1,1);
      if(!isCurrent()||this.disposed){mesh.destroy();return;}
      if(capacity<=(this.pending.get(group)?.capacity??this.capacities.get(group)??0)){mesh.destroy();continue;}
      this.pending.get(group)?.mesh.destroy();this.pending.set(group,{mesh,capacity});
    }
    const count=counts.glass;
    if(count>3200)throw new Error("Previše staklenih ploča.");
    // Individual single-face optical panes preserve per-pane transparent sorting without double-blending.
    const addApi=this.scene.add as unknown as {meshFromGeometryData?:(g:ReturnType<typeof glassPaneGeometry>)=>ReturnType<Scene['add']['cube']>;cube:Scene['add']['cube']};
    let lastYield=Date.now();
    for(let i=this.panes.length;i<count&&isCurrent();i++) {
      const builder=(addApi.meshFromGeometryData?addApi.meshFromGeometryData(glassPaneGeometry()):addApi.cube(1)).setMaterialPreset("ClearGlass").castShadows(false).name("glass-pane-"+i);builder.skipCooperativeYield?.();const pane=await builder.build();
      applyGlassMaterial(pane,'clear',this.reflection);
      this.paneStyles.set(pane,'clear');
      (pane as unknown as {renderInMainPass:boolean}).renderInMainPass=false;
      if(!isCurrent()||this.disposed){pane.destroy();return;}
      this.panes.push(pane);
      // Yield by elapsed work, not once per pane (hundreds of timer delays).
      if(Date.now()-lastYield>12){await new Promise(resolve=>setTimeout(resolve,0));lastYield=Date.now();}
    }
  }
  render(definitions:OperableOpening[],pieces:JoineryPiece[],state:OpeningController,view:JoineryView):void {
    if(this.pending.size){
      for(const [kind,{mesh,capacity}] of this.pending){this.meshes.get(kind)?.destroy();this.meshes.set(kind,mesh);this.capacities.set(kind,capacity);}
      this.pending.clear();this.lastView='';
    }
    const key=JSON.stringify([view.finish,view.mode,view.groups,view.separation,view.enabled,view.glass,
      view.level,view.walkingLevel,view.joineryMaterial,view.textures.selection,view.textures.relief]);
    if(optimizeRendering&&this.lastDefinitions===definitions&&this.lastPieces===pieces&&this.lastView===key){
      for(const [id,entry] of this.animated){const angle=state.getAngle(id);if(angle===entry.angle)continue;
        for(const apply of entry.apply)apply(angle);entry.angle=angle;}
      return;
    }
    this.lastDefinitions=definitions;this.lastPieces=pieces;this.lastView=key;this.animated.clear();
    const track=(d:OperableOpening,apply:(angle:number)=>void)=>{
      if(d.fixed)return;
      let entry=this.animated.get(d.id);if(!entry){entry={angle:state.getAngle(d.id),apply:[]};this.animated.set(d.id,entry);}entry.apply.push(apply);
    };
    const visible=new Map(definitions.filter(d=>view.enabled&&view.mode!=="frame"&&!!visiblePaneSlice(d,d.leaves[0],{size:[1,d.leaves[0].height,1],local:[0,d.leaves[0].height/2,0]},view.level,view.groups,view.walkingLevel??null)&&
      !(view.mode==="cutaway"&&d.cutawayHidden)).map(d=>[d.id,d]));
    this.visibleCount=0;
    for(const [group,mesh] of this.meshes) {
      const construction=view.finish==='construction';
      if(group==='construction-sash'&&!construction){mesh.setInstanceCount(0);continue;}
      // The construction finish uses different roughness and metalness on sashes.
      const kinds=group==='leaves'&&construction?['door'] as const:KINDS_BY_GROUP[group];
      const items=kinds.flatMap(kind=>{
        const selected=pieces.filter((p):p is OpaquePiece=>p.kind===kind&&visible.has(p.openingId));
        if(selected.length>MAX_PIECES_PER_KIND)throw new Error("Previše delova stolarije: "+kind);
        return selected;
      });
      const isHardware=group==='hardware';
      const materialKind=isHardware?'hardware':group==='construction-sash'?'sash':'door';
      items.forEach((p,i)=>{
        const d=visible.get(p.openingId)!,leaf=d.leaves.find(l=>l.id===p.leafId)!;
        const color=construction?COLORS[p.kind]:isHardware?rgb(surface('hardware',view.finish).color):view.joineryMaterial==='wood'&&view.textures.active('joinery')?[1,1,1]:rgb(joinerySurface(view.joineryMaterial).color);
        setInstance(mesh,i,leafMatrix(leaf,state.getAngle(d.id),p.local,p.size,view.separation),[...color,1]);
        track(d,angle=>setInstanceMatrix(mesh,i,leafMatrix(leaf,angle,p.local,p.size,view.separation)));
      });
      applySurface(mesh,!isHardware&&!construction?joinerySurface(view.joineryMaterial):surface(materialKind,view.finish));
      view.textures.apply(mesh,isHardware?undefined:'joinery',!construction&&view.joineryMaterial==='wood');
      mesh.setInstanceCount(items.length);this.visibleCount+=items.length;
    }
    const panes=pieces.filter(p=>p.kind==="glass"&&view.glass&&visible.has(p.openingId));
    if(panes.length>this.panes.length)throw new Error("Previše staklenih ploča.");
    this.panes.forEach((mesh,i)=>{
      const p=panes[i];
      (mesh as unknown as {renderInMainPass:boolean}).renderInMainPass=!!p;
      if(!p)return;
      const d=visible.get(p.openingId)!,leaf=d.leaves.find(l=>l.id===p.leafId)!;
      const style=d.glazing??'clear';
      if(style!==(this.paneStyles.get(mesh)??'clear')){
        applyGlassMaterial(mesh,style,this.reflection);
        this.paneStyles.set(mesh,style);
      }
      const {size,local}=visiblePaneSlice(d,leaf,p,view.level,view.groups,view.walkingLevel??null)!;
      const apply=(angle:number)=>{
      const m=leafMatrix(leaf,angle,local,size,view.separation);
      const transform=mesh.transform as unknown as {
        setPosition(x:number,y:number,z:number):void;setScale(x:number,y:number,z:number):void;setRotation(x:number,y:number,z:number):void;
      };
      transform.setPosition(m[12],m[13],m[14]);
      transform.setScale(...size);
      // Pinned ForgeNG Transform composes +Y as +Z along local X. Match the
      // instanced leafMatrix basis; negating here mirrors oblique facade panes.
      transform.setRotation(0,Math.atan2(m[2],m[0]),0);
      };apply(state.getAngle(d.id));track(d,apply);
    });
    this.visibleCount+=panes.length;
  }
  destroy():void {this.disposed=true;this.pending.forEach(x=>x.mesh.destroy());this.pending.clear();this.animated.clear();this.meshes.forEach(m=>m.destroy());this.meshes.clear();this.panes.forEach(m=>m.destroy());this.panes=[];}
}
