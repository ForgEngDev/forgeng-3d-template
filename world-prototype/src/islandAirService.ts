export {airportShuttleModel} from "./islandAircraft.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {airportDimensions,airportPoint,type IslandAirport,type IslandAirNetwork} from "./islandAir.ts";
import {EAST,NORTH,SOUTH,WEST,type Terrain} from "./terrain.ts";

export interface AirportFlight {points:V3[];times:number[];run:number;duration:number}
export interface AirPose {position:V3;yaw:number;pitch:number;bank:number}
const horizontal=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const lengthXZ=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const xz=(p:V3):XZ=>[p[0],p[2]];
const clamp=(v:number,l:number,h:number)=>Math.min(h,Math.max(l,v));

function cityCeiling(world:World) {
  const r=world.region!,cells=new Map<string,{p:V3;radius:number;height:number}[]>();
  const heights=r.models.map(m=>Math.max((m.floors??1)*3.5,...(m.far??[]).map(p=>p.center[1]+p.size[1]/2)));
  for(const s of r.sites){
    const m=r.models[s.model],radius=Math.hypot(m.width,m.depth)/2+25;
    const item={p:s.origin,radius,height:s.origin[1]+heights[s.model]+8};
    for(let i=Math.floor((s.origin[0]-radius)/128);i<=Math.floor((s.origin[0]+radius)/128);i++)
      for(let j=Math.floor((s.origin[2]-radius)/128);j<=Math.floor((s.origin[2]+radius)/128);j++){
        const key=i+","+j,list=cells.get(key)??[];list.push(item);cells.set(key,list);
      }
  }
  return (x:number,z:number)=>{
    let roof=-Infinity;
    for(const item of cells.get(Math.floor(x/128)+","+Math.floor(z/128))??[])
      if(Math.hypot(x-item.p[0],z-item.p[2])<item.radius)roof=Math.max(roof,item.height);
    return roof;
  };
}

/** A short-field island flight uses the full length of both surveyed runway axes.
 * The reserved vertical profile clears relief and city roofs in both directions. */
export function planAirportFlight(world:World,t:Terrain,a:IslandAirport,b:IslandAirport):AirportFlight|undefined {
  const ceiling=cityCeiling(world),straight=horizontal(a.center,b.center);
  const fx=(b.center[0]-a.center[0])/straight,fz=(b.center[2]-a.center[2])/straight;
  let best:AirportFlight|undefined,bestScore=Infinity;
  for(const ad of [1,-1])for(const bd of [1,-1])for(const detour of [0,1200,-1200,2400,-2400,3800,-3800]){
    const aDir:XZ=[Math.cos(a.yaw)*ad,-Math.sin(a.yaw)*ad],bDir:XZ=[Math.cos(b.yaw)*bd,-Math.sin(b.yaw)*bd];
    const path:V3[]=[],chain:number[]=[],surface:number[]=[];
    function push(x:number,z:number,y?:number){
      const p:V3=[x,0,z];chain.push(path.length?chain.at(-1)!+horizontal(path.at(-1)!,p):0);
      path.push(p);surface.push(y??NaN);
    }
    const runway=(field:IslandAirport,dir:number,lo:number,hi:number)=>{
      const steps=Math.ceil(Math.abs(hi-lo)/15);
      for(let i=0;i<=steps;i++){
        const [x,y,z]=airportPoint(field,dir*(lo+(hi-lo)*i/steps),0);push(x,z,y+.20);
      }
    };
    runway(a,ad,-a.length/2+12,a.length/2);
    const departure=xz(path.at(-1)!),arrival=xz(airportPoint(b,-bd*b.length/2,0));
    const exit:XZ=[departure[0]+aDir[0]*250,departure[1]+aDir[1]*250];
    const entry:XZ=[arrival[0]-bDir[0]*250,arrival[1]-bDir[1]*250];
    const middle:XZ=[(exit[0]+entry[0])/2-fz*detour,(exit[1]+entry[1])/2+fx*detour];
    const ahead=(p:XZ,d:XZ,k:number):XZ=>[p[0]+d[0]*k,p[1]+d[1]*k];
    for(let i=1;i<=18;i++){const p=ahead(departure,aDir,250*i/18);push(...p);}
    function curve(p:XZ,q:XZ,r:XZ,s:XZ){
      const n=Math.ceil((lengthXZ(p,q)+lengthXZ(q,r)+lengthXZ(r,s))/23);
      for(let i=1;i<=n;i++){
        const f=i/n,g=1-f;
        push(g**3*p[0]+3*g*g*f*q[0]+3*g*f*f*r[0]+f**3*s[0],g**3*p[1]+3*g*g*f*q[1]+3*g*f*f*r[1]+f**3*s[1]);
      }
    }
    const tangent=Math.min(950,straight*.14),midDir:XZ=[fx,fz];
    curve(exit,ahead(exit,aDir,tangent),ahead(middle,midDir,-tangent),middle);
    curve(middle,ahead(middle,midDir,tangent),ahead(entry,bDir,-tangent),entry);
    for(let i=1;i<18;i++){const p=ahead(entry,bDir,250*i/18);push(...p);}
    runway(b,bd,-b.length/2,b.length/2-12);
    const run=chain.at(-1)!;
    if(run>bestScore || path.some(p=>p[0]<WEST+22||p[0]>EAST-22||p[2]<NORTH+22||p[2]>SOUTH-22))continue;
    const rollA=Math.min(172,a.length*.34),rollB=Math.min(172,b.length*.34);
    const lift=(d:number)=>d<=0?0:.077*(d-34*(1-Math.exp(-d/34)));
    const floor:number[]=[];
    let valid=true;
    for(const [i,p] of path.entries()){
      const dist=chain[i],other=run-dist,k=dist/run;
      const natural=t.height(p[0],p[2]),field=surface[i];
      const takeoff=lift(dist-rollA),landing=lift(other-rollB),rise=Math.min(205,takeoff,landing);
      const onRunway=Number.isFinite(field);
      const base=onRunway?field:(1-k)*a.center[1]+k*b.center[1];
      const y=onRunway?Math.max(base+rise,ceiling(p[0],p[2])):Math.max(base+rise,natural+Math.min(62,rise*.68),
        t.settings.water+25,ceiling(p[0],p[2]));
      floor.push(y);
      if(i>0&&i+1<path.length){
        const prev=path[i-1],next=path[i+1],h1=horizontal(prev,p),h2=horizontal(p,next);
        if(!h1||!h2){valid=false;break;}
        const change=Math.acos(clamp(((p[0]-prev[0])*(next[0]-p[0])+(p[2]-prev[2])*(next[2]-p[2]))/(h1*h2),-1,1));
        if(change>.01 && (h1+h2)/2/change<150){valid=false;break;}
      }
    }
    if(!valid)continue;
    for(const direction of [1,-1])for(let j=1;j<floor.length;j++){
      const i=direction===1?j:floor.length-1-j,prev=i-direction;
      floor[i]=Math.max(floor[i],floor[prev]-.099*Math.abs(chain[i]-chain[prev]));
    }
    const times=[0];
    for(const [i,p] of path.entries()){
      const d=chain[i],left=run-d;
      if(Number.isFinite(surface[i]) && (d<=rollA || left<=rollB) && floor[i]-surface[i]>.12){valid=false;break;}
      p[1]=floor[i];
      if(i){
        const station=(d+chain[i-1])*.5;
        const speed=Math.min(52,Math.sqrt(9+2*2.1*station),Math.sqrt(9+2*2.1*(run-station)));
        times.push(times.at(-1)!+Math.hypot(horizontal(p,path[i-1]),p[1]-path[i-1][1])/speed);
      }
    }
    if(valid){
      const score=run+.6*Math.max(...floor);
      if(score<bestScore){bestScore=score;best={points:path,times,run,duration:times.at(-1)!};}
    }
  }
  return best;
}

function poseAt(flight:AirportFlight,seconds:number,back:boolean):AirPose {
  const {points,times}=flight;
  let lo=0,hi=times.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]>seconds)hi=mid;else lo=mid;}
  const a=points[lo],b=points[hi],f=clamp((seconds-times[lo])/(times[hi]-times[lo]),0,1);
  const p=a.map((x,i)=>x+(b[i]-x)*f) as V3;
  const heading=(l:V3,r:V3)=>Math.atan2(r[2]-l[2],r[0]-l[0]);
  const p0=points[Math.max(0,lo-1)],p1=points[Math.min(points.length-1,hi+1)],turn=heading(a,p1)-heading(p0,b);
  const bank=clamp(Math.atan2(Math.sin(turn),Math.cos(turn))*6,-.32,.32)*(back?-1:1);
  const ease=(l:V3,r:V3)=>Math.atan2(r[1]-l[1],horizontal(l,r));
  const y0=heading(p0,b),y1=heading(a,p1),delta=y1-y0;
  return {position:p,yaw:y0+f*Math.atan2(Math.sin(delta),Math.cos(delta))+(back?Math.PI:0),
    pitch:((1-f)*ease(p0,b)+f*ease(a,p1))*(back?-1:1),bank};
}

export function airportFlightPose(network:IslandAirNetwork|undefined,seconds:number):AirPose|undefined {
  const flight=network?.routes[0]?.flight;
  if(!flight)return;
  const dwell=16,leg=flight.duration+dwell,cycle=leg*2,t=((seconds%cycle)+cycle)%cycle;
  const back=t>=leg,local=back?t-leg:t;
  if(local<flight.duration)return poseAt(flight,back?flight.duration-local:local,back);
  const pose=poseAt(flight,back?0:flight.duration,back);
  // A three-point turn on the threshold exchanges runway headings at taxi speed.
  const k=(local-flight.duration)/dwell,angle=Math.PI*k,sway=3.4*Math.sin(angle)**2,fore=3.4*Math.sin(2*angle);
  pose.position=[pose.position[0]+fore*Math.cos(pose.yaw)-sway*Math.sin(pose.yaw),pose.position[1],
    pose.position[2]+fore*Math.sin(pose.yaw)+sway*Math.cos(pose.yaw)];
  pose.yaw+=angle;pose.bank=0;return pose;
}


export type PassengerFlightPhase="boarding"|"taxiOut"|"hold"|"takeoff"|"cruise"|"landing"|"taxiIn";
export interface PassengerFlightStatus {
  code:string;
  from:IslandAirport;
  to:IslandAirport;
  phase:PassengerFlightPhase;
  secondsToTakeoff:number;
  nextDepartureIn:number;
}
type TimedAirPath={points:V3[];times:number[];duration:number;run:number};

function taxiRoute(field:IslandAirport,threshold:AirPose):TimedAirPath {
  const d=airportDimensions(field.id==="airport",field.length);
  const a=-d.apronHalf*.67,stand=d.apronHalf-11;
  const point=(u:number,v:number)=>{const p=airportPoint(field,u,v);p[1]+=.20;return p;};
  const corners=[point(stand,d.apronStart+16),point(stand,d.apronStart+6),
    point(a,d.apronStart+6),point(a,field.width*.5+7),point(a,0),threshold.position];
  const points=[corners[0]];
  for(let i=1;i<corners.length-1;i++){
    const [a,b,c]=corners.slice(i-1,i+2);
    const step=(toward:V3):V3=>{
      const f=Math.min(.42,6/Math.max(.01,horizontal(b,toward)));
      return b.map((coordinate,j)=>coordinate+(toward[j]-coordinate)*f) as V3;
    };
    const start=step(a),end=step(c);
    for(const f of [0,.25,.5,.75,1])points.push(start.map((value,j)=>
      (1-f)**2*value+2*f*(1-f)*b[j]+f*f*end[j]) as V3);
  }
  points.push(threshold.position);
  const times=[0];
  for(let i=1;i<points.length;i++)times.push(times.at(-1)!+horizontal(points[i-1],points[i])/8);
  const duration=times.at(-1)!;
  return {points,times,duration,run:duration*8};
}

function runwayTurn(pose:AirPose,toYaw:number,fraction:number):AirPose{
  const angle=Math.atan2(Math.sin(toYaw-pose.yaw),Math.cos(toYaw-pose.yaw));
  return {...pose,yaw:pose.yaw+angle*fraction*fraction*(3-2*fraction),bank:0};
}

export function airportPassengerService(network:IslandAirNetwork|undefined){
  const route=network?.routes.find(link=>link.flight);
  if(!route?.flight||!network)return;
  const flight=route.flight,from=network.airports.find(field=>field.id===route.from),to=network.airports.find(field=>field.id===route.to);
  if(!from||!to)return;
  const fields=[from,to] as const;
  const board=24,hold=10,turn=7;
  const legs=fields.map((field,index)=>{
    const reverse=index===1;
    const departure=poseAt(flight,reverse?flight.duration:0,reverse);
    const arrival=poseAt(flight,reverse?0:flight.duration,reverse);
    const taxiOut=taxiRoute(field,departure),taxiIn=taxiRoute(fields[1-index],arrival);
    const lift=flight.points.findIndex((p,i)=>{
      const sample=reverse?flight.points[flight.points.length-1-i]:p;
      const dx=sample[0]-field.center[0],dz=sample[2]-field.center[2];
      const u=dx*Math.cos(field.yaw)-dz*Math.sin(field.yaw);
      return sample[1]-airportPoint(field,u,0)[1]>.95;
    });
    const destination=fields[1-index];
    const touch=flight.points.findIndex((p,i)=>{
      const sample=reverse?p:flight.points[flight.points.length-1-i];
      const dx=sample[0]-destination.center[0],dz=sample[2]-destination.center[2];
      const u=dx*Math.cos(destination.yaw)-dz*Math.sin(destination.yaw);
      return sample[1]-airportPoint(destination,u,0)[1]>.95;
    });
    const localTime=(index:number)=>index<0?8:reverse?flight.duration-flight.times[flight.times.length-1-index]:flight.times[index];
    const takeoff=localTime(lift);
    const landing=touch<0?flight.duration-14:reverse?flight.duration-flight.times[touch]:flight.times[flight.times.length-1-touch];
    const rollout=board+taxiOut.duration+hold;
    const duration=rollout+flight.duration+turn+taxiIn.duration;
    return {field,reverse,departure,arrival,taxiOut,taxiIn,takeoff,landing,rollout,duration};
  });
  const cycle=legs[0].duration+legs[1].duration;
  function sample(elapsed:number){
    const t=((elapsed%cycle)+cycle)%cycle;
    const index=t<legs[0].duration?0:1,leg=legs[index],next=legs[1-index];
    const time=index?t-legs[0].duration:t,airTime=time-leg.rollout;
    const departureIn=leg.rollout+leg.takeoff-time;
    let pose:AirPose,phase:PassengerFlightPhase;
    if(time<board){
      pose=runwayTurn(poseAt(leg.taxiOut,0,true),poseAt(leg.taxiOut,0,false).yaw,Math.min(1,time/turn));phase="boarding";
    }else if(time<board+leg.taxiOut.duration){
      pose=poseAt(leg.taxiOut,time-board,false);phase="taxiOut";
    }else if(time<leg.rollout){
      pose=runwayTurn(poseAt(leg.taxiOut,leg.taxiOut.duration,false),leg.departure.yaw,
        Math.min(1,(time-board-leg.taxiOut.duration)/turn));
      phase="hold";
    }else if(airTime<flight.duration){
      pose=poseAt(flight,leg.reverse?flight.duration-airTime:airTime,leg.reverse);
      phase=airTime<leg.takeoff?"takeoff":airTime>=leg.landing?"landing":"cruise";
    }else if(airTime<flight.duration+turn){
      pose=runwayTurn(leg.arrival,poseAt(leg.taxiIn,leg.taxiIn.duration,true).yaw,(airTime-flight.duration)/turn);
      phase="taxiIn";
    }else{
      pose=poseAt(leg.taxiIn,Math.max(0,leg.taxiIn.duration-(airTime-flight.duration-turn)),true);
      phase="taxiIn";
    }
    const status:PassengerFlightStatus={
      code:index?"OB 202":"OB 201",from:leg.field,to:next.field,phase,
      secondsToTakeoff:Math.max(0,departureIn),
      nextDepartureIn:leg.duration-time+next.rollout+next.takeoff,
    };
    return {pose,status};
  }
  return {sample,cycle};
}

export function airportAircraftMatrix(local:Float32Array,pose:AirPose):Float32Array {
  const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw),cp=Math.cos(pose.pitch),sp=Math.sin(pose.pitch),cb=Math.cos(pose.bank),sb=Math.sin(pose.bank);
  const m=new Float32Array(16);
  for(let i=0;i<16;i+=4){
    const u=local[i],v=local[i+1]*cb-local[i+2]*sb,w=local[i+1]*sb+local[i+2]*cb;
    m[i]=(cp*u-sp*v)*c-s*w;m[i+1]=sp*u+cp*v;m[i+2]=(cp*u-sp*v)*s+c*w;m[i+3]=local[i+3];
  }
  for(let i=0;i<3;i++)m[12+i]+=pose.position[i];
  return m;
}

/** Park nose-out on the apron with the same high-wing geometry as the shuttle. */
export function airportParkedAircraft(airports:readonly IslandAirport[]):Float32Array[] {
  const result:Float32Array[]=[];
  for(const a of airports){
    const major=a.id==="airport",d=airportDimensions(major,a.length);
    for(const u of major?[4,30]:[2]){
      const p=airportPoint(a,u,d.apronStart+(major?15:12)),front=airportPoint(a,u,d.apronStart+7);
      const scale=major?1:.87;
      const local=Float32Array.from([scale,0,0,0,0,scale,0,0,0,0,scale,0,0,0,0,1]);
      const yaw=Math.atan2(front[2]-p[2],front[0]-p[0]);
      const pitch=Math.atan2(front[1]-p[1],horizontal(front,p));
      p[1]+=.19;
      result.push(airportAircraftMatrix(local,{position:p,yaw,pitch,bank:0}));
    }
  }
  return result;
}
