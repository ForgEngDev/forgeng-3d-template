import {optimizeRendering} from './performanceOptions';
import {GameRuntime} from "./gameRuntime";
import { Scene } from "forgeng";
import type { UiShellLike } from "@forgeng/ui-dom";
import { OrbitCamera } from "./camera";
import { setupLight,updateLightBounds,setNight } from "./light";
import { Building } from "./building";
import { Controller } from "./controller";
import { BuildingPanel } from "./panel";
import {InteriorLighting} from './interiorLighting';
import {ExteriorLighting} from './exteriorLighting';
import {updateLampBloom} from './lampGlow';
import {RoomSwitchRenderer} from './roomSwitchRenderer';
import {FrameProfile} from './frameProfile';
export class GameScene extends Scene {
  private building = new Building();
  private controller = new Controller();
  private panel = new BuildingPanel();
  private orbit!: OrbitCamera;
  private runtime?:GameRuntime;
  private lightFocus:number|null=null;
  private litModel:Building['model']|null=null;
  private interiorLights=new InteriorLighting();
  private exteriorLights=new ExteriorLighting();
  private roomSwitches=new RoomSwitchRenderer();
  private geometryReport?:HTMLElement;private reportTime=0;
  private frameProfile?:FrameProfile;
  private shadowReuse={rendered:0,reused:0};
  public reportShadowReuse(value:{rendered:number;reused:number}){this.shadowReuse=value;}
  /** Opt-in contract: every shadow-casting pose, selection and camera is versioned. */
  public getShadowReuseKey():string|null {
    if(!optimizeRendering||!this.runtime)return null;
    return JSON.stringify([this.building.renderRevision,this.building.openings.revision,
      this.building.roomLights.revision,this.building.night,this.building.interiorLights,
      this.runtime.renderRevision,this.runtime.lifts.renderKey,
      ...this.camera.position,...this.camera.target,
      window.innerWidth,window.innerHeight,window.devicePixelRatio]);
  }
  constructor(key = "main") {
    super(key);
    this.usesSkybox=true;
  }
  /** Public game integration point: UI, proximity prompts or raycasts use IDs. */
  public getOpeningController() { return this.building.openings; }
  public getRoomLightingController(){return this.building.roomLights;}
  public getBuildingModel(){return this.building.model;}
  public getBuildingRenderStatistics(){return {...this.building.renderStatistics};}
  public getGameRuntime(){return this.runtime;}
  public getOperableOpenings() { return this.building.joinery.openings; }
  protected override setupCamera(): void {
    this.orbit = new OrbitCamera(this.camera);
  }
  public override async create(): Promise<void> {
    // Linear PBR -> ACES -> display gamma. The engine's legacy gamma=1
    // preset crushed midtones of correctly decoded sRGB texture maps.
    await this.getRenderApi().Experience.apply("ForgeDefault", {
      lightingPreset: null,
      environment: { mode: "cpu-prebaked-day-sky", iblIntensity: 0.35, skyboxEnabled: true },
      shadows: { enabled: true,quality:3,filterMode:'PCF',cascadeCount:1,primaryShadowOnly:true,stableDirectionalShadowPath:true },
      postFx: { bloomEnabled: false, saturation: 1,toneExposure:1,outputGamma:2.2 },
    });
    this.getRenderApi()
      .PostFx.enableScreenSpaceReflections(false)
      .enableScreenSpaceGi(false)
      .enableAmbientOcclusion(false)
      .enableContactShadows(false);
    const ui = this.getEngine().uiShell as UiShellLike | null;
    ui?.preferences.update({
      layout: { hiddenSlots: ["top-bar", "bottom-status", "side-panel"] },
    });
    setupLight(this);
    await this.building.build(this);
    await this.interiorLights.build(this);
    await this.exteriorLights.build(this);
    await this.roomSwitches.build(this);
    this.controller.setup(this.orbit);
    this.runtime=new GameRuntime(this,this.building,this.orbit,this.controller,this.camera);
    await this.runtime.build();
    this.panel.setup(this.building, this.orbit);
    if(new URLSearchParams(location.search).get('profile')==='1'){
      this.frameProfile=new FrameProfile();
      const report=document.createElement('output');report.id='geometry-report';report.style.cssText='position:fixed;bottom:6px;left:8px;background:#10232e;color:white;font:12px monospace;padding:6px;z-index:20';document.body.append(report);this.geometryReport=report;
    }
  }
  public override update(dt: number): void {
    const profileStart=this.frameProfile?.begin();
    super.update(dt);
    this.building.update(dt);
    const focus=this.building.model.family==='supertall'?(this.building.walkingLevel??this.building.selectedLevel):null;
    if(this.litModel!==this.building.model||this.lightFocus!==focus){this.litModel=this.building.model;this.lightFocus=focus;updateLightBounds(this,focus===null?this.litModel.parts:this.litModel.parts.filter(p=>p.level!==undefined&&Math.abs(p.level-focus)<=2));}
    // The starter's built-in camera controller runs in super.update(). Apply
    // this inspector's orbit last so it owns drag, presets, zoom and reset.
    if(!this.runtime?.walking)this.orbit.update();
    this.runtime?.update(dt);
    this.interiorLights.update(this.building);
    this.exteriorLights.update(this.building);
    setNight(this,this.building.night,this.building.model.family==='supertall');
    this.roomSwitches.update(this.building);
    updateLampBloom(this,this.building.night&&(this.building.interiorLights||this.building.roomLights.anyOn)&&this.building.separation===0);
    this.reportTime+=dt;if(this.geometryReport&&this.reportTime>1){this.reportTime=0;this.geometryReport.textContent=JSON.stringify({family:this.building.model.family,opaqueFinish:this.building.renderStatistics,shadows:this.shadowReuse});}
    if(profileStart!==undefined)this.frameProfile?.end(profileStart,{family:this.building.model.family,night:this.building.night,walking:this.runtime?.walking,level:this.building.walkingLevel,shadows:this.shadowReuse,opaqueFinish:this.building.renderStatistics});
  }
  public override destroy(): void {
    this.runtime?.destroy();
    this.controller.destroy();
    this.panel.destroy();
    this.building.destroy();
    this.interiorLights.destroy();
    this.exteriorLights.destroy();
    this.roomSwitches.destroy();
    this.geometryReport?.remove();
    this.frameProfile?.destroy();
    super.destroy();
  }
}
