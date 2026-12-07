import {sampleRenderCpu} from "./renderCpuSample.ts";

type GpuSample = {
  intervals?: {spanMs:number;unionMs:number;overlapMs?:number};
  mainMs?: number; shadowMs?: number; reflectionMs?: number; transparentMs?: number;
  canonical?: {framesSampled:number; availability:string; detailCode?:string};
};
type ProfileScene = {
  update(dt:number):void;
  prepareDraw():void;
  getEngine():{getDevice():GPUDevice; getGpuTimings?():GpuSample};
};

const warmupMs=2500;
type Series = "frame"|"update"|"prepare"|"render"|"mainMs"|"shadowMs"|"reflectionMs"|"transparentMs"|"queue"|"spanMs"|"unionMs"|"overlapMs";

function distribution(values:number[]) {
  if(!values.length)return "n/d";
  const sorted=[...values].sort((a,b)=>a-b);
  const median=(sorted[(sorted.length-1)>>1]+sorted[sorted.length>>1])/2;
  return median.toFixed(1)+" / "+sorted[Math.ceil(sorted.length*.95)-1].toFixed(1);
}

export class FrameProfile {
  result="";
  private start?:number;
  private previous=0;
  private lastPoll=0;
  private gpuCount=-1;
  private gpuStatus="nema uzorka";
  private generation=0;
  private pendingQueue=false;
  private updateMs=0;
  private prepareMs=0;
  private renderMs=0;
  private detailedSamples:ReturnType<typeof sampleRenderCpu>[]=[];
  private ordinaryRender:number[]=[];
  private pendingDetail?:ReturnType<typeof sampleRenderCpu>;
  private drawNumber=0;
  private readonly cpuDetail:boolean;
  private rows:Record<Series,number[]>={frame:[],update:[],prepare:[],render:[],mainMs:[],shadowMs:[],reflectionMs:[],transparentMs:[],queue:[],spanMs:[],unionMs:[],overlapMs:[]};
  private restore?:()=>void;
  get label(){
    const remaining=warmupMs+this.sampleMs-(this.previous-(this.start??this.previous));
    return this.result||"CPU/GPU merenje · još oko "+Math.max(1,Math.ceil(remaining/1000))+" s";
  }
  private readonly scene:ProfileScene;
  private readonly sampleMs:number;
  constructor(scene:ProfileScene,sampleMs=15000,cpuDetail=false){this.scene=scene;this.sampleMs=sampleMs;this.cpuDetail=cpuDetail;}
  reset(){
    if(this.result)return;
    this.generation++;
    this.start=undefined;this.lastPoll=this.previous=0;this.gpuCount=-1;this.pendingQueue=false;
    this.updateMs=this.prepareMs=this.renderMs=0;
    this.detailedSamples.length=this.ordinaryRender.length=this.drawNumber=0;this.pendingDetail=undefined;
    for(const row of Object.values(this.rows))row.length=0;
  }
  instrument(draw:(dt:number,alpha:number)=>void,signal:AbortSignal){
    const scene=this.scene,update=scene.update,prepare=scene.prepareDraw;
    scene.update=(dt)=>{const t=performance.now();update.call(scene,dt);this.updateMs+=performance.now()-t;};
    scene.prepareDraw=()=>{const t=performance.now();prepare.call(scene);this.prepareMs+=performance.now()-t;};
    this.restore=()=>{scene.update=update;scene.prepareDraw=prepare;};
    signal.addEventListener("abort",()=>{this.generation++;this.restore?.();},{once:true});
    return (dt:number,alpha:number)=>{
      if(this.result){draw(dt,alpha);return;}
      const t=performance.now();
      if(this.cpuDetail&&this.start!==undefined&&this.previous>=this.start+warmupMs&&++this.drawNumber%12===0)
        this.pendingDetail=sampleRenderCpu(scene.getEngine().getDevice(),()=>draw(dt,alpha));
      else draw(dt,alpha);
      this.renderMs+=performance.now()-t;
    };
  }
  frame(now:number){
    if(this.result)return;
    this.start??=now;
    const elapsed=now-this.start;
    if(elapsed>=warmupMs && this.previous>=this.start+warmupMs && now>this.previous){
      this.rows.frame.push(now-this.previous);
      this.rows.update.push(this.updateMs);
      this.rows.prepare.push(this.prepareMs);
      this.rows.render.push(this.renderMs);
      if(this.cpuDetail){
        if(this.pendingDetail)this.detailedSamples.push(this.pendingDetail);
        else this.ordinaryRender.push(this.renderMs);
      }
    }
    this.pendingDetail=undefined;
    this.updateMs=this.prepareMs=this.renderMs=0;
    this.previous=now;
    if(now-this.lastPoll>=250){
      this.lastPoll=now;
      this.pollGpu(elapsed>=warmupMs);
    }
    if(elapsed<warmupMs+this.sampleMs||this.rows.frame.length<4)return;
    this.restore?.();
    const rows=this.rows, count=rows.frame.length;
    const fps=1000*count/rows.frame.reduce((a,b)=>a+b,0);
    this.result=[
      fps.toFixed(1)+" FPS · "+count+" kadrova · med / p95 (ms)",
      "Kadar "+distribution(rows.frame),
      "CPU simulacija "+distribution(rows.update),
      "CPU priprema "+distribution(rows.prepare),
      "CPU render i predaja "+distribution(rows.render),
      ...(this.cpuDetail?this.detailReport():[]),
      "GPU glavni "+distribution(rows.mainMs)+" · senke "+distribution(rows.shadowMs),
      "GPU providni "+distribution(rows.transparentMs)+" · refleksioni prolaz "+distribution(rows.reflectionMs),
      "GPU od prvog do poslednjeg merenog prolaza "+distribution(rows.spanMs),
      "GPU mereni intervali bez dupliranja "+distribution(rows.unionMs),
      "Preklapanje glavnog i providnog "+distribution(rows.overlapMs)+" ("+rows.overlapMs.length+" uz.)",
      "GPU uzorci glavnog prolaza "+rows.mainMs.length+" · "+this.gpuStatus,
      "Do završetka GPU reda "+distribution(rows.queue)+" ("+rows.queue.length+" uz.)"
    ].join("\n");
  }
  private detailReport(){
    const samples=this.detailedSamples;
    const metric=(key:keyof ReturnType<typeof sampleRenderCpu>,divisor=1)=>distribution(samples.map(s=>s[key]/divisor));
    return [
      "CPU podela rendera · "+samples.length+" uzoraka · med / p95 · svaki 12. kadar",
      "Upis bafera (writeBuffer) "+metric("uploads")+" ms · pozivi "+metric("writes")+" · KiB "+metric("bytes",1024),
      "Priprema i snimanje unutar render prolaza "+metric("pass")+" ms · prolazi "+metric("passes"),
      "Ostali rad tokom snimanja komandi "+metric("encoder")+" ms · enkoderi "+metric("encoders"),
      "Predaja reda (submit) "+metric("submit")+" ms · pozivi "+metric("submits"),
      "Ostali rad izvan enkodera "+metric("other")+" ms",
      "Zbir po uzorkovanom kadru "+metric("total")+" ms · render bez detaljne sonde "+distribution(this.ordinaryRender)+" ms"
    ];
  }
  private pollGpu(collect:boolean){
    const engine=this.scene.getEngine();
    const sample=engine.getGpuTimings?.(),info=sample?.canonical;
    if(info){
      this.gpuStatus=info.availability;
      if(!info.framesSampled && info.detailCode)this.gpuStatus+=" · "+info.detailCode;
      if(collect && this.gpuCount>=0 && info.framesSampled>this.gpuCount){
        for(const field of ["mainMs","shadowMs","reflectionMs","transparentMs"] as const){
          const ms=sample?.[field];
          if(typeof ms==="number" && Number.isFinite(ms) && ms>=0)this.rows[field].push(ms);
        }
        for(const field of ["spanMs","unionMs","overlapMs"] as const){
          const ms=sample?.intervals?.[field];
          if(typeof ms==="number"&&Number.isFinite(ms)&&ms>=0)this.rows[field].push(ms);
        }
      }
      this.gpuCount=info.framesSampled;
    }
    if(!collect||this.pendingQueue)return;
    const queue=engine.getDevice().queue, generation=this.generation;
    const submitted=performance.now();
    this.pendingQueue=true;
    void queue.onSubmittedWorkDone().then(()=>{
      if(generation===this.generation&&!this.result)this.rows.queue.push(performance.now()-submitted);
    }).catch(()=>{}).finally(()=>{if(generation===this.generation)this.pendingQueue=false;});
  }
}
