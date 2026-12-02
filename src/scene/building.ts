import {interiorLampPlan} from './interiorData.ts';
import {FrameFinishRenderer,isFinishedPart} from './frameFinish';
import {BuildingTextures,textureRole,exteriorWalls,type SurfaceRole} from './textures';
import {surface,rgb,applySurface,joinerySurface,type JoineryMaterial,type Finish} from "./materials";
import {proxyParts} from "./lod";
import {PartRenderer} from "./partRenderer";
import {prepareLifts} from './lifts.ts';
import { generateCatalog } from "./catalogData";
import type { InstancedMesh, Scene } from "forgeng";
import { setInstance } from "./instances";
import { DEFAULT_GROUPS } from "./houseData";
import { generateSite, DEFAULT_SITE, type SiteSettings } from "./siteData";
import { prismGeometry } from "./shapes";
import { generateJoinery } from "./joineryData";
import { OpeningController } from "./openingController";
import {RoomLightingController,roomSwitchPlan} from './roomLighting.ts';
import { JoineryRenderer } from "./joineryRenderer";
import { WindowDrapesRenderer } from "./windowDrapes";
import {
  isPartVisible,
  PALETTE,
  partMatrix,
  KINDS,
  DEFAULT_LAYERS,
  type BuildingPart,
  type Vec3,
  type PartKind,
  type ViewMode,
} from "./buildingData";

export class Building {
  renderRevision=0;
  model = generateCatalog("compact",1,{...DEFAULT_SITE,family:"house",floors:2,attic:false,slope:0,roomColumns:-1,roomRows:2});
  joinery = generateJoinery(this.model);
  readonly openings = new OpeningController(this.joinery.openings);
  readonly roomLights = new RoomLightingController(roomSwitchPlan(this.model));
  joineryEnabled = true;
  glassEnabled = true;
  selectedOpening = "";
  private joineryRenderer = new JoineryRenderer();
  private drapesRenderer = new WindowDrapesRenderer();
  private joineryDirty = true;
  private unsubscribeOpenings = this.openings.subscribe(()=>{this.joineryDirty=true;});
  readonly layers = { ...DEFAULT_LAYERS };
  readonly groups = { ...DEFAULT_GROUPS };
  mode: ViewMode = "complete";
  separation = 0;
  soilSection = false;
  selectedLevel: number | null = null;
  isLevelVisible(level?:number):boolean {return this.selectedLevel===null||level===this.selectedLevel;}
  onBeginWalk:(()=>void)|undefined;
  finish:Finish="warm";
  joineryMaterial:JoineryMaterial="plastic";
  interiorLights=false;
  setAllLights(on:boolean){this.interiorLights=on;this.roomLights.setAll(on);}
  night=false;
  readonly textures=new BuildingTextures();
  private frameFinish=new FrameFinishRenderer();
  lod:0|1|2=0;
  walkingLevel:number|null=null;
  walkingPosition:Vec3|null=null;
  private proxy=new PartRenderer();
  private proxyModel:typeof this.model|null=null;
  private proxyCache:BuildingPart[][]=[];
  private renderedCount=0;
  private readonly capacity = 30000;
  private scene!:Scene;
  private meshes = new Map<string, { mesh: InstancedMesh; kind: PartKind; shape?: BuildingPart["shape"]; role?:SurfaceRole; capacity:number }>();
  get parts() {
    return this.model.parts;
  }

  setGlassReflection(reflection:{view:GPUTextureView;sampler:GPUSampler}|null):void {
    this.joineryRenderer.setReflection(reflection);
  }
  async build(scene: Scene): Promise<void> {
    this.scene=scene;
    prepareLifts(this.model);
    this.textures.initialize(scene);
    this.frameFinish.initialize(scene);
    this.frameFinish.onReady=()=>this.refresh();
    for (const kind of KINDS) {
      if(["beam","column","joint","frame","roofing","wall","floor","ceiling"].includes(kind))continue;
      const shapes:BuildingPart["shape"][] = kind === "wall" ? [undefined, "gable", "ramp", "rampReverse", "hexTaper", "triFloor", "arch"] : ["floor","roofing","foundation","paving"].includes(kind) ? [undefined,"hexRing","hexSolid","triFloor",...(kind==="roofing"?["dome","vault"] as const:[])] : kind==="column"?[undefined,"roundColumn"]:[undefined];
      for (const shape of new Set([...shapes,"triFloor" as const,...(kind==='railing'?['roundColumn','pipeHorizontal','pipeElbowUp','pipeElbowDown'] as const:[])])) {
      const roles:(SurfaceRole|undefined)[]=kind==="frame"?[undefined,"joinery"]:[undefined];
      for(const role of roles){
      const count=this.parts.filter(p=>!isFinishedPart(p)&&p.kind===kind&&p.shape===shape).length,capacity=Math.max(128,Math.ceil(count/128)*128);
      const builder=scene.add.instancedMesh(shape ? prismGeometry(shape) : "cube",capacity,1).name(kind);builder.skipCooperativeYield?.();const mesh=await builder.build();
      mesh.setInstanceCount(0);
      this.meshes.set(kind + ":" + (shape ?? "cube")+":"+(role??"plain"), { mesh, kind, shape,role,capacity });
      }
      }
    }
    this.frameFinish.commit((await this.frameFinish.prepare(this.model))!);
    await this.proxy.build(scene,12000,undefined,true);
    await this.joineryRenderer.build(scene);
    await this.joineryRenderer.ensureCapacity(this.joinery.pieces);
    await this.drapesRenderer.build(scene);
    await this.drapesRenderer.prepare(this.joinery.openings,this.model.seed);
    try{await this.textures.prepare(this.textures.selection);await Promise.all([this.textures.prepareTimber(),this.textures.prepareTerrace(),this.textures.prepareInterior()]);}catch(error){console.error("Texture initialization",error);}
    this.refresh();
  }
  async generate(preset: string, seed: number, settings: SiteSettings = DEFAULT_SITE, isCurrent:()=>boolean=()=>true): Promise<boolean> {
    const next = generateCatalog(preset, seed, settings);
    prepareLifts(next);
    await this.textures.prepareFamily(next.family??'',isCurrent);
    if(!isCurrent())return false;
    const nextJoinery = generateJoinery(next);
    for (const kind of KINDS) {
      if (next.parts.filter((p) => p.kind === kind).length > this.capacity)
        throw new Error("Previše elemenata u sloju " + kind);
    }
    await this.joineryRenderer.ensureCapacity(nextJoinery.pieces,isCurrent);
    if(!isCurrent())return false;
    await this.drapesRenderer.prepare(nextJoinery.openings,next.seed);
    if(!isCurrent())return false;
    const growth=new Map<string,typeof this.meshes extends Map<string,infer V>?V:never>();
    const counts=new Map<string,number>();for(const p of next.parts)if(!isFinishedPart(p)){const key=p.kind+':'+(p.shape??'cube')+':plain';counts.set(key,(counts.get(key)??0)+1);}
    const discard=()=>growth.forEach(s=>s.mesh.destroy());
    let frames;
    try{
      for(const [key,slot] of this.meshes){const needed=counts.get(key)??0;if(needed<=slot.capacity)continue;
        const capacity=Math.ceil(needed/128)*128,builder=this.scene.add.instancedMesh(slot.shape?prismGeometry(slot.shape):'cube',capacity,1).name(slot.kind);builder.skipCooperativeYield?.();const mesh=await builder.build();mesh.setInstanceCount(0);growth.set(key,{...slot,mesh,capacity});
        if(!isCurrent()){discard();return false;}
      }
      frames=await this.frameFinish.prepare(next,isCurrent);
    }catch(error){discard();throw error;}
    if(!frames||!isCurrent()){if(frames)this.frameFinish.discard(frames);discard();return false;}
    for(const [key,slot] of growth){this.meshes.get(key)!.mesh.destroy();this.meshes.set(key,slot);}
    this.frameFinish.commit(frames);
    this.selectedLevel = null;
    this.selectedOpening = "";
    this.model = next;
    this.joinery = nextJoinery;
    this.openings.reset(nextJoinery.openings);
    this.roomLights.reset(roomSwitchPlan(next),this.interiorLights,interiorLampPlan(next).map(l=>l.id));
    this.separation = 0;
    this.refresh();
    return true;
  }
  get canSimplify(){return this.selectedLevel===null&&this.walkingLevel===null&&this.mode==="complete"&&this.separation===0&&!this.soilSection&&Object.values(this.layers).every(Boolean)&&Object.values(this.groups).every(Boolean);}
  refresh(): void {
    this.renderRevision++;
    this.renderedCount=0;
    if(this.proxyModel!==this.model){this.proxyModel=this.model;this.proxyCache=[proxyParts(this.model,1),proxyParts(this.model,2)];}
    const simplified=this.lod>0&&this.canSimplify;
    this.proxy.render(simplified?this.proxyCache[this.lod-1]:[],this.finish,true);
    this.renderedCount+=this.proxy.count;
    const exterior=exteriorWalls(this.model);
    this.frameFinish.render(new Set(simplified?[]:this.parts.filter(p=>isFinishedPart(p)&&this.isLevelVisible(p.level)&&(this.walkingLevel===null||p.level===undefined||Math.abs(p.level-this.walkingLevel)<=2)&&isPartVisible(p,this.mode,this.layers)&&(!p.group||this.groups[p.group])&&!(this.soilSection&&p.soilSectionHidden))),this.finish,this.textures,this.separation,this.joineryMaterial,this.canSimplify,this.walkingLevel!==null&&this.mode==="complete"&&this.separation===0&&!this.soilSection&&Object.values(this.layers).every(Boolean)&&Object.values(this.groups).every(Boolean));
    this.renderedCount+=this.frameFinish.count;
    for (const {kind, mesh, shape,role} of this.meshes.values()) {
      const visible = simplified?[]:this.parts.filter(
        (p) =>
          !isFinishedPart(p) && this.isLevelVisible(p.level) && (this.walkingLevel===null||p.level===undefined||Math.abs(p.level-this.walkingLevel)<=2) && p.kind === kind &&
          p.shape === shape && textureRole(p,exterior)===role &&
          isPartVisible(p, this.mode, this.layers) &&
          (!p.group || this.groups[p.group]) &&
          !(this.soilSection && p.soilSectionHidden),
      );
      visible.forEach((part, i) => {
        const isJoinery=role==='joinery'&&this.finish!=='construction';
        const textured=this.finish!=='construction'&&this.textures.active(role)&&(!isJoinery||this.joineryMaterial==='wood');
        const color = textured&&!this.textures.isTinted?.(role)?[1,1,1]:rgb(isJoinery?joinerySurface(this.joineryMaterial).color:surface(kind,this.finish,part).color);
        setInstance(mesh, i, partMatrix(part, this.separation), [
          color[0],
          color[1],
          color[2],
          1,
        ]);
      });
      applySurface(mesh,role==='joinery'&&this.finish!=='construction'?joinerySurface(this.joineryMaterial):surface(kind,this.finish));
      this.textures.apply(mesh,role,this.finish!=="construction"&&(role!=='joinery'||this.joineryMaterial==='wood'));
      mesh.setInstanceCount(visible.length);this.renderedCount+=visible.length;
    }
    this.refreshJoinery();
  }
  refreshJoinery():void {
    this.joineryRenderer.render(this.joinery.openings,this.joinery.pieces,this.openings,{
      mode:this.mode,groups:this.groups,separation:this.separation,enabled:this.joineryEnabled&&(this.lod===0||!this.canSimplify),
      glass:this.glassEnabled,selected:this.selectedOpening,level:this.selectedLevel,walkingLevel:this.walkingLevel,finish:this.finish,joineryMaterial:this.joineryMaterial,textures:this.textures,
    });
    this.drapesRenderer?.render(this.joinery.openings,this.model.seed,{
      enabled:this.joineryEnabled&&(this.lod===0||!this.canSimplify),mode:this.mode,groups:this.groups,
      level:this.selectedLevel,walkingLevel:this.walkingLevel,finish:this.finish,separation:this.separation,
    });
    this.joineryDirty=false;
  }
  update(dt:number):void {
    const moving=this.openings.update(dt);
    if(moving||this.joineryDirty)this.refreshJoinery();
  }
  get visibleCount(): number {
    return this.renderedCount + this.joineryRenderer.visibleCount;
  }
  get renderStatistics(){return this.frameFinish.statistics;}
  destroy(): void {
    this.proxy.destroy();
    this.frameFinish.destroy();
    this.unsubscribeOpenings();
    this.joineryRenderer.destroy();
    this.drapesRenderer.destroy();
    this.meshes.forEach(({mesh}) => mesh.destroy());
    this.meshes.clear();
  }
}
