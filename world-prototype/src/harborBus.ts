import {junctionTurnSignal,type TurnSignal} from "./turnSignals.ts";
import {roadCurvature} from "./wheelMotion.ts";
import {cubeGeometry} from "../../src/scene/exporter.ts";
import {architecturalGeometry} from "../../src/scene/architecturalGeometry.ts";
import {rgb} from "../../src/scene/materials.ts";
import type {Region} from "./region.ts";
import type {Road,V3} from "./contracts.ts";
import {clamp, mix, segment} from "./math.ts";
import {vehicleFinishUv} from "./vehicleMaterials.ts";
import {vehicleWindowPanel,type VehicleWindow} from "./vehicleWindows.ts";

type Link={road:Road;from:string;to:string;a:V3;b:V3;length:number};
type Stop={index:number;curb:V3;roadId:string};
export interface BusLine {points:V3[];stops:Stop[];turns?:{first:number;last:number;direction:TurnSignal}[]}
const along=(a:V3,b:V3,t:number):V3=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);

export function capeBusLine(region:Region){
  const station=region.transit?.station,terminal=region.ferry?.terminals[0];
  const cape=region.settlements?.find(s=>s.id==="cape");
  if(!station||!terminal||!cape)return;
  const square=region.civicBlocks?.find(b=>b.beds.length && b.roads.some(id=>id.startsWith("cape-")));
  const center:V3=[...cape.focus];
  if(square){
    center[0]=square.corners.reduce((sum,p)=>sum+p[0],0)/square.corners.length;
    center[2]=square.corners.reduce((sum,p)=>sum+p[1],0)/square.corners.length;
  }
  return planHarborBus(region.roads,station,center,terminal.access[0]);
}

export function cityBusLines(region:Region):BusLine[]{
  const lines:BusLine[]=[],cape=region.capeTraffic?undefined:capeBusLine(region);
  if(cape)lines.push(cape);
  const terraces=region.settlements?.find(s=>s.id==="terraces");
  const quay=region.ferry?.terminals[1],rail=region.islandRail?.stations;
  if(terraces && quay && rail?.length){
    const station=rail.find(s=>s.id===terraces.id)??rail.reduce((a,b)=>
      run(a.access,terraces.focus)<run(b.access,terraces.focus)?a:b);
    const campus=region.sites.find(s=>region.models[s.model].family==="university" && s.frontStreet?.startsWith("terraces-"));
    const local=planHarborBus(region.roads,station.access,campus?.origin??terraces.focus,quay.access[0],terraces.id);
    if(local)lines.push(local);
  }
  return lines;
}

/** Connect three boarding streets on the actual street graph. Each street
 * is traversed in a loop so the vehicle can leave its stop in forward gear. */
export function planHarborBus(roads:Road[],station:V3,square:V3,terminal:V3,district="cape"):BusLine|undefined {
  const graph=new Map<string,Link[]>(),streets:Link[]=[];
  for(const road of roads){
    if(!road.id.startsWith(district+"-") || road.points.length!==2 || road.width<6)continue;
    const [a,b]=road.points,length=run(a,b);
    if(length<20)continue;
    const forward={road,a,b,from:road.from,to:road.to,length};
    const backward={road,a:b,b:a,from:road.to,to:road.from,length};
    streets.push(forward);
    for(const link of [forward,backward]){
      const list=graph.get(link.from);
      if(list)list.push(link);else graph.set(link.from,[link]);
    }
  }
  if(!streets.length)return;
  const boarding:Link[]=[],targets=[station,square,terminal];
  for(let i=0;i<targets.length;i++){
    const p=targets[i];
    let best:Link|undefined,min=Infinity;
    for(const edge of streets){
      if(boarding.some(s=>s.road===edge.road))continue;
      const d=segment(p[0],p[2],edge.a,edge.b).distance+(edge.road.width<9?12:0);
      if(d<min){min=d;best=edge;}
    }
    if(!best)return;
    const next=targets[(i+1)%targets.length];
    boarding.push(run(best.b,next)<=run(best.a,next)?best:graph.get(best.to)!.find(e=>e.road===best!.road)!);
  }
  function between(start:Link,end:Link){
    const costs=new Map([[start.to,0]]),prev=new Map<string,Link>(),open=new Set([start.to]);
    while(open.size){
      let node="",cost=Infinity;
      for(const id of open)if(costs.get(id)!<cost){node=id;cost=costs.get(id)!;}
      if(node===end.from)break;
      open.delete(node);
      for(const e of graph.get(node)??[]){
        if(e.road===start.road || e.road===end.road)continue;
        const c=cost+e.length*(e.road.width>=9?1:1.22);
        if(c>=(costs.get(e.to)??Infinity))continue;
        costs.set(e.to,c);prev.set(e.to,e);open.add(e.to);
      }
    }
    const edges:Link[]=[];
    for(let node=end.from;node!==start.to;){
      const link=prev.get(node);if(!link)return;
      edges.push(link);node=link.from;
    }
    return edges.reverse();
  }
  const loop:Link[]=[],boardingIndices=new Map<number,number>();
  for(let i=0;i<boarding.length;i++){
    boardingIndices.set(loop.length,i);
    const path=between(boarding[i],boarding[(i+1)%boarding.length]);if(!path)return;
    loop.push(boarding[i],...path);
  }
  function lane(edge:Link,f:number,offset=edge.road.width>=17?edge.road.width/2-1.85:Math.min(2.3,edge.road.width*.24)):V3{
    const p=along(edge.a,edge.b,f);
    p[0]-=(edge.b[2]-edge.a[2])/edge.length*offset;
    p[2]+=(edge.b[0]-edge.a[0])/edge.length*offset;
    return p;
  }
  const points:V3[]=[],stops:Stop[]=[];
  const turns:NonNullable<BusLine["turns"]>=[];
  for(let i=0;i<loop.length;i++){
    const e=loop[i],next=loop[(i+1)%loop.length],start=lane(e,7/e.length),end=lane(e,1-7/e.length);
    points.push(start);
    const stop=boardingIndices.get(i);
    if(stop!==undefined){
      const p=targets[stop],f=clamp(segment(p[0],p[2],e.a,e.b).t,.24,.76);
      stops.push({index:points.length,curb:lane(e,f,e.road.width*.5+.65),roadId:e.road.id});
      points.push(lane(e,f));
    }
    points.push(end);
    const first=points.length-1;
    const direction=junctionTurnSignal(start,end,lane(next,7/next.length));
    const corner=along(lane(e,1),lane(next,0),.5),exit=lane(next,7/next.length);
    for(const t of [.2,.4,.6,.8])points.push(along(along(end,corner,t),along(corner,exit,t),t));
    if(direction)turns.push({first,last:points.length-1,direction});
  }
  return {points,stops,turns};
}

export function harborBusService(line:BusLine,roadSurface?:(x:number,z:number)=>number){
  const points=[...line.points,line.points[0]],chain=[0];
  for(let i=1;i<points.length;i++)chain.push(chain[i-1]+run(points[i-1],points[i]));
  const length=chain.at(-1)!,stations=line.stops.map(s=>chain[s.index]);
  const dwell=9, speed=8, ramp=3;
  const legs=stations.map((s,i)=>(stations[(i+1)%stations.length]-s+length)%length);
  const times=legs.map(d=>d/speed+ramp);
  const period=times.reduce((a,b)=>a+b,0)+dwell*legs.length;
  function position(seconds:number){
    let t=(seconds%period+period)%period;
    for(let i=0;i<stations.length;i++){
      if(t<=dwell)return stations[i];
      t-=dwell;
      if(t<=times[i]){
        const d=t<ramp?.5*speed/ramp*t*t:t>times[i]-ramp?
          legs[i]-.5*speed/ramp*(times[i]-t)**2:speed*(t-ramp*.5);
        return (stations[i]+d)%length;
      }
      t-=times[i];
    }
    return stations[0];
  }
  function point(d:number){
    d=(d%length+length)%length;
    let lo=0,hi=chain.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(chain[mid]>d)hi=mid;else lo=mid;}
    return along(points[lo],points[hi],(d-chain[lo])/(chain[hi]-chain[lo]||1));
  }
  function matrix(d:number){
    const p=point(d),front=point(d+2.8),rear=point(d-2.8);
    if(roadSurface){
      // On a crest the chassis rests on the two axles of the bus.
      front[1]=roadSurface(front[0],front[2]);
      rear[1]=roadSurface(rear[0],rear[2]);
      p[1]=(front[1]+rear[1])/2;
    }
    const span=run(rear,front)||1,c=(front[0]-rear[0])/span,s=(front[2]-rear[2])/span,grade=(front[1]-rear[1])/span;
    return new Float32Array([c,grade,s,0,0,1,0,0,-s,0,c,0,p[0],p[1]+.08,p[2],1]);
  }
  const curvature=(d:number)=>roadCurvature(point(d-2.8),point(d),point(d+2.8));
  const turns=line.turns?.map(turn=>({
    start:chain[turn.first]-15,end:chain[turn.last]+2,direction:turn.direction,
  }));
  function turnSignal(d:number):TurnSignal|undefined{
    return turns?.find(({start,end})=>((d-start)%length+length)%length<=end-start)?.direction;
  }
  return {length,period,position,matrix,curvature,turnSignal};
}

export function harborBusModel(){
  const mesh={positions:[] as number[],normals:[] as number[],uvs:[] as number[],colors:[] as number[],indices:[] as number[]};
  const cube=cubeGeometry(),cylinder=architecturalGeometry("roundColumn");
  function box(id:string,x:number,y:number,z:number,size:V3,tint:string,windows?:(out:V3)=>VehicleWindow[]){
    const wheel=id==="tire",g=wheel?cylinder:cube,k=mesh.positions.length/3,col=rgb(tint);
    if(windows){
      for(let i=0;i<cube.positions.length;i+=12){
        const out=cube.normals!.slice(i,i+3) as V3,outline:V3[]=[];
        if(out[1]<0)continue; // Both upper shells rest on an existing, wider cap.
        for(let j=i;j<i+12;j+=3)outline.push([x+cube.positions[j]*size[0],y+cube.positions[j+1]*size[1],z+cube.positions[j+2]*size[2]]);
        vehicleWindowPanel((points,normal,color,finish="plain")=>{
          const first=mesh.positions.length/3,shade=rgb(color);
          for(const point of points){
            mesh.positions.push(...point);mesh.normals.push(...normal);
            mesh.uvs.push(vehicleFinishUv(finish),.5);mesh.colors.push(...shade,1);
          }
          for(let index=1;index<points.length-1;index++)mesh.indices.push(first,first+index,first+index+1);
        },outline,out,tint,out[0]?2:0,windows(out));
      }
      return;
    }
    for(let i=0;i<g.positions.length;i+=3){
      const a=g.positions[i],b=g.positions[i+1],c=g.positions[i+2],n=g.normals!;
      mesh.positions.push(x+a*size[0],y+(wheel?-c:b)*size[1],z+(wheel?b:c)*size[2]);
      mesh.normals.push(n[i],wheel?-n[i+2]:n[i+1],wheel?n[i+1]:n[i+2]);
      mesh.colors.push(...col,1);mesh.uvs.push(vehicleFinishUv("plain"),.5);
    }
    for(const i of g.indices!)mesh.indices.push(k+i);
  }
  box("lower",0,.89,0,[10.2,.90,2.44],"#288a87");
  box("cabin",0,2.0075,0,[10.2,1.335,2.43],"#dfdccc",out=>
    out[2]?[-4,-2.45,-.9,.65,2.2,3.75].map(x=>({left:x-.67,right:x+.67,bottom:1.50,top:2.54,color:"#3b5760"})):
    out[0]>0?[{left:-1.115,right:1.115,bottom:1.445,top:2.555,color:"#354f58"}]:[]);
  box("roof",0,2.90,0,[10.1,.45,2.42],"#eae5d4",out=>out[0]>0?
    [{left:-.885,right:.885,bottom:2.68,top:2.89,color:"#303c40",finish:"trim"}]:[]);
  box("vent",-.7,3.18,0,[3.5,.22,1.72],"#a2aaa5");
  for(const side of [-1,1]){
    for(const x of [-3.25,3.15])box("tire",x,.46,side*1.09,[.91,.83,.33],"#2e3536");
    box("headlamp",5.12,.89,side*.91,[.06,.16,.44],"#ffefd5");
  }
  return mesh;
}
