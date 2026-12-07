import {pavementTrial} from "./pavementTrial.ts";

type PavementState={mode:string;savedTriangles:number;drawDelta:number};
const phases=["A","B","C","C","B","A"] as const;
const warmup=2000,windowMs=8000;

function p95(sorted:number[]){return sorted[Math.ceil(sorted.length*.95)-1];}

export class PixelLoadTrial {
  private phase=0;
  private start=0;
  private previous=0;
  private rows=phases.map(()=>[] as number[]);
  private sizes:Record<string,string>={};
  private pose:number[]=[];
  private width=0;
  private height=0;
  result="";
  private readonly pavement:PavementState;
  constructor(pavement:PavementState){this.pavement=pavement;}
  get scale(){return phases[this.phase]==="C"?.6:.8;}
  get geometryHeight(){return Math.max(1,Math.round(this.height*.8));}
  get label(){return this.result||"Merenje "+(this.phase+1)+"/6 · još oko "+Math.ceil(((6-this.phase)*windowMs-(this.previous-this.start))/1000)+" s";}
  setViewport(width:number,height:number){
    if(this.width===width&&this.height===height)return;
    this.width=width;this.height=height;this.reset();
  }
  reset(){
    if(this.result)return;
    this.phase=0;this.start=this.previous=0;this.pose=[];this.sizes={};
    for(const samples of this.rows)samples.length=0;
    this.pavement.mode="off";
  }
  frame(now:number,camera:{position:ArrayLike<number>;target:ArrayLike<number>},canvas:{width:number;height:number}){
    if(this.result)return;
    this.pavement.savedTriangles=this.pavement.drawDelta=0;
    const pose=[camera.position[0],camera.position[1],camera.position[2],camera.target[0],camera.target[1],camera.target[2]];
    if(this.pose.length&&pose.some((v,i)=>Math.abs(v-this.pose[i])>.001))this.reset();
    if(!this.pose.length)this.pose=pose;
    if(!this.start){this.previous=this.start=now;return;}
    const dt=now-this.previous, elapsed=now-this.start;
    this.previous=now;
    if(elapsed-dt<warmup||dt<=0)return;
    const arm=phases[this.phase],samples=this.rows[this.phase];
    samples.push(dt);this.sizes[arm]=canvas.width+"×"+canvas.height;
    if(elapsed<windowMs||samples.length<8)return;
    this.phase++;
    this.previous=this.start=now;
    this.pavement.mode=phases[this.phase]==="A"?"off":"all";
    if(this.phase<phases.length)return;
    this.result=["A","B","C"].map(key=>{
      const runs=this.rows.filter((_,i)=>phases[i]===key);
      const times=runs.flat().sort((a,b)=>a-b),n=times.length;
      const fps=n*1000/times.reduce((a,b)=>a+b,0);
      const med=(times[(n-1)>>1]+times[n>>1])/2;
      const tails=runs.map(run=>Math.round(p95([...run].sort((a,b)=>a-b)))).join("/");
      return key+" "+this.sizes[key]+" · "+fps.toFixed(1)+" FPS · med "+med.toFixed(0)+" · p95 "+p95(times).toFixed(0)+" ms · p95 po krugu "+tails+" ms · n="+n;
    }).join("\n");
  }
}

export const pixelLoadTrial=pavementTrial&&new URLSearchParams(globalThis.location?.search).get("bench")==="pixels"?new PixelLoadTrial(pavementTrial):undefined;
