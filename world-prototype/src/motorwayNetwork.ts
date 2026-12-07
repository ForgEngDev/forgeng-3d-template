import type {Road,V3} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {Settlement} from "./islandSettlements.ts";
import {boardSize,overheadRoadSign,roadSign,type SignFace} from "./motorwaySign.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {bridgeBarrier,bridgeWalk,tunnelWalk,outerRail} from "./motorwayWalk.ts";
import type {RegionalRoute} from "./regionalRoutes.ts";
import {motorwayCrossfall,motorwaySection} from "./motorwayFormation.ts";
import {corridorDistance} from "./woodland.ts";
import {capeDirectCrossover,capeSeawardRamp} from "./capeSportsRoads.ts";

const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const taper=(v:number)=>{const f=clamp(v);return f*f*(3-2*f);};
export interface MotorwayExit {node:string; road:Road; station:number; side:number}

/** A closed chain of mainline sections. Junction IDs survive splits by later
 * city approaches. Traversal never follows the incidental order of region.roads. */
export function motorwayRoute(roads:Road[],_terrain?:Terrain){
  const main=roads.filter(r=>r.motorway&&!r.motorwayCode);
  const first=main.find(r=>r.from==="ring-km0")??main[0];
  if(!first)return;
  const starts=new Map(main.map(r=>[r.from,r])),used=new Set<Road>();
  const offsets=new Map<Road,number>(),firstIndices=new Map<Road,number>(),nodes=new Map<string,number>();
  const stations=[0],points=[first.points[0]],elevated:boolean[]=[],bridgeDeck:boolean[]=[],halfWidths:number[]=[];
  const spans:{first:number;last:number;road:Road;a:number;b:number}[]=[];
  let road:Road|undefined=first;
  while(road&&!used.has(road)){
    used.add(road);
    const offset=stations.at(-1)!,head=points.length-1;
    offsets.set(road,offset);firstIndices.set(road,head);nodes.set(road.from,offset);
    const structures=[...road.bridges??[],...road.tunnels??[]];
    for(let j=1;j<road.points.length;j++){
      const p=road.points[j],length=run(points.at(-1)!,p);
      if(length<.001)return;
      points.push(p);stations.push(stations.at(-1)!+length);
      halfWidths.push(road.width/2);
      elevated.push(structures.some(([a,b])=>j>a&&j<=b));
      bridgeDeck.push(!!road.bridges?.some(([a,b])=>j>a&&j<=b));
    }
    // A junction on a continuous deck has its own station without splitting the span.
    for(const {node,index} of road.motorwayJunctions??[])nodes.set(node,stations[head+index]);
    for(const [a,b] of road.bridges??[])spans.push({first:head+a,last:head+b,road,a,b});
    road=starts.get(road.to);
  }
  if(road!==first||used.size!==main.length||run(points[0],points.at(-1)!)>.1)return;
  const length=stations.at(-1)!;
  // A shared station has a single lane centre even where two differently
  // sized sections meet. Interpolate from either side without a camera jump.
  const travelCenters=points.map((_,i)=>{
    const previous=halfWidths[(i+halfWidths.length-1)%halfWidths.length];
    const next=halfWidths[i%halfWidths.length];
    return motorwaySection((previous+next)/2).travelCenter;
  });
  const segments=points.length-1,tangents=points.map((p,i)=>{
    const prev=points[(i-1+segments)%segments],next=points[(i+1)%segments];
    // The shorter chord may be on a tight part of a curve. Estimate the
    // common knot tangent using physical distances on either side.
    const l=run(prev,p),r=run(p,next);
    const dx=(p[0]-prev[0])*r/l+(next[0]-p[0])*l/r;
    const dz=(p[2]-prev[2])*r/l+(next[2]-p[2])*l/r;
    const d=Math.hypot(dx,dz)||1;
    return [dx/d,dz/d];
  });
  function locate(station:number){
    const s=((station%length)+length)%length;
    let lo=0,hi=stations.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(stations[mid]<=s)lo=mid;else hi=mid;}
    return {i:lo,f:(s-stations[lo])/(stations[hi]-stations[lo])};
  }
  function frame(station:number){
    const {i,f}=locate(station),a=points[i],b=points[i+1];
    const p:V3=[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1]),a[2]+f*(b[2]-a[2])];
    const dx=tangents[i][0]*(1-f)+tangents[i+1][0]*f,dz=tangents[i][1]*(1-f)+tangents[i+1][1]*f,d=Math.hypot(dx,dz)||1;
    const travelCenter=travelCenters[i]+f*(travelCenters[i+1]-travelCenters[i]);
    return {p,dx:dx/d,dz:dz/d,halfWidth:halfWidths[i],travelCenter,elevated:elevated[i],bridge:bridgeDeck[i]};
  }
  const exits:MotorwayExit[]=[];
  for(const feeder of roads){
    if(feeder.motorway)continue;
    for(const start of [true,false]){
      const node=start?feeder.from:feeder.to,station=nodes.get(node);
      if(station===undefined)continue;
      const {p,dx,dz}=frame(station);
      const samples=start?feeder.points:[...feeder.points].reverse();
      const q=samples.find(q=>run(p,q)>28)??samples.at(-1)!;
      const side=feeder.motorwayRamp?.side??Math.sign(dx*(q[2]-p[2])-dz*(q[0]-p[0]));
      if(side)exits.push({node,road:feeder,station,side});
    }
  }
  // The auxiliary lane occupies the surveyed shoulder on dry ground only.
  // Fade it before the bridge abutment or tunnel parapet, including across
  // mainline splits and the zero-kilometre seam.
  const dry:number[]=points.map((_,i)=>elevated[(i-1+elevated.length)%elevated.length]||elevated[i%elevated.length]?0:150);
  for(let pass=0;pass<2;pass++){
    for(let i=1;i<dry.length;i++)dry[i]=Math.min(dry[i],dry[i-1]+stations[i]-stations[i-1]);
    dry[0]=dry[dry.length-1]=Math.min(dry[0],dry.at(-1)!);
    for(let i=dry.length-2;i>=0;i--)dry[i]=Math.min(dry[i],dry[i+1]+stations[i+1]-stations[i]);
    dry[0]=dry[dry.length-1]=Math.min(dry[0],dry.at(-1)!);
  }
  function auxiliary(station:number,side:number){
    const {i,f}=locate(station),clearance=dry[i]*(1-f)+dry[i+1]*f;
    let width=0;
    for(const exit of exits)if(exit.side===side){
      if(exit.road.motorwayRamp?.bridgeMouth||exit.road.motorwayRamp?.throughJoin)continue;
      const delta=((station-exit.station+length*1.5)%length-length*.5)*side;
      const fromNose=exit.road.motorwayRamp&&!exit.road.motorwayRamp.entering?-delta:delta;
      const lane=exit.road.motorwayRamp?3.75:3.20;
      const mergeLength=exit.road.motorwayRamp?.mergeLength??205;
      width=Math.max(width,lane*taper((fromNose+mergeLength)/Math.min(85,mergeLength*.65))*taper((110-fromNose)/60));
    }
    return width*taper(clearance/65);
  }
  function bridgeMouthAt(station:number,side:number){
    return exits.some(e=>e.side===side&&e.road.motorwayRamp?.bridgeMouth&&
      (e.road.motorwayRamp.throughJoin?station>=e.station+26&&station<=e.station+99:
        station>=e.station-2&&station<=e.station+79));
  }
  function sections(road:Road){
    const first=firstIndices.get(road);
    if(first===undefined)return;
    return road.points.map((p,i)=>({p,nx:-tangents[first+i][1],nz:tangents[first+i][0]}));
  }
  return {length,offsets,stations,points,spans,exits,frame,auxiliary,bridgeMouthAt,sections};
}
export type MotorwayRoute=NonNullable<ReturnType<typeof motorwayRoute>>;

/** Pick the bay crossing with a view toward the nearest urban centre. */
export function scenicDrive(route:MotorwayRoute,terrain:Terrain,cities:Pick<Settlement,"focus">[]){
  const {spans,stations,points}=route;
  let score=-Infinity,start=0,direction=1;
  let bridge:typeof spans[number]|undefined;
  for(const span of spans){
    const {first,last}=span;
    const middle=(stations[first]+stations[last])*.5,{p,dx,dz}=route.frame(middle);
    if(terrain.base(p[0],p[2])>=terrain.waterLevel(p[0],p[2]))continue;
    const extent=stations[last]-stations[first];
    for(const target of cities.length?cities:[{focus:points[first]}]){
      const [x,,z]=target.focus,dist=Math.hypot(x-p[0],z-p[2])||1;
      const alignment=((x-p[0])*dx+(z-p[2])*dz)/dist;
      const value=Math.min(1400,extent)*.24+Math.abs(alignment)*350-Math.min(12000,dist)*.18;
      if(value>score){
        score=value;bridge=span;direction=alignment>=0?1:-1;
        // Frame the first tower from the deck, with the destination shoreline
        // beyond it, even when the water crossing has very long approach spans.
        start=middle-direction*Math.min(extent*.27,148);
      }
    }
  }
  return {start,direction,bridge};
}
export function drivePose(route:MotorwayRoute,_terrain:Terrain,station:number,direction:number){
  const lane=(s:number):V3=>{
    const {p,dx,dz,travelCenter}=route.frame(s),off=direction*travelCenter;
    const x=p[0]-dz*off,z=p[2]+dx*off;
    return [x,p[1]+motorwayCrossfall(off)+.035+1.42,z];
  };
  const point=lane(station),ahead=lane(station+direction*23);
  return {point,ahead};
}

/** Use the approach graph with the motorway removed. A junction gets the
 * name of a place actually reachable through its feeder. */
type RoadCity=Pick<Settlement,"name"|"gate"|"id">;
export function signedExits(route:MotorwayRoute,roads:Road[],cities:RoadCity[]){
  const graph=new Map<string,{to:string;cost:number}[]>();
  for(const road of roads)if(!road.motorway){
    const cost=road.points.slice(1).reduce((sum,p,i)=>sum+run(p,road.points[i]),0);
    for(const [a,b] of [[road.from,road.to],[road.to,road.from]]){
      const list=graph.get(a)??[];list.push({to:b,cost});graph.set(a,list);
    }
  }
  const choices=route.exits.map(exit=>({...exit,served:[] as RoadCity[],nearest:undefined as RoadCity|undefined,cost:Infinity}));
  for(const city of cities){
    const distance=new Map<string,number>([[city.gate.id,0]]),pending=new Set([city.gate.id]);
    while(pending.size){
      let best="",cost=Infinity;
      for(const node of pending)if(distance.get(node)!<cost){cost=distance.get(node)!;best=node;}
      pending.delete(best);
      for(const {to,cost:edge} of graph.get(best)??[])if(cost+edge<(distance.get(to)??Infinity)){
        distance.set(to,cost+edge);pending.add(to);
      }
    }
    let best:typeof choices[number]|undefined,cost=Infinity;
    for(const exit of choices){
      const beyond=exit.road.from===exit.node?exit.road.to:exit.road.from;
      const d=distance.get(beyond);
      if(d===undefined)continue;
      const through=d+exit.road.points.slice(1).reduce((n,p,i)=>n+run(p,exit.road.points[i]),0);
      if(through<exit.cost){exit.cost=through;exit.nearest=city;}
      if(through<cost){cost=through;best=exit;}
    }
    best?.served.push(city);
  }
  return choices.flatMap(exit=>{
    // The northern city's separate districts may have their own entrance off
    // the A1. The road endpoint identifies the district the spur enters.
    const onward=exit.road.from===exit.node?exit.road.to:exit.road.from;
    const city=exit.nearest??cities.find(city=>onward.startsWith(city.id+"-"));
    return city?[{...exit,city,served:exit.served.length?exit.served:[city]}]:[];
  });
}

export function furnishMotorway(roads:Road[],cities:Settlement[],terrain:Terrain,regionalRoutes:RegionalRoute[]=[]){
  const route=motorwayRoute(roads);if(!route)return [];
  const byId=new Map(roads.map(road=>[road.id,road]));
  const codesByNode=new Map<string,Set<string>>();
  for(const regional of regionalRoutes)for(const id of regional.roadIds){
    const road=byId.get(id);
    if(!road)continue;
    for(const node of [road.from,road.to]){
      const codes=codesByNode.get(node)??new Set<string>();
      codes.add(regional.code);
      codesByNode.set(node,codes);
    }
  }
  const labels:Record<string,string>={cape:"CAPE",terraces:"TERRACES",gardens:"GARDENS",south:"SOUTH HARBOR",east:"EAST TOWN",bay:"BAY",north:"NORTH RIDGE"};
  const signs:BuildingPart[]=[];
  const roadEdge=corridorDistance(roads.map(r=>({points:r.points,width:r.width+(r.motorway&&!r.motorwayCode?7.5:0)})),20);
  function groundSign(x:number,z:number,y:number,dx:number,dz:number,face:SignFace,id:string){
    const half=boardSize(face)[0]/2;
    for(let shift=0;shift<=18;shift+=1){
      const px=x-dz*shift,pz=z+dx*shift;
      if(roadEdge(px,pz,{y,tolerance:6})<half+1)continue;
      const ground=terrain.surface(px,pz);
      if(Math.abs(ground-y)>5)continue;
      signs.push(...roadSign([px,ground,pz],dx,dz,face,id,"ground"));
      return;
    }
  }
  type Frame=ReturnType<typeof route.frame>;
  type Alignment={length:number;frame:(s:number)=>Frame;auxiliary:(s:number,side:number)=>number;closed:boolean};
  const ring:Alignment={...route,closed:true};
  const directCapeAccess=roads.some(capeDirectCrossover);
  const overheadSlots=new Map<Alignment,number[][]>();
  function place(line:Alignment,s:number,side:number,face:SignFace,id:string){
    if(!line.closed && (s<0||s>line.length))return;
    const f=line.frame(s),mount=f.bridge?"bridge":f.elevated?"tunnel":"ground";
    const digital=face.kind==="ledSpeed";
    const guide=face.kind==="advance"||face.kind==="exit"||face.kind==="fork";
    if(digital||guide){
      if(mount==="tunnel")return false;
      const dx=side*f.dx,dz=side*f.dz;
      const {travelCenter,laneDivider,median}=motorwaySection(f.halfWidth);
      const left=(laneDivider+median)*.5;
      const outer=f.halfWidth+line.auxiliary(s,side)+(f.bridge?bridgeBarrier+bridgeWalk+outerRail/2:1.55);
      const at=(shoulder:number):V3=>{
        const x=f.p[0]-dz*shoulder+dx*.39,z=f.p[2]+dx*shoulder+dz*.39;
        return [x,f.bridge?f.p[1]+motorwayCrossfall(f.halfWidth)+.30:terrain.surface(x,z),z];
      };
      const [width,height]=boardSize(face);
      const slots=overheadSlots.get(line)??[[],[]],sideSlots=slots[side===1?0:1];
      if(sideSlots.some(mark=>{
        const gap=Math.abs(mark-s)%line.length;
        return (line.closed?Math.min(gap,line.length-gap):gap)<14;
      }))return false;
      let shoulder=outer,foot=at(shoulder);
      if(!f.bridge){
        for(;shoulder<=outer+4;shoulder+=.8){
          foot=at(shoulder);
          if(roadEdge(foot[0],foot[2],{y:f.p[1],tolerance:5})>.85&&foot[1]>f.p[1]-8&&foot[1]<f.p[1]+2.4)break;
        }
        if(shoulder>outer+4)return false;
      }
      const boards=digital?
        [left,travelCenter].map(offset=>({offset,face})):
        [{offset:(guide&&face.kind==="exit")?travelCenter:(left+travelCenter)*.5,face,
          width:Math.max(face.kind==="exit"?4.65:6.3,width*1.12),height:face.kind==="exit"?1.95:2.52}];
      signs.push(...overheadRoadSign(f.p,dx,dz,foot,shoulder,boards,id+"-overhead"));
      sideSlots.push(s);
      overheadSlots.set(line,slots);
      return true;
    }
    if(mount==="tunnel" && face.kind!=="countdown" && face.kind!=="remaining")return;
    const [w]=boardSize(face);
    let offset=f.halfWidth+line.auxiliary(s,side)+2.4+w/2;
    if(mount==="bridge")offset=f.halfWidth+bridgeBarrier+bridgeWalk+outerRail/2;
    if(mount==="tunnel")offset=f.halfWidth+tunnelWalk-w/2-.04;
    const x=f.p[0]-side*f.dz*offset,z=f.p[2]+side*f.dx*offset;
    if(mount==="ground"){groundSign(x,z,f.p[1],side*f.dx,side*f.dz,face,id);return;}
    const y=f.p[1]+motorwayCrossfall(f.halfWidth)+(mount==="bridge"?1.30:.065);
    signs.push(...roadSign([x,y,z],side*f.dx,side*f.dz,face,id,mount));
  }
  const junctions=signedExits(route,roads,cities).filter(e=>!e.road.motorwayRamp).map(e=>{
    const destinations=e.served.map(city=>labels[city.id]??city.name.toUpperCase());
    const codes=codesByNode.get(e.road.from===e.node?e.road.to:e.road.from);
    if(codes?.size)destinations.unshift([...codes].join("  "));
    return {station:e.station,side:e.side,id:e.node,destinations,code:"A1"};
  });
  for(const e of route.exits.filter(e=>e.road.motorwayRamp?.entering)){
    const destination=e.road.motorwayRamp?.destination;
    junctions.push({station:e.station,side:e.side,id:e.road.id,code:destination?.code??"A1",
      destinations:destination?[destination.label]:["A4",e.node.includes("west")?"ISTOK":"ZAPAD"]});
  }
  function exitSigns(line:Alignment,station:number,side:number,id:string,code:string,destinations:string[],clear:number){
    for(const distance of [1000,500,300,200,100,0]){
      if(distance+35>=clear && distance>0)continue;
      const face:SignFace=distance===0?{kind:"exit",distance,route:code,destinations}
        :distance>300?{kind:"advance",distance,route:code,destinations}:{kind:"countdown",distance};
      const position=station-side*distance;
      if(distance===0||distance>300){
        for(const before of [0,20,45,75,105,145])if(place(line,position-side*before,side,face,id+"-"+distance))break;
      }else place(line,position,side,face,id+"-"+distance);
    }
  }
  for(const exit of route.exits.filter(e=>!e.road.motorwayRamp)){
    // Follow the feeder toward the motorway, even when its stored polyline runs away from it.
    const pts=exit.road.from===exit.node?exit.road.points:[...exit.road.points].reverse();
    let remaining=36;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],d=run(a,b);
      if(d<remaining){remaining-=d;continue;}
      const dx=(a[0]-b[0])/d,dz=(a[2]-b[2])/d,off=exit.road.width/2+2.3;
      const x=a[0]-dx*remaining-dz*off,z=a[2]-dz*remaining+dx*off;
      groundSign(x,z,a[1],dx,dz,{kind:"motorway"},"a1-entry-"+exit.road.id);
      break;
    }
  }
  for(const j of junctions){
    let clear=ring.length;
    for(const other of junctions)if(other.side===j.side && other!==j){
      const gap=((j.station-other.station)*j.side+ring.length)%ring.length;
      if(gap>1)clear=Math.min(clear,gap);
    }
    exitSigns(ring,j.station,j.side,"a1-sign-"+j.id,j.code,j.destinations,clear);
  }
  // Filter adjacent tunnel intervals into a single signed speed zone when the driver
  // could not regain open-road speed between portals. Distances follow the road axis.
  let tunnelNumber=0;
  function portals(line:Alignment,tunnels:{a:number;b:number}[],code:string,directions=[1,-1],limit=80,mainline=true){
    const spans=tunnels.sort((x,y)=>x.a-y.a);
    for(const [i,t] of spans.entries()){
      const prev=spans[i-1]??(line.closed?{b:spans.at(-1)!.b-line.length}:undefined);
      const next=spans[i+1]??(line.closed?{a:spans[0].a+line.length}:undefined);
      const length=Math.round(t.b-t.a),number=++tunnelNumber,mid=line.frame((t.a+t.b)/2).p;
      const closest=cities.reduce<Settlement|undefined>((best,city)=>!best || run(mid,city.focus)<run(mid,best.focus)?city:best,undefined);
      const name=length>400?(closest?(labels[closest.id]??closest.name):"GREBEN")+" "+number:undefined;
      for(const dir of directions){
        const entry=dir===1?t.a:t.b,exit=dir===1?t.b:t.a;
        const gapBefore=dir===1?t.a-(prev?.b??0):(next?.a??line.length)-t.b;
        const gapAfter=dir===1?(next?.a??line.length)-t.b:t.a-(prev?.b??0);
        const id=code+"-tunnel-"+i+"-"+dir;
        if(gapBefore>1)place(line,entry-dir*Math.min(6,gapBefore*.25),dir,{kind:"tunnel",length,name},id+"-portal");
        if(length>3000)for(let travelled=1000;travelled<t.b-t.a;travelled+=1000)
          place(line,entry+dir*travelled,dir,{kind:"remaining",distance:length-travelled},id+"-remaining-"+travelled);
        if(gapBefore>150 || (!line.closed && (dir===1?!prev:!next))){
          const face:SignFace=mainline?{kind:"ledSpeed",value:limit}:{kind:"speed",value:limit};
          const distance=Math.min(100,gapBefore*.65);
          for(const d of [distance,distance-24,distance+25,55,24]){
            if(d<=5||d>=gapBefore)continue;
            if(place(line,entry-dir*d,dir,face,id+"-limit"))break;
            if(!mainline)break;
          }
        }
        if(gapAfter>150 || (!line.closed && (dir===1?!next:!prev))){
          const face:SignFace=mainline?{kind:"ledSpeed",value:130}:{kind:"endSpeed",value:limit};
          const distance=Math.min(35,gapAfter*.45);
          for(const d of [distance,distance+20,distance+45]){
            if(d<=5||d>=gapAfter)continue;
            if(place(line,exit+dir*d,dir,face,id+"-release"))break;
            if(!mainline)break;
          }
        }
      }
    }
  }
  const ringBores:{a:number;b:number}[]=[];
  for(const [road,start] of route.offsets){
    let s=start;
    const survey=road.points.map((p,i)=>{if(i)s+=run(p,road.points[i-1]);return s;});
    for(const [a,b] of road.tunnels??[])ringBores.push({a:survey[a],b:survey[b]});
  }
  function generalLimits(line:Alignment,bores:{a:number;b:number}[],id:string,spacing:number){
    for(let s=Math.min(240,line.length*.30);s<line.length-160;s+=spacing)for(const dir of [1,-1]){
      const target=dir===1?s:line.length-s;
      for(const delta of [0,65,135,205,285]){
        const d=target+dir*delta;
        if(!line.closed&&(d<80||d>line.length-80)||bores.some(span=>d>span.a-145&&d<span.b+110))continue;
        if(place(line,d,dir,{kind:"ledSpeed",value:130},id+"-speed-"+Math.round(s)+"-"+dir))break;
      }
    }
  }
  portals(ring,ringBores,"A1");
  generalLimits(ring,ringBores,"A1",5800);
  for(const road of roads.filter(r=>r.motorwayCode || r.motorwayRamp)){
    const pts=road.points,stations=[0];
    for(let i=1;i<pts.length;i++)stations.push(stations[i-1]+run(pts[i-1],pts[i]));
    const length=stations.at(-1)!;
    if(!length)continue;
    const line:Alignment={closed:false,length,auxiliary:()=>0,frame(s){
      let i=1;while(i<stations.length-1&&stations[i]<s)i++;
      const a=pts[i-1],b=pts[i],d=stations[i]-stations[i-1]||1,f=clamp((s-stations[i-1])/d);
      const inside=([lo,hi]:[number,number])=>i>lo&&i<=hi;
      const bridge=!!road.bridges?.some(inside);
      return {p:a.map((v,k)=>v+(b[k]-v)*f) as V3,dx:(b[0]-a[0])/d,dz:(b[2]-a[2])/d,halfWidth:road.width/2,
        travelCenter:0,bridge,elevated:bridge||!!road.tunnels?.some(inside)};
    }};
    const bores=(road.tunnels??[]).map(([a,b])=>({a:stations[a],b:stations[b]}));
    portals(line,bores,road.id,road.motorwayRamp?[1]:[1,-1],road.motorwayRamp?50:80,!road.motorwayRamp);
    if(!road.motorwayRamp)generalLimits(line,bores,road.id,3100);
    if(road.motorwayRamp){
      if(road.motorwayRamp.destination&&road.motorwayRamp.entering&&!road.motorwayRamp.bridgeMouth&&!(directCapeAccess&&capeSeawardRamp(road)))
        place(line,Math.max(0,length-17),1,{kind:"yield"},road.id+"-yield");
      if(!road.motorwayRamp.entering){
        const station=Math.max(0,length-135);
        if(!line.frame(station).elevated)place(line,station,1,{kind:"motorway"},"a1-entry-"+road.id);
      }
      continue;
    }
    for(const dir of [1,-1]){
      const terminal=dir===1?road.to:road.from;
      const ramps=roads.filter(r=>r.motorwayRamp&&!r.motorwayRamp.entering&&r.from===terminal);
      if(!ramps.length)continue;
      const station=dir===1?length:0,f=line.frame(station);
      const lateral=(r:Road)=>{const p=r.points[0];return dir*((p[2]-f.p[2])*f.dx-(p[0]-f.p[0])*f.dz);};
      const destinations=ramps.sort((a,b)=>lateral(a)-lateral(b)).map(r=>r.id.includes("-north-")?"A1  NORTH":"A1  COAST");
      for(const distance of [1000,500,150,0]){
        if(distance>=length)continue;
        const face:SignFace={kind:"fork",distance,route:"A4",destinations};
        for(const before of [0,25,55,90])if(place(line,station-dir*(distance+before),dir,face,road.id+"-fork-"+dir+"-"+distance))break;
      }
    }
  }
  return signs;
}
