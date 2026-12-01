import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import {prepareLampGlow,type LampMaterial} from "../../src/scene/lampGlow.ts";
import {rgb} from "../../src/scene/materials.ts";
import {signalColor,type SignalColor,type Stop,type CityStreetFixtures} from "./cityStreetFixtures.ts";
import {fixtureMesh,lensHeight} from "./cityFixtureMeshes.ts";

type Batch={mesh:InstancedMesh;count:number};
const paint={red:"#f14d3e",amber:"#ffb532",green:"#43df9b"} as const;
function matrix(s:Stop,x=0,y=0){
  const c=Math.cos(s.yaw),n=Math.sin(s.yaw),p=s.origin;
  return new Float32Array([c,0,n,0,0,1,0,0,-n,0,c,0,p[0]+c*x,p[1]+y,p[2]+n*x,1]);
}

// Five instanced draws cover the entire transit line and every signal. Each
// active lens uses its real colour by day and at night without a point light.
export async function buildCityFixtureRenderer<T extends Batch>(scene:Scene,fixtures:CityStreetFixtures,
  create:(mesh:GeometryData,capacity:number,casts:boolean)=>Promise<T|undefined>,refresh:(b:T)=>void){
  const streams:{batch:T;indices:number[];transforms:Float32Array[];tint:number[];color?:SignalColor;stops:boolean}[]=[];
  const colors=Object.keys(paint) as SignalColor[];
  const signalOrigin=fixtures.signals.map(s=>matrix(s)),stopOrigin=fixtures.stops.map(s=>matrix(s));
  async function body(stops:boolean){
    const transforms=stops?stopOrigin:signalOrigin;
    if(!transforms.length)return;
    const batch=await create(fixtureMesh(stops?"stop":"signal"),transforms.length,true);
    if(batch)streams.push({batch,transforms,indices:[],tint:[1,1,1,1],stops});
  }
  await body(false);await body(true);
  const disc=fixtureMesh("lens");
  if(signalOrigin.length)for(const color of colors){
    const batch=await create(disc,signalOrigin.length,false);
    if(!batch)continue;
    const tint=rgb(paint[color]),material=batch.mesh.getMaterial() as LampMaterial;
    prepareLampGlow(scene,material,[tint[0],tint[1],tint[2]]);
    material.setEmissive(1.4);
    streams.push({batch,transforms:fixtures.signals.map(s=>matrix(s,.28,lensHeight[color])),
      indices:[],tint:[...tint,1],color,stops:false});
  }
  let lastX=Infinity,lastY=0,lastZ=0,lastSecond=-1;
  const closeSignals:number[]=[],closeStops:number[]=[];
  return (eye:ArrayLike<number>,seconds:number)=>{
    const moved=Math.hypot(eye[0]-lastX,eye[1]-lastY,eye[2]-lastZ)>2;
    if(!moved&&Math.floor(seconds)===lastSecond)return;
    lastSecond=Math.floor(seconds);
    if(moved){
      lastX=eye[0];lastY=eye[1];lastZ=eye[2];
      for(const [sites,indices] of [[fixtures.signals,closeSignals],[fixtures.stops,closeStops]] as const){
        indices.length=0;
        for(let i=0;i<sites.length;i++){
          const p=sites[i].origin;
          if((p[0]-lastX)**2+(p[1]-lastY)**2+(p[2]-lastZ)**2<235**2)indices.push(i);
        }
      }
    }
    for(const group of streams){
      if(!moved&&!group.color)continue;
      let n=0;
      for(const i of group.stops?closeStops:closeSignals){
        if(group.color&&group.color!==signalColor(fixtures.signals[i],seconds))continue;
        if(group.indices[n]!==i){
          setInstance(group.batch.mesh,n,group.transforms[i],group.tint);
          group.indices[n]=i;
        }
        n++;
      }
      if(n!==group.batch.count){group.batch.count=n;refresh(group.batch);}
    }
  };
}
