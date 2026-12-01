import type {MeshData} from "./geometry.ts";

type RibbonMesh=MeshData & {colors:number[]};

/** The reaches share a stage at the confluence. Give the main channel sole
 * ownership of the overlapping area, cutting the tributary at its actual edge. */
export function trimConfluences(mesh:RibbonMesh,channelStarts:number[]){
  if(channelStarts.length<2)return;
  const tail=mesh.indices.splice(channelStarts[1]);
  const main=mesh.indices.slice(channelStarts[0]);
  const clip=ribbonClipper(mesh,main);
  for(let i=0;i<tail.length;i+=3)clip(tail,i,mesh.indices);
}

export function ribbonClipper(mesh:RibbonMesh,main:number[]){
  const pos=mesh.positions;
  const bounds=(ids:number[])=>{
    const xs=ids.map(k=>pos[k*3]),zs=ids.map(k=>pos[k*3+2]);
    return [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
  };
  const grid=new Map<string,number[]>();
  const cellSize=64;
  function cells(box:number[],visit:(key:string)=>void){
    for(let z=Math.floor(box[1]/cellSize);z<=Math.floor(box[3]/cellSize);z++)
      for(let x=Math.floor(box[0]/cellSize);x<=Math.floor(box[2]/cellSize);x++)visit(x+","+z);
  }
  const masks:{tri:number[];box:number[]}[]=[];
  for(let i=0;i<main.length;i+=3){
    const tri=main.slice(i,i+3),box=bounds(tri),index=masks.length;
    masks.push({tri,box});
    cells(box,key=>{const bucket=grid.get(key);if(bucket)bucket.push(index);else grid.set(key,[index]);});
  }
  function edge(a:number,b:number,p:number){
    return (pos[3*b+2]-pos[3*a+2])*(pos[3*p]-pos[3*a])-(pos[3*b]-pos[3*a])*(pos[3*p+2]-pos[3*a+2]);
  }
  function interpolate(a:number,b:number,t:number){
    const idx=pos.length/3;
    function lerp(values:number[],stride:number){
      for(let i=0;i<stride;i++)values.push(values[stride*a+i]+(values[stride*b+i]-values[stride*a+i])*t);
    }
    lerp(pos,3);lerp(mesh.normals,3);lerp(mesh.uvs,2);lerp(mesh.colors,4);
    return idx;
  }
  function subtract(poly:number[],tri:number[]){
    const outside:number[][]=[];
    // Disjoint polygons in the same hash cell require no subdivision.
    if(tri.some((a,j)=>poly.every(p=>edge(a,tri[(j+1)%3],p)<=1e-8)))return [poly];
    let inside=poly;
    for(let j=0;j<3 && inside.length>=3;j++){
      const left:number[]=[],right:number[]=[],a=tri[j],b=tri[(j+1)%3];
      for(let k=0;k<inside.length;k++){
        const p=inside[k],q=inside[(k+1)%inside.length],dp=edge(a,b,p),dq=edge(a,b,q);
        if(dp>=-1e-8)left.push(p);
        if(dp<=1e-8)right.push(p);
        if((dp>1e-8 && dq< -1e-8)||(dp< -1e-8 && dq>1e-8)){
          const cut=interpolate(p,q,dp/(dp-dq));left.push(cut);right.push(cut);
        }
      }
      if(right.length>=3)outside.push(right);
      inside=left;
    }
    return outside;
  }
  return (tail:number[],i:number,out:number[])=>{
    const triangle=tail.slice(i,i+3),box=bounds(triangle),near=new Set<number>();
    cells(box,key=>{for(const index of grid.get(key)??[])near.add(index);});
    let polygons=[triangle];
    for(const index of near){
      const mask=masks[index],b=mask.box;
      if(b[0]>=box[2]||b[2]<=box[0]||b[1]>=box[3]||b[3]<=box[1])continue;
      polygons=polygons.flatMap(p=>subtract(p,mask.tri));
      if(!polygons.length)break;
    }
    for(const p of polygons)for(let j=1;j+1<p.length;j++)
      if(edge(p[0],p[j],p[j+1])>1e-8)out.push(p[0],p[j],p[j+1]);
  }
}
