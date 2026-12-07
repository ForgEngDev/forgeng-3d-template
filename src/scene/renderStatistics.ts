import type {WorldForge} from "forgeng";

interface SceneCounters {
  drawCalls: number;
  triangles: number;
  vertices: number;
}

interface SceneRenderManager {
  render(...args: unknown[]): unknown;
}

/** Present the pinned renderer's latest submitted scene counters. */
export function attachRenderStatistics(engine:WorldForge) {
  const runtime=engine as WorldForge&{
    getSceneRenderCounters?:()=>SceneCounters;
    getSceneManager?:()=>SceneRenderManager;
  };
  if(!runtime.getSceneRenderCounters)return;
  const getCounters=runtime.getSceneRenderCounters.bind(runtime);
  const viewport=document.getElementById("viewport")!;
  const canvas=engine.getCanvas();
  const fields={
    triangles:document.getElementById("render-triangles")!,
    vertices:document.getElementById("render-vertices")!,
    drawCalls:document.getElementById("render-draw-calls")!,
    resolution:document.getElementById("render-resolution")!,
  };
  const format=new Intl.NumberFormat(document.documentElement.lang);
  const render=engine.render.bind(engine);
  let sampledAt=-Infinity;
  let sampling=false;
  let mainPass:SceneCounters|undefined;
  const sceneManager=runtime.getSceneManager?.();
  if(sceneManager){
    const renderScene=sceneManager.render.bind(sceneManager);
    sceneManager.render=(...args)=>{
      const result=renderScene(...args);
      // The pinned runtime resets draw calls when bloom extraction starts.
      // Sample the scene after its opaque or transparent pass, before bloom.
      if(sampling)mainPass=getCounters();
      return result;
    };
  }
  const show=(field:HTMLElement,value:string)=>{
    if(field.textContent!==value)field.textContent=value;
  };
  engine.render=(dt,alpha)=>{
    const now=performance.now();
    if(now-sampledAt<350)return render(dt,alpha);
    sampledAt=now;
    const showScene=!viewport.classList.contains("is-plan");
    sampling=showScene;
    mainPass=undefined;
    try{render(dt,alpha);}
    finally{sampling=false;}
    const counters=showScene?mainPass??getCounters():undefined;
    show(fields.triangles,counters?format.format(counters.triangles):"—");
    show(fields.vertices,counters?format.format(counters.vertices):"—");
    show(fields.drawCalls,counters?format.format(counters.drawCalls):"—");
    show(fields.resolution,counters?`${format.format(canvas.width)} × ${format.format(canvas.height)}`:"—");
  };
}
