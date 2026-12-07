import type {StreetBenchmark} from "./streetBenchmark.ts";

/** Opt-in A/B for the visible building panes. The reflection atlas is also
 * consumed by vehicles, so its normal preparation continues in both arms. */
export class FacadeGlassTrial {
  mode="off";
  savedTriangles=0;
  drawDelta=0;
  private view?:Float32Array;
  track(mesh:object,finish:string){
    if(!["street-glazing","glass","villa-glazing","door-glazing","entry-glazing"].includes(finish))return;
    // Door pools and section views can update their own visibility during B.
    // Preserve those writes, and leave shadow-caster eligibility untouched.
    const pane=mesh as {renderInMainPass:boolean};
    let visible=pane.renderInMainPass;
    Object.defineProperty(pane,"renderInMainPass",{
      configurable:true,enumerable:true,
      get:()=>this.mode==="off"&&visible,
      set:(next:boolean)=>{visible=next;},
    });
  }
  frame(bench:StreetBenchmark,now:number,matrix:Float32Array){
    if(!this.view||matrix.some((value,index)=>value!==this.view![index])){
      this.view=matrix.slice();
      bench.reset();
    }
    bench.frame(now,this);
    if(bench.result)this.mode="off";
  }
}

const query=new URLSearchParams(globalThis.location?.search);
export const facadeGlassTrial=query.get("bench")==="glass"&&query.get("profile")!=="frame"?new FacadeGlassTrial():undefined;
