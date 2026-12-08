import {junctionTurnSignal,type TurnSignal} from "./turnSignals.ts";
import {roadCurvature,type WheelMotion} from "./wheelMotion.ts";
import type {Road,V3} from "./contracts.ts";
import {clamp,mix,random,seedOf,smooth} from "./math.ts";
import {kmh,motorwayTrafficRoads,wrap,type TrafficLine,type TrafficRamp,type TrafficStreet} from "./motorwayTrafficRoads.ts";
import {horizontal} from "./roadSampling.ts";
import {driverSpeedFactor} from "./driverSpeed.ts";
import {signalColor,type Signal} from "./cityStreetFixtures.ts";
import type {SignalRequest} from "./capeSignalControl.ts";
import type {CapeLaneVehicles} from "./capeRoadRules.ts";

const lengths={sedan:4.55,wagon:4.72,truck:16.5};
type Kind=keyof typeof lengths;
type LaneChange={to:number;time:number};
type Position={path:TrafficLine|TrafficRamp|TrafficStreet;d:number;lateral:number};
export interface MotorwayVehicle {
  kind:Kind;
  tint:number;
  speed:number;
  wheelDistance:number;
  previousWheelDistance:number;
  braking?:boolean;
  cruise:number;
  lane:number;
  path:Position["path"];
  d:number;
  active:boolean;
  previous:Position;
  change?:LaneChange;
  merging?:boolean;
  exit?:TrafficRamp;
  exitAfter:number;
  laneBias:number;
  driftPhase:number;
  driftFreq:number;
  gapBias:number;
  ride?:"scenic"|"entry"|"exit"|"city";
}
type Occupant={car:MotorwayVehicle;d:number};
type Lane={length:number;closed:boolean;cars:Occupant[]};
const step=.075,changeTime=3.35;
const isLine=(path:Position["path"]):path is TrafficLine=>"code" in path;
const isStreet=(path:Position["path"]):path is TrafficStreet=>"entry" in path;
const normalize=(lane:Lane,d:number)=>lane.closed?wrap(d,lane.length):d;
const clearance=(a:MotorwayVehicle,b:MotorwayVehicle)=>(lengths[a.kind]+lengths[b.kind])/2+2.4+a.gapBias;
const lateral=(car:MotorwayVehicle)=>{
  if(car.change)return mix(car.lane,car.change.to,smooth(car.change.time/changeTime));
  if(!isLine(car.path))return car.lane;
  const wander=Math.sin(car.wheelDistance*car.driftFreq+car.driftPhase)*(car.kind==="truck"?.012:.025);
  return car.lane+car.laneBias+wander;
};

function insertion(cars:Occupant[],d:number){
  let lo=0,hi=cars.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(cars[mid].d<d)lo=mid+1;else hi=mid;}
  return lo;
}
function neighbor(lane:Lane,d:number,car:MotorwayVehicle,direction:1|-1){
  const {cars,length,closed}=lane;
  const first=insertion(cars,d)-(direction===1?0:1);
  for(let i=0;i<cars.length;i++){
    const index=first+i*direction;
    if(!closed&&(index<0||index>=cars.length))return;
    const other=cars[(index+cars.length)%cars.length];
    if(other.car!==car)return {car:other.car,gap:Math.abs(other.d-d+(index<0?-length:index>=cars.length?length:0))};
  }
}
function free(lane:Lane,d:number,car:MotorwayVehicle,speed=car.speed){
  d=normalize(lane,d);
  const front=neighbor(lane,d,car,1),rear=neighbor(lane,d,car,-1);
  return (!front||front.gap>=clearance(car,front.car)+speed*.95+Math.max(0,speed-front.car.speed)*1.5)&&
    (!rear||rear.gap>=clearance(car,rear.car)+rear.car.speed*1.1+Math.max(0,rear.car.speed-speed)*2.3);
}
const followingPace=(room:number,speed:number,frontSpeed:number)=>
  Math.max(0,Math.min(frontSpeed+(room-speed*1.18)*.62,Math.sqrt(frontSpeed**2+5.8*room)));
function follow(car:MotorwayVehicle,lane:Lane,d:number){
  const front=neighbor(lane,normalize(lane,d),car,1);
  if(!front)return {pace:Infinity,room:Infinity,frontSpeed:Infinity};
  const room=Math.max(0,front.gap-clearance(car,front.car));
  const frontSpeed=front.car.speed;
  const pace=followingPace(room,car.speed,frontSpeed);
  return {pace,room,frontSpeed};
}

const passingAdvantage=kmh(8);
function anticipatesPass(car:MotorwayVehicle,lead:ReturnType<typeof follow>,cruise:number){
  const closing=cruise-lead.frontSpeed;
  return !!car.ride&&cruise>=kmh(95)&&closing>passingAdvantage&&
    lead.room<Math.max(car.speed,cruise*.65)*1.25+closing*(changeTime+2);
}

export function motorwayTrafficService(roads:Road[],surface:(x:number,z:number)=>number,seed:string,signals?:Signal[],
  junctionBlocked?:(junction:string)=>boolean,otherVehicles?:CapeLaneVehicles,vehicleColor=signalColor){
  const network=motorwayTrafficRoads(roads,surface,signals);
  if(!network)return;
  const {lines,ramps,city}=network,randomize=random(seedOf(seed,"motorway traffic"));
  const cars:MotorwayVehicle[]=[];
  const lanes=new Map<MotorwayVehicle["path"],Lane[]>();
  for(const path of [...lines,...ramps,...(city?[city.path]:[])]){
    const closed=isLine(path)&&path.closed;
    lanes.set(path,Array.from({length:isLine(path)?2:1},()=>({length:path.length,closed,cars:[]})));
  }
  const laneFor=(path:MotorwayVehicle["path"],lane=0)=>lanes.get(path)![lane];
  const linkStation=(segment:TrafficStreet["segments"][number],distance:number)=>
    mix(segment.start,segment.end,clamp((distance-segment.first)/(segment.last-segment.first),0,1));
  // Through traffic can only use routes that lead back into the motorway network.
  const continuous=new Set(lines.filter(line=>line.closed));
  for(let size=-1;size!==continuous.size;){
    size=continuous.size;
    for(const line of lines)if(line.exits.some(ramp=>ramp.to&&continuous.has(ramp.to.line)))continuous.add(line);
  }
  const throughExits=new Map(lines.map(line=>[line,line.exits.filter(ramp=>ramp.to&&continuous.has(ramp.to.line))]));
  const preferredEntry=ramps.find(ramp=>ramp.road.id==="ring-ramp-south-peninsula-positive-on");
  const preferredExit=ramps.find(ramp=>ramp.road.id==="ring-ramp-south-peninsula-positive-off");
  const arrive=(path:MotorwayVehicle["path"],d:number,lane=0):Position=>({path,d,lateral:lane});
  function makeCar(path:MotorwayVehicle["path"],d:number,lane:number,kind:Kind,ride?:MotorwayVehicle["ride"]):MotorwayVehicle{
    const variation=randomize();
    const cruise=kmh(kind==="truck"?78+12*variation:ride?130:130*driverSpeedFactor(variation));
    const limit=isLine(path)&&!ride&&kind!=="truck"?path.openRoadSpeed(d):path.speed(d);
    const maxLaneBias=kind==="truck"?.035:.07;
    const laneBias=(randomize()*2-1)*maxLaneBias;
    const driftPhase=randomize()*Math.PI*2;
    const driftFreq=.025+randomize()*.025;
    const gapBias=(randomize()-.35)*1.6;
    return {kind,tint:(randomize()*8)|0,cruise,speed:Math.min(cruise,limit),path,d,lane,
      wheelDistance:d,previousWheelDistance:d,exitAfter:randomize()*7200,
      laneBias,driftPhase,driftFreq,gapBias,previous:arrive(path,d,lane),active:true,ride};
  }
  for(const line of lines)for(const lane of [0,1]){
    if(!line.closed&&!throughExits.get(line)!.some(ramp=>ramp.from!.lane===lane))continue;
    const count=Math.floor(line.length/(lane===0?172:460));
    for(let i=0;i<count;i++){
      const d=line.length*(i+.15+.64*randomize())/count;
      const kind=lane===0&&randomize()<.29?"truck":randomize()<.35?"wagon":"sedan";
      cars.push(makeCar(line,d,lane,kind));
    }
  }

  function occupy(lane:Lane,d:number,car:MotorwayVehicle,sorted=false){
    const slot={d:normalize(lane,d),car};
    if(sorted)lane.cars.splice(insertion(lane.cars,slot.d),0,slot);
    else lane.cars.push(slot);
  }
  function resetLanes(){
    for(const group of lanes.values())for(const lane of group)lane.cars.length=0;
    for(const car of cars){
      if(!car.active)continue;
      occupy(laneFor(car.path,car.lane),car.d,car);
      if(car.change)occupy(laneFor(car.path,car.change.to),car.d,car);
      if(isLine(car.path)||isStreet(car.path))continue;
      const {from,to,length}=car.path;
      if(from&&car.d<(from.length?from.length*.62:16))occupy(laneFor(from.line,from.lane),from.d+car.d,car);
      if(car.merging&&to)occupy(laneFor(to.line,to.lane),to.d-(length-car.d),car);
    }
    for(const group of lanes.values())for(const lane of group)lane.cars.sort((a,b)=>a.d-b.d);
  }
  function enter(car:MotorwayVehicle,path:MotorwayVehicle["path"],d:number,lane=0){
    car.path=path;car.d=d;car.lane=lane;
    car.change=undefined;car.merging=false;car.exit=undefined;
  }
  function startChange(car:MotorwayVehicle,to:number){
    car.change={to,time:0};occupy(laneFor(car.path,to),car.d,car,true);
  }
  const forward=(line:TrafficLine,d:number,target:number)=>line.closed?wrap(target-d,line.length):target-d;
  function moveOnLine(car:MotorwayVehicle,line:TrafficLine,lead:ReturnType<typeof follow>,cruise:number){
    let {room}=lead,pace=Math.min(lead.pace,cruise);
    car.exitAfter-=car.speed*step;
    if(!car.ride){
      const exits=throughExits.get(line)!;
      if(!line.closed&&line.length-car.d<850){
        const laneExit=exits.find(ramp=>ramp.from!.lane===(car.change?.to??car.lane));
        if(!car.exit)car.exit=exits[Math.floor(randomize()*exits.length)];
        if(line.length-car.d<160&&!car.change&&laneExit)car.exit=laneExit;
      }else if(line.closed&&!car.exit&&car.exitAfter<=0){
        const candidates=exits.filter(ramp=>{
          const gap=forward(line,car.d,ramp.from!.d);
          return gap>=480&&gap<=1250;
        });
        if(candidates.length){
          car.exit=randomize()<.62?candidates[Math.floor(randomize()*candidates.length)]:undefined;
          car.exitAfter=1700+randomize()*5200;
        }
      }
    }
    const branch=car.exit;
    const distance=branch?forward(line,car.d,branch.from!.d):Infinity;
    const targetLane=branch?.from!.lane??0;
    const committed=distance<(car.ride==="city"?620:460);
    if(!car.change){
      if(car.lane!==targetLane&&(committed||car.lane===1)){
        const right=laneFor(line,targetLane);
        const rightLead=follow(car,right,car.d);
        if(free(right,car.d,car)&&(committed||!anticipatesPass(car,rightLead,cruise)&&
          rightLead.pace>=Math.min(cruise,car.speed+1)))startChange(car,targetLane);
      }else if(!committed&&car.lane===0&&car.kind!=="truck"){
        // Start a pass while there is still room to move left at the current speed.
        // On open A1 this also lets a passenger car escape a right-lane queue.
        const anticipate=anticipatesPass(car,lead,cruise);
        if(anticipate||(car.speed>kmh(65)&&pace<cruise-passingAdvantage)){
          const left=laneFor(line,1);
          const wanted=anticipate?Math.max(lead.frontSpeed+passingAdvantage,Math.min(cruise,car.speed)-kmh(3)):pace+passingAdvantage;
          if(free(left,car.d,car)&&follow(car,left,car.d).pace>wanted)startChange(car,1);
        }
      }
    }
    if(car.change){
      const target=follow(car,laneFor(line,car.change.to),car.d);
      pace=Math.min(pace,target.pace);room=Math.min(room,target.room);
    }
    const canExit=branch&&car.lane===targetLane&&!car.change;
    if(canExit){
      pace=Math.min(pace,Math.sqrt(branch.speed(0)**2+4.2*distance));
      const ahead=neighbor(laneFor(branch),0,car,1);
      if(ahead){
        const gap=Math.max(0,distance+ahead.gap-clearance(car,ahead.car));
        pace=Math.min(pace,Math.max(0,ahead.car.speed+(gap-car.speed*1.18)*.62));room=Math.min(room,gap);
      }
    }else if(!line.closed)pace=Math.min(pace,Math.sqrt(4.2*Math.max(0,line.length-car.d)));
    return {room,pace,branch:canExit?branch:undefined,distance};
  }
  function moveOnRamp(car:MotorwayVehicle,ramp:TrafficRamp,room:number,pace:number,nextStreet?:TrafficStreet){
    const {to,gate,length}=ramp;
    if(!to){
      if(nextStreet||car.ride==="exit"){
        const nextSpeed=nextStreet?.speed(0)??0;
        pace=Math.min(pace,Math.sqrt(nextSpeed**2+4.2*Math.max(0,length-car.d)));
      }
      return {room,pace};
    }
    const target=laneFor(to.line,to.lane),projected=to.d-(length-car.d),remaining=gate-car.d;
    if(!car.merging&&remaining<Math.max(12,car.speed*1.8)){
      if(free(target,projected,car,Math.max(car.speed,kmh(50)))){
        car.merging=true;occupy(target,projected,car,true);
      }
    }
    if(car.merging){
      const next=follow(car,target,projected);
      pace=Math.min(pace,next.pace,to.line.speed(to.d));room=Math.min(room,next.room);
    }else{
      const stop=Math.max(0,remaining);
      pace=Math.min(pace,Math.sqrt(4.2*stop));room=Math.min(room,stop);
    }
    return {room,pace};
  }
  function advance(now:number){
    resetLanes();
    for(const car of cars){
      if(!car.active)continue;
      const path=car.path,previousSpeed=car.speed;
      car.previous=arrive(path,car.d,lateral(car));
      car.previousWheelDistance=car.wheelDistance;
      const lead=follow(car,laneFor(path,car.lane),car.d);
      const limit=isLine(path)&&!car.ride&&car.kind!=="truck"?path.openRoadSpeed(car.d):path.speed(car.d);
      const cruise=Math.min(car.cruise,limit);
      let pace=Math.min(lead.pace,cruise);
      let room=lead.room,branch:TrafficRamp|undefined,distance=Infinity;
      const nextStreet=path===city?.path.entry&&car.ride==="city"?city.path:undefined;
      if(isLine(path))({room,pace,branch,distance}=moveOnLine(car,path,lead,cruise));
      else if(isStreet(path)){
        const segment=path.segments.find(link=>car.d>=link.first&&car.d<=link.last);
        if(segment&&otherVehicles){
          const station=linkStation(segment,car.d);
          for(const other of otherVehicles(segment.roadId,segment.forward,segment.side)){
            const delta=other.station-station;
            if(delta<=0)continue;
            const free=Math.max(0,delta-(other.length+lengths[car.kind])/2-2.4);
            room=Math.min(room,free);pace=Math.min(pace,followingPace(free,car.speed,other.speed));
          }
        }
        const stop=path.stops.find(stop=>stopPosition(stop,car)>=car.d-.001);
        if(stop){
          const color=vehicleColor(stop.signal,now,stop.turn),distance=Math.max(0,stopPosition(stop,car)-car.d);
          if(color==="red"||color==="amber"&&(stop.signal.turns||distance>car.speed**2/6)||
            stop.signal.turns&&junctionBlocked?.(stop.signal.junction)){
            room=Math.min(room,distance);
            pace=Math.min(pace,Math.sqrt(4.2*distance));
          }
        }
      }else ({room,pace}=moveOnRamp(car,path,room,pace,nextStreet));
      const acceleration=car.kind==="truck"?.72:car.ride&&isLine(path)?2.25:1.85;
      const desired=clamp(pace,Math.max(0,car.speed-4*step),car.speed+acceleration*step);
      const travel=Math.min(room,(car.speed+desired)*step/2);
      const continues=isLine(path)?path.closed||!!branch:!!nextStreet||(!isStreet(path)&&!!path.to&&car.merging);
      car.wheelDistance+=continues?travel:Math.min(travel,Math.max(0,path.length-car.d));
      car.speed=travel+1e-5<(car.speed+desired)*step/2?0:desired;
      car.braking=car.speed<.12||previousSpeed-car.speed>.65*step;
      if(car.change){
        car.change.time+=step;
        if(car.change.time>=changeTime){car.lane=car.change.to;car.change=undefined;}
      }
      if(isLine(path)){
        if(branch&&travel>=distance){enter(car,branch,travel-distance);continue;}
        if(car.exit&&distance>path.length*.85&&car.ride!=="city"){car.exit=undefined;car.exitAfter=800;}
        car.d=path.closed?wrap(car.d+travel,path.length):Math.min(path.length,car.d+travel);
      }else{
        car.d+=travel;
        if(car.d<path.length-.001)continue;
        if(nextStreet){
          enter(car,nextStreet,Math.max(0,car.d-path.length));
        }else if(!isStreet(path)&&path.to){
          if(!car.merging){car.d=path.length;continue;}
          const {line,d,lane}=path.to,next=d+Math.max(0,car.d-path.length);
          enter(car,line,line.closed?wrap(next,line.length):next,lane);
          car.exitAfter=1600+randomize()*6800;
        }else{
          car.d=path.length;car.speed=0;car.active=false;
        }
      }
    }
  }
  let carry=0;
  function tick(dt:number,now=performance.now()/1000){
    carry+=clamp(dt,0,.25);
    while(carry>=step){carry-=step;advance(now-carry);}
  }

  function along(position:Position,offset:number,ride?:MotorwayVehicle["ride"]){
    const {path,lateral}=position,d=position.d+offset;
    if(isLine(path))return path.point(d,lateral);
    if(isStreet(path))return path.point(d);
    if(d<0&&path.from)return path.from.line.point(path.from.d+d,path.from.lane);
    if(d>path.length&&path.to)return path.to.line.point(path.to.d+d-path.length,path.to.lane);
    if(d>path.length&&ride==="city"&&path===city?.path.entry)return city.path.point(d-path.length);
    return path.point(d);
  }
  function point(car:MotorwayVehicle,offset=0):V3{
    const current=along(arrive(car.path,car.d,lateral(car)),offset,car.ride);
    const previous=along(car.previous,offset,car.ride);
    const f=clamp(carry/step,0,1);
    return [mix(previous[0],current[0],f),mix(previous[1],current[1],f),mix(previous[2],current[2],f)];
  }
  type VehiclePart = "body" | "tractor" | "trailer";
  const partOffset=(part:VehiclePart)=>part==="tractor"?5:part==="trailer"?-2.65:0;
  function exitSignal(ramp:TrafficRamp):TurnSignal|undefined{
    const connection=ramp.from;
    if(!connection)return;
    const {line,d,lane}=connection;
    const lead=Math.min(32,ramp.length*.45);
    const a=line.point(d-7,lane),b=line.point(d+lead,lane),c=ramp.point(lead);
    const x=b[0]-a[0],z=b[2]-a[2];
    const separation=(x*(c[2]-b[2])-z*(c[0]-b[0]))/(Math.hypot(x,z)||1);
    if(Math.abs(separation)>.28)return separation<0?"left":"right";
    return junctionTurnSignal(a,line.point(d,lane),c);
  }

  function turnSignal(car:MotorwayVehicle):TurnSignal|undefined{
    const {path,d,change}=car,lead=Math.max(14,car.speed*2);
    if(change)return change.to>car.lane?"left":"right";
    if(isLine(path)){
      const exit=car.exit;
      if(exit&&exit.from!.lane===car.lane&&forward(path,d,exit.from!.d)<=lead)return exitSignal(exit);
      return;
    }
    if(isStreet(path)){
      const link=path.segments.find((segment,index)=>segment.turn!=="through"&&
        d>=Math.max(segment.first,segment.last-lead)&&d<=(path.segments[index+1]?.first??segment.last)+2);
      if(link?.turn!=="through")return link?.turn;
      return;
    }
    if(path.from&&d<=Math.min(24,path.length*.4))return exitSignal(path);
    if(path.to&&path.gate-d<=lead){
      const offset=Math.min(24,path.length/2);
      const a=path.point(path.length-offset),b=path.point(path.length);
      const c=path.to.line.point(path.to.d-offset,path.to.lane);
      const separation=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
      // Closely parallel acceleration lanes still merge across the dashed line.
      return separation<=0?"left":"right";
    }
  }

  function wheelMotion(car:MotorwayVehicle,part:VehiclePart="body"):WheelMotion{
    const distance=mix(car.previousWheelDistance,car.wheelDistance,clamp(carry/step,0,1));
    if(part==="trailer")return {distance,curvature:0};
    const offset=partOffset(part),range=part==="tractor"?3.2:1.75;
    const sample=(delta:number)=>{
      const position=offset+delta;
      if(car.change&&isLine(car.path)){
        const fraction=clamp(carry/step,0,1);
        const t=car.change.time-step*(1-fraction)+position/Math.max(3,car.speed);
        const station=car.previous.path===car.path&&Math.abs(car.d-car.previous.d)<20
          ?mix(car.previous.d,car.d,fraction):car.d;
        return car.path.point(station+position,mix(car.lane,car.change.to,smooth(t/changeTime)));
      }
      return point(car,position);
    };
    return {distance,curvature:roadCurvature(sample(-range),sample(0),sample(range))};
  }
  function pose(car:MotorwayVehicle,part:VehiclePart="body"){
    const half=car.kind==="truck"?3:1.37;
    const offset=partOffset(part);
    const a=point(car,offset-(part==="trailer"?3:half)),b=point(car,offset+(part==="trailer"?5.45:half));
    const origin=point(car,offset);
    let dx=b[0]-a[0],dz=b[2]-a[2],dy=b[1]-a[1],run=horizontal(a,b);
    if(run<.001){
      const back=point(car,-5),front=point(car,5);
      dx=front[0]-back[0];dz=front[2]-back[2];dy=front[1]-back[1];run=horizontal(back,front)||1;
    }
    const yaw=Math.atan2(dz,dx),pitch=Math.atan2(dy,run);
    if(part==="trailer"){
      // Locate the front pivot on the tractor's path and let the rear axles
      // take the inside of the curve around that pivot.
      origin[0]=b[0]-Math.cos(yaw)*5.45;
      origin[2]=b[2]-Math.sin(yaw)*5.45;
    }
    origin[1]=part==="trailer"?b[1]-Math.sin(pitch)*5.45+.017:origin[1]+.017;
    return {point:origin,yaw,pitch};
  }
  function matrix(car:MotorwayVehicle,part?:Parameters<typeof pose>[1],out?:Float32Array){
    const {point:[x,y,z],yaw,pitch}=pose(car,part);
    const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.sin(pitch),v=Math.cos(pitch);
    const m=out??new Float32Array(16);
    m[0]=c*v;m[1]=u;m[2]=s*v;m[3]=0;
    m[4]=-c*u;m[5]=v;m[6]=-s*u;m[7]=0;
    m[8]=-s;m[9]=0;m[10]=c;m[11]=0;
    m[12]=x;m[13]=y;m[14]=z;m[15]=1;
    return m;
  }
  function ride(mode:NonNullable<MotorwayVehicle["ride"]>,station=0,direction=1){
    const line=lines.find(line=>line.code==="A1"&&line.direction===direction)!;
    const ramp=mode==="entry"?preferredEntry:mode==="exit"?preferredExit:mode==="city"?city?.path.entry:undefined;
    if(mode!=="scenic"&&!ramp)return;
    const path=mode==="entry"?ramp!:ramp?.from?.line??line;
    const initial=mode==="entry"?8:
      mode==="exit"?wrap(ramp!.from!.d-420,path.length):
      mode==="city"?city!.start:wrap(direction===1?station:line.length-station,line.length);
    resetLanes();
    const candidates=laneFor(path);
    const car=makeCar(path,initial,0,"sedan",mode);
    let start:{d:number;speed:number;score:number}|undefined;
    for(let i=0;i<24;i++){
      const offset=(i%2===0?i:-i-1)*9;
      const d=isLine(path)?wrap(initial+offset,path.length):Math.min(path.length*.45,initial+i*8);
      if(!free(candidates,d,car,0))continue;
      const cruise=Math.min(path.speed(d),car.cruise);
      car.speed=cruise;
      const speed=Math.min(cruise,follow(car,candidates,d).pace);
      const score=speed-.075*Math.abs(offset);
      if(!start||score>start.score)start={d,speed,score};
      if((mode!=="scenic"&&mode!=="city")||i===0&&speed>=cruise-kmh(5))break;
    }
    if(!start)return;
    car.d=start.d;car.previous=arrive(path,start.d);car.wheelDistance=car.previousWheelDistance=start.d;car.exit=mode==="exit"||mode==="city"?ramp:undefined;
    car.speed=start.speed;
    cars.push(car);
    return car;
  }
  function release(car:MotorwayVehicle){
    const index=cars.indexOf(car);
    if(index>=0)cars.splice(index,1);
  }
  function junctionOccupied(junction:string){
    const stop=city?.path.stops.find(s=>s.signal.junction===junction&&s.signal.stopStation!==undefined);
    if(!stop)return false;
    return cars.some(car=>car.active&&car.path===city!.path&&
      car.d+lengths[car.kind]/2>stop.d+.001&&car.d-lengths[car.kind]/2<stop.d+2*stop.signal.stopStation!+4);
  }
  const stopPosition=(stop:TrafficStreet["stops"][number],car:MotorwayVehicle)=>
    stop.d-(stop.signal.turns?lengths[car.kind]/2:0);
  function signalRequests(request:SignalRequest){
    const path=city?.path;
    if(!path)return;
    for(const car of cars){
      if(!car.active||car.path!==path)continue;
      const stop=path.stops.find(s=>stopPosition(s,car)>=car.d-.001);
      if(stop?.signal.turns)request(stop.signal,stop.turn,Math.max(0,stopPosition(stop,car)-car.d)/Math.max(3,car.speed));
    }
  }
  const vehiclesOnLane:CapeLaneVehicles=(roadId,forward,side)=>{
    const path=city?.path,segment=path?.segments.find(link=>link.roadId===roadId&&link.forward===forward&&link.side===side);
    if(!segment)return [];
    return cars.filter(car=>car.active&&car.path===path&&car.d>=segment.first&&car.d<=segment.last)
      .map(car=>({station:linkStation(segment,car.d),speed:car.speed,length:lengths[car.kind]}));
  };
  return {cars,lines,ramps,tick,point,pose,matrix,wheelMotion,turnSignal,ride,release,junctionOccupied,vehiclesOnLane,signalRequests,
    canRideEntry:!!preferredEntry,canRideExit:!!preferredExit,canRideCity:!!city};
}
export type MotorwayTraffic=NonNullable<ReturnType<typeof motorwayTrafficService>>;
