import {restoreLandSurvey} from "./terrain.ts";
import {capeCentralLakeId,capeCentralParkId,capeCentralParkName} from "./capeCentralPark.ts";
import {capeWaterfrontId,capeWaterfrontName} from "./capeWaterfront.ts";
import {palmFacadeParcel,palmFacadeView} from "./palmFacadeSite.ts";
import {capeGardenCourtsView,capeGardenCourtSite} from "./capeGardenCourts.ts";
import {capeSportsId,capeSportsName} from "./capeSportsDistrict.ts";
import {gardenHeightsId} from "./capeGardenHeights.ts";
import {hasCivicInfrastructure} from "./civicInfrastructure.ts";
import type {FrameWindow} from "./framePacing.ts";
import { LandscapeAudio } from "./landscapeAudio.ts";
import {capeSideDistricts} from "./capeCoreStreets.ts";
import { Scene } from "forgeng";
import type { DirectionalLight } from "forgeng";
import type { TimeOfDay } from "./streetLighting.ts";
import cloudPanorama from "./assets/landscape/alpine-clouds.webp?url";
import skyLighting from "./assets/landscape/alpine-lighting.webp?url";

import {
  DEFAULTS,isPublishedIsland,
  type World,
  type Settings,
  type Parcel,
  type XZ,
} from "./contracts.ts";
import { WorldRenderer } from "./renderer.ts";
import {neighborhoodMaterials} from "./neighborhoodMaterials.ts";
import {loadOpening} from "./islandOpening.ts";
import {groundTransferSnapshot} from "./groundTransfers.ts";
import {loadTreesBinding,releaseTreesBinding} from "./treesAdapter.ts";
import {treeLodViewportScale} from "./forestLod.ts";
import {readSeason} from "./vegetationSeason.ts";
import { WorldCamera } from "./camera.ts";
import {whiteCityDistrictNames,whiteCityName} from "./whiteCityNames.ts";
import type {Plant} from "./planting.ts";
import {TransportMap,transportPlaces,transportPlaceLabel} from "./transportMap.ts";
import {publicSpaceId} from "./cityPavement.ts";
import {urbanPlanPlaces} from "./urbanPlanPlaces.ts";
import {coastalViews} from "./coastalHeights.ts";
import {daylight,formatSolarHour,ISLAND_LIGHT_CENTER,ISLAND_SHADOW_EXTENT,presetHours,streetShadows,streetShadowView,SUN_MAP_SIZE,SunShadowWindow,sunStateAt,type SolarState} from "./sunlight.ts";
import {exteriorNames} from "./exteriorMaterials.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import type { RenderTile } from "./geometry.ts";
const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export class NeighborhoodScene extends Scene {
  private orbit!: WorldCamera;
  private transportMap?:TransportMap;
  private landscapeAudio=new LandscapeAudio();
  private windLevel=.7;
  private season=readSeason(new URLSearchParams(location.search).get("season"));
  private canvas?:HTMLCanvasElement;
  private renderer?: WorldRenderer;
  private world?: World;
  private worker?: Worker;
  private opening?:Awaited<ReturnType<typeof loadOpening>>;
  private openingRequest?:AbortController;
  private openingView=new Float32Array(16);
  private openingDestination?:"island"|"harbor";
  private openingWidth=0;
  private openingHeight=0;
  private openingTime?:TimeOfDay;
  private closeOpening(){
    this.openingRequest?.abort();this.openingRequest=undefined;this.openingDestination=undefined;
    this.opening?.dispose();this.opening=undefined;
    delete element("viewport").dataset.opening;
  }
  openingNeedsDraw(){
    if(!this.opening || !this.canvas)return false;
    const m=this.camera.viewProjectionMatrix;
    if(!this.opening.dirty && this.openingTime===this.time && this.openingWidth===this.canvas.clientWidth &&
      this.openingHeight===this.canvas.clientHeight && m.every((v,i)=>v===this.openingView[i]))return false;
    this.opening.update(m,treeLodViewportScale*(this.canvas.clientHeight||720),this.time==="dusk"?5:2.5);
    this.openingView.set(m);this.openingTime=this.time;
    this.openingWidth=this.canvas.clientWidth;this.openingHeight=this.canvas.clientHeight;
    return true;
  }
  private revision = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private ferryLabel="";
  private abort = new AbortController();
  private uploadMs = 0;
  private sun?:DirectionalLight;
  private shadowWindow=new SunShadowWindow();
  private streetCascades=false;
  private time:TimeOfDay="day";
  private sunHour=presetHours.day;
  private solar:SolarState=sunStateAt(presetHours.day);
  private sunPlaying=false;
  private clearAir=true;
  constructor() {
    super("neighborhood");
    this.usesSkybox = true;
  }
  protected override setupCamera() {
    this.orbit = new WorldCamera(this.camera);
  }
  public override async create() {
    await this.getRenderApi().Experience.apply("ForgeDefault", {
      lightingPreset: null,
      environment: {
        mode: "cpu-prebaked-day-sky",
        iblIntensity: 0.38,
        skyboxEnabled: true,
      },
      shadows: {
        enabled: true,
        quality: 2,
        filterMode: "PCF",
        cascadeCount: 1,
        primaryShadowOnly: true,
        stableDirectionalShadowPath: true,
      },
      postFx: {
        bloomEnabled: false,
        saturation: 1.045,
        toneExposure: 1,
        outputGamma: 2.2,
      },
    });
    // The 3.4.2 runtime also exposes the photographic environment path used in Formula 3D.
    const lighting = this.getRenderApi().Lighting as typeof this.engine.Lighting & {
      loadEnvironmentMap(url:string):Promise<void>;
      setSkyboxUseFallback(enabled:boolean):void;
      setSkyboxIntensity(value:number):void;
      setIBLIntensity(value:number):void;
    };
    try {
      const response = await fetch(cloudPanorama);
      if (!response.ok) throw new Error("Sky panorama: "+response.status);
      const image = await createImageBitmap(await response.blob(),{colorSpaceConversion:"none"});
      try {
        await lighting.loadEnvironmentMap(new URL(skyLighting, location.href).href);
        const engine = this.getEngine() as typeof this.engine & {
          getIBLManager():{uploadEquirectEnvTexture(device:GPUDevice,image:ImageBitmap,url:string,synthetic:boolean):void};
        };
        engine.getIBLManager().uploadEquirectEnvTexture(engine.getDevice(),image,cloudPanorama,false);
        lighting.setSkyboxUseFallback(false);
        lighting.setSkyboxIntensity(0.85);
        lighting.setIBLIntensity(0.72);
      } finally { image.close(); }
    } catch (error) {
      lighting.applyCpuPrebakedDaySkyIbl();
      console.warn("Photographic sky unavailable",error);
    }
    // The water compositor does not supply depth for the outer ocean. Use the
    // materials' baked sky occlusion and the sun map across this landscape.
    this.getRenderApi().PostFx.enableAmbientOcclusion(false)
      .enableScreenSpaceReflections(false)
      .enableScreenSpaceGi(false)
      .enableContactShadows(false);
    const shadowDistance=ISLAND_SHADOW_EXTENT+1250;
    const shadows=this.getRenderApi().lightingSettings.shadows;
    shadows.resolution=SUN_MAP_SIZE;
    shadows.bias=.000012;
    shadows.slopeScaleBias=.00012;
    shadows.normalBias=.0005;
    shadows.cascadeSplitLambda=0;
    shadows.cascadeSplitRatios=[streetShadows.near/streetShadows.far,.45,.8];
    shadows.cascadeBlendDistance=streetShadows.blend;
    shadows.setCascadeCoverageDistance(streetShadows.far);
    // The near cascade also receives shadows from hills and towers upstream.
    Object.assign(shadows,{directionalCasterReach:streetShadows.upstream});
    this.sun=this.add.directionalLight({
      direction:[...daylight.day.direction],color:[...daylight.day.sun],intensity:daylight.day.intensity,
      target:ISLAND_LIGHT_CENTER,autoUpdateTarget:false,autoExtent:false,
      shadowExtent:ISLAND_SHADOW_EXTENT,shadowMapSize:SUN_MAP_SIZE,
      shadowNear:1,shadowFar:shadowDistance*2,shadowDistance,
    });
    this.getRenderApi().updateShadowSettings();
    const requestedTime=new URLSearchParams(location.search).get("time");
    const initialTime=requestedTime==="night"||requestedTime==="dusk"?requestedTime:"day";
    element<HTMLSelectElement>("daylight").value=initialTime;
    this.setTime(initialTime);
    this.canvas=element<HTMLCanvasElement>("game");
    this.orbit.attach(this.canvas);
    this.bindUI();
    this.requestGeneration(0);
  }
  private setTime(time:TimeOfDay) {
    this.setSunHour(presetHours[time]);
  }
  private setSunHour(rawHour:number) {
    if(!this.sun) return;
    const solar=sunStateAt(rawHour);
    const modeChanged=solar.mode!==this.time;
    this.sunHour=solar.hour;
    this.solar=solar;
    this.time=solar.mode;
    const api=this.getRenderApi();
    const environment=api.Lighting as typeof api.Lighting & {
      setSkyboxIntensity(value:number):void;setIBLIntensity(value:number):void;
      configureShadows(settings:{primaryShadowOnly:boolean;maxShadowLights:number}):void;
    };
    this.setAir();
    environment.setSkyboxIntensity(solar.background);
    environment.setIBLIntensity(solar.ibl);
    api.setAmbientLight(solar.sky[0],solar.sky[1],solar.sky[2],solar.ambient);
    this.sun.setDirection(solar.direction[0],solar.direction[1],solar.direction[2]);
    this.sun.color.set(solar.sun);
    this.sun.intensity=solar.intensity;
    this.sun.update();
    api.lightingSettings.shadows.softness=.55;
    api.lightingSettings.shadows.strength=solar.shadowStrength;
    if(modeChanged){
      environment.configureShadows({primaryShadowOnly:solar.mode==="day",maxShadowLights:solar.mode==="day"?1:2});
    }
    api.updateShadowSettings();
    this.renderer?.setSunDirection(solar.direction);
    this.renderer?.setTime(solar.mode);
    this.syncSunUI();
  }
  private syncSunUI() {
    const slider=document.getElementById("sun-hour") as HTMLInputElement|null;
    if(slider && Math.abs(Number(slider.value)-this.sunHour)>.01) slider.value=this.sunHour.toFixed(2);
    const readout=document.getElementById("sun-readout");
    if(readout) readout.textContent=`${formatSolarHour(this.sunHour)} · ${this.solar.label}`;
    const icon=document.getElementById("sun-icon");
    if(icon) icon.textContent=this.solar.mode==="night"?"🌙":this.solar.mode==="dusk"?"🌅":"☀";
    const select=document.getElementById("daylight") as HTMLSelectElement|null;
    if(select && select.value!==this.time) select.value=this.time;
  }
  private setAir() {
    const {solar,clearAir}=this;
    const air={color:[...solar.fog],density:clearAir?solar.fogDensityClear:solar.fogDensityHazy};
    const atmosphere=this.getEngine() as typeof this.engine & {Atmosphere:{setFog(v:{
      enabled:boolean;color:number[];density:number;aerialPerspectiveStrength:number}):void}};
    atmosphere.Atmosphere.setFog({...air,enabled:true,aerialPerspectiveStrength:0});
  }
  private settings(): Settings {
    return {
      ...DEFAULTS,
      seed: element<HTMLInputElement>("seed").value,
      relief: Number(element<HTMLInputElement>("relief").value),
      water: Number(element<HTMLInputElement>("water").value),
      density: Number(element<HTMLInputElement>("density").value),
      maxRoadGrade: Number(element<HTMLInputElement>("grade").value) / 100,
    };
  }
  private bindUI() {
    const signal = this.abort.signal;
    const visibility=element<HTMLSelectElement>("visibility");
    visibility.addEventListener("change",()=>{
      this.clearAir=visibility.value==="clear";
      this.setAir();
    },{signal});
    const season=element<HTMLSelectElement>("season");
    season.value=this.season;
    season.addEventListener("change",()=>{
      this.season=readSeason(season.value);
      const update=this.renderer?.setSeason(this.season) ?? this.opening?.setSeason(this.season);
      void update?.catch(error=>console.warn("Promena godišnjeg doba nije primenjena",error));
    },{signal});
    const daylight=element<HTMLSelectElement>("daylight");
    daylight.addEventListener("change",()=>{
      this.sunPlaying=false;
      const playBtn=document.getElementById("sun-play");
      if(playBtn){playBtn.setAttribute("aria-pressed","false");playBtn.textContent="▶";}
      this.setTime(daylight.value as TimeOfDay);
      if(this.orbit.walking) element("game").focus({preventScroll:true});
    },{signal});
    const sunControl=document.getElementById("sun-control");
    if(sunControl){
      for(const evt of ["pointerdown","mousedown","wheel"] as const){
        sunControl.addEventListener(evt,e=>e.stopPropagation(),{signal});
      }
    }
    const sunSlider=document.getElementById("sun-hour") as HTMLInputElement|null;
    const sunPlay=document.getElementById("sun-play") as HTMLButtonElement|null;
    const stopSunPlay=()=>{
      if(!this.sunPlaying)return;
      this.sunPlaying=false;
      if(sunPlay){sunPlay.setAttribute("aria-pressed","false");sunPlay.textContent="▶";}
    };
    sunSlider?.addEventListener("input",()=>{
      stopSunPlay();
      this.setSunHour(Number(sunSlider.value));
    },{signal});
    for(const btn of document.querySelectorAll<HTMLButtonElement>("[data-sun-hour]")){
      btn.addEventListener("click",()=>{
        stopSunPlay();
        this.setSunHour(Number(btn.dataset.sunHour));
        if(this.orbit.walking) element("game").focus({preventScroll:true});
      },{signal});
    }
    sunPlay?.addEventListener("click",()=>{
      this.sunPlaying=!this.sunPlaying;
      sunPlay.setAttribute("aria-pressed",String(this.sunPlaying));
      sunPlay.textContent=this.sunPlaying?"❚❚":"▶";
    },{signal});
    const sound=element<HTMLInputElement>("landscape-sound");
    const syncSound=()=>this.landscapeAudio.setWalking(this.orbit.walking && !this.orbit.ridingFerry && !this.orbit.ridingTrain && !this.orbit.drivingMotorway && sound.checked && !document.hidden);
    document.addEventListener("visibilitychange",syncSound,{signal});
    sound.addEventListener("change",syncSound,{signal});
    const wind = element<HTMLInputElement>("wind");
    wind.addEventListener("input", () => {
      element("wind-value").textContent=wind.value+"%";
      this.windLevel=Number(wind.value)/100;
      this.renderer?.setWind(this.windLevel);
    },{signal});
    for (const id of ["seed", "relief", "water", "density", "grade"])
      element(id).addEventListener(
        "input",
        () => {
          element("relief-value").textContent = Number(
            element<HTMLInputElement>("relief").value,
          ).toFixed(2);
          element("water-value").textContent =
            Number(element<HTMLInputElement>("water").value).toFixed(2) + " m";
          element("density-value").textContent =
            element<HTMLInputElement>("density").value;
          element("grade-value").textContent =
            element<HTMLInputElement>("grade").value + "%";
          this.requestGeneration();
        },
        { signal },
      );
    element("regenerate").addEventListener(
      "click",
      () => this.requestGeneration(0),
      { signal },
    );
    for (const box of document.querySelectorAll<HTMLInputElement>(
      "[data-layer]",
    ))
      box.addEventListener(
        "change",
        () => {
          if (this.renderer) {
            this.renderer.layers[
              box.dataset.layer as keyof WorldRenderer["layers"]
            ] = box.checked;
            this.renderer.show();
          }
        },
        { signal },
      );
    element("trail-view").addEventListener("click",()=>{
      this.orbit.focusTrail();
      this.syncWalking();
    },{signal});
    element("mountain-view").addEventListener("click",()=>{
      this.orbit.focusMountain();
      this.syncWalking();
    },{signal});
    element("road-view").addEventListener("click",()=>{
      this.orbit.focusRegionalRoad();
      this.syncWalking();
    },{signal});
    const settlements=element<HTMLSelectElement>("settlement");
    this.transportMap=new TransportMap((id,block,address)=>{
      if(address){
        settlements.value=address.district==="garden-villas"?capeWaterfrontId:address.district;
        this.orbit.focusStreetAddress(address);
        this.syncWalking();
        return;
      }
      settlements.value=id;
      settlements.dispatchEvent(new Event("change",{bubbles:true}));
      if(block)this.orbit.focusPlanBlock(id,block);
    },signal,()=>this.orbit.destination);
    element("harbor-view").addEventListener("click",()=>{
      if(this.opening){this.openingDestination="harbor";this.orbit.openHarbor(this.opening.frame);this.syncWalking();return;}
      if(this.orbit.focusHarbor("harbor")){settlements.value="harbor";this.syncWalking();}
    },{signal});
    element("coastal-heights-view").addEventListener("click",()=>{
      settlements.value="coastal-heights";
      settlements.dispatchEvent(new Event("change"));
    },{signal});
    const useTransport=()=>{
      if(this.orbit.useCivicLift())return;
      const now=performance.now()/1000;
      if(this.orbit.useTrain(now)){
        if(this.orbit.destination?.startsWith("rail-"))settlements.value=this.orbit.destination;
        this.syncWalking();return;
      }
      this.orbit.useFerry(now);
      const id=this.orbit.destination;
      if(id==="ferry"||id==="quay"||id==="terrace-quay")settlements.value=id;
      this.syncWalking();
    };
    element("ferry-action").addEventListener("click",useTransport,{signal});
    element("motorway-camera").addEventListener("click",()=>{
      this.orbit.toggleMotorwayCamera();
      this.syncWalking();
    },{signal});
    document.addEventListener("keydown",e=>{
      if(e.code==="KeyE" && !e.repeat && this.orbit.walking && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement))useTransport();
    },{signal});
    settlements.addEventListener("change",()=>{const id=settlements.value;if(this.orbit.focusTransportPlace(id)||this.orbit.focusHarbor(id)||this.orbit.focusPublicSpace(id)||this.orbit.focusFoliage(id)){this.syncWalking();return;}
      if(id==="boulevard"||id==="headwater"||id==="frontage"||id==="civic-square"||id==="civic-garden"||id==="civic-station"||id==="city-hall"||id==="commerce-house"||id==="market-hall")this.orbit.focusAtEyeLevel(id);
      else if(id==="shore")this.orbit.focusBeach();
      else if(id==="dry"||id==="tropical")this.orbit.focusClimate(id);
      else if(id&&!this.orbit.focusRoadView(id))this.orbit.focusSettlement(id);this.syncWalking();},{signal});
    element("city").addEventListener("click",()=>{
      const center=this.world?.region?.center;
      if(center){this.orbit.focus(center[0],center[2],"city");this.orbit.yaw=-.72;this.orbit.pitch=.48;this.orbit.target[1]+=15;this.orbit.distance=385;this.syncWalking();}
    },{signal});
      element("river-view").addEventListener("click",()=>{
        this.orbit.focusRiver();
        this.syncWalking();
      },{signal});
      element("overview").addEventListener(
      "click",
      () => {
        if(this.opening){this.openingDestination="island";this.orbit.openIsland();}
        else this.orbit.home(true);
        this.syncWalking();
      },
      { signal },
    );
    element("neighborhood").addEventListener(
      "click",
      () => {
        this.orbit.home();
        this.syncWalking();
      },
      { signal },
    );
    element("walk").addEventListener(
      "click",
      () => {
        this.orbit.walk(!matchMedia("(pointer: coarse)").matches);
        this.syncWalking();
      },
      { signal },
    );
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-step]")) {
      const key = button.dataset.step!;
      button.addEventListener("pointerdown", event => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.orbit.keys.add(key);
      }, {signal});
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
        button.addEventListener(name, () => this.orbit.keys.delete(key), {signal});
    }
  }
  private syncWalking() {
    this.landscapeAudio.setWalking(this.orbit.walking && !this.orbit.ridingFerry && !this.orbit.ridingTrain && !this.orbit.drivingMotorway && element<HTMLInputElement>("landscape-sound").checked && !document.hidden);
    element("walk").classList.toggle("active", this.orbit.walking);
    element("walk-pad").hidden = (!this.world && !this.opening) || this.orbit.ridingFerry || this.orbit.ridingTrain || this.orbit.drivingMotorway;
    element("flight-height").hidden = element("walk-pad").hidden || this.orbit.walking;
    const motorwayCamera=element<HTMLButtonElement>("motorway-camera");
    motorwayCamera.hidden=!this.orbit.motorwayRider;
    motorwayCamera.textContent=this.orbit.motorwayChase?"Pogled s mesta vozača":"Pogled iza auta";
    if(this.orbit.drivingMotorway){
      this.showMotorwaySpeed();
      return;
    }
    if(this.orbit.ridingFerry){
      element("hint").textContent="Pogled sa palube · Iskrcavanje na pristaništu";
      return;
    }
    if(this.orbit.ridingTrain){
      element("hint").textContent="Pogled iz voza · Iskrcavanje na stanici";
      return;
    }
    if (matchMedia("(pointer: coarse)").matches) {
      element("hint").textContent = this.orbit.walking
        ? "Strelice za hodanje · Prevuci za pogled"
        : "Strelice za kretanje · Gore i Dole za visinu · Prevuci za pogled";
      return;
    }
    element("hint").textContent = this.orbit.walking
      ? "WASD · Shift trčanje · Razmak skok · C čučanj · Miš pogled · Esc oslobađa miš"
      : "WASD za kretanje · E gore, Q dole · Shift za brži let · Prevuci za pogled";
  }
  private showMotorwaySpeed(){
    const hint=element("hint");
    const look=this.orbit.motorwayChase?"":" · Prevuci za pogled";
    const text=`${this.orbit.motorwayRideLabel} · ${this.orbit.motorwaySpeed} km/h${look} · Izaberi drugo odredište za kraj vožnje`;
    if(hint.textContent!==text)hint.textContent=text;
  }
  private requestGeneration(delay = 180) {
    document.dispatchEvent(new Event("world-generating"));
    this.closeOpening();
    this.syncWalking();
    this.revision++;
    const revision = this.revision;
    this.worker?.terminate();
    this.worker = undefined;
    clearTimeout(this.timer);
    const query=new URLSearchParams(location.search);
    const view=query.get("view");
    const cityOpening=!view || view==="cape-core";
    const roadLabel=view==="drive-white-city"?"White City · vožnja do tornja":
      view==="tunnel"?"A1 · ulaz u tunel":view==="bridge"?"A1 · most preko zaliva":
      view==="drive"||view?.startsWith("drive-")?"A1 · panoramska vožnja":"";
    const loadingText=(progress:string)=>roadLabel?roadLabel+" · "+progress:progress;
    element("status").textContent = "Generisanje novog sveta…";
    if (!this.world) element("loading").textContent = loadingText("Generisanje ostrva na uređaju…");
    this.timer = setTimeout(() => {
      if (this.disposed) return;
      const worker = new Worker(
        new URL("./generation.worker.ts", import.meta.url),
        { type: "module" },
      );
      this.worker = worker;
      worker.onerror = (e) => {
        if (revision === this.revision && !this.disposed)
          this.reportError(e.message);
      };
      const models:NonNullable<World["region"]>["models"]=[];
      let plan:World|undefined,protection:Parameters<typeof this.orbit.fit>[6];
      worker.onmessage = async (e) => {
        if (revision !== this.revision || this.disposed) return;
        if(e.data.requestTransfers && presetUrl){
          const port=e.ports[0];
          port.postMessage(groundTransferSnapshot(new URL(presetUrl)));port.close();
          return;
        }
        if(e.data.plan){plan=e.data.plan;return;}
        if(e.data.protection){protection=e.data.protection;return;}
        if(e.data.model){models[e.data.index]=e.data.model;return;}
        if(e.data.progress){
          if(!this.opening)element("status").textContent=e.data.progress;
          if(!this.world)element("loading").textContent=loadingText(e.data.progress);
          return;
        }
        worker.terminate();
        if (e.data.error) {
          this.reportError(e.data.error);
          return;
        }
        if(!plan){this.reportError("Nedostaje plan ostrva");return;}
        const world = plan,
          tiles = e.data.tiles as RenderTile[],
          surfaces = e.data.surfaces as PackedSurfaces,
          next = new WorldRenderer(query.get("finish")!=="original",this.season),
          started = performance.now();
        world.timings=e.data.timings;
        performance.mark("obala-worker-ground",{detail:{source:e.data.groundSource,timings:world.timings}});
        if(world.region)world.region.models=models;
        if(!this.opening)element("status").textContent = "Priprema 3D prikaza…";
        if (!this.world) element("loading").textContent = loadingText("Učitavanje zgrada, vode i vegetacije…");
        try {
          restoreLandSurvey(world.settings,e.data.survey);
          if(!this.world){
            this.transportMap?.setWorld(world,e.data.geology);
            this.transportMap?.enableTravel(false);
            if(query.get("view")==="network")this.transportMap?.open(query.get("route"));
            if(query.get("view")==="plan")this.transportMap?.openPlan(query.get("feature"));
          }
          if (
            !(await next.build(
              this,
              world,
              tiles,
              surfaces,
              () => revision === this.revision && !this.disposed,
              e.data.fences,
              e.data.finishes,
              e.data.plants,
              e.data.cover, e.data.geology,e.data.waterMesh,query.get("view")??undefined,
              presetUrl && isPublishedIsland(settings)?new URL("island-reflection.bin",presetUrl):undefined,
              e.data.walkGrid,
            ))
          )
            return;
          if (revision !== this.revision || this.disposed) {
            next.destroy();
            return;
          }
          for (const box of document.querySelectorAll<HTMLInputElement>(
            "[data-layer]",
          ))
            next.layers[box.dataset.layer as keyof WorldRenderer["layers"]] =
              box.checked;
          const openingDestination=this.openingDestination;
          const avenue=this.opening?.spawn;
          const resumeFlight=this.opening ? this.orbit.retainFlight() : undefined;
          this.closeOpening();
          const old = this.renderer;
          this.renderer = next;
          next.activate();
          void next.setSeason(this.season).catch(error=>console.warn("Promena godišnjeg doba nije primenjena",error));
          this.world = world;
          this.landscapeAudio.setRoads([...world.roads,...world.region?.roads??[]]);
          next.setWind(Number(element<HTMLInputElement>("wind").value)/100);
          next.setSunDirection(this.solar.direction);
          next.setTime(this.time);
          old?.destroy();
          this.uploadMs = performance.now() - started;
          this.orbit.fit(world, next.terrain, e.data.plants,tiles,surfaces,e.data.walkGrid,protection);
          next.setRoadLightSolids(this.orbit.roadLightSolids);
          this.orbit.railPassenger=next.railPassenger;
          this.orbit.motorwayTraffic=next.motorwayTraffic;
          this.transportMap?.setWorld(world,e.data.geology);
          this.transportMap?.enableTravel(true);
          element<HTMLButtonElement>("mountain-view").disabled=world.region?.lookoutTrailIndex===undefined;
          const menu=element<HTMLSelectElement>("settlement");
          const places=world.region?.settlements??[];
          menu.replaceChildren(new Option("Izaberi naselje",""),...places.map(p=>new Option(p.id==="cape"?whiteCityName:p.name,p.id)));
          if(hasCivicInfrastructure(world)){
            menu.add(new Option(whiteCityName+" · "+whiteCityDistrictNames["cape-core"],"cape-core"),1);
            menu.add(new Option(whiteCityDistrictNames["cape-core-north"],"cape-core-north"));
            menu.add(new Option(whiteCityDistrictNames["cape-crown"],"cape-crown"));
            menu.add(new Option("Cape Crown Avenues","cape-crown-avenues"));
            menu.add(new Option(whiteCityDistrictNames["cape-west-quarter"],"cape-west-quarter"));
            for(const {label,id} of capeSideDistricts)menu.add(new Option(label,id));
            menu.add(new Option(whiteCityDistrictNames["cape-core-east"],"cape-core-east"));
            menu.add(new Option(whiteCityDistrictNames["cape-core-south"],"cape-core-south"));
            menu.add(new Option("City Centre · Passage","cape-core-passage"),2);
            menu.add(new Option("City Centre · Rear Street","cape-core-rear"),3);
            menu.add(new Option("City Centre · Building Entrance","cape-core-courtyard"),4);
            if(!world.region?.capeCorePreview)menu.add(new Option("Civic Square","civic-square"),1);
            menu.add(new Option(world.region?.capeCorePreview?"City Centre · Rear Tower":"Garden Hillside","civic-garden"),2);
            menu.add(new Option(whiteCityName+" Station","civic-station"),3);
            menu.add(new Option("Civic Quarter","cape-civic-centre"),4);
          }
          if(world.region?.civicBuildingsPrepared){
            if(!world.region.capeCorePreview)menu.add(new Option("City Hall","city-hall"),2);
            menu.add(new Option(world.region.capeCorePreview?"City Centre · South Tower":"Market Hall","market-hall"),3);
            menu.add(new Option(world.region.capeCorePreview?"Commerce Tower":"Commerce House","commerce-house"),4);
          }
          if(world.region?.peninsulaBlocks?.length)menu.add(new Option("Južno poluostrvo · panorama","peninsula"),1);
          const neighborhoods=places.flatMap(p=>(p.neighborhoods??[]).filter(n=>n.id!==p.id));
          for(const ward of neighborhoods)menu.add(new Option(ward.name,ward.id));
          const cityViews=world.region?urbanPlanPlaces(world.region).map(p=>[p.id as string,p.name]):[];
          if(world.region?.vipCoast)cityViews.push(...Object.entries(coastalViews));
          const drains=world.region?.transit?.drainage?.branches??[];
          if(drains.length){
            cityViews.push(["canal","Kišni kanal · slivnici i baseni"]);
            drains.forEach((_,i)=>cityViews.push(["canal-outlet-"+(i+1),"Obalni ispust "+(i+1)]));
          }
          for(const [key,title] of cityViews)menu.add(new Option(title,key));
          for(const {publicView:v} of world.region?.civicBlocks??[]){
            if(!v||v.kind==="square"&&v.district!=="cape"&&v.district!=="terraces")continue;
            const title=v.kind==="square"?"Gradski skver":v.kind==="passage"?"Avenija ispod nathodnika":"Park · uspon na nathodnik";
            menu.add(new Option(title+" · "+(v.district==="cape"?"Rt":"Terase"),publicSpaceId(v)));
          }
          element("harbor-view").hidden=!world.region?.ferry;
          element("coastal-heights-view").hidden=!world.region?.vipCoast;
          if(world.region?.ferry){
            menu.add(new Option("Dva grada · panorama zaliva","harbor"));
            menu.add(new Option("Pristanište · "+whiteCityName,"quay"));
            menu.add(new Option("Pristanište · Grad na terasama","terrace-quay"));
            menu.add(new Option("Putnički brod · pogled sa palube","ferry"));
          }
          for(const [key,title] of [["dry","Sušni predeo"],["tropical","Tropska nizija"]] as const)
            if(world.region?.climates?.[key])menu.add(new Option(title,key));
          const vegetation=document.createElement("optgroup");
          vegetation.label="Vegetacija";
          if(world.region?.climates?.tropical && e.data.plants.some((p:Plant)=>p.kind==="palm"))
            vegetation.append(new Option("Palme tropske nizije","palm-grove"));
          if(e.data.plants.some((p:Plant)=>p.kind==="willow"))vegetation.append(new Option("Vrba kraj vode","willow-bank"));
          if(world.region?.meadow)vegetation.append(new Option("Planinska livada","meadow-grass"));
          if(vegetation.children.length)menu.append(vegetation);
          for(const [key,title] of [["drive","A1 · panoramska vožnja"],["ring","Ostrvski autoput"],["interchange","Petlja i nadvožnjak"],["a4-west","A1 / A4 · Zapadna petlja"],["a4-east","A1 / A4 · Istočna petlja"],["bridge","Most na obilaznici"],["tunnel","Portal tunela"]] as const)
            if(this.orbit.roadDestinations[key])menu.add(new Option(title,key));
          if(next.motorwayTraffic?.canRideEntry)menu.add(new Option("A1 · uključivanje kod Bulevara zaliva","drive-entry"));
          if(next.motorwayTraffic?.canRideExit)menu.add(new Option("A1 · izlaz ka Bulevaru zaliva","drive-exit"));
          if(next.motorwayTraffic?.canRideCity)menu.add(new Option("White City · most, stadion, stanica i toranj","drive-white-city"));
          for(const place of transportPlaces(world).filter(p=>p.kind!=="city"))menu.add(new Option(transportPlaceLabel(place),place.id));
          if(world.region?.islandRail?.lines.some(line=>line.structures?.includes("formation")))
            menu.add(new Option("R1 · otvorena pruga","rail-line"));
          if(places.some(p=>p.id==="cape"))menu.add(new Option("Poslovni centar · kule","skyline"));
          if(this.orbit.hasUrbanCourts)menu.add(new Option("Uličica kroz gradski blok","urban-court"));
          if(world.region?.transit)menu.add(new Option("Železnička stanica i kanal","transit"));
          if(world.region?.peninsulaLake)menu.add(new Option("Peninsula Lake","lake-park"));
          if(world.region?.capeCentralPark)menu.add(new Option(capeCentralParkName,capeCentralParkId));
          if(world.region?.capeCentralPark)menu.add(new Option(capeCentralParkName+" · Lake",capeCentralLakeId));
          if(world.region?.capeSportsDistrict)menu.add(new Option(capeSportsName,capeSportsId));
          if(world.region?.capeWaterfront){
            menu.add(new Option(capeWaterfrontName,capeWaterfrontId));
            menu.add(new Option("Palm Avenue · sa šetališta","palm-avenue"));
            if(world.region.sites.some(site=>site.civicParcel===palmFacadeParcel))
              menu.add(new Option("Palm Avenue · fasada",palmFacadeView));
            if(world.region.sites.some(capeGardenCourtSite))
              menu.add(new Option("Garden Drive · stambeni blokovi",capeGardenCourtsView));
          }
          if(world.region?.capeGardenHeights)menu.add(new Option(whiteCityDistrictNames[gardenHeightsId],gardenHeightsId));
          if(this.orbit.beach)menu.add(new Option("Talasi na obali","shore"));
          if(world.region?.streetFixtures?.stops.length || world.region?.streetFixtures?.signals.length)menu.add(new Option("Bulevar · sa trotoara","boulevard"));
          if(places.some(p=>p.id==="cape") && world.region?.models.some(m=>m.family==="house" && m.floors===1))
            menu.add(new Option("Kuća · pogled sa ulice","frontage"));
          if(next.terrain.landscape.channels.length)menu.add(new Option("Planinski potok","headwater"));
          menu.disabled=menu.options.length<2;
          const requested=openingDestination??query.get("view");
          const streetAddress=requested?.startsWith("address-")?this.transportMap?.findAddress(requested):undefined;
          const destination=requested==="cape-core-west"?"cape-core-north":
            requested&&!requested.startsWith("address-")?requested:
              world.region?.capeCorePreview?"cape-core":world.region?.ferry?"harbor":"cape";
          if(cityViews.some(([id])=>id===destination)){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination==="peninsula" && world.region?.peninsulaBlocks?.length){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination==="lake-park"&&world.region?.peninsulaLake){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination===capeCentralParkId&&world.region?.capeCentralPark){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination===capeCentralLakeId&&world.region?.capeCentralPark){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination===capeSportsId&&world.region?.capeSportsDistrict){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination===capeWaterfrontId&&world.region?.capeWaterfront){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination===gardenHeightsId&&world.region?.capeGardenHeights){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(destination==="urban-court"&&this.orbit.hasUrbanCourts){this.orbit.focusSettlement(destination);menu.value=destination;}
          if(this.orbit.focusHarbor(destination)||this.orbit.focusPublicSpace(destination)||this.orbit.focusFoliage(destination))menu.value=destination;
          if(destination==="dry"||destination==="tropical"){this.orbit.focusClimate(destination);menu.value=destination;}
          if(places.some(p=>p.id===destination)||neighborhoods.some(n=>n.id===destination)||destination==="transit"&&world.region?.transit||destination==="skyline"&&places.some(p=>p.id==="cape")){this.orbit.focusSettlement(destination);menu.value=destination;}
          const km=query.get("km")?.trim();
          if(this.orbit.focusRoadView(destination,km?Number(km):undefined))menu.value=destination;
          if(this.orbit.focusTransportPlace(destination))menu.value=destination;
          if(destination==="network")this.orbit.home(true);
          if(destination==="island")this.orbit.home(true);
          if(destination==="shore" && this.orbit.beach){this.orbit.focusBeach();menu.value=destination;}
          if((destination==="boulevard"||destination==="headwater"||destination==="frontage"||destination==="civic-square"
            ||destination==="civic-garden"||destination==="civic-station"||destination==="city-hall"||destination==="commerce-house"||destination==="market-hall")
            &&this.orbit.focusAtEyeLevel(destination))menu.value=destination;
          if(destination==="forest")this.orbit.focusTrail();
          if(query.get("view")==="river")this.orbit.focusRiver();
          if(query.get("view")==="mountain")this.orbit.focusMountain();
          if(query.get("view")==="rock"){
            const x=Number(query.get("x")??NaN),z=Number(query.get("z")??NaN);
            this.orbit.focusRock(Number.isFinite(x)&&Number.isFinite(z)?[x,z]:undefined,
              Number(query.get("yaw")??NaN),Number(query.get("distance")??NaN));
          }
          if(streetAddress){
            this.orbit.focusStreetAddress(streetAddress);
            menu.value=streetAddress.district==="garden-villas"?capeWaterfrontId:streetAddress.district;
          }else if(query.has("block")){
            const coords=query.get("block")!.split(",").map(Number);
            if(coords.length>=6&&coords.length<=128&&coords.length%2===0&&coords.every(Number.isFinite)){
              const polygon:XZ[]=[];
              for(let i=0;i<coords.length;i+=2)polygon.push([coords[i],coords[i+1]]);
              this.orbit.focusPlanBlock(destination,polygon);
            }
          }
          if(avenue && !openingDestination && !query.get("view")){this.orbit.openAvenue(avenue);menu.value=world.region?.capeCorePreview?"cape-core":"cape";}
          resumeFlight?.();
          this.orbit.update(0);
          this.syncWalking();
          this.showParcels(world);
          document.dispatchEvent(new Event("world-ready"));
          element("loading").textContent = "";
          element("status").textContent =
            `${world.parcels.filter((p) => p.validation.accepted).length} parcela · ${world.buildings.filter((b) => b.family === "house").length} kuća · ${world.buildings.filter((b) => b.family === "shed").length} pomoćnih objekata · Ostrvo: ${world.region?.sites.length ?? 0} gradskih i prigradskih zgrada` +
            (world.warnings.length ? " · " + world.warnings.join(" ") : "");
        } catch (error) {
          next.destroy();
          if (revision === this.revision && !this.disposed)
            this.reportError(
              error instanceof Error ? error.message : String(error),
            );
        }
      };
      const presetUrl=!new URLSearchParams(location.search).has("fresh")?new URL(import.meta.env.BASE_URL+"island-plan.bin",document.baseURI).href:undefined;
      const settings=this.settings();
      if(!this.world && cityOpening && presetUrl && isPublishedIsland(settings) && typeof DecompressionStream!=="undefined"){
        const controller=this.openingRequest=new AbortController();
        void loadOpening(this,new URL("island-overview.bin",presetUrl),controller.signal,true,pose=>{
          if(controller.signal.aborted)return;
          this.orbit.openAvenue(pose);this.orbit.update(0);
        },this.season).then(opening=>{
          if(controller.signal.aborted || this.disposed || revision!==this.revision || this.world){opening.dispose();return;}
          this.opening=opening;this.openingTime=undefined;
          void opening.setSeason(this.season).catch(error=>console.warn("Promena godišnjeg doba nije primenjena",error));
          element("harbor-view").hidden=false;
          element("status").textContent="Centar grada · Slobodan let";
          element("viewport").dataset.opening="true";
          this.syncWalking();
          document.dispatchEvent(new Event("island-overview-ready"));
        }).catch(()=>{controller.abort();});
      }
      worker.postMessage({revision,settings,presetUrl,pageTransfers:true});
      if(!this.world)void Promise.allSettled([neighborhoodMaterials(this),loadTreesBinding(this)]);
    }, delay);
  }
  private reportError(message: string) {
    if(!this.world){this.closeOpening();this.syncWalking();}
    element("status").textContent = message;
    if (!this.world) element("loading").textContent = message;
  }
  private showParcels(world: World) {
    const list = element("plots");
    list.replaceChildren();
    element("plot-count").textContent =
      `${world.parcels.filter((p) => p.validation.accepted).length} / ${world.parcels.length}`;
    element("plot-detail").hidden = true;
    world.parcels.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = String(i + 1).padStart(2, "0");
      b.title = p.validation.accepted
        ? p.use === "green"
          ? "Zajednička zelena površina"
          : p.id
        : p.validation.reasons.join("; ");
      b.className = !p.validation.accepted
        ? "rejected"
        : p.use === "green"
          ? "green"
          : "";
      b.onclick = () => this.inspect(p, i + 1);
      list.append(b);
    });
  }
  private inspect(p: Parcel, index: number) {
    const panel = element("plot-detail");
    panel.hidden = false;
    panel.replaceChildren();
    const close = document.createElement("button");
    close.textContent = "×";
    close.onclick = () => (panel.hidden = true);
    const title = document.createElement("strong");
    title.textContent = `Parcela ${String(index).padStart(2, "0")}`;
    panel.append(close, title);
    const house = this.world?.buildings.find(b => b.parcelId === p.id && b.family === "house");
    const forms: Record<string,string> = {
      rectangle: "Pravougaona osnova", l: "Osnova sa bočnim krilom",
      u: "Osnova sa dva krila", wide: "Široka osnova",
    };
    const paragraphs = [
      p.validation.accepted
        ? p.use === "green"
          ? "Zajednička zelena površina"
          : `Porodična kuća · ${p.rules.floors} etaža · potkrovlje · ${p.rules.basement ? "podrum" : "bez podruma zbog nivoa vode"}`
        : "ODBIJENA: " + p.validation.reasons.join("; "),
      `ID: ${p.id}`,
      `Seed zgrade: ${p.buildingSeed}`,
      ...(house ? [`${forms[house.form]} · otklon od pravca parcele ${Math.round((house.yaw-p.coordinates.yaw)*180/Math.PI)}°`] : []),
      ...(house ? [`Fasada · ${exteriorNames[house.materials.facade]}`, `Krov · ${exteriorNames[house.materials.roof]}`] : []),
      `Tlo: ${p.terrain.min.toFixed(2)}–${p.terrain.max.toFixed(2)} m · nagib ${(p.terrain.slope * 100).toFixed(1)}%`,
      `Ulica: ${p.street.roadId}`,
      p.street.pedestrian
        ? `Pešački pristup: ${(p.street.pedestrian.maxGrade * 100).toFixed(1)}% · kolski: ${((p.street.vehicle?.maxGrade ?? 0) * 100).toFixed(1)}%`
        : "Bez pristupa zgradi",
      `Korekcije: ${p.earthworks.length} lokalnih zahvata`,
    ];
    for (const text of paragraphs) {
      const line = document.createElement("p");
      line.textContent = text;
      panel.append(line);
    }
    this.orbit.focus(p.coordinates.origin[0], p.coordinates.origin[2], p.id);
    this.syncWalking();
  }
  public override update(dt: number) {
    super.update(dt);
    if(this.sunPlaying) this.setSunHour((this.sunHour+dt*.65)%24);
    this.renderer?.motorwayTraffic?.tick(dt);
    this.orbit?.update(dt);
    if(this.orbit?.drivingMotorway)this.showMotorwaySpeed();
    if(this.orbit?.civicLift)this.renderer?.updateCivicLifts?.(this.orbit.civicLift);
    if(this.orbit && this.world){
      const now=performance.now()/1000;
      const label=this.orbit.liftAction()||this.orbit.trainAction(now)||this.orbit.ferryAction(now);
      if(label!==this.ferryLabel){
        this.ferryLabel=label;
        const button=element<HTMLButtonElement>("ferry-action");
        button.hidden=!label;button.textContent=label;button.disabled=label==="Plovidba" || label==="Čekanje broda" || label==="Lift u pokretu"||label.startsWith("Vožnja · ");
        button.title=button.disabled?"":"E";
      }
    }
    if(this.orbit?.walking && !this.orbit.ridingFerry && !this.orbit.ridingTrain && !this.orbit.drivingMotorway && this.renderer)this.landscapeAudio.update(...this.orbit.position,this.orbit.yaw,
      this.orbit.grounded,this.renderer.terrain,this.windLevel);
  }
  get visitingFerry(){return this.orbit?.visitingFerry??false;}
  get visitingRail(){return this.orbit?.ridingTrain||!!this.orbit?.trainAction(performance.now()/1000);}
  get drivingMotorway(){return this.orbit?.drivingMotorway??false;}
  get liftInTransit(){return this.orbit?.civicLift?.active??false;}
  get movingCamera(){return (this.orbit?.keys.size ?? 0) > 0;}
  prepareDraw(){
    if(this.sun && (this.renderer||this.opening)){
      const close=streetShadowView(this.orbit.walking,this.orbit.distance,this.streetCascades);
      if(close!==this.streetCascades){
        this.streetCascades=close;
        const api=this.getRenderApi();
        api.lightingSettings.shadows.cascadeCount=close?2:1;
        api.updateShadowSettings();
        this.sun.update();
      }
      this.shadowWindow.update(this.sun,this.orbit.walking,this.camera.position,
        this.orbit.target,this.orbit.distance,this.camera.aspect||1,this.camera.fov,close);
    }
    this.renderer?.updateVegetation(this.camera,this.orbit.walking,this.canvas?.height || 720,this.sun?.shadowExtent,
      this.orbit.motorwayRider,this.orbit.motorwayChase,this.orbit.drivingMotorway?this.orbit.position:undefined,this.canvas?.clientHeight || 720);
  }
  frameMetrics(frame:FrameWindow){
    if(!this.renderer || !this.world)return;
    const s=this.renderer.stats();
    element("metrics").textContent =
      `${frame.fps.toFixed(0)} / ${frame.target} FPS · p95 ${frame.p95.toFixed(1)} ms · rezolucija ${Math.round(frame.scale*100)}%\nGenerisanje ${this.world.timings.total.toFixed(0)} ms · priprema prikaza ${this.uploadMs.toFixed(0)} ms\n${s.batches} grupa · ${(s.triangles/1000).toFixed(0)}k trouglova · ${s.instances} instanci${s.staticWater?"\nVoda u osnovnom režimu · animacija nije dostupna":""}`;
  }
  public override destroy() {
    this.disposed = true;
    this.closeOpening();
    this.revision++;
    this.worker?.terminate();
    clearTimeout(this.timer);
    this.abort.abort();
    this.landscapeAudio.destroy();
    this.orbit?.destroy();
    this.renderer?.destroy();
    releaseTreesBinding(this);
    super.destroy();
  }
}
