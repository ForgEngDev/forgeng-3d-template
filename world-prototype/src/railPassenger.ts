import type {V3} from "./contracts.ts";
import type {RailStation} from "./islandRail.ts";
import {offset,xz} from "./islandRailAlignment.ts";
import {islandRailService} from "./islandRailService.ts";
import {sharedPlatformEdge} from "./islandRailStation.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";

type Train=ReturnType<typeof islandRailService>;
type Service={train:Train;code:string;singleTrack:boolean;offset:number;calls?:string[]};

/** The moving model and the passenger camera share the same clock. */
export class RailPassenger {
  private aboard?:Service;
  private start?:number;
  private stations:Map<string,RailStation>;
  private services:Service[];
  private clockShift=new Map<object,number>();
  constructor(stations:RailStation[],services:Service[]){
    this.stations=new Map(stations.map(s=>[s.id,s]));
    this.services=services;
  }
  elapsed(now:number){
    this.start??=now;
    return Math.max(0,now-this.start);
  }
  get riding(){return !!this.aboard;}
  leave(){this.aboard=undefined;}
  shift(train:object){return this.clockShift.get(train)??0;}
  private time(service:Service,now:number){return this.elapsed(now)+service.offset+this.shift(service.train);}
  private berth(station:RailStation,singleTrack:boolean,far:boolean){
    const v=singleTrack&&station.transfer?-2*regionalTrackOffset-sharedPlatformEdge(station)+.57:
      far?-2*regionalTrackOffset-2.7:2.7;
    const [x,z]=offset(xz(station.point),station.direction,0,station.side*v);
    return [x,station.platform[1],z] as V3;
  }
  private opposite(station:RailStation,track:V3){
    const {direction,side,point}=station;
    const lateral=((track[0]-point[0])*-direction[1]+(track[2]-point[2])*direction[0])*side;
    return !!station.doubleTrack&&lateral < -regionalTrackOffset;
  }
  private visit(service:Service,now:number){
    const {train}=service,motion=train.motion(this.time(service,now));
    const station=motion.stop?this.stations.get(motion.stop):undefined;
    if(!station)return;
    const track=train.sample(motion.metres,motion.increasing);
    return {point:this.berth(station,service.singleTrack,this.opposite(station,track)),station};
  }
  private waiting(position:V3,now:number){
    let result:{service:Service;wait:number}|undefined,best=2.15;
    for(const service of this.services)for(const id of service.calls??[]){
      const station=this.stations.get(id)!;
      if(Math.abs(station.platform[1]-position[1])>.60)continue;
      for(const far of station.doubleTrack&&!service.singleTrack?[true,false]:[false]){
        const [x,,z]=this.berth(station,service.singleTrack,far),gap=Math.hypot(x-position[0],z-position[2]);
        if(gap>=best)continue;
        const time=this.time(service,now);
        const wait=service.train.nextStop(time,id,station.doubleTrack&&!service.singleTrack&&station.transfer?
          (increasing,metres)=>this.opposite(station,service.train.sample(metres,increasing))===far:undefined);
        if(!Number.isFinite(wait))continue;
        best=gap;result={service,wait};
      }
    }
    return result;
  }
  private boarding(position:V3,now:number){
    let best:Service|undefined,distance=2.15;
    for(const service of this.services){
      const visit=this.visit(service,now);
      if(!visit||Math.abs(visit.point[1]-position[1])>.60)continue;
      const gap=Math.hypot(visit.point[0]-position[0],visit.point[2]-position[2]);
      if(gap<distance){distance=gap;best=service;}
    }
    return best;
  }
  action(position:V3,now:number){
    if(this.aboard){
      const visit=this.visit(this.aboard,now);
      return visit?"Iskrcaj se · "+visit.station.name:"Vožnja · "+this.aboard.code;
    }
    const next=this.boarding(position,now);
    if(next)return "Ukrcaj se · "+next.code;
    const waiting=this.waiting(position,now);
    return waiting?"Sačekaj · "+waiting.service.code:"";
  }
  use(position:V3,now:number){
    if(this.aboard){
      const visit=this.visit(this.aboard,now);
      if(!visit)return;
      this.leave();
      return {exit:visit.point,station:visit.station};
    }
    const service=this.boarding(position,now);
    if(service){this.aboard=service;return {};}
    const waiting=this.waiting(position,now);
    if(waiting){
      const {train}=waiting.service;
      this.clockShift.set(train,this.shift(train)+Math.max(0,waiting.wait-7));
      return {waiting:true};
    }
  }
  view(now:number){
    if(!this.aboard)return;
    const {train}=this.aboard;
    const m=train.motion(this.time(this.aboard,now)),direction=m.increasing?1:-1;
    const cab=train.sample(m.metres+direction*17.8,m.increasing);
    const behind=train.sample(m.metres+direction*10,m.increasing);
    const dx=cab[0]-behind[0],dz=cab[2]-behind[2],length=Math.hypot(dx,dz)||1;
    const yaw=Math.atan2(dx,dz),grade=(cab[1]-behind[1])/length;
    const point:V3=[cab[0]+1.25*dx/length,cab[1]+2.6+1.25*grade,cab[2]+1.25*dz/length];
    return {point,yaw,grade};
  }
}
