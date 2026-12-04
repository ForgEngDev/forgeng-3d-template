import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import {prepareLampGlow,type LampMaterial} from "../../src/scene/lampGlow.ts";
import {rgb} from "../../src/scene/materials.ts";
import {pedestrianSignal,signalColor,type SignalColor,type Stop,type CityStreetFixtures} from "./cityStreetFixtures.ts";
import {capeLensHeight,fixtureMesh,lensHeight,pedestrianLensHeight,signMesh,type FixtureMesh} from "./cityFixtureMeshes.ts";
import type {CapeTurn} from "./capeRoadRules.ts";
import type {capeSignalControl} from "./capeSignalControl.ts";

type Batch={mesh:InstancedMesh;count:number};
const paint={red:"#f14d3e",amber:"#ffb532",green:"#43df9b"} as const;
function matrix(s:Stop,x=0,y=0,z=0){
  const c=Math.cos(s.yaw),n=Math.sin(s.yaw),p=s.origin;
  return new Float32Array([c,0,n,0,0,1,0,0,-n,0,c,0,p[0]+c*x-n*z,p[1]+y,p[2]+n*x+c*z,1]);
}

export async function buildCityFixtureRenderer<T extends Batch>(scene:Scene,fixtures:CityStreetFixtures,
  create:(mesh:GeometryData,capacity:number,casts:boolean)=>Promise<T|undefined>,refresh:(b:T)=>void,
  junctionOccupied?:(junction:string)=>boolean,control?:ReturnType<typeof capeSignalControl>){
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
  const legacy=fixtures.signals.filter(s=>!s.turns),cape=fixtures.signals.filter(s=>s.turns);
  await stream("signal",legacy.map(fixed));
  await stream("stop",fixtures.stops.map(fixed));
  for(const color of colors)await stream("lens",legacy.map(s=>({
    transform:matrix(s,.28,lensHeight[color]),active:seconds=>signalColor(s,seconds)===color,
  })),color);
  const turns:CapeTurn[]=["left","through","right"];
  const heads=cape.flatMap(signal=>{
    const enabled=turns.filter(turn=>signal.turns!.includes(turn));
    return enabled.map((turn,i)=>({signal,turn,z:(i-(enabled.length-1)/2)*-.46}));
  });
  await stream("cape-signal",cape.map(fixed));
  await stream("vehicle-head",heads.map(({signal,z})=>({transform:matrix(signal,0,3.27,z)})));
  for(const turn of turns)for(const color of colors)
    await stream(turn,heads.filter(head=>head.turn===turn).map(({signal,z})=>({
      transform:matrix(signal,.281,3.27+capeLensHeight[color],z),
      active:seconds=>vehicleColor(signal,seconds,turn)===color,
    })),color);
  const crossings=fixtures.pedestrianCrossings??[];
  await stream("pedestrian",crossings.flatMap(c=>c.ends.map(fixed)));
  for(const [color,kind] of [["red","stand"],["green","walk"]] as const){
    await stream(kind,crossings.flatMap(c=>c.ends.map(end=>({
      transform:matrix(end,.225,pedestrianLensHeight[color]),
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
        group.instances.forEach(({transform:p},i)=>{
          if((p[12]-lastX)**2+(p[13]-lastY)**2+(p[14]-lastZ)**2<235**2)group.nearby.push(i);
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
