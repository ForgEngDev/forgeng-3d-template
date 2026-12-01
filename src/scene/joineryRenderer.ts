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
export class JoineryRenderer {
  private meshes=new Map<Exclude<JoineryPiece["kind"],"glass">,InstancedMesh>();
  private capacities=new Map<string,number>();
  private pending=new Map<Exclude<JoineryPiece["kind"],"glass">,{mesh:InstancedMesh;capacity:number}>();
  private lastDefinitions?:OperableOpening[];private lastPieces?:JoineryPiece[];private lastView='';
  private animated=new Map<string,{angle:number;apply:((angle:number)=>void)[]}>();
  private disposed=false;
  private panes:StandardMesh[]=[];
  private paneStyles=new WeakMap<StandardMesh,string>();
  private scene!:Scene;
  visibleCount=0;
  async build(scene:Scene):Promise<void> {
    this.scene=scene;
    for(const kind of ["door","sash","hardware"] as const) {
      const builder=scene.add.instancedMesh("cube",optimizeRendering?1:20000,1).name("joinery-"+kind);
      const mesh=await builder.build();
      mesh.setColor(1,1,1,1);
      mesh.setInstanceCount(0);this.meshes.set(kind,mesh);this.capacities.set(kind,optimizeRendering?1:20000);
    }
  }
  async ensureCapacity(pieces:JoineryPiece[],isCurrent:()=>boolean=()=>true):Promise<void> {
    for(const kind of ['door','sash','hardware'] as const){
      const count=pieces.filter(p=>p.kind===kind).length;
      if(count>20000)throw new Error('Previše delova stolarije: '+kind);
      if(count<=(this.pending.get(kind)?.capacity??this.capacities.get(kind)??0))continue;
      const capacity=instanceCapacity(count),builder=this.scene.add.instancedMesh('cube',capacity,1).name('joinery-'+kind);
      builder.skipCooperativeYield?.();const mesh=await builder.build();mesh.setInstanceCount(0);mesh.setColor(1,1,1,1);
      if(!isCurrent()||this.disposed){mesh.destroy();return;}
      if(capacity<=(this.pending.get(kind)?.capacity??this.capacities.get(kind)??0)){mesh.destroy();continue;}
      this.pending.get(kind)?.mesh.destroy();this.pending.set(kind,{mesh,capacity});
    }
    const count=pieces.filter(p=>p.kind==="glass").length;
    if(count>1800)throw new Error("Previše staklenih ploča.");
    // Individual meshes preserve per-pane transparent sorting.
    let lastYield=Date.now();
    for(let i=this.panes.length;i<count&&isCurrent();i++) {
      const builder=this.scene.add.cube(1).setMaterialPreset("ClearGlass").castShadows(false).name("glass-pane-"+i);builder.skipCooperativeYield?.();const pane=await builder.build();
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
    for(const [kind,mesh] of this.meshes) {
      const items=pieces.filter(p=>p.kind===kind&&visible.has(p.openingId));
      if(items.length>20000)throw new Error("Previše delova stolarije: "+kind);
      items.forEach((p,i)=>{
        const d=visible.get(p.openingId)!,leaf=d.leaves.find(l=>l.id===p.leafId)!;
        const color=view.finish==='construction'?COLORS[kind]:kind==='hardware'?rgb(surface(kind,view.finish).color):view.joineryMaterial==='wood'&&view.textures.active('joinery')?[1,1,1]:rgb(joinerySurface(view.joineryMaterial).color);
        setInstance(mesh,i,leafMatrix(leaf,state.getAngle(d.id),p.local,p.size,view.separation),[...color,1]);
        track(d,angle=>setInstanceMatrix(mesh,i,leafMatrix(leaf,angle,p.local,p.size,view.separation)));
      });
      applySurface(mesh,kind!=='hardware'&&view.finish!=='construction'?joinerySurface(view.joineryMaterial):surface(kind,view.finish));
      view.textures.apply(mesh,kind!=='hardware'?'joinery':undefined,view.finish!=='construction'&&view.joineryMaterial==='wood');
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
        const material=mesh.getMaterial() as unknown as {setAlbedo(r:number,g:number,b:number,a:number):void;setRoughness(v:number):void;setMetallic(v:number):void;setTransmission(v:number):void;setIOR(v:number):void};
        const tint=style==='curtain'?rgb(CURTAIN_WALL.glass):[.78,.88,.94];
        material.setAlbedo(tint[0],tint[1],tint[2],style==='curtain'?CURTAIN_WALL.opacity:.25);
        material.setRoughness(style==='curtain'?CURTAIN_WALL.roughness:.04);material.setMetallic(style==='curtain'?CURTAIN_WALL.metallic:0);
        material.setTransmission(style==='curtain'?CURTAIN_WALL.transmission:1);material.setIOR(1.5);this.paneStyles.set(mesh,style);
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
