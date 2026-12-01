import type {Road} from "./contracts.ts";
import type {Region} from "./region.ts";

export interface RegionalRoute {
  id:string;
  code:string;
  name:string;
  /** Names in travel order. Intermediate places may be signed junctions. */
  stops:string[];
  from:string;
  to:string;
  roadIds:string[];
  length:number;
}

type Stop={node:string;label:string};
type Arc={road:Road;to:string;length:number};

export function planRegionalRoutes(region:Region):RegionalRoute[] {
  const graph=new Map<string,Arc[]>();
  for(const road of region.roads){
    if(road.motorway||road.id.startsWith("ring-ramp-"))continue;
    let length=0;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i];
      length+=Math.hypot(b[0]-a[0],b[2]-a[2]);
    }
    for(const [from,to] of [[road.from,road.to],[road.to,road.from]]){
      const edges=graph.get(from)??[];
      edges.push({to,road,length});
      graph.set(from,edges);
    }
  }
  function path(from:string,to:string,allowed?:(road:Road)=>boolean,visited?:Set<string>){
    const queue=[{node:from,distance:0}],distances=new Map([[from,0]]);
    const previous=new Map<string,{from:string;arc:Arc}>();
    while(queue.length){
      queue.sort((a,b)=>b.distance-a.distance);
      const step=queue.pop()!;
      if(step.distance!==distances.get(step.node))continue;
      if(step.node===to)break;
      for(const arc of graph.get(step.node)??[]){
        if(visited?.has(arc.to)||allowed&&!allowed(arc.road))continue;
        const distance=step.distance+arc.length;
        if(distance>=(distances.get(arc.to)??Infinity))continue;
        distances.set(arc.to,distance);
        previous.set(arc.to,{from:step.node,arc});
        queue.push({node:arc.to,distance});
      }
    }
    if(!distances.has(to))return;
    const legs:Arc[]=[];
    for(let node=to;node!==from;){
      const step=previous.get(node)!;
      legs.push(step.arc);
      node=step.from;
    }
    return legs.reverse();
  }
  const routes:RegionalRoute[]=[];
  function add(id:string,code:string,name:string,stops:(Stop|undefined)[]){
    const first=stops[0],last=stops.at(-1);
    if(!first||!last)return;
    const roadIds:string[]=[],names=[first.label],visited=new Set([first.node]);
    let distance=0,from=first.node;
    for(const stop of stops.slice(1)){
      if(!stop)continue;
      const leg=path(from,stop.node,undefined,visited);
      if(!leg)return;
      for(const arc of leg){roadIds.push(arc.road.id);distance+=arc.length;visited.add(arc.to);}
      if(names.at(-1)!==stop.label)names.push(stop.label);
      from=stop.node;
    }
    if(!roadIds.length)return;
    const route={id,code,name,stops:names,from:first.node,to:last.node,roadIds,length:distance};
    routes.push(route);
    return route;
  }
  function city(id:string):Stop|undefined{
    const city=region.settlements?.find(s=>s.id===id);
    if(city)return {node:city.gate.id,label:city.name};
  }
  function junction(node:string,label:string):Stop|undefined{
    if(graph.has(node))return {node,label};
  }
  function endOf(road:Road|undefined,end:"from"|"to",place:string):Stop|undefined{
    const stop=city(place);
    if(road&&stop)return {node:road[end],label:stop.label};
  }
  const south=region.roads.find(r=>r.id==="island-link-regional-south");
  const bay=region.roads.find(r=>r.id==="island-link-regional-bay");
  const cape=region.roads.find(r=>r.id==="island-link-regional-cape");
  function turnoff(id:string){
    const road=region.roads.find(r=>r.id==="island-link-"+id),town=city(id);
    if(road&&town)return {node:road.from,label:"Skretanje za "+town.label};
  }
  const southEnd=endOf(south,"from","south")??city("south"),capeEnd=endOf(cape,"to","cape")??city("cape");
  // Different shores can put the new approach on either side of town.
  // Prefer both through streets, then try the signed junction of a spur.
  function passages(id:string,entry:Stop|undefined,exit:Stop|undefined){
    const options=entry&&exit?[[entry,exit],[exit,entry]]:[];
    const fork=turnoff(id);
    if(fork)options.push([fork]);
    options.push([]);
    return options;
  }
  const bayPassages=passages("bay",endOf(bay,"from","bay"),city("bay"));
  const eastPassages=passages("east",city("east"),endOf(cape,"from","east"));
  const itineraries=bayPassages.flatMap(b=>eastPassages.map(e=>[...b,...e]));
  // Longer stop lists serve more real entrances. A dead-end on a different seed
  // cannot turn the signed through road into a return trip over the same branch.
  const bridge=region.roads.find(r=>r.id.startsWith("island-link-peninsula-flyover-")&&r.id.endsWith("-m2-0"));
  const bayGate=city("bay");
  const avenue=bayGate&&region.roads.find(r=>r.width>=10&&r.id.startsWith("bay-")&&
    (r.from===bayGate.node||r.to===bayGate.node));
  const bayApproach=bridge&&avenue&&bayGate&&add("bay-approach","M2","Bay Approach",[
    junction(bridge.from,"South Peninsula Interchange"),
    junction(avenue.from===bayGate.node?avenue.to:avenue.from,"Bay Avenue"),
    {node:bayGate.node,label:"Bay District"},
  ]);
  if(!bayApproach)for(const stops of itineraries.sort((a,b)=>b.length-a.length)){
    if(add("southeast","M2","Jugoistočna magistrala",[southEnd,...stops,capeEnd]))break;
  }
  const northShore=region.roads.find(r=>r.id==="island-link-northern-shore");
  if(northShore){
    const inland=region.roads.find(r=>r.id==="island-link-terraces-inland");
    const labels=new Map([["airport-junction","Skretanje za aerodrom"],["north-shore-interchange","Priključak na A1"],["northern-shore","Severna obala"]]);
    if(inland)labels.set(inland.from,"Skretanje za Severnu kapiju");
    // The airport and the interchange are surveyed independently on each
    // island. List a junction only if the driver passes it on this shore road.
    const to="northern-shore",legs=path(northShore.from,to,r=>r.id.startsWith("island-link-northern-shore"));
    if(legs?.length)routes.push({
      id:"north-shore",code:"M3",name:"Severna obala",from:northShore.from,to,
      stops:[city("terraces")?.label??"Terase",...legs.flatMap(arc=>labels.has(arc.to)?[labels.get(arc.to)!]:[])],
      roadIds:legs.map(arc=>arc.road.id),length:legs.reduce((sum,arc)=>sum+arc.length,0),
    });
  }
  const motorway=region.roads.find(r=>r.motorwayCode==="A4");
  if(motorway){
    let length=0;
    for(let i=1;i<motorway.points.length;i++){
      const a=motorway.points[i-1],b=motorway.points[i];
      length+=Math.hypot(a[0]-b[0],a[2]-b[2]);
    }
    routes.push({id:"cross-island",code:"A4",name:"Poprečni autoput",from:motorway.from,to:motorway.to,
      roadIds:[motorway.id],stops:["Zapadna petlja A1","Istočna petlja A1"],length});
    return routes;
  }
  const west=junction("ring-western-divide","Zapadno račvanje A1");
  const east=junction("ring-eastern-divide","Istočno račvanje A1");
  const westAccess=region.roads.find(r=>r.id==="island-link-west-valley");
  const eastAccess=region.roads.find(r=>r.id==="island-link-terrace-valley");
  add("cross-island","M4","Poprečna magistrala",[
    westAccess?city("north"):west,
    westAccess&&junction(westAccess.from,"Zapadna dolina"),
    eastAccess&&junction(eastAccess.from,"Priključak za Terase"),
    eastAccess?city("terraces"):east,
  ]);
  return routes;
}
