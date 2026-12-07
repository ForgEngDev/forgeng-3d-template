/** Same-camera ABBA comparison, driven only by presented game frames. */
export class StreetBenchmark {
  private readonly modes=["off","all","all","off"];
  private readonly samples:{dt:number;saved:number;draws:number}[][]=[[],[],[],[]];
  private phase=0;
  private start=0;
  private previous=0;
  private finished="";
  private readonly showGeometry:boolean;
  constructor(showGeometry=true){this.showGeometry=showGeometry;}
  get result(){return this.finished;}
  get label(){
    if(this.finished)return this.finished;
    const remaining=(this.modes.length-this.phase)*6500-(this.previous-this.start);
    return "A/B "+(this.phase+1)+"/4 · još oko "+Math.max(1,Math.ceil(remaining/1000))+" s";
  }
  reset(){if(!this.finished){this.phase=0;this.start=this.previous=0;for(const row of this.samples)row.length=0;}}
  frame(now:number,state:{mode:string;savedTriangles:number;drawDelta:number}){
    if(this.finished)return;
    const mode=this.modes[this.phase];
    if(!this.start||state.mode!==mode){state.mode=mode;this.start=this.previous=now;return;}
    const dt=now-this.previous;this.previous=now;
    if(now-this.start<1500||dt<=0)return;
    this.samples[this.phase].push({dt,saved:state.savedTriangles,draws:state.drawDelta});
    if(now-this.start<6500||this.samples[this.phase].length<4)return;
    if(++this.phase<this.modes.length){state.mode=this.modes[this.phase];this.start=this.previous=now;return;}
    const describe=(key:string)=>{
      const rows=this.samples.flatMap((r,i)=>this.modes[i]===key?r:[]),times=rows.map(r=>r.dt).sort((a,b)=>a-b);
      const mean=times.reduce((a,b)=>a+b)/times.length,mid=times.length>>1;
      const median=(times[mid]+times[(times.length-1)>>1])/2,p95=times[Math.ceil(times.length*.95)-1];
      const cost=key==="all"&&this.showGeometry?" · −"+Math.round(rows.reduce((sum,r)=>sum+r.saved,0)/rows.length/1000)+"k △ · Δ poziva "+Math.round(rows.reduce((sum,r)=>sum+r.draws,0)/rows.length):"";
      return (key==="off"?"A":"B")+" "+(1000/mean).toFixed(1)+" FPS · med "+median.toFixed(0)+" · p95 "+p95.toFixed(0)+" ms"+cost;
    };
    this.finished=describe("off")+"\n"+describe("all");
    state.mode="all";
  }
}
