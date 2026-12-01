import type {GeometryData} from 'forgeng';

/** Closed, reusable unit meshes. Dimensions and placement remain instance data. */
export function architecturalGeometry(shape:string):GeometryData {
  const positions:number[]=[],normals:number[]=[],indices:number[]=[],uvs:number[]=[];
  const face=(points:number[][],out:number[])=>{
    const cross=()=>{const a=points[1].map((v,i)=>v-points[0][i]),b=points[2].map((v,i)=>v-points[0][i]);return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];};
    if(cross().reduce((s,v,i)=>s+v*out[i],0)<0)points.reverse();
    const normal=cross(),length=Math.hypot(...normal);if(length<1e-10)return;
    const offset=positions.length/3;
    for(const p of points){positions.push(...p);normals.push(...normal.map(v=>v/length));uvs.push(p[0]+.5,p[1]+.5);}
    for(let i=1;i<points.length-1;i++)indices.push(offset,offset+i,offset+i+1);
  };
  if(shape==='arch'||shape==='vault') {
    const count=32,inner=shape==='arch'?.78:.94;
    const p=(a:number,r:number,z:number)=>[Math.cos(a)*r/2,Math.sin(a)*r-.5,z];
    for(let i=0;i<count;i++) {
      const a=i*Math.PI/count,b=(i+1)*Math.PI/count,t=(a+b)/2;
      face([p(a,1,-.5),p(b,1,-.5),p(b,1,.5),p(a,1,.5)],[Math.cos(t),Math.sin(t),0]);
      face([p(a,inner,-.5),p(b,inner,-.5),p(b,inner,.5),p(a,inner,.5)],[-Math.cos(t),-Math.sin(t),0]);
      for(const z of [-.5,.5])face([p(a,1,z),p(b,1,z),p(b,inner,z),p(a,inner,z)],[0,0,z]);
    }
    for(const a of [0,Math.PI])face([p(a,1,-.5),p(a,inner,-.5),p(a,inner,.5),p(a,1,.5)],[0,-1,0]);
  } else {
    const count=32,rings=shape==='dome'?12:1;
    const p=(i:number,j:number)=>{const a=i*Math.PI*2/count,t=j*Math.PI/2/rings,r=shape==='dome'?Math.cos(t)*.5:.5;return [Math.cos(a)*r,shape==='dome'?Math.sin(t)-.5:j-.5,Math.sin(a)*r];};
    for(let i=0;i<count;i++) {
      for(let j=0;j<rings;j++) {
        const pts=shape==='dome'&&j===rings-1?[p(i,j),p(i+1,j),[0,.5,0]]:[p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)];
        face(pts,[Math.cos((i+.5)*Math.PI*2/count),shape==='dome'?.5:0,Math.sin((i+.5)*Math.PI*2/count)]);
      }
      face([[0,-.5,0],p(i,0),p(i+1,0)],[0,-1,0]);
      if(shape==='roundColumn')face([[0,.5,0],p(i,1),p(i+1,1)],[0,1,0]);
    }
  }
  return {positions,normals,indices,uvs};
}
