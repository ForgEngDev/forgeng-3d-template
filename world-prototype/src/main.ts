import {StreetBenchmark} from "./streetBenchmark.ts";
import {shadowMapTrial} from "./shadowMapTrial.ts";
import {resolveBenchmark,finalStoreBenchmark,joinedPassBenchmark} from "./resolveBenchmark.ts";
import {facadeGlassTrial} from "./facadeGlassTrial.ts";
import {pavementTrial} from "./pavementTrial.ts";
import {pixelLoadTrial} from "./pixelLoadTrial.ts";
import {terrainDetailTrial} from "./terrainDetailTrial.ts";
import {FrameProfile} from "./frameProfile.ts";
import {streetBenchmarkReport} from "./streetBenchmarkReport.ts";
import { FramePacing } from "./framePacing.ts";
import {withFrameVisibility} from "./frameVisibility.ts";
import islandPhoto from "../obala-ostrvo.jpg?url";
import {startupScreen} from "./startupScreen.ts";
import {publishStartup,type StartupUpdate} from "./startupProgress.ts";
import {startupTransfers} from "./startupTransfers.ts";
const settingsToggle = document.querySelector<HTMLButtonElement>("#settings-toggle")!;
const settingsPanel = document.getElementById("settings-panel")!;
function setSettingsOpen(open: boolean) {
  settingsToggle.setAttribute("aria-expanded", String(open));
  settingsToggle.textContent = open ? "Zatvori" : "Podešavanja";
}
settingsToggle.onclick = () => setSettingsOpen(settingsToggle.getAttribute("aria-expanded") !== "true");
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && settingsToggle.getAttribute("aria-expanded") === "true") {
    setSettingsOpen(false);
    settingsToggle.focus();
  }
});
settingsPanel.addEventListener("change", event => {
  if ((event.target as HTMLElement).id === "settlement") setSettingsOpen(false);
});
settingsPanel.addEventListener("click", event => {
  if ((event.target as HTMLElement).closest("#plots button")) setSettingsOpen(false);
});
const query=new URLSearchParams(location.search);
const view=query.get("view");
const standaloneMap=import.meta.env.PROD&&(view==="plan"||view==="network");
const cleanVisit=!standaloneMap&&!query.has("tools");
const loadingMap=document.getElementById("loading-map")!;
if(import.meta.env.PROD&&!standaloneMap&&!cleanVisit){
  loadingMap.hidden=false;
  document.addEventListener("island-overview-ready",()=>{loadingMap.hidden=true;},{once:true});
  document.addEventListener("world-ready",()=>{loadingMap.hidden=true;},{once:true});
}
function preloadIsland(file:string){
  const link=document.createElement("link");
  link.rel="preload";link.as="fetch";link.crossOrigin="anonymous";
  link.href=new URL(import.meta.env.BASE_URL+file,document.baseURI).href;
  document.head.append(link);
}
async function boot() {
  performance.setResourceTimingBufferSize(2048);
  const events=new AbortController();
  const {signal}=events;
  let wakeGame=()=>{},pauseGame=()=>{};
  let pausedForScreen=false;
  let resetMeasurement=()=>{};
  if(cleanVisit)document.body.classList.add("clean-visit");
  const screen=cleanVisit?startupScreen(()=>{
    pausedForScreen=false;
    if(!performance.getEntriesByName("obala-play").length)performance.mark("obala-play");
    wakeGame();
  },()=>{
    pausedForScreen=true;resetMeasurement();pauseGame();
  },()=>{
    const retry=document.querySelector<HTMLButtonElement>("#retry-world")!;
    if(retry.hidden)location.reload();
    else retry.click();
  },signal):undefined;
  if(screen){
    document.addEventListener("obala-startup-progress",event=>screen.update((event as CustomEvent<StartupUpdate>).detail),{signal});
    document.addEventListener("obala-startup-error",event=>screen.fail((event as CustomEvent<string>).detail),{signal});
    document.addEventListener("world-generating",()=>{pausedForScreen=false;screen.reset();},{signal});
  }
  try {
    if(!cleanVisit && !query.has("fresh") && (!view || view==="cape-core")){
      preloadIsland("island-overview.bin");
      preloadIsland("island-arrival.bin");
    }
    publishStartup({task:"engine",loaded:0,total:2,detail:"Preuzimanje modula"});
    const [{default:ForgEng},{NeighborhoodScene}]=await Promise.all([import("forgeng"),import("./scene.ts")]);
    publishStartup({task:"engine",loaded:1,total:2,detail:"Pokretanje grafike i neba"});
    const scene=new NeighborhoodScene(!cleanVisit);
    const ferryTrial=scene.ferryTrial;
    const desktop=query.get("profile")==="desktop"||!!ferryTrial;
    const profile=!ferryTrial&&(desktop||query.get("profile")==="frame")?new FrameProfile(scene,desktop?30000:15000,query.get("cpuDetail")==="1"):undefined;
    const compareResolve=query.get("bench")==="resolve";
    const compareStore=query.get("bench")==="store";
    const compareJoined=query.get("bench")==="joined";
    const fixedTrial=compareJoined||compareResolve||compareStore||facadeGlassTrial||pavementTrial||terrainDetailTrial;
    const pacing=new FramePacing(desktop?1:profile||shadowMapTrial||fixedTrial||["80","auto"].includes(query.get("bench")??"") ? .8 : undefined);
    const comparison=!profile&&!pixelLoadTrial&&(fixedTrial||["auto","auto-adaptive"].includes(query.get("bench")??""))?new StreetBenchmark(!compareJoined&&!compareResolve&&!compareStore&&!facadeGlassTrial&&!terrainDetailTrial):undefined;
    const measurement=ferryTrial??profile??shadowMapTrial??pixelLoadTrial??comparison;
    if(desktop)resetMeasurement=()=>measurement?.reset();
    const report=measurement?streetBenchmarkReport(signal,!!profile,value=>scene.setFerryComparison(value)):undefined;
    if(measurement)document.addEventListener("visibilitychange",()=>measurement.reset(),{signal});
    const game = await ForgEng.create({
      canvas: { target: "#game", layout: "container" },
      size: { autoResize: false },
      providers: { ui: "disabled" },
      render: { startupRenderProfile: "Balanced", backgroundColor: "#b9ccd0",
        ...(profile?{observabilityProfile:"diagnostic" as const,gpuTimingEnabled:true}:{}) },
      scenes: [scene],
      boot: { scene: "neighborhood" },
    });
    const bootEntries=(performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .filter(entry=>entry.name.startsWith(location.origin+"/")&&/\.(?:js|css)(?:\?|$)/.test(entry.name));
    const transfers=startupTransfers(bootEntries.map(entry=>entry.name),0,bootEntries);
    publishStartup({task:"engine",done:true,detail:"JS i CSS paketi",bytes:transfers.encodedBytes||undefined,transfers});
    const viewport = document.getElementById("viewport")!;
    const touchDisplay=window.matchMedia("(any-pointer: coarse)");
    const measureViewport=()=>{
      const width=viewport.clientWidth,height=viewport.clientHeight;
      pixelLoadTrial?.setViewport(width,height);
      pacing.setViewport(width,height,touchDisplay.matches?window.devicePixelRatio:1);
    };
    const resizeSurface=game.engine.resize.bind(game.engine);
    const saving=document.querySelector<HTMLInputElement>("#idle-saving")!;
    const metrics=document.getElementById("metrics")!;
    const canvas=document.querySelector<HTMLCanvasElement>("#game")!;
    (canvas as HTMLCanvasElement & {__obalaManagedSurface?:boolean}).__obalaManagedSurface=true;
    let idle:ReturnType<typeof setTimeout> | undefined;
    let ready=false;
    let firstWorldReady=false,skyDrawn=false,firstCityDrawn=false;
    const frameTarget=document.querySelector<HTMLSelectElement>("#frame-target")!;
    const originalRender=game.engine.render.bind(game.engine);
    const draw=profile?.instrument(originalRender,signal)??originalRender;
    let visualDt=0;
    function resetPresentation(){pacing.reset();visualDt=0;}
    game.engine.render=(dt=0,alpha=0)=>{
      // The overview is static between camera inputs. Leave GPU time for the detailed scene.
      const now=performance.now();
      visualDt+=dt;
      const measuringDesktop=desktop&&ready&&!pausedForScreen&&!measurement?.result;
      if(!measuringDesktop&&!pacing.due(now))return;
      if(!firstWorldReady && skyDrawn && !scene.openingNeedsDraw()){visualDt=0;return;}
      if(pixelLoadTrial)pacing.fixedScale=pixelLoadTrial.scale;
      pacing.applyViewportBeforeDraw((w,h)=>{resetMeasurement();resizeSurface(w,h);});
      if(measuringDesktop&&!document.hidden)ferryTrial?.begin(now);
      scene.prepareDraw();
      withFrameVisibility(()=>shadowMapTrial?.active?draw(0,0):draw(visualDt,alpha));
      visualDt=0;skyDrawn=true;
      if(!firstCityDrawn && (firstWorldReady || viewport.dataset.opening)){
        performance.mark("obala-first-city-frame");
        firstCityDrawn=true;
      }
      if(!ready)return;
      if(screen?.visible&&!pausedForScreen){
        pausedForScreen=true;screen.finish();
        queueMicrotask(()=>{if(pausedForScreen)game.stop();});
        return;
      }
      if(measurement && report && !measurement.result && !pausedForScreen && !document.hidden){
        report.keepScreenAwake();
        if(ferryTrial)ferryTrial.frame(performance.now(),scene.ferryDraws);
        else if(profile)profile.frame(performance.now());
        else if(shadowMapTrial)shadowMapTrial.frame(performance.now());
        else if(pixelLoadTrial)pixelLoadTrial.frame(performance.now(),scene.camera,canvas);
        else if(comparison && terrainDetailTrial)terrainDetailTrial.frame(comparison,performance.now(),scene.camera.viewProjectionMatrix);
        else if(comparison && facadeGlassTrial)facadeGlassTrial.frame(comparison,performance.now(),scene.camera.viewProjectionMatrix);
        else if(comparison && pavementTrial)pavementTrial.frame(comparison,performance.now(),scene.camera.viewProjectionMatrix);
        else if(comparison && compareJoined)comparison.frame(performance.now(),joinedPassBenchmark);
        else if(comparison && compareStore)comparison.frame(performance.now(),finalStoreBenchmark);
        else if(comparison && compareResolve)comparison.frame(performance.now(),resolveBenchmark);
        else if(comparison)scene.sampleStreetBenchmark(comparison,performance.now());
        if(measurement.result){
          let result=measurement.result;
          if(desktop)result+="\n"+scene.desktopTelemetry(canvas);
          if(compareResolve&&!profile)result+="\nPreskočena međuspajanja uzoraka: "+resolveBenchmark.omitted;
          if(compareJoined&&!profile)result+="\nKadrovi sa spojenim prolazima: "+joinedPassBenchmark.joined;
          if(compareStore&&!profile)result+="\nPreskočeni upisi MSAA bafera: "+finalStoreBenchmark.omitted;
          report.finish(result);wakeGame();
        }
      }
      const window=pacing.submitted(performance.now());
      if(window){scene.frameMetrics(window);if(query.has("bench")||profile)metrics.textContent+="\n"+(query.get("streetCull")??"off")+" · medijana "+window.median?.toFixed(1)+" ms"+(measurement?"\n"+measurement.label:"");}
    };
    frameTarget.addEventListener("change",()=>{
      pixelLoadTrial?.reset();
      pacing.setTarget(frameTarget.value==="60"?60:30);
      visualDt=0;measureViewport();
    },{signal});
    const wake=()=>{
      clearTimeout(idle);
      if(document.hidden||pausedForScreen){game.stop();return;}
      delete metrics.dataset.paused;
      if(!game.loop.getRunning()){resetPresentation();void game.start();}
      if(ready && saving.checked && (!measurement || measurement.result)) idle=setTimeout(()=>{
        if(scene.visitingFerry || scene.visitingRail || scene.drivingMotorway || scene.liftInTransit || scene.movingCamera){wake();return;}
        game.stop();metrics.dataset.paused="true";
      },30000);
    };
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)return;
      measureViewport();
      (game.engine as unknown as {core?:{requestSurfaceRecovery?(reason:string):void}}).core?.requestSurfaceRecovery?.("visibility");
    },{signal,passive:true});
    wakeGame=wake;
    window.addEventListener("hashchange",wake,{signal});
    pauseGame=()=>{clearTimeout(idle);game.stop();};
    document.getElementById("touch-walk")!.addEventListener("click",()=>document.getElementById("walk")!.click(),{signal});
    document.addEventListener("world-generating",()=>{ready=false;wake();},{signal});
    document.addEventListener("world-ready",()=>{firstWorldReady=true;ready=true;resetPresentation();wake();},{signal});
    for(const name of ["visibilitychange","pointerdown","pointerup","wheel","keydown","keyup","input","change"])
      document.addEventListener(name,wake,{signal,passive:true});
    document.addEventListener("pointermove",event=>{if(event.buttons || document.pointerLockElement) wake();},{signal,passive:true});
    const observer=new ResizeObserver(()=>{
      measureViewport();
      if(!game.loop.getRunning())wake();
    });
    observer.observe(viewport);
    measureViewport();
    import.meta.hot?.dispose(() => {
      events.abort();clearTimeout(idle);game.engine.render=originalRender;
      observer.disconnect();
      void game.destroy();
    });
  } catch (error) {
    console.error("ForgeNG startup", error);
    if(screen){screen.fail("Provjeri da li pregledač podržava WebGPU i pokušaj ponovo.");return;}
    document.getElementById("loading")!.textContent =
      "Za 3D obilazak potreban je pregledač sa uključenim WebGPU ubrzanjem.";
    const photo = document.querySelector<HTMLAnchorElement>("#island-photo")!;
    photo.href = islandPhoto;
    photo.hidden = false;
    document.getElementById("loading")!.append(photo);
  }
}
if(standaloneMap){
  void import("./mapEntry.ts").then(({openIslandMap})=>openIslandMap(view,query)).catch(()=>{
    document.getElementById("loading")!.textContent="Karta nije mogla da se učita. Osveži stranicu za novi pokušaj.";
  });
}else void boot();
