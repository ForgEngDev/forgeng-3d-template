/** Compare just the moving hull on four repetitions of the same passage. */
export class FerryTrial {
  elapsed=0;
  result="";
  private phase=0;
  private start?:number;
  private previous?:number;
  private previousDraws=0;
  private rows=Array.from({length:4},()=>({times:[] as number[],draws:0}));
  get enabled(){return this.phase===1||this.phase===2;}
  get label(){return this.result||"A/B trajekt · "+(this.phase+1)+"/4";}
  reset(){
    if(this.result)return;
    this.start=this.previous=undefined;this.phase=this.elapsed=0;
    for(const row of this.rows){row.times.length=0;row.draws=0;}
  }
  begin(now:number){
    if(this.start===undefined)this.start=now;
    this.elapsed=Math.min(7.5,(now-this.start)/1000);
  }
  frame(now:number,draws:number){
    const row=this.rows[this.phase];
    if(this.previous!==undefined&&this.elapsed>=1.5){
      row.times.push(now-this.previous);row.draws+=Math.max(0,draws-this.previousDraws);
    }
    this.previous=now;this.previousDraws=draws;
    if(this.elapsed<7.5)return;
    if(++this.phase<4){this.start=this.previous=undefined;this.elapsed=0;return;}
    this.result=[false,true].map(on=>{
      const arms=on?[this.rows[1],this.rows[2]]:[this.rows[0],this.rows[3]];
      const times=arms.flatMap(r=>r.times).sort((a,b)=>a-b);
      if(!times.length)return "Nedovoljno kadrova";
      const mean=times.reduce((a,b)=>a+b,0)/times.length;
      const percentile=(p:number)=>times[Math.ceil(p*times.length)-1].toFixed(1);
      return (on?"B":"A")+" "+(1000/mean).toFixed(1)+" FPS · med "+percentile(.5)+" · p95 "+percentile(.95)+
        " ms · n="+times.length+" · crtanja odraza trajekta "+arms.reduce((s,r)=>s+r.draws,0);
    }).join("\n");
    if(!this.rows[1].draws||!this.rows[2].draws)this.result+="\nNevažeće poređenje · odraz nije potvrđen u oba B prolaza.";
  }
}
