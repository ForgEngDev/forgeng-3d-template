import type {V3,XZ} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import {offset,unit,xz} from "./islandRailAlignment.ts";

export const empty=():MeshData=>({positions:[],normals:[],uvs:[],indices:[]});
export const at=(p:XZ,h:number):V3=>[p[0],h,p[1]];
export function face(m:MeshData,a:V3,b:V3,c:V3,d:V3){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z);
  // A shoulder taper can collapse one end of the quad to a point.
  if(l<1e-7){
    const wx=d[0]-a[0],wy=d[1]-a[1],wz=d[2]-a[2];
    x=vy*wz-vz*wy;y=vz*wx-vx*wz;z=vx*wy-vy*wx;l=Math.hypot(x,y,z);
  }
  if(l<1e-7)return;
  const i=m.positions.length/3;
  for(const p of [a,b,c,d]){m.positions.push(...p);m.normals.push(x/l,y/l,z/l);m.uvs.push(p[0]*.1,p[2]*.1);}
  m.indices.push(i,i+1,i+2,i,i+2,i+3);
}
export function box(m:MeshData,a:XZ,b:XZ,w:number,top:number,bottom:number){
  const d=unit(a,b),hw=w*.5,outline=[offset(a,d,0,-hw),offset(a,d,0,hw),offset(b,d,0,hw),offset(b,d,0,-hw)];
  const hi=outline.map(p=>at(p,top)),lo=outline.map(p=>at(p,bottom));
  face(m,hi[0],hi[1],hi[2],hi[3]);face(m,lo[3],lo[2],lo[1],lo[0]);
  for(let i=0;i<4;i++){const j=(i+1)%4;face(m,lo[i],lo[j],hi[j],hi[i]);}
}
export function inclinedBeam(m:MeshData,a:V3,b:V3,width:number,height:number){
  const dir=unit(xz(a),xz(b)),side=width/2;
  const end=(p:V3,v:number,h:number):V3=>at(offset(xz(p),dir,0,v),p[1]+h);
  const hi=[end(a,-side,0),end(a,side,0),end(b,side,0),end(b,-side,0)];
  const lo=[end(a,-side,-height),end(a,side,-height),end(b,side,-height),end(b,-side,-height)];
  face(m,hi[0],hi[1],hi[2],hi[3]);face(m,lo[3],lo[2],lo[1],lo[0]);
  for(let i=0;i<4;i++){const j=(i+1)%4;face(m,lo[i],lo[j],hi[j],hi[i]);}
}
