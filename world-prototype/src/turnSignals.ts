import type {V3} from "./contracts.ts";

export type TurnSignal="left"|"right";

export function junctionTurnSignal(a:V3,b:V3,c:V3):TurnSignal|undefined{
  const x=b[0]-a[0],z=b[2]-a[2],nextX=c[0]-b[0],nextZ=c[2]-b[2];
  const angle=Math.atan2(x*nextZ-z*nextX,x*nextX+z*nextZ);
  if(angle>.22)return "right";
  if(angle<-.22)return "left";
}

export class TurnSignalBlink {
  private readonly signals=new WeakMap<object,{direction:TurnSignal;since:number}>();

  visible(vehicle:object,direction:TurnSignal|undefined,now:number):TurnSignal|undefined{
    if(!direction){
      this.signals.delete(vehicle);
      return;
    }
    const last=this.signals.get(vehicle);
    if(last?.direction!==direction){
      this.signals.set(vehicle,{direction,since:now});
      return direction;
    }
    return (now-last.since)%0.72<0.38?direction:undefined;
  }
}
