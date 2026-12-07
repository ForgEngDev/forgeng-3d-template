import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import type {StreetBenchmark} from "./streetBenchmark.ts";

type Surface={positions:ArrayLike<number>;indices:Uint32Array};
type Draw={indexCount:number;indexBuffer:GPUBuffer;instanceCount?:number};
type Pass={matrix:Float32Array};
declare const GPUBufferUsage:{INDEX:number;COPY_DST:number};

/** Each cell encloses the complete triangles assigned by centroid, including
 * long rails crossing several cells. Copy retained indices in source order. */
export function pavementCells({positions:p,indices}:Surface){
  const grid=new Map<string,number>(),boxes:number[][]=[],cellIds=new Uint32Array(indices.length/3);
  for(let face=0;face<cellIds.length;face++){
    const j=face*3,a=indices[j]*3,b=indices[j+1]*3,c=indices[j+2]*3;
    const key=Math.floor((p[a]+p[b]+p[c])/96)+","+Math.floor((p[a+2]+p[b+2]+p[c+2])/96);
    let cell=grid.get(key);
    if(cell===undefined){cell=boxes.length;grid.set(key,cell);boxes.push([Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]);}
    cellIds[face]=cell;
    const box=boxes[cell];
    for(let k=0;k<3;k++){
      box[k]=Math.min(box[k],p[a+k],p[b+k],p[c+k]);
      box[k+3]=Math.max(box[k+3],p[a+k],p[b+k],p[c+k]);
    }
  }
  const bounds=boxes.map(([x,y,z,X,Y,Z])=>[(x+X)/2,(y+Y)/2,(z+Z)/2,Math.hypot(X-x,Y-y,Z-z)/2+2]);
  const keep=new Uint8Array(bounds.length).fill(1);
  let selected:Uint32Array|undefined,length=indices.length;
  return (outside:OutsideSphere)=>{
    let changed=false,visible=0;
    for(let i=0;i<bounds.length;i++){
      const [x,y,z,r]=bounds[i],next=Number(!outside(x,y,z,r));
      if(next!==keep[i]){keep[i]=next;changed=true;}
      visible+=next;
    }
    if(changed){
      if(!visible)length=0;
      else if(visible===bounds.length)length=indices.length;
      else{
        selected??=new Uint32Array(indices.length);length=0;
        for(let i=0;i<cellIds.length;i++)if(keep[cellIds[i]]){
          const j=i*3;
          selected[length++]=indices[j];selected[length++]=indices[j+1];selected[length++]=indices[j+2];
        }
      }
    }
    return {selected,length,changed};
  };
}

export class PavementTrial{
  mode="off";savedTriangles=0;drawDelta=0;
  private pass?:Pass;
  private matrix?:Float32Array;
  private view?:Float32Array;
  private revision=0;
  private outside?:OutsideSphere;
  private streetView=false;
  private groundX=NaN;
  private groundZ=NaN;
  private groundY=NaN;
  setEye(eye:ArrayLike<number>,terrain?:{surface(x:number,z:number):number}){
    if(!terrain){this.streetView=false;this.groundX=NaN;return;}
    if(eye[0]!==this.groundX||eye[2]!==this.groundZ){
      this.groundX=eye[0];this.groundZ=eye[2];this.groundY=terrain.surface(eye[0],eye[2]);
    }
    this.streetView=Math.abs(eye[1]-this.groundY)<=32;
  }
  frame(bench:StreetBenchmark,now:number,view:Float32Array){
    if(!this.view||view.some((v,i)=>v!==this.view![i])){this.view=view.slice();bench.reset();}
    bench.frame(now,this);
    this.savedTriangles=this.drawDelta=0;
  }
  attach(mesh:object,name:string,surface:Surface,device:GPUDevice){
    if(name!=="curbs"&&name!=="sidewalkGuards")return;
    const select=pavementCells(surface);
    const total=surface.indices.length;
    let buffer:GPUBuffer|undefined,last=-1,length=total;
    Object.assign(mesh,{
      obalaReleasePavement:()=>buffer?.destroy(),
      obalaPavementDraw:(draw:Draw,pass:Pass)=>{
        if(this.mode!=="all"||!this.streetView||draw.instanceCount!==1||draw.indexCount!==total)return true;
        if(pass!==this.pass){
          this.pass=pass;
          if(!this.matrix||pass.matrix.some((v,i)=>v!==this.matrix![i])){
            this.matrix=pass.matrix.slice();this.outside=createCameraFrustum(this.matrix).outsideSphere;this.revision++;
          }
        }
        if(last!==this.revision){
          last=this.revision;
          const result=select(this.outside!);length=result.length;
          if(result.changed&&length&&length<draw.indexCount){
            buffer??=device.createBuffer({label:"Visible pavement indices",size:total*4,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
            device.queue.writeBuffer(buffer,0,result.selected!.buffer as ArrayBuffer,0,length*4);
          }
        }
        this.savedTriangles+=(draw.indexCount-length)/3;
        if(!length){this.drawDelta--;return false;}
        if(length<draw.indexCount){draw.indexCount=length;draw.indexBuffer=buffer!;}
        return true;
      }
    });
  }
}

const query=new URLSearchParams(globalThis.location?.search);
export const pavementTrial=["pavement","pixels","terrain"].includes(query.get("bench")??"")&&query.get("profile")!=="frame"?new PavementTrial():undefined;
if(pavementTrial&&query.get("bench")==="terrain")pavementTrial.mode="all";
