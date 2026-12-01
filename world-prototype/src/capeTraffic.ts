import {capeCoreLocal} from "./capeCoreStreets.ts";
import {capeTrafficSignals,signalColor,type Signal,type Stop} from "./cityStreetFixtures.ts";
import {CAPE_WALK_LIFT,cityApproachCrossing} from "./cityPavement.ts";
import type {Road,V3,World} from "./contracts.ts";
import {clamp,mix,random,seedOf} from "./math.ts";
import type {Region} from "./region.ts";
import {Terrain} from "./terrain.ts";

export type TrafficVehicleKind="bus"|"taxi"|"police"|"sedan"|"wagon";
export const vehicleTrafficLength={bus:10.5,taxi:4.55,police:4.72,sedan:4.55,wagon:4.72};
type Link={id:string;road:Road;from:string;to:string;a:V3;b:V3;dx:number;dz:number;run:number};
type Call={lane:string;at:number;stop:Stop};
type Route={name:string;lanes:string[];bus?:boolean;calls:Call[]};
export interface CapeTrafficPlan {routes:Route[]}

const key=(road:Road,start:boolean)=>road.id+(start?">":"<");
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const xz=(p:V3):[number,number]=>[p[0],p[2]];
function link(road:Road,start:boolean):Link{
  const points=road.points,a=start?points[0]:points.at(-1)!,b=start?points.at(-1)!:points[0],length=run(a,b);
  return {id:key(road,start),road,from:start?road.from:road.to,to:start?road.to:road.from,a,b,
    dx:(b[0]-a[0])/length,dz:(b[2]-a[2])/length,run:length};
}
function links(roads:Road[]){
  const result=new Map<string,Link>();
  for(const r of roads)if(r.points.length===2&&run(r.points[0],r.points[1])>24){
    for(const start of r.oneWay?[true]:[true,false]){
      const l=link(r,start);result.set(l.id,l);
    }
  }
  return result;
}
const onLane=(l:Link,at:number,offset=l.road.boulevard?l.road.width/2-2.52:l.road.width*.205):V3=>
  [l.a[0]+l.dx*at-l.dz*offset,mix(l.a[1],l.b[1],at/l.run),l.a[2]+l.dz*at+l.dx*offset];

export function applyCapeTraffic(world:World){
  const region=world.region;
  if(!region?.capeCorePreview||region.capeTraffic)return;
  const roads=region.roads.filter(r=>r.id.startsWith("cape-core-"));
  const network=links(roads),nodes=new Map<string,[number,number]>(),out=new Map<string,Link[]>();
  for(const l of network.values()){
    nodes.set(l.from,capeCoreLocal(xz(l.a)));
    const list=out.get(l.from)??[];list.push(l);out.set(l.from,list);
  }
  const nodeAt=(u:number,v:number)=>[...nodes].find(([,p])=>Math.hypot(p[0]-u,p[1]-v)<.05)?.[0];
  function line(start:string,end:string){
    const target=nodes.get(end)!,axis=Math.abs(nodes.get(start)![0]-target[0])<.05?1:0;
    const path:Link[]=[];
    for(let node=start;node!==end;){
      const origin=nodes.get(node)!;if(path.length>=20)return;
      const next=out.get(node)?.find(l=>{
        const p=nodes.get(l.to)!;
        return Math.abs(p[1-axis]-target[1-axis])<.05&&
          Math.abs(p[axis]-target[axis])<Math.abs(origin[axis]-target[axis])-.05;
      });
      if(!next)return;
      path.push(next);node=next.to;
    }
    return path;
  }
  function circuit(u:number,v:number,U:number,V:number){
    const corners=[nodeAt(u,v),nodeAt(U,v),nodeAt(U,V),nodeAt(u,V)];
    if(corners.some(p=>!p))return;
    const paths=corners.map((p,i)=>line(p!,corners[(i+1)%4]!));
    if(paths.some(p=>!p?.length))return;
    return paths as Link[][];
  }
  const surveys=[
    {name:"C1",bus:true,box:[-501.7,-263.2,-111.7,263.2]},
    {name:"C2",bus:true,box:[-111.7,-263.2,106,263.2]},
    {name:"Trg",bus:false,box:[-371.7,-177.2,-241.7,177.2]},
    {name:"Zapad",bus:false,box:[-501.7,-177.2,-371.7,177.2]},
    {name:"Sever",bus:false,box:[-501.7,-263.2,-111.7,-91.2]},
    {name:"Jug",bus:false,box:[-501.7,91.2,0,263.2]},
    {name:"Istok",bus:false,box:[0,-91.2,300,91.2]},
    {name:"Poslovni kvart",bus:false,box:[-241.7,-177.2,0,177.2]},
    {name:"Glavna ulica",bus:false,box:[-241.7,0,203,91.2]},
  ] as const;
  const t=new Terrain(world.settings,world.earthworks).enableCache(),routes:Route[]=[],usedStops=new Map<string,Call>();
  for(const {name,bus,box} of surveys){
    const layout=circuit(box[0],box[1],box[2],box[3]);if(!layout)continue;
    const reversed=[...layout].reverse().map(side=>[...side].reverse().map(l=>network.get(key(l.road,l.from!==l.road.from))!));
    for(const [direction,sides] of [layout,reversed].entries()){
      const calls:Call[]=[];
      if(bus)for(const side of sides){
        const candidates=[...side].sort((a,b)=>rank(a)-rank(b));
        function rank(l:Link){
          return (l.road.boulevard?0:2)+Math.abs(l.a[1]-l.b[1])/l.run*12-Math.min(l.run,150)/200;
        }
        const l=candidates[0];
        let call=usedStops.get(l.id);
        if(!call){
          const at=l.run*.50,curb=onLane(l,at,l.road.width/2+1.70);
          const origin:V3=[curb[0],t.surface(curb[0],curb[2])+CAPE_WALK_LIFT,curb[2]];
          call={lane:l.id,at,stop:{origin,yaw:Math.atan2(l.dz,l.dx),roadId:l.road.id}};
          usedStops.set(l.id,call);
        }
        calls.push(call);
      }
      routes.push({name:name+(direction?"↺":"↻"),bus,calls,lanes:sides.flat().map(l=>l.id)});
    }
  }
  if(!routes.length)return;
  const junctions=new Set(routes.flatMap(r=>r.lanes.map(id=>network.get(id)!.to)));
  const signals=capeTrafficSignals(region,t,junctions);
  const fixtures=region.streetFixtures??={signals:[],stops:[]};
  const stops=[...usedStops.values()].map(c=>c.stop);
  fixtures.signals=[...fixtures.signals.filter(s=>!junctions.has(s.junction)),...signals];
  fixtures.stops.push(...stops);
  // Keep poles and the waiting area free of kerbside trees.
  region.trees=region.trees.filter(p=>!signals.some(s=>run(s.origin,[p[0],0,p[1]])<1.55)&&
    !stops.some(s=>{
      const dx=p[0]-s.origin[0],dz=p[1]-s.origin[2],c=Math.cos(s.yaw),q=Math.sin(s.yaw);
      return Math.abs(dx*c+dz*q)<3.8&&Math.abs(dz*c-dx*q)<1.7;
    }));
  region.capeTraffic={routes};
}

type Lane=Link&{start:number;end:number;length:number;signal?:Signal};
type Movement={junction:string;length:number;points:V3[];stations:number[]};
type Trip={name:string;lanes:Lane[];turns:Movement[];calls:Map<string,number>;bus?:boolean};
type Car={kind:TrafficVehicleKind;trip:Trip;edge:number;d:number;speed:number;turning:boolean;dwell:number;
  served:boolean;pace:number;reserved:boolean;stopsServed:number;crossings:number;paint:string;
  response:number;readyTime:number;acceleration:number};
const lengthOf=(kind:TrafficVehicleKind)=>vehicleTrafficLength[kind];
const wantSpeed=(car:Car,lane:Lane)=>Math.min(car.kind==="bus"?8.3:lane.road.boulevard?12.3:9.5,
  car.kind==="bus"?8.3:car.pace);
const paintColors=["#f0ece3","#9fabae","#485259","#263336","#59303e","#a43738","#6d4130",
  "#30675e","#537b95","#314963","#c9b78f","#838271","#b47146","#706280"];

function movement(a:Lane,b:Lane):Movement{
  const p=onLane(a,a.end),q=onLane(b,b.start);
  const u=q[0]-p[0],v=q[2]-p[2],cross=a.dx*b.dz-a.dz*b.dx;
  let inHandle=run(p,q)/3,outHandle=inHandle;
  if(Math.abs(cross)>.25){
    const turn=cross>0?1.18:.61;
    inHandle=Math.max(2,turn*(u*b.dz-v*b.dx)/cross);
    outHandle=Math.max(2,turn*(a.dx*v-a.dz*u)/cross);
  }
  const c:V3=[p[0]+a.dx*inHandle,p[1],p[2]+a.dz*inHandle];
  const d:V3=[q[0]-b.dx*outHandle,q[1],q[2]-b.dz*outHandle];
  const points:V3[]=[],stations=[0];
  for(let i=0;i<=28;i++){
    const f=i/28,k=1-f;
    const point=p.map((v,j)=>v*k*k*k+3*c[j]*k*k*f+3*d[j]*k*f*f+q[j]*f*f*f) as V3;
    if(i)stations.push(stations[i-1]+run(points[i-1],point));
    points.push(point);
  }
  return {junction:a.to,points,stations,length:stations.at(-1)!};
}
function turnPoint(path:Movement,d:number):V3{
  d=clamp(d,0,path.length);
  const at=path.stations.findIndex((s,i)=>i>0&&s>=d);
  const a=path.points[at-1],b=path.points[at],f=(d-path.stations[at-1])/(path.stations[at]-path.stations[at-1]);
  return a.map((n,k)=>mix(n,b[k],f)) as V3;
}

export function capeTrafficService(region:Region,roadSurface:(x:number,z:number)=>number){
  if(!region.capeTraffic)return;
  const network=links(region.roads),laneMap=new Map<string,Lane>(),roadsAt=new Map<string,Link[]>();
  for(const l of network.values()){
    const list=roadsAt.get(l.from)??[];list.push(l);roadsAt.set(l.from,list);
  }
  const heads=new Map(region.streetFixtures?.signals.map(s=>[s.roadId+"/"+s.junction,s]));
  const lane=(id:string)=>{
    const saved=laneMap.get(id);if(saved)return saved;
    const l=network.get(id)!;
    function trim(node:string){
      const outgoing=roadsAt.get(node)!;
      const a=outgoing.find(a=>a.road===l.road)!;
      const arms=outgoing.map(a=>({road:a.road,dx:a.dx,dz:a.dz,length:a.run}));
      const own=arms[outgoing.indexOf(a)];
      const crossing=cityApproachCrossing(own,arms);
      const need=Math.max(7.5,...outgoing.map(a=>a.road.width/2+3.7));
      return Math.min(l.run*.32,crossing===undefined?need:crossing+3);
    }
    const start=trim(l.from),end=l.run-trim(l.to);
    const result:Lane={...l,start,end,length:end-start,signal:heads.get(l.road.id+"/"+l.to)};
    laneMap.set(id,result);return result;
  };
  const routes:Trip[]=region.capeTraffic.routes.map(({name,lanes:ids,calls,bus})=>{
    const lanes=ids.map(lane);
    const turns=lanes.map((l,i)=>movement(l,lanes[(i+1)%lanes.length]));
    return {name,lanes,turns,bus,calls:new Map(calls.map(c=>[c.lane,c.at-lane(c.lane).start]))};
  });
  const cars:Car[]=[],reserved=new Map<string,Set<Car>>();
  const rng=random(seedOf("cape core","traffic")),colors=random(seedOf("cape core","car paint"));
  const current=(c:Car)=>c.trip.lanes[c.edge];
  const next=(c:Car)=>c.trip.lanes[(c.edge+1)%c.trip.lanes.length];
  const turnSide=(a:Lane,b:Lane)=>a.dx*b.dz-a.dz*b.dx;
  const stopAt=(car:Car,lane:Lane)=>lane.length-lengthOf(car.kind)/2-.35;
  function spawn(trip:Trip,kind:TrafficVehicleKind,phase:number){
    for(let offset=0;offset<trip.lanes.length;offset++){
      const edge=(Math.floor(phase*trip.lanes.length)+offset)%trip.lanes.length,l=trip.lanes[edge];
      const d=l.length*(.31+rng()*.34);
      if(cars.some(c=>current(c)===l&&Math.abs(c.d-d)<11.5))continue;
      cars.push({kind,trip,edge,d,speed:4,turning:false,dwell:0,served:d>(trip.calls.get(l.id)??Infinity),pace:9+rng()*4,
        reserved:false,stopsServed:0,crossings:0,paint:paintColors[Math.floor(colors()*paintColors.length)],
        response:.32+rng()*1.07,readyTime:0,acceleration:kind==="bus"?1.25+rng()*.28:1.4+rng()*.83});return;
    }
  }
  routes.forEach((trip,i)=>{
    if(trip.bus){spawn(trip,"bus",.14);spawn(trip,"bus",.645);}
    const count=trip.bus?4:6;
    for(let j=0;j<count;j++){
      spawn(trip,(i+j*3)%7===0?"taxi":(i+j)%4===0?"wagon":"sedan",
        (j+.2+i*.31)/count%1);
    }
    if([1,5,10,15].includes(i))spawn(trip,"police",.35+i*.025);
  });
  function release(car:Car){
    const node=current(car).to,traffic=reserved.get(node)!;
    traffic.delete(car);if(!traffic.size)reserved.delete(node);
    car.reserved=false;
  }
  function canShare(car:Car,other:Car){
    const a=current(car),b=next(car),p=current(other),q=next(other);
    if(a===p&&b===q)return other.turning&&other.d>(lengthOf(car.kind)+lengthOf(other.kind))/2+4.6;
    // Opposing through and right turns stay on their own sides of the
    // intersection. A left turn waits for a clear crossing.
    return b!==q&&a.dx*p.dx+a.dz*p.dz<-.95&&turnSide(a,b)>-.15&&turnSide(p,q)>-.15;
  }
  function downstreamClear(car:Car){
    const lane=next(car);
    return cars.every(c=>c===car||c.turning||current(c)!==lane||c.d>(lengthOf(c.kind)+lengthOf(car.kind))/2+6);
  }
  function yieldLeft(car:Car,seconds:number){
    const a=current(car);
    if(turnSide(a,next(car))>=-.15)return false;
    return cars.some(other=>{
      const p=current(other);
      if(other.turning||p.to!==a.to||a.dx*p.dx+a.dz*p.dz>-.95||turnSide(p,next(other))<-.15)return false;
      if(p.signal&&signalColor(p.signal,seconds)!=="green")return false;
      if(stopAt(other,p)-other.d>6+other.speed*.62||!downstreamClear(other))return false;
      return cars.every(c=>c===other||c.turning||current(c)!==p||c.d<=other.d);
    });
  }
  let last:number|undefined,carry=0;
  const step=1/50;
  function advance(seconds:number){
    for(const car of cars){
      const l=current(car),size=lengthOf(car.kind);
      if(car.turning){
        const turn=car.trip.turns[car.edge];
        car.speed=Math.min(5.5,car.speed+1.85*step);
        const ahead=[...(reserved.get(l.to)??[])].filter(c=>c!==car&&c.turning&&current(c)===l&&next(c)===next(car)&&c.d>car.d);
        let free=ahead.reduce((d,c)=>Math.min(d,c.d-car.d-(size+lengthOf(c.kind))/2-2.35),Infinity);
        for(const other of cars)if(other!==car&&!other.turning&&current(other)===next(car)){
          free=Math.min(free,turn.length+other.d-car.d-(size+lengthOf(other.kind))/2-2.35);
        }
        const advance=Math.min(car.speed*step,Math.max(0,free));
        car.d+=advance;
        if(advance+1e-6<car.speed*step)car.speed=advance/step;
        if(car.d<turn.length)continue;
        release(car);car.turning=false;car.crossings++;
        car.edge=(car.edge+1)%car.trip.lanes.length;car.d=0;car.served=false;
        continue;
      }
      if(car.dwell>0){car.dwell=Math.max(0,car.dwell-step);car.speed=0;car.readyTime=0;continue;}
      const stop=car.kind==="bus"&&!car.served?car.trip.calls.get(l.id):undefined;
      const stopLine=stopAt(car,l);
      const green=!l.signal||signalColor(l.signal,seconds)==="green";
      if(car.reserved&&!green&&car.d<=stopLine+.03)release(car);
      const lead=cars.reduce((limit,c)=>c!==car&&!c.turning&&current(c)===l&&c.d>car.d?
        Math.min(limit,c.d-(lengthOf(c.kind)+size)/2-2.35-Math.max(0,.42*car.speed+.28*(car.speed-c.speed))):limit,Infinity);
      const ready=stopLine-car.d<Math.max(2.8,car.speed*car.speed/5.4+2.2);
      const traffic=reserved.get(l.to);
      if(!car.reserved&&green&&ready&&lead>stopLine+.25&&stop===undefined&&(!traffic||[...traffic].every(c=>canShare(car,c)))){
        if(downstreamClear(car)&&!yieldLeft(car,seconds)){
          const owners=traffic??new Set<Car>();
          owners.add(car);reserved.set(l.to,owners);car.reserved=true;
        }
      }
      const allowed=car.reserved?l.length:stopLine;
      const limit=Math.max(car.d,Math.min(allowed,lead,stop??Infinity));
      let desired=Math.min(wantSpeed(car,l),Math.sqrt(5.1*(limit-car.d)));
      if(car.reserved)desired=Math.min(desired,6.1+Math.max(0,l.length-car.d-8)*.15);
      if(car.speed<.12){
        car.readyTime=desired>.70?car.readyTime+step:0;
        if(car.readyTime<car.response)desired=0;
      }else car.readyTime=0;
      car.speed=clamp(desired,Math.max(0,car.speed-3.5*step),car.speed+car.acceleration*step);
      const advance=Math.min(limit-car.d,car.speed*step);
      car.d+=advance;
      if(advance+1e-6<car.speed*step)car.speed=0;
      if(stop!==undefined&&car.d>=stop-.035&&car.speed<.7){
        car.d=stop;car.dwell=7.5;car.served=true;car.stopsServed++;
      }
      if(car.reserved&&car.d>=l.length-.035){
        car.turning=true;car.d=0;car.speed=Math.max(2.2,car.speed);
      }
    }
  }
  function tick(now:number){
    last??=now;
    carry+=clamp(now-last,0,.25);last=now;
    while(carry+1e-8>=step){carry-=step;advance(now-carry);}
  }
  function point(car:Car,d:number):V3{
    const l=current(car),turn=car.trip.turns[car.edge];
    if(!car.turning)return d<=l.length?onLane(l,l.start+d):turnPoint(turn,d-l.length);
    if(d<0)return onLane(l,l.end+d);
    return d<=turn.length?turnPoint(turn,d):onLane(next(car),next(car).start+d-turn.length);
  }
  function matrix(car:Car){
    const half=car.kind==="bus"?3.12:1.37;
    const p=point(car,car.d),a=point(car,car.d-half),b=point(car,car.d+half);
    a[1]=roadSurface(a[0],a[2]);b[1]=roadSurface(b[0],b[2]);
    const planar=run(a,b)||1,c=(b[0]-a[0])/planar,s=(b[2]-a[2])/planar,g=(b[1]-a[1])/planar;
    const scale=1/Math.hypot(1,g),y=g*scale;
    return new Float32Array([c*scale,y,s*scale,0,-c*y,scale,-s*y,0,-s,0,c,0,
      p[0],(a[1]+b[1])/2+.055,p[2],1]);
  }
  return {cars,routes,tick,matrix};
}
