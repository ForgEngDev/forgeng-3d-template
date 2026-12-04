import {pedestrianSignal,signalColor,signalCycle,type CityStreetFixtures,type PedestrianCrossing,
  type Signal,type SignalColor} from "./cityStreetFixtures.ts";
import type {CapeTurn} from "./capeRoadRules.ts";

export type SignalRequest=(head:Signal,turn:CapeTurn,secondsToStop:number)=>void;
type PedestrianDetector=(junction:string)=>{waiting:boolean;crossing:boolean};
type Phase={head:Signal;turn:"through"|"left";calls:number;waitingSince?:number;lastCall:number};
type Stage="green"|"amber"|"clear"|"walk";
type Junction={phases:Map<number,Phase>;defaultPhase:Phase;stage:Stage;since:number;
  walkDue:number;walkDuration:number;walkCallSince?:number;lastWalkEnd:number;phase:Phase};
const phaseId=(head:Signal,turn:CapeTurn)=>head.group*2+Number(turn==="left");
const clearance=2,amber=3,walk=10,pedestrianClearance=18;
const maxPedestrianPriorityDelay=20,vehicleServiceBetweenWalks=16;

/** A shared vehicle and pedestrian controller. The baked offsets bias corridor greens. */
export function capeSignalControl(fixtures:CityStreetFixtures){
  const junctions=new Map<string,Junction>();
  const phasesAt=new Map<string,Map<number,Phase>>();
  for(const head of fixtures.signals){
    if(!head.turns)continue;
    const phases=phasesAt.get(head.junction)??new Map<number,Phase>();
    phasesAt.set(head.junction,phases);
    for(const movement of head.turns){
      const id=phaseId(head,movement),existing=phases.get(id);
      if(existing&&(movement==="right"||existing.head.turns!.includes(existing.turn)))continue;
      phases.set(id,{head,turn:movement==="left"?"left":"through",calls:0,lastCall:-Infinity});
    }
  }
  for(const [id,phases] of phasesAt){
    const defaultPhase=[...phases.values()].sort((a,b)=>Number(a.turn==="left")-Number(b.turn==="left")||a.head.group-b.head.group)[0];
    junctions.set(id,{phases,defaultPhase,stage:"clear",phase:defaultPhase,since:-Infinity,
      walkDue:Infinity,walkDuration:0,lastWalkEnd:-Infinity});
  }
  for(const crossing of fixtures.pedestrianCrossings??[]){
    const j=junctions.get(crossing.junction);
    if(!j)continue;
    const [[x,,z],[a,,b]]=crossing.landings;
    j.walkDuration=Math.max(j.walkDuration,walk+pedestrianClearance,walk+Math.hypot(x-a,z-b)/1.15);
  }
  let sample=-Infinity,revision=0;
  let pedestrianDetector:PedestrianDetector|undefined;
  function setPedestrianDetector(detector:PedestrianDetector){
    pedestrianDetector=detector;
  }
  const request:SignalRequest=(head,turn,eta)=>{
    if(eta>4.5)return;
    const phase=junctions.get(head.junction)?.phases.get(phaseId(head,turn));
    if(phase)phase.calls+=eta<=.8?2:1;
  };
  function update(seconds:number,detect:(request:SignalRequest)=>void,occupied:(junction:string)=>boolean){
    if(seconds-sample<.199)return;
    for(const j of junctions.values())for(const phase of j.phases.values())phase.calls=0;
    detect(request);
    for(const [id,j] of junctions){
      const {defaultPhase,phase,phases,stage}=j;
      const cycle=signalCycle(defaultPhase.head);
      if(sample===-Infinity&&j.walkDuration){
        const offset=defaultPhase.head.offset;
        const clock=((seconds+offset)%cycle+cycle)%cycle;
        const scheduledWalk=cycle-32;
        j.walkDue=seconds+(clock<scheduledWalk?scheduledWalk-clock:scheduledWalk+cycle-clock);
      }
      const elapsed=seconds-j.since;
      let candidate:Phase|undefined,highest=-Infinity;
      for(const p of phases.values()){
        if(p.calls)p.lastCall=seconds;
        if(!p.calls||(p===phase&&stage==="green")){p.waitingSince=undefined;continue;}
        p.waitingSince??=seconds;
        const age=seconds-p.waitingSince;
        const corridor=p.turn==="through"&&p.head.coordinated&&
          (signalColor(p.head,seconds,p.head.turns!.includes("through")?"through":"right")==="green"||p===defaultPhase);
        const score=age+Math.min(p.calls,10)*1.5+(corridor?5:0)+(age>=34?35:0);
        if(score>highest){candidate=p;highest=score;}
      }
      const setStage=(next:Stage)=>{j.stage=next;j.since=seconds;revision++;};
      const pedestrians=j.walkDuration?pedestrianDetector?.(id):undefined;
      const acceptingWalkers=stage==="walk"&&elapsed<walk;
      if(pedestrians?.waiting&&!acceptingWalkers)j.walkCallSince??=seconds;
      const vehicleDemand=phase.calls>0||candidate!==undefined;
      // Latch short curb calls. A continuous stream of pedestrians and cars must
      // leave a real vehicle green between successive pedestrian services.
      const walkDue=pedestrians
        ? j.walkCallSince!==undefined&&(!vehicleDemand||
          seconds-j.lastWalkEnd>=vehicleServiceBetweenWalks&&seconds-j.walkCallSince>=maxPedestrianPriorityDelay)
        : seconds>=j.walkDue;
      if(stage==="green"){
        const left=phase.turn==="left",min=left?5:7,max=left?11:24;
        const competing=walkDue||candidate!==undefined||(left&&seconds-phase.lastCall>=2);
        if(pedestrians?.crossing||elapsed>=min&&competing&&(walkDue||elapsed>=max||seconds-phase.lastCall>=2))
          setStage("amber");
      }else if(stage==="amber"){
        if(elapsed>=amber)setStage("clear");
      }else if(stage==="walk"){
        if(sample<j.since+walk&&seconds>=j.since+walk)revision++;
        if(pedestrians?elapsed>=walk&&!pedestrians.crossing:elapsed>=j.walkDuration){
          j.lastWalkEnd=seconds;
          setStage("clear");
        }
      }else if(elapsed>=clearance&&!occupied(id)){
        if(walkDue){
          j.walkCallSince=undefined;
          j.walkDue=seconds+Math.max(cycle,j.walkDuration+clearance);
          setStage("walk");
        }else if(!pedestrians?.crossing){
          j.phase=candidate??defaultPhase;
          setStage("green");
        }
      }
    }
    sample=seconds;
  }
  function vehicleColor(head:Signal,seconds:number,turn:CapeTurn="through"):SignalColor{
    const j=head.turns&&junctions.get(head.junction);
    if(!j)return signalColor(head,seconds,turn);
    if(sample===-Infinity)return pedestrianDetector?"red":signalColor(head,seconds,turn);
    if(!head.turns!.includes(turn)||j.phase!==j.phases.get(phaseId(head,turn)))return "red";
    return j.stage==="green"||j.stage==="amber"?j.stage:"red";
  }
  function crossingColor(crossing:PedestrianCrossing,seconds:number,occupied=false){
    const j=junctions.get(crossing.junction);
    if(!j)return pedestrianSignal(crossing,seconds,occupied);
    if(sample===-Infinity)return pedestrianDetector?"stop":pedestrianSignal(crossing,seconds,occupied);
    return j.stage!=="walk"?"stop":sample-j.since>=walk?"clearance":occupied?"stop":"walk";
  }
  return {update,vehicleColor,crossingColor,setPedestrianDetector,revision:()=>revision};
}
