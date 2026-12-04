import { FramePacing } from "./framePacing.ts";
import {withFrameVisibility} from "./frameVisibility.ts";
import islandPhoto from "../obala-ostrvo.jpg?url";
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
const loadingMap=document.getElementById("loading-map")!;
if(import.meta.env.PROD&&!standaloneMap){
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
  try {
    if(!query.has("fresh") && (!view || view==="cape-core")){
      preloadIsland("island-overview.bin");
      preloadIsland("island-arrival.bin");
    }
    const [{default:ForgEng},{NeighborhoodScene}]=await Promise.all([import("forgeng"),import("./scene.ts")]);
    const scene=new NeighborhoodScene(),pacing=new FramePacing();
    const game = await ForgEng.create({
      canvas: { target: "#game", layout: "container" },
      size: { autoResize: false },
      providers: { ui: "disabled" },
      render: { startupRenderProfile: "Balanced", backgroundColor: "#b9ccd0" },
      scenes: [scene],
      boot: { scene: "neighborhood" },
    });
    const viewport = document.getElementById("viewport")!;
    const touchDisplay=window.matchMedia("(any-pointer: coarse)");
    const measureViewport=()=>{
      const width=viewport.clientWidth,height=viewport.clientHeight;
      pacing.setViewport(width,height,touchDisplay.matches?window.devicePixelRatio:1);
    };
    const resizeSurface=game.engine.resize.bind(game.engine);
    const events = new AbortController();
    const {signal}=events;
    const saving=document.querySelector<HTMLInputElement>("#idle-saving")!;
    const metrics=document.getElementById("metrics")!;
    let idle:ReturnType<typeof setTimeout> | undefined;
    let ready=false;
    let firstWorldReady=false,skyDrawn=false,firstCityDrawn=false;
    const frameTarget=document.querySelector<HTMLSelectElement>("#frame-target")!;
    const originalRender=game.engine.render.bind(game.engine);
    let visualDt=0;
    function resetPresentation(){pacing.reset();visualDt=0;}
    game.engine.render=(dt=0,alpha=0)=>{
      // The overview is static between camera inputs. Leave GPU time for the detailed scene.
      const now=performance.now();
      visualDt+=dt;
      if(!pacing.due(now))return;
      if(!firstWorldReady && skyDrawn && !scene.openingNeedsDraw()){visualDt=0;return;}
      pacing.applyViewportBeforeDraw(resizeSurface);
      scene.prepareDraw();
      withFrameVisibility(()=>originalRender(visualDt,alpha));
      visualDt=0;skyDrawn=true;
      if(!firstCityDrawn && (firstWorldReady || viewport.dataset.opening)){
        performance.mark("obala-first-city-frame");
        firstCityDrawn=true;
      }
      if(!ready)return;
      const window=pacing.submitted(now);
      if(window)scene.frameMetrics(window);
    };
    frameTarget.addEventListener("change",()=>{
      pacing.setTarget(frameTarget.value==="60"?60:30);
      visualDt=0;measureViewport();
    },{signal});
    const wake=()=>{
      clearTimeout(idle);
      if(document.hidden){game.stop();return;}
      delete metrics.dataset.paused;
      if(!game.loop.getRunning()){resetPresentation();void game.start();}
      if(ready && saving.checked) idle=setTimeout(()=>{
        if(scene.visitingFerry || scene.visitingRail || scene.drivingMotorway || scene.liftInTransit || scene.movingCamera){wake();return;}
        game.stop();metrics.dataset.paused="true";
      },30000);
    };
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
