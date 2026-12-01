import type {Road,V3,XZ} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import {localPoint} from "./townPlan.ts";
import {seedOf} from "./math.ts";
import {corridorDistance} from "./woodland.ts";
import {CAPE_WALK_LIFT,cityApproachCrossing,isCityStreet} from "./cityPavement.ts";

export interface Stop {origin:V3;yaw:number;roadId:string}
export interface Signal extends Stop {junction:string;group:number;groups:number;offset:number}
export interface CityStreetFixtures {signals:Signal[];stops:Stop[]}
type Arm={road:Road;p:V3;dx:number;dz:number;length:number};

// Right-hand traffic. Each head faces the approaching driver; the pole
// stands on the near-side curb, ahead of the pedestrian crossing.
function arm(road:Road,reverse:boolean):Arm{
  const p=reverse?road.points.at(-1)!:road.points[0],next=reverse?road.points.at(-2)!:road.points[1];
  const x=next[0]-p[0],z=next[2]-p[2],length=Math.hypot(x,z);
  return {road,p,dx:x/length,dz:z/length,length};
}
function offset(a:Arm,along:number,side:number):XZ{
  return [a.p[0]+a.dx*along-a.dz*side,a.p[2]+a.dz*along+a.dx*side];
}
export type SignalColor="red"|"amber"|"green";
export function signalColor(head:Signal,seconds:number):SignalColor{
  const cycle=22*head.groups;
  const clock=((seconds+head.offset)%cycle+cycle)%cycle;
  if(Math.floor(clock/22)!==head.group)return "red";
  const elapsed=clock%22;
  return elapsed<17?"green":elapsed<20?"amber":"red"; // 2 s all-red interlock
}
function phases(arms:Arm[]){
  const ordered=[...arms].sort((a,b)=>b.road.width-a.road.width || a.road.id.localeCompare(b.road.id));
  const groups=new Map<Arm,number>();
  let count=0;
  for(const a of ordered){
    if(groups.has(a))continue;
    groups.set(a,count);
    let best:Arm|undefined,minDot=-.80;
    for(const b of ordered){
      const dot=a.dx*b.dx+a.dz*b.dz;
      if(!groups.has(b)&&dot<minDot){minDot=dot;best=b;}
    }
    if(best)groups.set(best,count);
    count++;
  }
  return {groups,count};
}

export function capeTrafficSignals(region:Region,t:Terrain,junctions:Set<string>){
  const signals:Signal[]=[];
  const approaches=new Map<string,Arm[]>();
  for(const road of region.roads)for(const reverse of [false,true]){
    const node=reverse?road.to:road.from;
    if(!junctions.has(node))continue;
    const list=approaches.get(node)??[];
    list.push(arm(road,reverse));
    approaches.set(node,list);
  }
  for(const [junction,arms] of approaches){
    if(arms.length<3||!arms.some(a=>a.road.boulevard))continue;
    const {groups,count}=phases(arms);
    const heads=arms.flatMap(a=>{
      const crossing=cityApproachCrossing(a,arms);
      if(crossing===undefined)return [];
      const p=offset(a,crossing+4.35,-(a.road.width/2+1.22));
      return [{origin:[p[0],t.surface(...p)+CAPE_WALK_LIFT,p[1]] as V3,
        yaw:Math.atan2(a.dz,a.dx),junction,roadId:a.road.id,group:groups.get(a)!,groups:count,
        offset:seedOf(junction,"cape traffic")%22}];
    });
    if(heads.length===arms.length)signals.push(...heads);
  }
  return signals;
}

export function planCityStreetFixtures(region:Region,t:Terrain):CityStreetFixtures{
  const fixtures:CityStreetFixtures={signals:[],stops:[]};
  const toEntry=corridorDistance(region.walks.map(points=>({points,width:0})),2);
  const toAsphalt=corridorDistance(region.roads,2);
  for(const city of region.settlements??[])if(isCityStreet(city.id+"-")){
    const wards=[city,...(city.neighborhoods??[]).filter(n=>n.id!==city.id)];
    for(const ward of wards){
      const prefix=ward.id+"-",nested=wards.filter(w=>w.id.startsWith(prefix)).map(w=>w.id+"-");
      const street=(id:string)=>id.startsWith(prefix)&&!nested.some(child=>id.startsWith(child));
      const {signals,stops}=districtStreetFixtures(region,t,ward.focus,street,toEntry,toAsphalt);
      fixtures.signals.push(...signals);fixtures.stops.push(...stops);
    }
  }
  return fixtures;
}
function districtStreetFixtures(region:Region,t:Terrain,focus:V3,street:(id:string)=>boolean,
  toEntry:(x:number,z:number)=>number,toAsphalt:(x:number,z:number)=>number):CityStreetFixtures{
  const signals:Signal[]=[],stops:Stop[]=[];
  const roads=region.roads.filter(r=>street(r.id)),nodes=new Map<string,Arm[]>();
  const streetNodes=new Set(roads.flatMap(r=>[r.from,r.to]));
  const avenues=roads.filter(r=>r.width>=10);
  const trees=region.trees;
  // Same stations as the standard avenue luminaires. Reserve enough space
  // even when a luminaire is omitted because of an entrance.
  const poles:XZ[]=[];
  for(const road of avenues){
    const a=arm(road,false);
    for(let s=20;s<a.length-8;s+=28)poles.push(offset(a,s,road.width/2+.8));
  }
  for(const road of region.roads)for(const reverse of [false,true]){
    const id=reverse?road.to:road.from;if(!streetNodes.has(id))continue;
    const list=nodes.get(id)??[];
    list.push(arm(road,reverse));nodes.set(id,list);
  }
  for(const [junction,arms] of nodes){
    if(arms.length<3||arms.some(a=>!street(a.road.id))||!arms.some(a=>a.road.width>=10))continue;
    const {groups,count}=phases(arms),delay=seedOf(junction,"signal")%22;
    const heads:Signal[]=[];
    for(const a of arms){
      const crossing=cityApproachCrossing(a,arms);if(crossing===undefined)continue;
      for(const before of [3.3,4.1,5.2,6.3]){
        const station=crossing+before;
        if(station>a.length*.47)break;
        const p=offset(a,station,-(a.road.width/2+.76));
        if(toAsphalt(...p)<=.35||toEntry(...p)<=.9||trees.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<1.2)||
          poles.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<.9))continue;
        heads.push({origin:[p[0],t.surface(...p)+CAPE_WALK_LIFT,p[1]],yaw:Math.atan2(a.dz,a.dx),
          junction,roadId:a.road.id,group:groups.get(a)!,groups:count,offset:delay});break;
      }
    }
    if(heads.length===arms.length)signals.push(...heads);
  }
  // Pair stops on opposite boarding curbs of the same high street and space
  // successive pairs along the corridor. Both directions get a boarding area.
  const main=avenues.filter(r=>r.width>=13).sort((a,b)=>midDistance(a)-midDistance(b));
  function midDistance(r:Road){
    const [a,b]=r.points;
    return Math.hypot((a[0]+b[0])/2-focus[0],(a[2]+b[2])/2-focus[2]);
  }
  for(const road of main){
    const pair:Stop[]=[];
    for(const reverse of [false,true]){
      const a=arm(road,reverse);
      for(const fraction of [.44,.60,.34,.73,.53,.28,.66,.39,.48]){
        const along=fraction*a.length;
        if(along<16||along>a.length-16)continue;
        const p=offset(a,along,a.road.width/2+1.55);
        if(stops.some(s=>Math.hypot(s.origin[0]-p[0],s.origin[2]-p[1])<102))continue;
        const nearFootprint=(q:XZ,gap:number)=>{
          const dx=q[0]-p[0],dz=q[1]-p[1];
          return Math.abs(a.dx*dx+a.dz*dz)<3.25+gap && Math.abs(a.dx*dz-a.dz*dx)<.91+gap;
        };
        if(trees.some(q=>nearFootprint(q,1))||poles.some(q=>nearFootprint(q,.3)))continue;
        const base=t.surface(...p);
        const footprint=[-2.85,0,2.85].flatMap(u=>[-.86,.86].map(v=>offset(a,along+u,road.width/2+1.55+v)));
        if(footprint.some(q=>toAsphalt(...q)<=.35||toEntry(...q)<=1.5||Math.abs(t.surface(...q)-base)>.20||
          region.sites.some(s=>{
            const [x,z]=localPoint(s,...q),m=region.models[s.model];
            return Math.abs(x)<m.width/2+.6 && Math.abs(z)<m.depth/2+.6;
          })))continue;
        pair.push({origin:[p[0],base+CAPE_WALK_LIFT,p[1]],yaw:Math.atan2(a.dz,a.dx),roadId:road.id});break;
      }
    }
    if(pair.length===2)stops.push(...pair);
  }
  return {signals,stops};
}
