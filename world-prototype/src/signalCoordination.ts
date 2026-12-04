import type {Road} from "./contracts.ts";
import {isCityStreet} from "./cityPavement.ts";
import {signalCycle,signalGreenWindow,type CityStreetFixtures,type Signal} from "./cityStreetFixtures.ts";

type Leg={road:Road;to:string;x:number;z:number;length:number;outbound:boolean};
type Link={from:Signal;to:Signal;seconds:number;weight:number};
const wrap=(value:number,cycle:number)=>((value%cycle)+cycle)%cycle;

/** Match main-street through greens on a common cycle in both directions. */
export function coordinateCitySignals(roads:Road[],fixtures:CityStreetFixtures){
  const heads=new Map<string,Signal[]>();
  const streets=new Map<string,Leg[]>();
  for(const signal of fixtures.signals){
    const group=heads.get(signal.junction)??[];
    group.push(signal);heads.set(signal.junction,group);
  }
  for(const road of roads){
    if(!isCityStreet(road.id)||road.points.length!==2)continue;
    const [a,b]=road.points,x=b[0]-a[0],z=b[2]-a[2],length=Math.hypot(x,z);
    if(length<.1)continue;
    for(const [from,to,sign] of [[road.from,road.to,1],[road.to,road.from,-1]] as const){
      const legs=streets.get(from)??[];
      legs.push({road,to,x:sign*x/length,z:sign*z/length,length,outbound:!road.oneWay||sign===1});
      streets.set(from,legs);
    }
  }
  const links:Link[]=[];
  for(const [junction,signals] of heads){
    const legs=streets.get(junction)??[];
    for(const first of legs){
      if(!first.outbound||first.road.width<10&&!first.road.markCentreLine)continue;
      const from=signals.find(head=>{
        const leg=legs.find(arm=>arm.road.id===head.roadId);
        return leg&&leg.x*first.x+leg.z*first.z<-.90&&signalGreenWindow(head,"through");
      });
      if(!from)continue;
      let leg:Leg|undefined=first,seconds=0;
      // A corridor can continue through unlit cross streets.
      for(let hop=0;leg&&hop<5;hop++){
        const current:Leg=leg;
        const speed=current.road.boulevard?11.2:9.5;
        seconds+=current.length/speed+2.5;
        const next=heads.get(current.to);
        if(next){
          const to=next.find(head=>head.roadId===current.road.id&&signalGreenWindow(head,"through"));
          if(to&&to.junction!==from.junction&&signalCycle(from)===signalCycle(to))
            links.push({from,to,seconds,weight:Math.min(first.road.width,current.road.width)/10});
          break;
        }
        leg=streets.get(current.to)?.find(arm=>arm!==current&&arm.outbound&&
          arm.x*current.x+arm.z*current.z>.94&&arm.road.width>=first.road.width*.70);
      }
    }
  }
  const adjacent=new Map<string,{link:Link;cost:Float64Array}[]>();
  for(const {from,to} of links)for(const head of [from,to])
    for(const s of heads.get(head.junction)!)s.coordinated=true;
  for(const link of links){
    const {from,to,seconds,weight}=link,cycle=signalCycle(from);
    const [start,end]=signalGreenWindow(from,"through")!,[targetStart,targetEnd]=signalGreenWindow(to,"through")!;
    const cost=Float64Array.from({length:cycle},(_,shift)=>{
      let delay=0,departures=0;
      for(let depart=start+2;depart<end;depart+=2){
        const queue=depart<start+10?2.75:1;
        for(const variation of [.9,1,1.1]){
          const arrival=wrap(depart+seconds*variation+shift,cycle);
          if(arrival<targetStart||arrival>=targetEnd)delay+=queue*(30+.35*wrap(targetStart-arrival,cycle));
          departures+=queue;
        }
      }
      return weight*delay/departures;
    });
    for(const {junction} of [from,to]){
      const entries=adjacent.get(junction)??[];
      entries.push({link,cost});adjacent.set(junction,entries);
    }
  }
  const stations=[...adjacent.keys()].sort((a,b)=>adjacent.get(b)!.length-adjacent.get(a)!.length||a.localeCompare(b));
  const offsets=new Map(stations.map(junction=>[junction,heads.get(junction)![0].offset]));
  for(let pass=0;pass<12;pass++){
    let changed=false;
    for(const junction of stations){
      const entries=adjacent.get(junction)!,cycle=entries[0].cost.length;
      const score=(offset:number)=>entries.reduce((sum,{link:{from,to},cost})=>{
        const a=from.junction===junction?offset:offsets.get(from.junction)!;
        const b=to.junction===junction?offset:offsets.get(to.junction)!;
        return sum+cost[wrap(b-a,cycle)];
      },0);
      const original=offsets.get(junction)!;
      let best=original,lowest=score(original);
      for(let offset=0;offset<cycle;offset++){
        const candidate=score(offset);
        if(candidate<lowest-1e-8){lowest=candidate;best=offset;}
      }
      if(best!==original){offsets.set(junction,best);changed=true;}
    }
    if(!changed)break;
  }
  for(const [junction,offset] of offsets)for(const s of heads.get(junction)!)s.offset=offset;
  for(const crossing of fixtures.pedestrianCrossings??[]){
    const offset=offsets.get(crossing.junction);
    if(offset!==undefined)crossing.offset=offset;
  }
}
