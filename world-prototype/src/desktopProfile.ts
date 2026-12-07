export function desktopProfileReport(engine:{
  getDevice():GPUDevice; getMSAASampleCount():number; getSceneRenderCounters?():object;
}, canvas:HTMLCanvasElement, model:{batches:number; triangles:number; instances:number}|undefined,
  generationMs:number|undefined, preparationMs:number) {
  const adapter=(engine.getDevice() as GPUDevice & {adapterInfo?:GPUAdapterInfo}).adapterInfo;
  const gpu=[adapter?.vendor,adapter?.architecture,adapter?.device,adapter?.description].filter(Boolean).join(" · ");
  const viewport=document.getElementById("viewport")!;
  const counters=(engine.getSceneRenderCounters?.()??{}) as Partial<Record<"vertices"|"triangles"|"drawCalls",number>>;
  const format=(value:number|undefined)=>value===undefined?"n/d":Math.round(value).toLocaleString("sr-Latn");
  const markSeconds=(name:string)=>{
    const mark=performance.getEntriesByName(name,"mark")[0];
    return mark?(mark.startTime/1000).toFixed(1)+" s":"n/d";
  };
  return [
    `3D slika ${canvas.width} × ${canvas.height} px · prostor igre ${viewport.clientWidth} × ${viewport.clientHeight} CSS px · DPR ${window.devicePixelRatio}`,
    `Ekran ${screen.width} × ${screen.height} CSS px · MSAA ${engine.getMSAASampleCount()}×`,
    "WebGPU adapter: "+(gpu||"pregledač ne prikazuje podatke"),
    "Pregledač: "+navigator.userAgent,
    `Od pokretanja do prvog kadra grada ${markSeconds("obala-first-city-frame")} · do spremnog 3D sveta ${markSeconds("obala-world-ready")}`,
    `Generisanje ${format(generationMs)} ms · priprema prikaza ${format(preparationMs)} ms`,
    model && `Grupe scene ${format(model.batches)} · trouglovi ${format(model.triangles)} · instance ${format(model.instances)} (poslednji kadar)`,
    `Završni brojači scene · draw calls ${format(counters.drawCalls)} · trouglovi ${format(counters.triangles)} · temena ${format(counters.vertices)}`
  ].filter(Boolean).join("\n");
}
