import type {MeshData, RenderTile, SurfaceLayers} from "./geometry.ts";

export interface SurfacePatch extends RenderTile {
  x:number; y:number; z:number; radius:number;
  minX:number; minY:number; minZ:number; maxX:number; maxY:number; maxZ:number;
}
export type PackedSurfaces={ [K in keyof SurfaceLayers]: SurfacePatch[] };

/** Exterior concrete is one-sided. Keep a patch whenever even one face could
 * be seen from the camera, including a different portal visible down the bore. */
export function exteriorVisibleFrom({positions:p,indices}:SurfacePatch){
  const planes:number[]=[];
  for(let k=0;k<indices.length;k+=3){
    const a=indices[k]*3,b=indices[k+1]*3,c=indices[k+2]*3;
    const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
    const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    if(Math.abs(x)+Math.abs(y)+Math.abs(z)<1e-9)continue;
    planes.push(x,y,z,x*p[a]+y*p[a+1]+z*p[a+2]);
  }
  return (eye:ArrayLike<number>)=>{
    for(let i=0;i<planes.length;i+=4)
      if(planes[i]*eye[0]+planes[i+1]*eye[1]+planes[i+2]*eye[2]>=planes[i+3])return true;
    return false;
  };
}

/** Cut between complete triangles. Border vertices retain their original UVs
 * and normals so the asphalt and curb still meet precisely across patches. */
export function packSurface(mesh:MeshData, transfer:ArrayBuffer[], sectors?:{
  key:(x:number,z:number)=>number;
  add:(sector:number,patch:SurfacePatch)=>void;
}):SurfacePatch[] {
  const {positions,indices,normals,uvs}=mesh;
  const count=indices.length/3;
  if(count===0)return [];
  const order=new Uint32Array(count), cx=new Float32Array(count),cz=new Float32Array(count);
  for(let t=0;t<count;t++){
    order[t]=t;
    const a=3*indices[t*3],b=3*indices[t*3+1],c=3*indices[t*3+2];
    cx[t]=(positions[a]+positions[b]+positions[c])/3;cz[t]=(positions[a+2]+positions[b+2]+positions[c+2])/3;
  }
  const patches:SurfacePatch[]=[],indexMap=new Int32Array(positions.length/3).fill(-1);
  let sector=0;
  function collect(start:number,end:number){
    const source:number[]=[],out=new Uint32Array((end-start)*3);
    for(let j=start;j<end;j++){
      for(let k=0;k<3;k++){
        const original=indices[order[j]*3+k];
        let local=indexMap[original];
        if(local===-1){local=source.length;source.push(original);indexMap[original]=local;}
        out[(j-start)*3+k]=local;
      }
    }
    const p=new Float32Array(source.length*3),n=new Float32Array(source.length*3),uv=new Float32Array(source.length*2);
    let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
    for(let j=0;j<source.length;j++){
      const id=source[j];indexMap[id]=-1;
      const i=id*3,x=p[j*3]=positions[i],y=p[j*3+1]=positions[i+1],z=p[j*3+2]=positions[i+2];
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
      n[j*3]=normals[i];n[j*3+1]=normals[i+1];n[j*3+2]=normals[i+2];
      uv[j*2]=uvs[id*2];uv[j*2+1]=uvs[id*2+1];
    }
    transfer.push(p.buffer,n.buffer,uv.buffer,out.buffer);
    const patch={positions:p,normals:n,uvs:uv,indices:out,minX,maxX,minY,maxY,minZ,maxZ,
      x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2,radius:Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)/2+.1};
    patches.push(patch);
    sectors?.add(sector,patch);
  }
  function split(start:number,end:number){
    if(end-start<=8500){collect(start,end);return;}
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(let j=start;j<end;j++){
      const i=order[j];minX=Math.min(minX,cx[i]);maxX=Math.max(maxX,cx[i]);minZ=Math.min(minZ,cz[i]);maxZ=Math.max(maxZ,cz[i]);
    }
    const span=Math.max(maxX-minX,maxZ-minZ);
    if(span<180 || span<850 && end-start<24000){collect(start,end);return;}
    const alongX=maxX-minX>maxZ-minZ,coords=alongX?cx:cz,mid=alongX?(minX+maxX)/2:(minZ+maxZ)/2;
    let cut=start;
    for(let j=start;j<end;j++)if(coords[order[j]]<mid){
      const id=order[j];order[j]=order[cut];order[cut++]=id;
    }
    split(start,cut);split(cut,end);
  }
  if(sectors){
    // Keep triangles whole. A seam between independently loaded packets therefore
    // has the same vertices, normals and texture coordinates as the source road.
    const groups=new Map<number,number[]>();
    for(let i=0;i<count;i++){
      const key=sectors.key(cx[i],cz[i]),group=groups.get(key);
      if(group)group.push(i);else groups.set(key,[i]);
    }
    let start=0;
    for(const [key,group] of groups){
      sector=key;
      order.set(group,start);
      split(start,start+group.length);
      start+=group.length;
    }
  }else split(0,count);
  return patches;
}

export function packSurfaces(layers:SurfaceLayers,transfer:ArrayBuffer[]):PackedSurfaces{
  const packed={} as PackedSurfaces;
  for(const key of Object.keys(layers) as (keyof SurfaceLayers)[])packed[key]=packSurface(layers[key],transfer);
  return packed;
}

// City paint owns holes in the asphalt and keeps its geometry. Filtered fence
// wire remains visible as a full-height screen after individual wires merge.
export function pavementDetailWidth(layer:keyof SurfaceLayers){
  if(layer==="boundaryFence")return 1.25;
  if(layer==="safetyRail")return .16;
  if(layer==="sidewalkGuards")return .09;
  if(layer==="railOverhead")return .10;
  if(layer==="railSteel")return .09;
  return layer==="curbs"?.11:layer==="sidewalkJoints"?.010:0;
}
export function subpixelPavement(width:number,nearestDepth:number,pixelScale:number,alreadyHidden:boolean){
  return width>0 && nearestDepth>0 && width*pixelScale < nearestDepth*(alreadyHidden?.43:.31);
}
