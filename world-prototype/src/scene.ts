import {FerryTrial} from "./ferryTrial.ts";
import {quayTour,quayView} from "./quayVista.ts";
import {districtTour} from "./quayDistrict.ts";
import {mareaTour} from "./mareaBalconies.ts";
import {hotelArrivalCamera} from "./quayHotel.ts";
import {ferryPose} from "./bayFerry.ts";
import {pixelLoadTrial} from "./pixelLoadTrial.ts";
import {desktopProfileReport} from "./desktopProfile.ts";
import {shadowMapTrial} from "./shadowMapTrial.ts";
import {restoreLandSurvey} from "./terrain.ts";
import {cityCamera} from "./cityStreets.ts";
import {avenueCamera} from "./avenueCorner.ts";
import {isAssetNetworkError} from "./assetRetry.ts";
import {publishStartup} from "./startupProgress.ts";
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
import cloudPanorama from "./assets/landscape/tropical-cumulus.webp?url";
import skyLighting from "./assets/landscape/alpine-lighting.webp?url";

import {
  DEFAULTS,isPublishedIsland,
  type World,
  type Settings,
  type Parcel,
  type XZ,
} from "./contracts.ts";
import { WorldRenderer } from "./renderer.ts";
import { resolveQualityProfile } from "./qualityProfile.ts";
import {neighborhoodMaterials} from "./neighborhoodMaterials.ts";
import {loadOpening} from "./islandOpening.ts";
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
  private readonly quality=resolveQualityProfile();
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
  private reloadOnRetry=false;
  private disposed = false;
  private ferryLabel="";
  private flightBoardKey="";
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
  private sceneReady:Promise<void>;
  private resolveSceneReady?:()=>void;
  constructor(private readonly prototypeControls=true) {
    super("neighborhood");
    this.usesSkybox = true;
    this.sceneReady = new Promise(resolve => { this.resolveSceneReady = resolve; });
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
    shadows.bias=.00008;
    shadows.slopeScaleBias=.0006;
    shadows.normalBias=.015;
    const shadowFar=this.quality.shadowFar;
    shadows.cascadeSplitLambda=0;
    shadows.cascadeSplitRatios=[streetShadows.near/shadowFar,.45,.8];
    shadows.cascadeBlendDistance=streetShadows.blend;
    shadows.setCascadeCoverageDistance(shadowFar);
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
    this.resolveSceneReady?.();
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
    this.renderer?.setSunDirection(solar.direction,solar);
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
      this.orbit.ferryWind=this.windLevel;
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
    element("retry-world").addEventListener("click",()=>{
      if(this.reloadOnRetry)location.reload();
      else this.requestGeneration(0,true);
    },{signal});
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
    const flightBoard=element<HTMLDialogElement>("flight-board");
    element("flights-view").addEventListener("click",()=>{
      this.syncFlightBoard(performance.now()/1000);
      flightBoard.showModal();
    },{signal});
    element("flight-airport").addEventListener("click",()=>{
      const fields=this.world?.region?.airports?.airports;
      const airport=fields?.find(a=>a.id==="airport")??fields?.[0];
      if(!airport)return;
      flightBoard.close();
      settlements.value=airport.id;
      settlements.dispatchEvent(new Event("change"));
    },{signal});
    element("flight-helicopter").addEventListener("click",()=>{
      flightBoard.close();
      settlements.value="helicopter-patrol";
      settlements.dispatchEvent(new Event("change"));
    },{signal});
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
    settlements.addEventListener("change",()=>{const id=settlements.value;
      if(this.focusTraffic(id)||this.orbit.focusTransportPlace(id)||this.orbit.focusHarbor(id)||this.orbit.focusPublicSpace(id)||this.orbit.focusFoliage(id)){this.syncWalking();return;}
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
    const touchWalk=element<HTMLButtonElement>("touch-walk");
    touchWalk.hidden=!this.world||this.orbit.ridingFerry||this.orbit.ridingTrain||this.orbit.drivingMotorway;
    touchWalk.textContent=this.orbit.walking?"Leti":"Hodaj";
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
  private requestGeneration(delay = 180,keepOpening=false) {
    document.dispatchEvent(new Event("world-generating"));
    element("retry-world").hidden=true;
    this.reloadOnRetry=false;
    if(!keepOpening || !this.opening)this.closeOpening();
    this.syncWalking();
    this.revision++;
    const revision = this.revision;
    this.worker?.terminate();
    this.worker = undefined;
    clearTimeout(this.timer);
    const query=new URLSearchParams(location.search);
    const firstPerson=query.get("mode")==="fps";
    const view=query.get("view")??(firstPerson?"cape-core-rear":null);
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
        if(e.data.startup){publishStartup(e.data.startup);return;}
        if(e.data.plan){plan=e.data.plan;return;}
        if(e.data.protection){protection=e.data.protection;return;}
        if(e.data.model){models[e.data.index]=e.data.model;return;}
        if(e.data.progress){
          element("status").textContent=e.data.progress;
          if(!this.world)element("loading").textContent=loadingText(e.data.progress);
          return;
        }
        worker.terminate();
        if (e.data.error) {
          this.reportError(e.data.error);
          return;
        }
        if(!plan){this.reportError("Nedostaje plan ostrva");return;}
        await this.sceneReady;
        if (revision !== this.revision || this.disposed) return;
        const world = plan,
          tiles = e.data.tiles as RenderTile[],
          surfaces = e.data.surfaces as PackedSurfaces,
          next = new WorldRenderer(query.get("finish")!=="original",this.season,this.quality),
          started = performance.now();
        world.timings=e.data.timings;
        performance.mark("obala-worker-ground",{detail:{source:e.data.groundSource,timings:world.timings}});
        if(world.region)world.region.models=models;
        element("status").textContent = "Priprema 3D prikaza…";
        if (!this.world) element("loading").textContent = loadingText("Učitavanje zgrada, vode i vegetacije…");
        try {
          restoreLandSurvey(world.settings,e.data.survey);
          if(!this.world && (this.prototypeControls||view==="plan"||view==="network")){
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
              update=>{if(revision===this.revision&&!this.disposed)publishStartup(update);},
              e.data.terrainLod,e.data.groundSource==="sectors",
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
          this.orbit.ferryWind=Number(element<HTMLInputElement>("wind").value)/100;
          next.setWind(this.orbit.ferryWind);
          next.setSunDirection(this.solar.direction,this.solar);
          next.setTime(this.time);
          old?.destroy();
          this.uploadMs = performance.now() - started;
          this.orbit.fit(world, next.terrain, next.walkingTrees?.trees??e.data.plants,tiles,surfaces,e.data.walkGrid,protection,next.lamps,next.streetLifeColliders);
          next.lamps=[];
          next.streetLifeColliders=[];
          this.orbit.walkingTrees=()=>next.walkingTrees;
          next.setRoadLightSolids(this.orbit.roadLightSolids);
          this.orbit.railPassenger=next.railPassenger;
          this.orbit.motorwayTraffic=next.motorwayTraffic;
          const addMotorwayMenuOptions=(mw:typeof next.motorwayTraffic)=>{
            if(!mw)return;
            const m=element<HTMLSelectElement>("settlement");
            const has=(val:string)=>Array.from(m.options).some(o=>o.value===val);
            if(mw.canRideEntry&&!has("drive-entry"))m.add(new Option("A1 · uključivanje kod Bulevara zaliva","drive-entry"));
            if(mw.canRideExit&&!has("drive-exit"))m.add(new Option("A1 · izlaz ka Bulevaru zaliva","drive-exit"));
            if(mw.canRideCity&&!has("drive-white-city"))m.add(new Option("White City · most, stadion, stanica i toranj","drive-white-city"));
          };
          next.onMotorwayReady=(mw)=>{
            if(this.renderer!==next||this.disposed)return;
            this.orbit.motorwayTraffic=mw;
            addMotorwayMenuOptions(mw);
          };
          if(this.prototypeControls||view==="plan"||view==="network"||view?.startsWith("address-")){
            this.transportMap?.setWorld(world,e.data.geology);
            this.transportMap?.enableTravel(true);
          }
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
          element("flights-view").hidden=!next.passengerFlight&&!next.trackHelicopter;
          element("flight-helicopter").hidden=!next.trackHelicopter;
          this.flightBoardKey="";
          if(next.trackHelicopter)menu.add(new Option("Helikopter · pratnja iz vazduha","helicopter-patrol"));
          if(next.trackTanker)menu.add(new Option("Tankeri · plovidba duž obale","coastal-tanker"));
          element("coastal-heights-view").hidden=!world.region?.vipCoast;
          if(world.region?.ferry){
            menu.add(new Option("Dva grada · panorama zaliva","harbor"));
            menu.add(new Option("Riva · pogled preko zaliva","riva"));
            menu.add(new Option("Riva · hotel","riva-hotel"));
            menu.add(new Option("Riva · od zaliva do izloga","riva-tour"));
            menu.add(new Option("Riva · poslovna kula","riva-office"));
            menu.add(new Option("Riva · stanovi sa lođama","riva-residence"));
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
          const requested=openingDestination??view;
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
          if(this.focusTraffic(destination)||this.orbit.focusHarbor(destination)||this.orbit.focusPublicSpace(destination)||this.orbit.focusFoliage(destination))menu.value=destination;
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
          if(avenue && !openingDestination && !view){this.orbit.openAvenue(avenue);menu.value=world.region?.capeCorePreview?"cape-core":"cape";}
          resumeFlight?.();
          if(firstPerson&&destination==="cape-core-rear"&&!this.orbit.walking)this.orbit.walk(false);
          this.orbit.update(0);
          this.syncWalking();
          if(this.prototypeControls)this.showParcels(world);
          publishStartup({task:"plants",done:true});
          performance.mark("obala-world-ready");
          document.dispatchEvent(new Event("world-ready"));
          element("loading").textContent = "";
          element("status").textContent =
            `${world.parcels.filter((p) => p.validation.accepted).length} parcela · ${world.buildings.filter((b) => b.family === "house").length} kuća · ${world.buildings.filter((b) => b.family === "shed").length} pomoćnih objekata · Ostrvo: ${world.region?.sites.length ?? 0} gradskih i prigradskih zgrada` +
            (world.warnings.length ? " · " + world.warnings.join(" ") : "");
        } catch (error) {
          next.destroy();
          if (revision === this.revision && !this.disposed)this.reportError(error);
        }
      };
      const presetUrl=!new URLSearchParams(location.search).has("fresh")?new URL(import.meta.env.BASE_URL+"island-plan.bin",document.baseURI).href:undefined;
      const settings=this.settings();
      if(this.prototypeControls && !this.world && !this.opening && cityOpening && presetUrl && isPublishedIsland(settings) && typeof DecompressionStream!=="undefined"){
        const controller=this.openingRequest=new AbortController();
        void this.sceneReady.then(()=>{
          if(controller.signal.aborted || this.disposed || revision!==this.revision || this.world)return;
          void loadOpening(this,new URL("island-overview.bin",presetUrl),controller.signal,true,pose=>{
            if(controller.signal.aborted)return;
            this.orbit.openAvenue(pose);this.orbit.update(0);
          },this.season).then(opening=>{
            if(controller.signal.aborted || this.disposed || revision!==this.revision || this.world){opening.dispose();return;}
            this.opening=opening;this.openingTime=undefined;
            void opening.setSeason(this.season).catch(error=>console.warn("Promena godišnjeg doba nije primenjena",error));
            element("harbor-view").hidden=false;
            element("viewport").dataset.opening="true";
            this.syncWalking();
            document.dispatchEvent(new Event("island-overview-ready"));
          }).catch(()=>{controller.abort();});
        });
      }
      worker.postMessage({revision,settings,presetUrl});
      if(!this.world)void this.sceneReady.then(()=>{
        if(this.disposed)return;
        void Promise.allSettled([neighborhoodMaterials(this),loadTreesBinding(this)]);
      });
    }, delay);
  }
  private reportError(error: unknown) {
    console.warn("Priprema ostrva",error);
    const detail=error instanceof Error?error:new Error(String(error));
    // Browsers remember a failed module import until the document is reloaded.
    this.reloadOnRetry=/dynamically imported module|module script failed/i.test(detail.message);
    const message=isAssetNetworkError(detail)?"Prekinuto učitavanje 3D detalja.":"Učitavanje 3D prikaza nije završeno.";
    element("status").textContent = message;
    element("retry-world").hidden=false;
    document.dispatchEvent(new CustomEvent("obala-startup-error",{detail:message}));
    if (!this.world && !this.opening) element("loading").textContent = message;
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
  private focusTraffic(id:string) {
    const now=performance.now()/1000;
    const helicopter=id==="helicopter-patrol"?this.renderer?.trackHelicopter?.(now):undefined;
    const point=helicopter?.position??(id==="coastal-tanker"?this.renderer?.trackTanker?.(now):undefined);
    if(!point)return false;
    this.orbit.focus(point[0],point[2],id);
    this.orbit.target=[...point];
    this.orbit.distance=helicopter?37:160;
    this.orbit.pitch=helicopter ? .29 : .39;
    if(helicopter)this.orbit.yaw=1.1-helicopter.yaw;
    return true;
  }
  private syncFlightBoard(now:number){
    const flight=this.renderer?.passengerFlight?.(now);
    if(!flight){
      this.flightBoardKey="";
      element("flight-code").textContent="—";
      element("flight-phase").textContent="Nema zakazanog putničkog leta";
      element("flight-time").textContent="—";
      return;
    }
    const phase={
      boarding:"Priprema i ukrcavanje",taxiOut:"Taksiranje ka pisti",hold:"Čekanje na poletanje",
      takeoff:"Poletanje",cruise:"U letu",landing:"Sletanje",taxiIn:"Taksiranje do stajanke",
    }[flight.phase];
    const departed=["cruise","landing","taxiIn"].includes(flight.phase);
    const seconds=Math.ceil(departed?flight.nextDepartureIn:flight.secondsToTakeoff);
    const key=[flight.code,flight.phase,seconds].join("/");
    if(this.flightBoardKey===key)return;
    this.flightBoardKey=key;
    element("flight-code").textContent=flight.code+" · "+flight.from.name+" → "+flight.to.name;
    element("flight-phase").textContent=phase;
    element("flight-time-label").textContent=departed?"Sledeće poletanje za":"Poletanje za";
    element("flight-time").textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  }
  public getShadowReuseKey(){return shadowMapTrial?.key??null;}
  public reportShadowReuse(counts:{rendered:number;reused:number}){shadowMapTrial?.record(counts);}
  public override update(dt: number) {
    if(shadowMapTrial?.active)return;
    super.update(dt);
    if(this.sunPlaying) this.setSunHour((this.sunHour+dt*.65)%24);
    this.renderer?.motorwayTraffic?.tick(dt);
    const now=performance.now()/1000;
    const destination=this.orbit?.destination;
    const followed=destination==="helicopter-patrol"?this.renderer?.trackHelicopter?.(now)?.position:
      destination==="coastal-tanker"?this.renderer?.trackTanker?.(now):undefined;
    if(followed&&!this.orbit.walking)this.orbit.target=[...followed];
    if(element<HTMLDialogElement>("flight-board").open)this.syncFlightBoard(now);
    this.orbit?.update(dt);
    if(this.ferryTrial||this.ferryShot)this.prepareFerryReplay();
    if(this.orbit?.drivingMotorway)this.showMotorwaySpeed();
    if(this.orbit?.civicLift)this.renderer?.updateCivicLifts?.(this.orbit.civicLift);
    if(this.orbit && this.world){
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
  get movingCamera(){
    if(this.orbit?.destination==="riva-tour"&&this.orbit.followingTour&&!this.tourFinished)return true;
    const destination=this.orbit?.destination;
    return (this.orbit?.keys.size??0)>0||destination==="helicopter-patrol"||destination==="coastal-tanker"||
      element<HTMLDialogElement>("flight-board").open;
  }
  prepareDraw(){
    if(shadowMapTrial?.active)return;
    this.prepareFerryReplay();
    this.prepareQuayTour();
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
    this.renderer?.updateVegetation(this.camera,this.orbit.walking,pixelLoadTrial?.geometryHeight || this.canvas?.height || 720,this.sun?.shadowExtent,
      this.orbit.motorwayRider,this.orbit.motorwayChase,this.orbit.drivingMotorway?this.orbit.position:undefined,this.canvas?.clientHeight || 720);
  }
  sampleStreetBenchmark(bench:import("./streetBenchmark.ts").StreetBenchmark,now:number){
    if(this.renderer)bench.frame(now,this.renderer.streetVisibility);
  }
  readonly ferryTrial=new URLSearchParams(location.search).get("bench")==="ferry"?new FerryTrial():undefined;
  private tourRoute?:ReturnType<typeof quayTour>;
  private readonly districtRide=new URLSearchParams(location.search).get("route")==="blocks";
  private readonly avenueRide=new URLSearchParams(location.search).get("route")==="avenue";
  private readonly mareaRide=new URLSearchParams(location.search).get("route")==="marea";
  private tourStart?:number;
  private tourFinished=false;
  private readonly hotelArrivalView=new URLSearchParams(location.search).get("arrival")==="walk";
  private hotelCamera?:ReturnType<typeof hotelArrivalCamera>;
  private prepareQuayTour(){
    if(this.orbit?.destination!=="riva-tour"||!this.world?.region){
      if(this.renderer)this.renderer.hotelTourSeconds=undefined;
      this.tourRoute=undefined;this.tourStart=undefined;this.tourFinished=false;return;
    }
    if(!this.tourRoute){
      this.tourRoute=(new URLSearchParams(location.search).get("route")==="city"&&cityCamera(this.world.region))||(this.avenueRide&&avenueCamera(this.world.region))||(this.mareaRide&&mareaTour(this.world.region))||(this.districtRide&&districtTour(this.world.region,quayView(this.world.region)))||quayTour(this.world.region);
      if(!this.tourRoute)return;
      const light=new URLSearchParams(location.search).get("light");
      if(light==="noon"||light==="dusk")this.setSunHour(light==="dusk"?18.55:12);
    }
    if(document.getElementById("startup-screen")?.hidden!==false)this.tourStart??=performance.now();
    const moment=location.hash.match(/^#t=(\d+(?:\.\d+)?)(?:&guest=(\d+(?:\.\d+)?))?$/);
    const seconds=moment?Number(moment[1]):this.tourStart===undefined?0:(performance.now()-this.tourStart)/1000-2.5;
    const action=moment?.[2]?Number(moment[2]):this.hotelArrivalView&&this.tourStart!==undefined?(performance.now()-this.tourStart)/1000:seconds;
    if(this.renderer)this.renderer.hotelTourSeconds=action;
    if(!this.orbit.acceptTourPose(moment?.[0]??"",this.tourFinished))return;
    const camera=this.hotelArrivalView?(this.hotelCamera??=hotelArrivalCamera(this.world.region)):undefined;
    const {eye,look}=camera?camera(action):this.tourRoute(seconds);
    const floor=this.renderer?.terrain?.surface(eye[0],eye[2]);
    if(floor!==undefined)eye[1]=Math.max(eye[1],floor+1.65);
    const dx=eye[0]-look[0],dy=eye[1]-look[1],dz=eye[2]-look[2];
    this.orbit.target=look;this.orbit.distance=Math.hypot(dx,dy,dz);
    this.orbit.yaw=Math.atan2(dx,dz);this.orbit.pitch=Math.atan2(dy,Math.hypot(dx,dz));
    this.camera.setPosition(...eye);this.camera.setTarget(...look);this.camera.updateMatrix();
    this.tourFinished=!this.hotelArrivalView&&seconds>=(new URLSearchParams(location.search).get("route")==="city"?80:this.mareaRide?12:this.districtRide?32:30);
  }
  private ferryShot=new URLSearchParams(location.search).get("ferryShot");
  setFerryComparison(value:string){this.ferryShot=value;this.orbit?.update(0);}
  get ferryDraws(){return this.renderer?.ferryReflectionDraws??0;}
  private prepareFerryReplay(){
    if(!this.renderer)return;
    const trial=this.ferryTrial,shot=this.ferryShot,region=this.world?.region;
    if((!trial||trial.result)&&shot!=="on"&&shot!=="off"){this.renderer.ferryReplay=undefined;return;}
    if(!region?.ferry)return;
    const view=quayView(region);
    if(!view)return;
    const elapsed=trial&&!trial.result?trial.elapsed:3;
    const seconds=ferryPose(region.ferry,0).half+29+elapsed;
    const boat=ferryPose(region.ferry,seconds,this.orbit.ferryWind).point;
    const [x,y,z]=view.point,dx=boat[0]-x,dz=boat[2]-z,len=Math.hypot(dx,dz)||1;
    const offset=2*Math.sin(elapsed*Math.PI/7.5);
    this.camera.setPosition(x+offset*dz/len,y+3.1,z-offset*dx/len);
    this.camera.setTarget(boat[0],region.ferry.water+1.1,boat[2]);
    this.camera.updateMatrix();
    this.renderer.ferryReplay={seconds,enabled:trial&&!trial.result?trial.enabled:shot==="on"};
  }
  desktopTelemetry(canvas:HTMLCanvasElement){
    return desktopProfileReport(this.getEngine(),canvas,this.renderer?.stats(),this.world?.timings.total,this.uploadMs);
  }
  frameMetrics(frame:FrameWindow){
    if(!this.renderer || !this.world)return;
    const s=this.renderer.stats();
    const first=performance.getEntriesByName("obala-first-city-frame","mark")[0]?.startTime;
    const ready=performance.getEntriesByName("obala-world-ready","mark")[0]?.startTime;
    const startup=first!==undefined&&ready!==undefined?`\nPrvi kadar ${(first/1000).toFixed(1)} s · 3D spreman ${(ready/1000).toFixed(1)} s`:"";
    element("metrics").textContent =
      `${frame.fps.toFixed(0)} / ${frame.target} FPS · p95 ${frame.p95.toFixed(1)} ms · rezolucija ${Math.round(frame.scale*100)}% · profil ${this.quality.label}${startup}\nGenerisanje ${this.world.timings.total.toFixed(0)} ms · priprema prikaza ${this.uploadMs.toFixed(0)} ms\n${s.batches} grupa · ${(s.triangles/1000).toFixed(0)}k trouglova · ${s.instances} instanci${s.staticWater?"\nVoda u osnovnom režimu · animacija nije dostupna":""}`;
    if(new URLSearchParams(location.search).has("bench")){
      const {savedTriangles,drawDelta}=this.renderer.streetVisibility;
      element("metrics").textContent+="\n−"+savedTriangles+" trouglova · Δ poziva "+drawDelta;
    }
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
