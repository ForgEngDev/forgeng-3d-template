import type {Road,V3,World,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";
import {clearSegment,easeMainline,horizontal,lerpXZ,mainlineAlignment,offset,simplifyRailSurvey,stationApproach,roundedRail,trackRadius,unit,xz} from "./islandRailAlignment.ts";
import {segment} from "./math.ts";
import {railProfile} from "./islandRailProfile.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";

export interface RailStation {
  id:string;name:string;point:V3;platform:V3;access:V3;direction:XZ;side:number;metro:boolean;footings:V3[];doubleTrack?:boolean;civicHall?:boolean;
  groundPlatforms?:boolean;
  /** A third track shares the outside platform beyond the two main tracks. */
  transfer?:{line:string;spacing:number;code?:string};
  /** Surveyed path from the street to the station entrance, in walking order. */
  approach?:V3[];
  streetHall?:boolean;
  /** A separate boarding face within the same signed station. */
  parentStation?:string;
  routeCode?:string;
  /** In-station walkway at platform height, measured from the stop centre. */
  platformLink?:{along:number;end:V3};
}
export type RailStructure="formation"|"cut"|"tunnel"|"viaduct";
export interface IslandRailLine {
  id:string;name:string;kind:"regional"|"metro";points:V3[];stations:string[];stops:number[];
  ground:number[];leftFoot:number[];rightFoot:number[];piers:boolean[];
  /** One civil structure per segment, indexed by its first point. */
  structures?:RailStructure[];
  /** Section indices where an adjoining corridor requires a compact abutment. */
  retainingAbutments?:number[];
  /** Viaduct intervals with a surveyed road cutting that owns the ground below. */
  roadUnderpassSpans?:[number,number][];
  singleTrack?:boolean;
  speedKph?:number;
  /** North Gate turnout, kept clear of the shuttles' scheduled stopping runs. */
  turnout?:V3[];
  turnoutAtStart?:boolean;
  reservedStop?:{name:string;index:number};
}
export interface IslandRail {stations:RailStation[];lines:IslandRailLine[]}
interface StopPlan {id:string;name:string;p:XZ;dir:XZ;side:number;access:XZ;metro:boolean}
interface Target {id:string;name:string;focus:XZ;metro?:boolean}
export interface RailSurvey {
  free:(x:number,z:number)=>boolean;roadGap:(x:number,z:number)=>number;deck:(x:number,z:number)=>number;
  otherTrack:(x:number,z:number)=>number;reserve:(path:V3[])=>void;roadLevel:(x:number,z:number)=>number;
}

function planSurvey(world:World,airfield:(x:number,z:number)=>boolean):RailSurvey {
  const r=world.region!,roads=[...world.roads,...r.roads];
  // Preserve the building footprint so a track can use a free strip beside a street.
  type Lot={x:number;z:number;c:number;s:number;u:number;v:number};
  const lots=new Map<string,Lot[]>(),stamp=(x:number,z:number)=>Math.floor(x/64)+","+Math.floor(z/64);
  function index<T>(cells:Map<string,T[]>,v:T,x:number,z:number,x2:number,z2:number,margin:number){
    for(let j=Math.floor((Math.min(z,z2)-margin)/64);j<=Math.floor((Math.max(z,z2)+margin)/64);j++)
      for(let i=Math.floor((Math.min(x,x2)-margin)/64);i<=Math.floor((Math.max(x,x2)+margin)/64);i++){
        const key=i+","+j,local=cells.get(key)??[];local.push(v);cells.set(key,local);
      }
  }
  for(const site of r.sites){
    const model=r.models[site.model],lot={x:site.origin[0],z:site.origin[2],c:Math.cos(site.yaw),s:Math.sin(site.yaw),u:model.width/2+4.8,v:model.depth/2+4.8};
    index(lots,lot,lot.x,lot.z,lot.x,lot.z,Math.hypot(lot.u,lot.v));
  }
  const elevated=new Map<string,{a:V3;b:V3;r:number}[]>();
  const roadLevels=new Map<string,{a:V3;b:V3;r:number}[]>();
  const tracks=new Map<string,{a:V3;b:V3;r:number}[]>();
  const reserve=(path:V3[])=>{
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],r=10;index(tracks,{a,b,r},a[0],a[2],b[0],b[2],r);
    }
  };
  for(const reach of r.transit?.reaches??[])reserve(reach.track);
  for(const road of roads)for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],r=road.width/2+6;
    index(roadLevels,{a,b,r},a[0],a[2],b[0],b[2],r);
  }
  for(const road of roads)for(const [lo,hi] of road.bridges??[])for(let i=lo+1;i<=hi;i++){
    const a=road.points[i-1],b=road.points[i],r=road.width/2+6.5;index(elevated,{a,b,r},a[0],a[2],b[0],b[2],r);
  }
  const otherTrack=(x:number,z:number)=>{
    let near=Infinity,height=-Infinity;
    for(const {a,b,r} of tracks.get(stamp(x,z))??[]){const d=segment(x,z,a,b);if(d.distance<=r&&d.distance<near){near=d.distance;height=d.height;}}
    return height;
  };
  return {roadGap:corridorDistance(roads,28),reserve,otherTrack,roadLevel:(x,z)=>{
    let nearest=Infinity,height=-Infinity;
    for(const {a,b,r} of roadLevels.get(stamp(x,z))??[]){
      const d=segment(x,z,a,b);
      if(d.distance<r&&d.distance-r<nearest){nearest=d.distance-r;height=d.height;}
    }
    return height;
  },free:(x,z)=>{
    if(airfield(x,z)||Math.abs(x)<155&&Math.abs(z)<155)return false;
    for(const p of lots.get(stamp(x,z))??[]){
      const dx=x-p.x,dz=z-p.z;
      if(Math.abs(dx*p.c+dz*p.s)<p.u&&Math.abs(dz*p.c-dx*p.s)<p.v)return false;
    }
    return true;
  },deck:(x,z)=>{
    let y=-Infinity;
    for(const {a,b,r} of elevated.get(stamp(x,z))??[]){const d=segment(x,z,a,b);if(d.distance<r)y=Math.max(y,d.height);}
    return y;
  }};
}

function cityMetroCorridor(roads:Road[],focus:V3){
  const streets=roads.filter(r=>r.id.startsWith("terraces-")&&r.width>=10&&r.points.length===2&&!r.id.includes("extension"));
  const junctions=new Map<string,Road[]>();
  for(const r of streets)for(const k of [r.from,r.to]){const a=junctions.get(k)??[];a.push(r);junctions.set(k,a);}
  let best:V3[]=[],bestScore=-Infinity;
  for(const r of streets){
    const used=new Set([r]);
    function extend(start:string,p:V3,q:V3){
      let node=start,d=unit(xz(p),xz(q));
      const out:V3[]=[];
      while(out.length<30){
        let score=.80,choice:Road|undefined,point:V3|undefined;
        for(const next of junctions.get(node)??[]){
          if(used.has(next))continue;
          const endpoint=next.points[next.from===node?1:0],dir=unit(xz(q),xz(endpoint)),dot=d[0]*dir[0]+d[1]*dir[1];
          if(dot>score){score=dot;choice=next;point=endpoint;}
        }
        if(!choice||!point)break;
        used.add(choice);out.push(point);d=unit(xz(q),xz(point));q=point;node=choice.from===node?choice.to:choice.from;
      }
      return out;
    }
    const [a,b]=r.points,path=[...extend(r.from,b,a).reverse(),a,b,...extend(r.to,a,b)];
    if(path.length<4)continue;
    const len=path.slice(1).reduce((s,p,i)=>s+horizontal(xz(p),xz(path[i])),0);
    const near=Math.min(...path.map(p=>horizontal(xz(p),xz(focus))));
    const score=len-near*.22+r.width*15;
    if(score>bestScore){bestScore=score;best=path;}
  }
  return best;
}

function regionalStop(target:Target,through:XZ,roads:Road[],s:RailSurvey,t:Terrain,neighbors?:{from?:XZ;to?:XZ;local:boolean}):StopPlan|undefined{
  const mainline=!!neighbors;
  let best=Infinity,choice:StopPlan|undefined;
  for(const road of roads){
    if(road.motorway||road.tunnels?.length||road.bridges?.length||road.id.includes("ramp"))continue;
    for(let k=1;k<road.points.length;k++){
      const a=xz(road.points[k-1]),b=xz(road.points[k]),len=horizontal(a,b);
      if(len<1||Math.min(horizontal(a,target.focus),horizontal(b,target.focus))>870+len)continue;
      const street=unit(a,b),facing=through[0]*street[0]+through[1]*street[1];
      const streetTangent:XZ=facing<0?[-street[0],-street[1]]:street;
      for(const f of len>44?[.25,.5,.75]:[.5])for(const side of [-1,1]){
        const curb=offset(lerpXZ(a,b,f),street,0,side*(road.width/2+2.1));
        const p=offset(curb,street,0,side*14),dist=horizontal(p,target.focus);
        const hillside=target.id==="east"||target.id==="south";
        const lowBench=target.id==="east"&&mainline?35:48;
        const preference=hillside?Math.max(0,t.base(...p)-t.settings.water-lowBench)*(mainline?(target.id==="east"?(neighbors.local?12:9):11):4):0;
        const incoming=neighbors?.from?unit(neighbors.from,p):undefined,outgoing=neighbors?.to?unit(p,neighbors.to):undefined;
        const heading=incoming&&outgoing?unit([0,0],[incoming[0]+outgoing[0],incoming[1]+outgoing[1]]):incoming??outgoing??through;
        const turn=incoming&&outgoing?1-incoming[0]*outgoing[0]-incoming[1]*outgoing[1]:0;
        const baseScore=dist+preference+(mainline?(neighbors.local?380:60)*turn*turn:0);
        if(baseScore>=best||dist>860||s.roadGap(...p)<5||t.base(...p)<t.settings.water+1)continue;
        const alignedStreet:XZ=streetTangent[0]*heading[0]+streetTangent[1]*heading[1]>=0?streetTangent:[-streetTangent[0],-streetTangent[1]];
        const tangents=mainline?(neighbors.local?[heading,alignedStreet]:[through,streetTangent]):[streetTangent];
        for(const tangent of tangents){
          if(!clearSegment(offset(p,tangent,-48),offset(p,tangent,48),s.free,5)||!clearSegment(curb,p,s.free,4))continue;
          const sign=Math.sign((curb[1]-p[1])*tangent[0]-(curb[0]-p[0])*tangent[1])||1;
          if(![-20,0,20].every(u=>s.free(...offset(p,tangent,u,sign*(mainline?8:5)))&&(!mainline||s.free(...offset(p,tangent,u,-sign*8)))))continue;
          const h=t.base(...p),rise=Math.max(...[-40,40].map(d=>Math.abs(t.base(...offset(p,tangent,d))-h)));
          const alignment=1-heading[0]*tangent[0]-heading[1]*tangent[1];
          let score=baseScore+rise*3+alignment*(mainline?230:38);
          if(mainline){
            for(const sign of [-1,1]){
              for(let d=60;d<=230;d+=15){
                const end=offset(p,tangent,sign*d);
                if(!s.free(...end)){score+=(245-d)*1.8;break;}
              }
            }
            if(target.metro)score+=Math.max(0,dist-108)*9;
            for(const u of [-72,-48,-24,0,24,48,72])if(s.roadGap(...offset(p,tangent,u))<6)score+=68;
            // A coastal interchange needs room both for water crossings and
            // the low-gradient approach down from the mountain settlements.
            if(target.id==="gardens")score+=Math.max(0,t.settings.water+21-h)*33;
          }
          if(score<best){best=score;choice={id:target.id,name:target.name,p,dir:tangent,side:sign,access:curb,metro:!!target.metro&&dist<300};}
        }
      }
    }
  }
  return choice;
}

function realize(id:string,name:string,kind:IslandRailLine["kind"],route:XZ[],plans:StopPlan[],t:Terrain,s:RailSurvey,avenueEnd=-1){
  const stops=plans.map(p=>route.reduce((best,q,i)=>horizontal(q,p.p)<horizontal(route[best],p.p)?i:best,0));
  const platforms=plans.map(p=>({access:t.surface(...p.access),metro:p.metro}));
  const profile=railProfile(kind,route,stops,t,s,avenueEnd,platforms),{points}=profile;
  const line:IslandRailLine={id,name,kind,...profile,stops,stations:plans.map(p=>p.id)};
  const stations:RailStation[]=plans.map((p,i)=>{
    const k=stops[i],axis=points[k],d=unit(route[Math.max(0,k-1)],route[Math.min(route.length-1,k+1)]);
    const track=offset(xz(axis),d,0,kind==="regional"?regionalTrackOffset*p.side:0),point:V3=[track[0],axis[1],track[1]];
    const v=offset(xz(point),d,0,p.side*3.2);
    const footings=[[-14.8,4.55],[14.8,4.55],[-5.9,8],[5.9,8]].map(([u,v]):V3=>{
      const q=offset(xz(point),d,u,v*p.side);return [q[0],t.surface(...q)-.24,q[1]];
    });
    return {id:p.id,name:p.name,point,platform:[v[0],point[1]+1.02,v[1]],access:[p.access[0],t.surface(...p.access)+.12,p.access[1]],direction:d,side:p.side,metro:p.metro,doubleTrack:kind==="regional",footings};
  });
  return {line,stations};
}

export function planIslandRail(world:World,t:Terrain,airfield:(x:number,z:number)=>boolean=()=>false):IslandRail{
  const r=world.region!,result:IslandRail={stations:[],lines:[]},s=planSurvey(world,airfield);
  const cities=r.settlements??[],terraces=cities.find(c=>c.id==="terraces"),accessRoads=[...world.roads,...r.roads];
  let northTransfer:XZ|undefined;
  if(terraces){
    const avenue=cityMetroCorridor(r.roads,terraces.center);
    if(avenue.length>=4){
      let route=roundedRail(avenue.map(xz),s.free);
      const wards=(terraces.neighborhoods??[]).filter(n=>n.id!=="terraces");
      const firstWard=wards.slice().sort((a,b)=>horizontal(xz(a.focus),xz(terraces.center))-horizontal(xz(b.focus),xz(terraces.center)))[0];
      if(firstWard&&horizontal(route[0],xz(firstWard.focus))<horizontal(route.at(-1)!,xz(firstWard.focus)))route.reverse();
      const avenueEnd=route.length-1;
      const dx=route.at(-1)![0]-route[0][0],dz=route.at(-1)![1]-route[0][1];
      const ends=Math.abs(dx)>Math.abs(dz)?(dx>0?["Zapad","Istok"]:["Istok","Zapad"]):(dz>0?["Sever","Jug"]:["Jug","Sever"]);
      const stops=[.12,.50,.88].map((f,j)=>{
        const k=Math.round((route.length-1)*f),p=route[k],dir=unit(route[k-1],route[k+1]),side=1;
        return {id:"terraces-m"+(j+1),name:"Terase · "+[ends[0],"Centar",ends[1]][j],p,dir,side,access:offset(p,dir,0,15),metro:true};
      });
      const cap=xz(cities.find(c=>c.id==="cape")?.center??r.center);
      const portal=[stops[0],stops.at(-1)!].sort((a,b)=>horizontal(a.access,cap)-horizontal(b.access,cap))[0];
      northTransfer=portal.access;
      // Continue the urban avenue line into its real secondary centres. Outside
      // the avenue, the right of way can cross a valley or bore under a ridge.
      const remaining=wards.slice();
      while(remaining.length){
        const start=route.at(-1)!;
        remaining.sort((a,b)=>horizontal(start,xz(a.focus))-horizontal(start,xz(b.focus)));
        const ward=remaining.shift()!,focus=xz(ward.focus),dist=horizontal(start,focus);
        if(dist<360||dist>3500||stops.some(p=>horizontal(p.p,focus)<300))continue;
        const plan=regionalStop({id:"terraces-m"+(stops.length+1),name:ward.name,focus},unit(start,focus),accessRoads,s,t);
        if(!plan||horizontal(plan.p,focus)>330)continue;
        const enter=offset(plan.p,plan.dir,-40),exit=offset(plan.p,plan.dir,40),join=stationApproach(start,enter,t,s.free,s.roadGap);
        if(join.length<2)continue;
        plan.metro=true;stops.push(plan);
        route=route.concat(roundedRail(join.concat([plan.p,exit]),s.free).slice(1));
      }
      const metro=realize("terraces-metro","M2 · Terase","metro",route,stops,t,s,avenueEnd);
      for(let i=0;i<=avenueEnd;i++)if(avenue.some(p=>horizontal(route[i],xz(p))<13))metro.line.piers[i]=false;
      result.lines.push(metro.line);result.stations.push(...metro.stations);
      s.reserve(metro.line.points);
    }
  }
  const targets:Target[]=[];
  for(const id of ["north","town","south","east","bay","gardens","cape","terraces"]){
    if(id==="town"){targets.push({id,name:"Gradić",focus:xz(r.center)});continue;}
    const place=cities.find(c=>c.id===id);if(!place)continue;
    let focus=xz(place.gate.point);
    if(id==="cape"&&r.transit?.reaches.length){const [a,b]=r.transit.reaches.at(-1)!.track;focus=lerpXZ(xz(a),xz(b),.5);}
    if(id==="terraces"&&northTransfer)focus=northTransfer;
    targets.push({id,name:place.name,focus,metro:id==="cape"&&!!r.transit||id==="terraces"&&!!northTransfer});
  }
  const hub=r.airports?.airports.slice().sort((a,b)=>b.length-a.length)[0];
  if(hub&&targets.length>=2){
    const p=xz(hub.terminal);let best=Infinity,insert=0;
    for(let i=0;i<=targets.length;i++){const a=targets[i-1],b=targets[i];const detour=(a?horizontal(a.focus,p):0)+(b?horizontal(b.focus,p):0)-(a&&b?horizontal(a.focus,b.focus):0);if(detour<best){best=detour;insert=i;}}
    targets.splice(insert,0,{id:hub.id,name:hub.name,focus:p});
  }
  let trunk=surveyMainline(targets,false,accessRoads,s,t);
  // Depending on the seed, the lower eastern bench may be reached more
  // naturally from the bay. Compare the second approach if the first needs a
  // physically cramped bend or an excessively deep/elevated station.
  const east=targets.findIndex(p=>p.id==="east"),bay=targets.findIndex(p=>p.id==="bay");
  const penalty=(v:typeof trunk)=>{
    if(!v)return Infinity;
    const {line,stations}=v;
    let radius=Infinity,crest=0,access=0,run=0,viaduct=0,broad=0;
    for(let i=1;i+1<line.points.length;i++){
      const a=line.points[i-1],b=line.points[i],c=line.points[i+1];
      const before=horizontal(xz(a),xz(b)),after=horizontal(xz(b),xz(c));
      const curve=trackRadius(xz(a),xz(b),xz(c));
      radius=Math.min(radius,curve);
      run+=after;
      if(curve>1200)broad+=after;
      if(line.structures?.[i]==="viaduct")viaduct+=after;
      crest=Math.max(crest,2*Math.abs((b[1]-a[1])/before-(c[1]-b[1])/after)/(before+after));
    }
    for(const station of stations){const h=station.platform[1]-station.access[1];access=Math.max(access,-4.99-h,h-(station.metro?22.99:15.99));}
    return 2000*(targets.length-stations.length)+Math.max(0,155-radius)+250*Math.max(0,2000*crest-.995)+100*access+
      1000*Math.max(0,viaduct/run-.398)+1000*Math.max(0,.602-broad/run);
  };
  const original=penalty(trunk);
  if(original>0&&east>=0&&bay>=0){
    const alternative=targets.slice();[alternative[bay],alternative[east]]=[alternative[east],alternative[bay]];
    let best=original;
    // The coastal order changes the through direction at two stations.
    // Compare both platform-axis choices if either geometry still misses the brief.
    for(const [order,local] of [[targets,true],[alternative,false],[alternative,true]] as const){
      const candidate=surveyMainline(order,local,accessRoads,s,t),cost=penalty(candidate);
      if(cost<best){trunk=candidate;best=cost;}
      if(!best)break;
    }
  }
  if(trunk){result.lines.unshift(trunk.line);result.stations.unshift(...trunk.stations);}
  return result;
}

function surveyMainline(targets:Target[],local:boolean,accessRoads:Road[],s:RailSurvey,t:Terrain){
  const plans=targets.map((target,i)=>{
    const incoming=unit(targets[Math.max(0,i-1)].focus,target.focus),outgoing=unit(target.focus,targets[Math.min(targets.length-1,i+1)].focus);
    return regionalStop(target,unit([0,0],[incoming[0]+outgoing[0],incoming[1]+outgoing[1]]),accessRoads,s,t,{from:targets[i-1]?.focus,to:targets[i+1]?.focus,local});
  }).filter((p):p is StopPlan=>!!p);
  const raw:XZ[]=[],connected:StopPlan[]=[];
  for(const p of plans){
    const tangentEnd=(sign:number)=>{
      let reach=48;
      for(let d=64;d<=160;d+=16){if(!clearSegment(offset(p.p,p.dir,sign*reach),offset(p.p,p.dir,sign*d),s.free,4))break;reach=d;}
      return offset(p.p,p.dir,sign*reach);
    };
    const enter=tangentEnd(-1),exit=tangentEnd(1);
    if(raw.length){
      const gap=stationApproach(raw.at(-1)!,enter,t,s.free,s.roadGap,connected.at(-1)!.dir,p.dir);
      if(!gap.length)continue;
      raw.push(...simplifyRailSurvey(gap,s.free).slice(1,-1));
    }
    raw.push(enter,offset(p.p,p.dir,-26),p.p,offset(p.p,p.dir,26),exit);connected.push(p);
  }
  if(connected.length>=2){
    const route=easeMainline(mainlineAlignment(raw,s.free),connected.map(p=>p.p),s.free);
    return realize("regional","R1 · Ostrvska železnica","regional",route,connected,t,s);
  }
}
