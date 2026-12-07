import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import type {Road} from "./contracts.ts";
import {setInstance} from "../../src/scene/instances.ts";
import {prepareLampGlow,type LampMaterial} from "../../src/scene/lampGlow.ts";
import {rgb} from "../../src/scene/materials.ts";
import {pedestrianSignal,signalColor,type SignalColor,type Stop,type CityStreetFixtures} from "./cityStreetFixtures.ts";
import {capeLensHeight,citySignalMount,fixtureMesh,lensFace,overheadHeadHeight,pedestrianLensFace,pedestrianLensHeight,signMesh,type FixtureMesh} from "./cityFixtureMeshes.ts";
import type {capeSignalControl} from "./capeSignalControl.ts";

type Batch={mesh:InstancedMesh;count:number};
const paint={red:"#f14d3e",amber:"#ffb532",green:"#43df9b"} as const;
function matrix(s:Stop,x=0,y=0,z=0){
  const c=Math.cos(s.yaw),n=Math.sin(s.yaw),p=s.origin;
  return new Float32Array([c,0,n,0,0,1,0,0,-n,0,c,0,p[0]+c*x-n*z,p[1]+y,p[2]+n*x+c*z,1]);
}

export async function buildCityFixtureRenderer<T extends Batch>(scene:Scene,fixtures:CityStreetFixtures,
  create:(mesh:GeometryData,capacity:number,casts:boolean)=>Promise<T|undefined>,refresh:(b:T)=>void,
  junctionOccupied?:(junction:string)=>boolean,control?:ReturnType<typeof capeSignalControl>,roads:Road[]=[]){
  const vehicleColor=control?.vehicleColor??signalColor,crossingColor=control?.crossingColor??pedestrianSignal;
  type Instance={transform:Float32Array;active?:(seconds:number)=>boolean};
  const streams:{batch:T;indices:number[];nearby:number[];instances:Instance[];tint:number[];color?:SignalColor}[]=[];
  const colors=Object.keys(paint) as SignalColor[];
  async function stream(kind:FixtureMesh,instances:Instance[],color?:SignalColor){
    if(!instances.length)return;
    const batch=await create(fixtureMesh(kind),instances.length,!color);
    if(!batch)return;
    const tint=color?rgb(paint[color]):[1,1,1];
    if(color){
      const material=batch.mesh.getMaterial() as LampMaterial;
      prepareLampGlow(scene,material,[tint[0],tint[1],tint[2]]);
      material.setEmissive(1.4);
    }
    streams.push({batch,instances,indices:[],nearby:[],tint:[...tint,1],color});
  }
  const fixed=(site:Stop):Instance=>({transform:matrix(site)});
  const byId=new Map(roads.map(road=>[road.id,road]));
  const mounted=fixtures.signals.map(signal=>({signal,...citySignalMount(signal,byId.get(signal.roadId))}));
  const heads=mounted.flatMap(({signal,lamps})=>lamps.map(head=>({signal,...head})));
  await stream("signal",fixtures.signals.map(fixed));
  await stream("stop",fixtures.stops.map(fixed));
  await stream("mast-arm",mounted.map(({signal,reach})=>{
    const transform=matrix(signal);
    transform[8]*=reach;transform[10]*=reach;
    return {transform};
  }));
  await stream("vehicle-head",heads.map(({signal,offset})=>({transform:matrix(signal,0,overheadHeadHeight,offset)})));
  for(const turn of ["left","through","right"] as const)for(const color of colors)
    await stream(turn==="through"?"lens":turn,heads.filter(head=>head.turn===turn).map(({signal,offset})=>({
      transform:matrix(signal,lensFace,overheadHeadHeight+capeLensHeight[color],offset),
      active:seconds=>vehicleColor(signal,seconds,turn)===color,
    })),color);
  const crossings=fixtures.pedestrianCrossings??[];
  await stream("pedestrian",crossings.flatMap(c=>c.ends.map(fixed)));
  for(const [color,kind] of [["red","stand"],["green","walk"]] as const){
    await stream(kind,crossings.flatMap(c=>c.ends.map(end=>({
      transform:matrix(end,pedestrianLensFace,pedestrianLensHeight[color]),
      active:seconds=>(crossingColor(c,seconds,junctionOccupied?.(c.junction))==="walk")===(color==="green"),
    }))),color);
  }
  for(const kind of ["stop","yield","priority","crossing"] as const){
    await stream(signMesh(kind),(fixtures.signs??[]).filter(s=>s.kind===kind).map(fixed));
  }
  let lastX=Infinity,lastY=0,lastZ=0,lastSecond=-1,lastRevision=-1;
  return (eye:ArrayLike<number>,seconds:number)=>{
    const moved=Math.hypot(eye[0]-lastX,eye[1]-lastY,eye[2]-lastZ)>2;
    const revision=control?.revision()??0;
    if(!moved&&Math.floor(seconds)===lastSecond&&revision===lastRevision)return;
    lastSecond=Math.floor(seconds);
    lastRevision=revision;
    if(moved){lastX=eye[0];lastY=eye[1];lastZ=eye[2];}
    for(const group of streams){
      if(!moved&&!group.color)continue;
      if(moved){
        group.nearby.length=0;
        const reachSq=(group.color?340:235)**2;
        group.instances.forEach(({transform:p},i)=>{
          if((p[12]-lastX)**2+(p[13]-lastY)**2+(p[14]-lastZ)**2<reachSq)group.nearby.push(i);
        });
      }
      let n=0;
      for(const i of group.nearby){
        const {transform,active}=group.instances[i];
        if(active&&!active(seconds))continue;
        if(group.indices[n]!==i){
          setInstance(group.batch.mesh,n,transform,group.tint);
          group.indices[n]=i;
        }
        n++;
      }
      if(n!==group.batch.count){group.batch.count=n;refresh(group.batch);}
    }
  };
}
