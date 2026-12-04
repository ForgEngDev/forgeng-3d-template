import {surfaceGeometry} from "./renderGeometry.ts";
import {readPacket} from "./islandPacket.ts";
export {readPacket} from "./islandPacket.ts";
import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import type {V3} from "./contracts.ts";

export type ArrivalPose={target:V3;yaw:number;pitch:number;distance:number;portraitDistance?:number;frame?:V3[]};
export type OpeningCity={keys:string[];props:string[];span:number;palette:number[][];spawn:ArrivalPose};
export type DistrictPacket={cx:number;cz:number;base:number;ground:Uint8Array;heights:Int16Array;xyz:Uint16Array;kinds:Uint8Array;indices:Uint16Array|Uint32Array};
export function arrivalEye(p:ArrivalPose):V3{
  const r=p.distance*Math.cos(p.pitch);
  return [p.target[0]+r*Math.sin(p.yaw),p.target[1]+p.distance*Math.sin(p.pitch),p.target[2]+r*Math.cos(p.yaw)];
}
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const linear=(v:number)=>v<11?v/3294.6:((v/255+.055)/1.055)**2.4;

export function openingDistricts(scene:Scene,url:URL,signal:AbortSignal,city:OpeningCity,prepare:(mesh:InstancedMesh,finish:string)=>Promise<void>,propsOnly=false){
  const palette=city.palette.map(c=>c.map(linear)),known=new Set(city.keys),props=new Set(city.props);
  const live=new Map<string,InstancedMesh[]>(),pending=new Set<string>(),retry=new Map<string,number>();
  const buffered=new Map<string,DistrictPacket>(),localProps=new Map<string,GeometryData>();
  let dirty=true,closed=false;
  let previousX=NaN,previousZ=0,previousTime=0;
  async function installProps(key:string){
    if(!props.has(key))return;
    const geometry=localProps.get(key)??await readPacket<GeometryData>(new URL("districts/props-"+key+".bin",url),signal);
    signal.throwIfAborted();if(closed)return;
    const mesh=await scene.add.instancedMesh(surfaceGeometry(geometry,false),1,1).name("district-props").castShadows(true).skipCooperativeYield().build();
    if(signal.aborted||closed){mesh.destroy();return;}
    setInstance(mesh,0,identity,[1,1,1,1]);mesh.setInstanceCount(1);live.set(key,[mesh]);dirty=true;
  }
  async function install(packet:DistrictPacket){
    if(propsOnly){await installProps(packet.cx+"_"+packet.cz);return;}
    const {xyz,indices,kinds,cx,cz,base}=packet;
    const p=new Float32Array(xyz.length),normal=new Float32Array(p.length),colors=new Float32Array(kinds.length*4);
    for(let i=0;i<kinds.length;i++){
      const j=i*3;
      p[j]=cx*city.span+xyz[j]/128;p[j+1]=(base+xyz[j+1])/128;p[j+2]=cz*city.span+xyz[j+2]/128;
      normal[j+1]=1;
      const tone=palette[kinds[i]];
      colors[i*4]=tone[0];colors[i*4+1]=tone[1];colors[i*4+2]=tone[2];colors[i*4+3]=1;
    }
    const key=cx+"_"+cz,staged:InstancedMesh[]=[];
    async function add(geometry:GeometryData,finish:string,casts=false){
      const mesh=await scene.add.instancedMesh(surfaceGeometry(geometry,false),1,1).name("district-"+finish).castShadows(casts).skipCooperativeYield().build();
      mesh.setInstanceCount(0);staged.push(mesh);
      if(!closed&&!signal.aborted){setInstance(mesh,0,identity,[1,1,1,1]);await prepare(mesh,finish);}
    }
    try{
      const side=Math.sqrt(packet.heights.length),basePos=new Float32Array(side*side*3),baseColors=new Float32Array(side*side*4);
      const baseFaces:number[]=[],baseNormals=new Float32Array(basePos.length);
      for(let j=0;j<side;j++)for(let i=0;i<side;i++){
        const k=j*side+i;
        basePos.set([cx*city.span+i*city.span/(side-1),packet.heights[k]/8+.08,cz*city.span+j*city.span/(side-1)],3*k);
        baseNormals[k*3+1]=1;
        for(let c=0;c<3;c++)baseColors[4*k+c]=linear(packet.ground[3*k+c]);
        baseColors[4*k+3]=1;
        if(i+1<side && j+1<side)baseFaces.push(k,k+side,k+1,k+1,k+side,k+side+1);
      }
      await add({positions:basePos,normals:baseNormals,colors:baseColors,indices:Uint16Array.from(baseFaces)},"plain");
      const uv=new Float32Array(kinds.length*2),faces:number[][]=[[],[],[]];
      for(let i=0;i<kinds.length;i++){uv[2*i]=p[3*i];uv[2*i+1]=p[3*i+2];}
      for(let i=0;i<indices.length;i+=3){
        const kind=kinds[indices[i]],layer=kind===0?0:[1,3,6,7,8,9].includes(kind)?1:2;
        faces[layer].push(indices[i],indices[i+1],indices[i+2]);
      }
      // Native pavement maps already carry their albedo. Tint the untextured markings and soil separately.
      for(let i=0;i<kinds.length;i++){
        if(kinds[i]===0 || [1,3,6,7,8,9].includes(kinds[i]))colors.fill(1,4*i,4*i+3);
      }
      for(const [layer,face] of faces.entries())if(face.length){
        if(closed||signal.aborted)return;
        await add({positions:p,normals:normal,colors,uvs:uv,indices:Uint32Array.from(face)},["asphalt","paving","plain"][layer]);
      }
      if(props.has(key)&&!closed)await add(localProps.get(key)??await readPacket<GeometryData>(new URL("districts/props-"+key+".bin",url),signal),"plain",true);
      if(closed||signal.aborted)return;
      for(const m of staged)m.setInstanceCount(1);
      live.set(key,staged.splice(0));dirty=true;
    }finally{for(const mesh of staged)mesh.destroy();}
  }
  return {
    async arrive(packets:DistrictPacket[],geometry:Record<string,GeometryData>,visible:(x:number,z:number)=>boolean){
      for(const [key,mesh] of Object.entries(geometry))localProps.set(key,mesh);
      const first:DistrictPacket[]=[];
      for(const p of packets){
        if(visible((p.cx+.5)*city.span,(p.cz+.5)*city.span))first.push(p);
        else buffered.set(p.cx+"_"+p.cz,p);
      }
      for(let i=0;i<first.length;i+=2){
        signal.throwIfAborted();await Promise.all(first.slice(i,i+2).map(install));
      }
    },
    get dirty(){return dirty;},
    update(eye:ArrayLike<number>,direction:ArrayLike<number>){
      dirty=false;
      const {span}=city,x=eye[0],z=eye[2];
      const radius=640,now=performance.now(),dt=(now-previousTime)/1000;
      const vx=Number.isFinite(previousX)&&dt>.001&&dt<1?(x-previousX)/dt:0;
      const vz=Number.isFinite(previousX)&&dt>.001&&dt<1?(z-previousZ)/dt:0;
      const lookahead=Math.min(2,200/Math.max(1,Math.hypot(vx,vz)));
      const px=x+90*direction[0]+lookahead*vx,pz=z+90*direction[2]+lookahead*vz;
      previousX=x;previousZ=z;previousTime=now;
      const nearby:{key:string;distance:number}[]=[];
      for(let col=Math.floor((px-radius)/span);col<=Math.floor((px+radius)/span);col++){
        for(let row=Math.floor((pz-radius)/span);row<=Math.floor((pz+radius)/span);row++){
          const key=col+"_"+row;
          if(!(propsOnly?props:known).has(key)||live.has(key)||pending.has(key)||(retry.get(key)??0)>performance.now())continue;
          const distance=Math.hypot((col+.5)*span-px,(row+.5)*span-pz);
          if(distance<radius)nearby.push({key,distance});
        }
      }
      for(const {key} of nearby.sort((a,b)=>a.distance-b.distance).slice(0,Math.max(0,2-pending.size))){
        pending.add(key);
        const saved=buffered.get(key);
        const packet=propsOnly?undefined:saved?Promise.resolve(saved):readPacket<DistrictPacket>(new URL("districts/"+key+".bin",url),signal);
        const loading=packet?packet.then(p=>{
          if(!closed)return install(p);
        }):installProps(key);
        void loading.catch(()=>retry.set(key,performance.now()+5000)).finally(()=>{pending.delete(key);dirty=true;});
      }
      for(const [key,mesh] of live){
        const [col,row]=key.split("_").map(Number);
        if(Math.hypot((col+.5)*span-x,(row+.5)*span-z)>1100){for(const m of mesh)m.destroy();live.delete(key);}
      }
    },
    dispose(){closed=true;for(const sector of live.values())for(const mesh of sector)mesh.destroy();live.clear();}
  };
}
