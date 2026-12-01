import {architecturalGeometry} from "./architecturalGeometry.ts";
import type { GeometryData } from "forgeng";
import type { BuildingPart } from "./buildingData";

/** Unit triangular prisms, extruded in Z, with separate flat-shaded faces. */
export function prismGeometry(shape: NonNullable<BuildingPart["shape"]>): GeometryData {
  if(shape==='pipeHorizontal'){
    const g=architecturalGeometry('roundColumn');
    const rotate=(a:ArrayLike<number>)=>Array.from({length:a.length/3},(_,i)=>[a[i*3+1],-a[i*3],a[i*3+2]]).flat();
    return {...g,positions:rotate(g.positions),normals:rotate(g.normals!)};
  }
  if(shape==='pipeElbowUp'||shape==='pipeElbowDown')return pipeElbowGeometry(shape==='pipeElbowUp');
  if(["roundColumn","dome","arch","vault"].includes(shape))return architecturalGeometry(shape);
  if(shape==="triFloor")return triangleFloorGeometry();
  if(shape.startsWith("hex"))return hexGeometry(shape);
  const peak = shape === "gable" ? 0 : shape === "ramp" ? .5 : -.5;
  const vertices = [
    [-.5, -.5, -.5], [.5, -.5, -.5], [peak, .5, -.5],
    [-.5, -.5, .5], [.5, -.5, .5], [peak, .5, .5],
  ];
  const faces = [[2, 1, 0], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]];
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
  for (const face of faces) {
    const [a,b,c] = face.map(i => vertices[i]);
    const u = b.map((v,i) => v-a[i]), v = c.map((q,i) => q-a[i]);
    const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const length = Math.hypot(...n), offset = positions.length / 3;
    for (const [i,index] of face.entries()) {
      positions.push(...vertices[index]); normals.push(...n.map(q => q/length));
      uvs.push(...[[0,0],[1,0],[1,1],[0,1]][i]);
    }
    for (let i=1;i<face.length-1;i++) indices.push(offset,offset+i,offset+i+1);
  }
  return { positions, normals, indices, uvs };
}

/** Quarter-circle tube, radius .8 and tube radius .2 within a unit XY box.
 * A uniform .25 m scale gives a 100 mm pipe and a 200 mm bend radius. */
function pipeElbowGeometry(up:boolean):GeometryData {
 const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[],steps=16,sides=16;
 const sign=up?-1:1;
 for(let i=0;i<=steps;i++)for(let j=0;j<=sides;j++){
  const a=i/steps*Math.PI/2,b=j/sides*Math.PI*2;
  positions.push(sign*((.8+.2*Math.cos(b))*Math.cos(a)-.5),sign*((.8+.2*Math.cos(b))*Math.sin(a)-.5),.2*Math.sin(b));
  normals.push(sign*Math.cos(b)*Math.cos(a),sign*Math.cos(b)*Math.sin(a),Math.sin(b));uvs.push(i/steps,j/sides);
 }
 for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){const a=i*(sides+1)+j,b=a+sides+1;indices.push(a,b,a+1,a+1,b,b+1);}
 return {positions,normals,uvs,indices};
}

/** Six-sided hub slabs, an open lift-bank ring and tapered crown segments. */
export function hexGeometry(shape:string):GeometryData {
  const positions:number[]=[],normals:number[]=[],indices:number[]=[],uvs:number[]=[];
  const ring=shape==="hexRing",topScale=shape==="hexTaper"?.65:1;
  const point=(i:number,y:number,r:number)=>[Math.cos(Math.PI/6+i*Math.PI/3)*r,y,Math.sin(Math.PI/6+i*Math.PI/3)*r];
  const face=(points:number[][],normal:number[])=>{
    const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const n=cross(points[1].map((v,k)=>v-points[0][k]),points[2].map((v,k)=>v-points[0][k]));
    if(n.reduce((sum,v,k)=>sum+v*normal[k],0)<0)points.reverse();
    const u=points[1].map((v,k)=>v-points[0][k]),v=points[2].map((v,k)=>v-points[0][k]),nn=cross(u,v),len=Math.hypot(...nn),offset=positions.length/3;
    for(const p of points){positions.push(...p);normals.push(...nn.map(v=>v/len));uvs.push(p[0]+.5,p[2]+.5);}
    for(let j=1;j<points.length-1;j++)indices.push(offset,offset+j,offset+j+1);
  };
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3+Math.PI/3,n=[Math.cos(a),0,Math.sin(a)];
    face([point(i,-.5,.5),point(i+1,-.5,.5),point(i+1,.5,.5*topScale),point(i,.5,.5*topScale)],n);
    if(ring){
      face([point(i,-.5,.21),point(i+1,-.5,.21),point(i+1,.5,.21),point(i,.5,.21)],n.map(v=>-v));
      for(const y of [-.5,.5])face([point(i,y,.5),point(i+1,y,.5),point(i+1,y,.21),point(i,y,.21)],[0,y,0]);
    }else for(const y of [-.5,.5])face([[0,y,0],point(i,y,.5*(y>0?topScale:1)),point(i+1,y,.5*(y>0?topScale:1))],[0,y,0]);
  }
  return {positions,normals,indices,uvs};
}

function triangleFloorGeometry():GeometryData {
  const positions=[-1/3,.5,-1/3,-1/3,.5,2/3,2/3,.5,-1/3,-1/3,-.5,-1/3,2/3,-.5,-1/3,-1/3,-.5,2/3];
  const normals=[0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0];
  const indices=[0,1,2,3,4,5];const uvs=[0,0,0,1,1,0,0,0,1,0,0,1];
  for(const [a,b] of [[[-1/3,-1/3],[2/3,-1/3]],[[2/3,-1/3],[-1/3,2/3]],[[-1/3,2/3],[-1/3,-1/3]]]){
    const offset=positions.length/3,n=[b[1]-a[1],0,a[0]-b[0]],len=Math.hypot(...n);
    positions.push(a[0],-.5,a[1],b[0],-.5,b[1],b[0],.5,b[1],a[0],.5,a[1]);
    for(let i=0;i<4;i++){normals.push(...n.map(x=>x/len));uvs.push(i%2,Math.floor(i/2));}
    indices.push(offset,offset+2,offset+1,offset,offset+3,offset+2);
  }
  return {positions,normals,indices,uvs};
}
