import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {clip} from "../src/excavationMesh.ts";
import {planBlockGround} from "../src/blockGround.ts";
import {cityPavement,cityPatchLift} from "../src/cityPavement.ts";
import {inside} from "../src/math.ts";
import {capeCoreOverviewTarget,capeCoreOverviewYaw} from "../src/capeCoreStreets.ts";
import {capeCoreWalkPatches} from "../src/civicInfrastructure.ts";

const span=256;
const tones={asphalt:"#535458",walk:"#c5c2b9",curb:"#a7a69e",forecourt:"#c4bca9",
  medianEdge:"#b9b8af",medianSoil:"#80905e",concrete:"#aea99d",pavers:"#ab9e8c",
  passage:"#b9ae9e",service:"#7f7e79",paint:"#dedcd2",garden:"#85945d"};
const palette=Object.keys(tones);
const rgb=Object.values(tones).map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
export function savePacket(path,data){
  writeFileSync(path,gzipSync(new Packr({moreTypes:true}).pack(data),{level:5}));
}
export function bakeCity(world,dir,{n,west,north,step,colors},height){
  const natural=colors.slice();
  const {region}=world,blocks=planBlockGround(region),city=cityPavement(region,blocks.alleys),cells=new Map();
  const focus=region.settlements.find(s=>s.id==="cape").focus;
  const distance=r=>Math.hypot(r.points[0][0]-focus[0],r.points[0][2]-focus[2]);
  const avenue=region.roads.filter(r=>r.points.length===2 && (region.capeCorePreview ?
    r.id.startsWith("cape-core-")&&r.markCentreLine : r.id.startsWith("cape-")&&r.width>=17))
    .sort((a,b)=>distance(a)-distance(b))[0];
  const [a,b]=avenue.points;
  const spawn=region.capeCorePreview?
    {target:capeCoreOverviewTarget,yaw:capeCoreOverviewYaw,pitch:.96,distance:760,portraitDistance:1660}:
    {target:[(a[0]+b[0])/2,(a[1]+b[1])/2+6,(a[2]+b[2])/2],
      yaw:Math.atan2(b[0]-a[0],b[2]-a[2]),pitch:.40,distance:100};
  function paint(kind,polygon,lift,grade=height){
    if(polygon.length<3)return;
    const id=palette.indexOf(kind),xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
    const left=Math.floor(Math.min(...xs)/step)*step,right=Math.max(...xs);
    const top=Math.floor(Math.min(...zs)/step)*step,bottom=Math.max(...zs);
    for(let x=left;x<right;x+=step){
      const strip=clip(clip(polygon,-1,0,-x),1,0,x+step);
      if(strip.length<3)continue;
      for(let z=top;z<bottom;z+=step){
        const square=clip(clip(strip,0,-1,-z),0,1,z+step);
        if(square.length<3)continue;
        // Keep the low-frequency city footprint even outside the streamed district.
        if(inside([x,z],polygon))colors.set(rgb[id],3*((z-north)/step*n+(x-west)/step));
        const cx=Math.floor(x/span),cz=Math.floor(z/span),key=cx+"_"+cz;
        let cell=cells.get(key);
        if(!cell){cell={cx,cz,xyz:[],index:[],kinds:[],vertices:new Map()};cells.set(key,cell);}
        for(const part of [clip(square,1,1,x+z+step),clip(square,-1,-1,-x-z-step)]){
          const vertex=([px,pz])=>{
            const qx=Math.round((px-cx*span)*128),qz=Math.round((pz-cz*span)*128);
            const qy=Math.round((grade(px,pz)+.16+lift(px,pz))*128);
            const code=[qx,qy,qz,id].join("/");
            let i=cell.vertices.get(code);
            if(i===undefined){i=cell.xyz.length/3;cell.vertices.set(code,i);cell.xyz.push(qx,qy,qz);cell.kinds.push(id);}
            return i;
          };
          for(let j=2;j<part.length;j++){
            const [p,q,r]=[part[0],part[j-1],part[j]];
            const area=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
            if(Math.abs(area)<.00005)continue;
            cell.index.push(vertex(p),vertex(area<0?q:r),vertex(area<0?r:q));
          }
        }
      }
    }
  }
  for(const s of blocks.surfaces)paint(s.kind,s.polygon,()=>.02);
  for(const p of city.carriageways)paint("asphalt",p,()=>.06);
  for(const s of city.surfaces)paint(s.kind,s.polygon,(x,z)=>.08+cityPatchLift(s,x,z));
  for(const s of capeCoreWalkPatches(region.capeCoreAprons))
    paint("walk",s.polygon,()=>-.14,(x,z)=>s.h+(x-s.x)*s.gx+(z-s.z)*s.gz);
  for(const p of [...city.markings,...city.laneDashes])paint("paint",p,()=>.09);
  mkdirSync(join(dir,"districts"),{recursive:true});
  const arrival=[],keys=[];
  const eyeX=spawn.target[0]+spawn.distance*Math.cos(spawn.pitch)*Math.sin(spawn.yaw);
  const eyeZ=spawn.target[2]+spawn.distance*Math.cos(spawn.pitch)*Math.cos(spawn.yaw);
  for(const [key,c] of cells){
    if(!c.index.length)continue;
    const packet={cx:c.cx,cz:c.cz,xyz:Uint16Array.from(c.xyz),kinds:Uint8Array.from(c.kinds),
      indices:c.kinds.length>65535?Uint32Array.from(c.index):Uint16Array.from(c.index)};
    // Elevation is relative to the tile minimum so coastal and mountain sectors both fit.
    packet.base=Infinity;for(let i=1;i<c.xyz.length;i+=3)packet.base=Math.min(packet.base,c.xyz[i]);
    for(let i=1;i<c.xyz.length;i+=3){const h=c.xyz[i]-packet.base;if(h>65535)throw Error("district height range");packet.xyz[i]=h;}
    const samples=span/step+1;
    packet.ground=new Uint8Array(samples*samples*3);packet.heights=new Int16Array(samples*samples);
    for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
      const x=c.cx*span+i*step,z=c.cz*span+j*step,k=j*samples+i,source=3*((z-north)/step*n+(x-west)/step);
      packet.ground.set(natural.subarray(source,source+3),k*3);packet.heights[k]=Math.round(height(x,z)*8);
    }
    keys.push(key);
    savePacket(join(dir,"districts",key+".bin"),packet);
    if(Math.hypot((c.cx+.5)*span-eyeX,(c.cz+.5)*span-eyeZ)<515)arrival.push(packet);
  }
  return {city:{keys,spawn,palette:rgb,span},arrival};
}

