/** Opt-in wall-clock frame pacing, not a GPU timer. Never change render quality. */
export class FrameProfile {
 private button:HTMLButtonElement;private output:HTMLOutputElement;
 private start=0;private previous=0;private frames:number[]=[];private cpu:number[]=[];
 constructor(){
  const panel=document.createElement('div');panel.id='frame-profile';panel.style.cssText='position:fixed;top:72px;right:340px;max-width:550px;z-index:40;background:#10232eee;color:white;padding:8px;font:12px monospace;pointer-events:auto';
  this.button=document.createElement('button');this.button.textContent='Izmeri prikaz (15 s)';
  this.output=document.createElement('output');this.output.id='frame-timings';this.output.style.display='block';
  this.button.onclick=()=>{this.start=performance.now();this.previous=0;this.frames=[];this.cpu=[];this.button.disabled=true;this.output.textContent='Zagrevanje 5 s, merenje 10 s…';};
  panel.append(this.button,this.output);document.body.append(panel);
 }
 begin(){return performance.now();}
 end(begin:number,context:unknown){
  if(!this.start)return;
  const now=performance.now(),elapsed=now-this.start;
  if(document.hidden){this.start=0;this.button.disabled=false;this.output.textContent='Merenje prekinuto: prikaz nije aktivan.';return;}
  if(elapsed>5000&&this.previous){this.frames.push(begin-this.previous);this.cpu.push(now-begin);}
  this.previous=begin;
  if(elapsed<15000)return;
  const stats=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return {median:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)]};};
  const canvas=document.querySelector('canvas');
  this.output.textContent=JSON.stringify({samples:this.frames.length,frameMs:stats(this.frames),sceneCpuMs:stats(this.cpu),canvas:[canvas?.width,canvas?.height],context});
  this.start=0;this.button.disabled=false;
 }
 destroy(){this.button.parentElement?.remove();}
}
