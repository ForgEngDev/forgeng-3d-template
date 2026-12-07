import type {VehicleAsset} from "./vehicleAdapter.ts";

/** Static local-space mesh. The ferry and its reflection share one live world matrix. */
export function ferryReflection(asset:VehicleAsset,paint:readonly number[]){
  const body=asset.body,parts=[body.details,body.paint,body.glass];
  let count=0,length=0;
  for(const mesh of parts)if(mesh){count+=mesh.positions.length/3;length+=mesh.indices.length;}
  const vertices=new Float32Array(count*10),indices=new Uint32Array(length);
  let vertex=0,index=0,radius=0;
  for(const mesh of parts){
    if(!mesh)continue;
    const base=vertex,stride=mesh.colors.length/(mesh.positions.length/3);
    for(let i=0;i<mesh.positions.length/3;i++,vertex++){
      const offset=vertex*10;
      const x=mesh.positions[i*3],y=mesh.positions[i*3+1],z=mesh.positions[i*3+2];
      radius=Math.max(radius,Math.hypot(x,y,z));
      vertices.set([x,y,z],offset);
      for(let axis=0;axis<3;axis++){
        vertices[offset+3+axis]=mesh.normals[i*3+axis];
        const tint=mesh===body.glass?[.10,.17,.20][axis]:mesh===body.paint?paint[axis]:1;
        vertices[offset+6+axis]=(mesh.colors[i*stride+axis]??1)*tint;
      }
      vertices[offset+9]=-1;
    }
    for(const i of mesh.indices)indices[index++]=base+i;
  }
  return {vertices,indices,radius,matrix:new Float32Array(16),enabled:true,draws:0};
}
export type ReflectedFerry=ReturnType<typeof ferryReflection>;

/** Test the mirrored hull's bounding sphere against the WebGPU clip planes. */
export function reflectedFerryVisible(f:ReflectedFerry,vp:ArrayLike<number>,level:number){
  if(!f.enabled||!f.matrix[15])return false;
  const x=f.matrix[12],y=2*level-f.matrix[13],z=f.matrix[14];
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const w=axis===2&&sign===1?0:1;
    const a=w*vp[3]+sign*vp[axis],b=w*vp[7]+sign*vp[4+axis],c=w*vp[11]+sign*vp[8+axis];
    if(a*x+b*y+c*z+w*vp[15]+sign*vp[12+axis]<-f.radius*Math.hypot(a,b,c))return false;
  }
  return true;
}
