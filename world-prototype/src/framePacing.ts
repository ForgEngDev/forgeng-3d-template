export interface FrameWindow { median?:number; fps:number; p95:number; scale:number; target:number }

/** Schedule GPU draws on display callbacks while the engine continues its fixed simulation. */
export class FramePacing {
  fixedScale?:number;
  constructor(fixedScale?:number){this.fixedScale=fixedScale;}
  target:30|60=30;
  scale=1;
  private next=0;
  private previous:number|undefined;
  private samples:number[]=[];
  private elapsed=0;
  private slow=0;
  private uneven=0;
  private steady=0;
  private retryAfter=18;
  private maxScale=1;
  private newViewport=true;
  private width=0;
  private height=0;
  private appliedWidth=0;
  private appliedHeight=0;

  reset(){
    this.next=0;this.previous=undefined;
    this.samples.length=0;this.elapsed=0;this.slow=0;this.uneven=0;this.steady=0;
  }
  setTarget(target:30|60){
    this.target=target;this.scale=1;this.newViewport=true;this.retryAfter=18;this.reset();
  }
  setViewport(width:number,height:number,pixelRatio:number){
    this.width=width;this.height=height;
    // The scene already resolves 4x MSAA. Budget the resolved pixels that
    // carry those edges to a high-density phone screen, in either orientation.
    const pixelBudget=this.target===60?480_000:750_000;
    const limit=Math.min(1.5,pixelRatio,Math.sqrt(pixelBudget/Math.max(1,width*height)));
    this.maxScale=Math.max(1,Math.floor(limit*100)/100);
    if(this.newViewport){
      this.scale=Math.min(this.target===60?1:1.25,this.maxScale);
      this.newViewport=false;
    }else{
      this.scale=Math.min(this.scale,this.maxScale);
    }
  }
  // Resizing clears the canvas. Commit only on a draw that will refill it
  // before the browser can composite, including when resuming from idle.
  applyViewportBeforeDraw(resize:(width:number,height:number)=>void){
    if(this.fixedScale!==undefined)this.scale=this.fixedScale;
    if(this.width<=0 || this.height<=0)return;
    const w=Math.max(1,Math.round(this.width*this.scale)),h=Math.max(1,Math.round(this.height*this.scale));
    if(w===this.appliedWidth && h===this.appliedHeight)return;
    resize(w,h);
    this.appliedWidth=w;this.appliedHeight=h;
  }
  due(now:number){
    const period=1000/this.target;
    if(now+.65<this.next)return false;
    if(!this.next || now-this.next>=period)this.next=now+period;
    else this.next+=period;
    return true;
  }
  submitted(now:number):FrameWindow|undefined {
    const last=this.previous;this.previous=now;
    if(last===undefined)return;
    const dt=now-last;
    if(dt<=0)return;
    this.samples.push(dt);this.elapsed+=dt;
    if(this.elapsed<1000 || this.samples.length<2)return;
    const n=this.samples.length,mean=this.elapsed/n;
    const sorted=this.samples.sort((a,b)=>a-b);
    const p95=sorted[Math.ceil(n*.95)-1],budget=1000/this.target;
    // At 60 FPS on a 75 Hz display some frames are spaced 26.7 ms apart.
    // React to recurring stalls beyond that normal variation.
    const uneven=p95>budget*1.65;
    this.slow=mean>budget*1.12?this.slow+1:0;
    this.uneven=uneven?this.uneven+1:0;
    this.steady=!uneven&&mean<budget*1.035?this.steady+1:0;
    if((this.slow>=3 || this.uneven>=2) && this.scale>.80){
      this.scale=Math.max(.80,Math.round(this.scale*100-10)/100);
      this.slow=0;this.uneven=0;this.steady=0;this.retryAfter=Math.min(90,this.retryAfter*2);
    }else if(this.steady>=this.retryAfter && this.scale<this.maxScale){
      this.scale=Math.min(this.maxScale,Math.round(this.scale*100+10)/100);
      this.steady=0;
    }
    this.samples=[];this.elapsed=0;
    if(this.fixedScale!==undefined)this.scale=this.fixedScale;
    return {median:(sorted[(n-1)>>1]+sorted[n>>1])/2,fps:1000/mean,p95,scale:this.scale,target:this.target};
  }
}
