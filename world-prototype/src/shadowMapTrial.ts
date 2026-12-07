import {StreetBenchmark} from "./streetBenchmark.ts";

type Counts={rendered:number;reused:number};
export class ShadowMapTrial{
  private benchmark=new StreetBenchmark(false);
  private previous?:Counts;
  private counts=[{rendered:0,reused:0},{rendered:0,reused:0}];
  mode="off";
  savedTriangles=0;
  drawDelta=0;
  active=false;
  get key(){return this.active&&this.mode==="all"?"obala-frozen-view":null;}
  get label(){return this.benchmark.label;}
  get result(){
    if(!this.benchmark.result)return "";
    const [a,b]=this.counts;
    return this.benchmark.result+"\nCrtanje / ponovna upotreba mape · A "+a.rendered+"/"+a.reused+" · B "+b.rendered+"/"+b.reused;
  }
  reset(){
    if(this.benchmark.result)return;
    this.active=false;this.mode="off";this.previous=undefined;
    this.counts=[{rendered:0,reused:0},{rendered:0,reused:0}];
    this.benchmark.reset();
  }
  record(current:Counts){
    if(this.active&&this.previous){
      const arm=this.counts[this.mode==="all"?1:0];
      arm.rendered+=Math.max(0,current.rendered-this.previous.rendered);
      arm.reused+=Math.max(0,current.reused-this.previous.reused);
    }
    this.previous=current;
  }
  frame(now:number){
    this.benchmark.frame(now,this);
    this.active=!this.benchmark.result;
  }
}
const query=new URLSearchParams(globalThis.location?.search);
export const shadowMapTrial=query.get("bench")==="shadow-map"&&query.get("profile")!=="frame"?new ShadowMapTrial():undefined;
