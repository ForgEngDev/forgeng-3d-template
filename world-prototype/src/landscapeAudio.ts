import {surfExposure} from "./shoreline.ts";
import {corridorDistance} from "./woodland.ts";
import type {Road} from "./contracts.ts";
import type { Terrain } from "./terrain.ts";
import { exposure } from "./habitat.ts";

// One shared noise buffer feeds wind, running water and short footfalls.
// The audio graph is created inside the user's first walking gesture.
export class LandscapeAudio {
  private context?:AudioContext;
  private noise?:AudioBuffer;
  private wind?:GainNode;
  private stream?:GainNode;
  private surf?:GainNode;
  private surfPan?:StereoPannerNode;
  private swell={gain:0,dx:0,dz:0};
  private nextShore=0;
  private pan?:StereoPannerNode;
  private previous?:[number,number];
  private distance=0;
  private nextSample=0;
  private wet=0;
  private rocky=false;
  private paved=false;
  private roadDistance=corridorDistance([],1);
  setRoads(roads:Road[]){this.roadDistance=corridorDistance(roads,1);}
  private active=false;

  setWalking(active:boolean){
    this.active=active;
    this.previous=undefined;this.distance=0;this.nextSample=0;this.nextShore=0;
    if(!active){if(this.context)void this.context.suspend().catch(()=>{});return;}
    if(typeof AudioContext==="undefined")return;
    if(!this.context){
      const ctx=this.context=new AudioContext();
      const noise=this.noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      const layer=(type:BiquadFilterType,frequency:number,output:AudioNode)=>{
        const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
        source.buffer=noise;source.loop=true;filter.type=type;filter.frequency.value=frequency;
        gain.gain.value=0;
        source.connect(filter).connect(gain).connect(output);source.start();return gain;
      };
      this.pan=ctx.createStereoPanner();this.pan.connect(ctx.destination);
      this.wind=layer("lowpass",520,ctx.destination);
      this.stream=layer("bandpass",1800,this.pan);
      this.surfPan=ctx.createStereoPanner();this.surfPan.connect(ctx.destination);
      this.surf=layer("lowpass",1180,this.surfPan);
    }
    void this.context.resume().catch(()=>{});
  }

  update(x:number,z:number,yaw:number,grounded:boolean,terrain:Terrain,wind:number){
    const ctx=this.context;
    if(!this.active || ctx?.state!=="running")return;
    const now=ctx.currentTime,prev=this.previous;
    this.previous=[x,z];
    if(now>=this.nextSample){
      this.nextSample=now+.24;
      const n=terrain.gridNormal(x,z),height=terrain.surface(x,z);
      this.wet=terrain.landscape.wetAt(x,z);
      this.paved=this.roadDistance(x,z)<.3;
      this.rocky=n[1]<.91 || terrain.landscape.barAt(x,z)>.42;
      const open=exposure(height,n[0],n[2],0,this.wet);
      this.wind!.gain.setTargetAtTime(wind*(.032+.12*open)*(.91+.09*Math.sin(now*.71)),now,.35);
      this.stream!.gain.setTargetAtTime(this.wet*.095,now,.35);
      if(now>=this.nextShore){
        this.swell=surfExposure(terrain,x,z);this.nextShore=now+1.1;
      }
      const wash=(.5+.5*Math.sin(now*.84+.53*Math.sin(now*.32)))**2;
      this.surf!.gain.setTargetAtTime(this.swell.gain*(.09+.21*wash)*(.65+.35*wind),now,.3);
      this.surfPan!.pan.setTargetAtTime(.72*(-Math.cos(yaw)*this.swell.dx+Math.sin(yaw)*this.swell.dz),now,.3);
      if(this.wet>.02){
        let dx=0,dz=0,best=Infinity;
        for(const river of terrain.landscape.channels)for(const p of river){
          const rx=p.x-x,rz=p.z-z,d=rx*rx+rz*rz;
          if(d<best){best=d;dx=rx;dz=rz;}
        }
        this.pan!.pan.setTargetAtTime((-Math.cos(yaw)*dx+Math.sin(yaw)*dz)/Math.max(1,Math.sqrt(best)),now,.22);
      }
    }
    const moved=prev?Math.hypot(x-prev[0],z-prev[1]):0;
    if(!grounded || moved>2){this.distance=0;return;}
    this.distance+=moved;
    if(this.distance<1.55)return;
    this.distance%=1.55;
    const step=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    step.buffer=this.noise!;filter.type="lowpass";
    filter.frequency.value=this.paved?2800:this.wet>.75?1350:this.rocky?2100:730;
    gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.14,now+.014);
    gain.gain.exponentialRampToValueAtTime(.0001,now+(this.paved?.065:.12));
    step.connect(filter).connect(gain).connect(ctx.destination);
    step.onended=()=>{step.disconnect();filter.disconnect();gain.disconnect();};
    step.start(now,Math.random());step.stop(now+.13);
  }
  destroy(){this.active=false;if(this.context)void this.context.close().catch(()=>{});}
}
