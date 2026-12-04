type Components = ArrayLike<number>;

/** Match ForgeNG's tangent frame, including Float32 rounding at every accumulation. */
export function geometryTangents(positions:Components,normals:Components,uvs:Components,indices:Components) {
  const vertices=positions.length/3;
  const tangent=new Float32Array(3*vertices),bitangent=new Float32Array(3*vertices);
  let usable=false;
  for(let i=0;i+2<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const ap=3*a,bp=3*b,cp=3*c,au=2*a,bu=2*b,cu=2*c;
    const bx=positions[bp]-positions[ap],cx=positions[cp]-positions[ap];
    const by=positions[bp+1]-positions[ap+1],cy=positions[cp+1]-positions[ap+1];
    const bz=positions[bp+2]-positions[ap+2],cz=positions[cp+2]-positions[ap+2];
    const bs=uvs[bu]-uvs[au],cs=uvs[cu]-uvs[au];
    const bt=uvs[bu+1]-uvs[au+1],ct=uvs[cu+1]-uvs[au+1];
    const determinant=bs*ct-cs*bt;
    if(Math.abs(determinant)<=1e-8)continue;
    const scale=1/determinant;
    const tx=(ct*bx-bt*cx)*scale,ty=(ct*by-bt*cy)*scale,tz=(ct*bz-bt*cz)*scale;
    const ux=(bs*cx-cs*bx)*scale,uy=(bs*cy-cs*by)*scale,uz=(bs*cz-cs*bz)*scale;
    tangent[ap]+=tx;tangent[bp]+=tx;tangent[cp]+=tx;
    tangent[ap+1]+=ty;tangent[bp+1]+=ty;tangent[cp+1]+=ty;
    tangent[ap+2]+=tz;tangent[bp+2]+=tz;tangent[cp+2]+=tz;
    bitangent[ap]+=ux;bitangent[bp]+=ux;bitangent[cp]+=ux;
    bitangent[ap+1]+=uy;bitangent[bp+1]+=uy;bitangent[cp+1]+=uy;
    bitangent[ap+2]+=uz;bitangent[bp+2]+=uz;bitangent[cp+2]+=uz;
    usable=true;
  }
  if(!usable)return;
  const result=new Float32Array(4*vertices);
  for(let i=0;i<vertices;i++){
    const src=3*i,dst=4*i;
    const nx=normals[src],ny=normals[src+1],nz=normals[src+2];
    const tx=tangent[src],ty=tangent[src+1],tz=tangent[src+2];
    const dot=nx*tx+ny*ty+nz*tz;
    const x=tx-nx*dot,y=ty-ny*dot,z=tz-nz*dot,length=Math.hypot(x,y,z);
    if(!(length<=1e-8)){
      result[dst]=x/length;result[dst+1]=y/length;result[dst+2]=z/length;
    }
    result[dst+3]=((ny*tz-nz*ty)*bitangent[src]+(nz*tx-nx*tz)*bitangent[src+1]+
      (nx*ty-ny*tx)*bitangent[src+2])<0?-1:1;
  }
  return result;
}

/** Pack the original GPU vertex format and collect the AABB in a single pass. */
export function packGeometry(positions:Components,normals:Components,uvs?:Components,tangents?:Components,colors?:Components) {
  const count=positions.length/3,stride=8+(tangents?4:0)+(colors?4:0);
  const vertices=new Float32Array(count*stride),center=new Float32Array(3),min=new Float32Array(3),max=new Float32Array(3);
  let radius=0;
  if(count===0)return {vertices,center,min,max,radius};
  let left=Infinity,bottom=Infinity,front=Infinity,right=-Infinity,top=-Infinity,back=-Infinity;
  let dst=0;
  for(let i=0;i<count;i++){
    const p=3*i,v=2*i,k=4*i;
    const x=positions[p],y=positions[p+1],z=positions[p+2];
    left=Math.min(left,x);bottom=Math.min(bottom,y);front=Math.min(front,z);
    right=Math.max(right,x);top=Math.max(top,y);back=Math.max(back,z);
    vertices[dst++]=x;vertices[dst++]=y;vertices[dst++]=z;
    vertices[dst++]=normals[p];vertices[dst++]=normals[p+1];vertices[dst++]=normals[p+2];
    vertices[dst++]=uvs?uvs[v]:0;vertices[dst++]=uvs?uvs[v+1]:0;
    if(tangents){
      vertices[dst++]=tangents[k];vertices[dst++]=tangents[k+1];
      vertices[dst++]=tangents[k+2];vertices[dst++]=tangents[k+3];
    }
    if(colors){
      vertices[dst++]=colors[k];vertices[dst++]=colors[k+1];
      vertices[dst++]=colors[k+2];vertices[dst++]=colors[k+3];
    }
  }
  min[0]=left;min[1]=bottom;min[2]=front;
  max[0]=right;max[1]=top;max[2]=back;
  center[0]=.5*(left+right);center[1]=.5*(bottom+top);center[2]=.5*(front+back);
  // Use the rounded Float32 center and the original source precision.
  const cx=center[0],cy=center[1],cz=center[2];
  for(let p=0;p<positions.length;p+=3){
    const x=positions[p]-cx,y=positions[p+1]-cy,z=positions[p+2]-cz;
    radius=Math.max(radius,x*x+y*y+z*z);
  }
  return {vertices,center,min,max,radius:Math.sqrt(radius)};
}
