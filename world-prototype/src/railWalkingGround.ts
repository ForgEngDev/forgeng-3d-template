import type {IslandRail,IslandRailLine} from "./islandRail.ts";
import type {PackedSurfaces,SurfacePatch} from "./surfacePatches.ts";
import {segment} from "./math.ts";
import {regionalCorridorHalfWidth} from "./regionalRailTrack.ts";

/** Sample the same triangles used for R1 cuttings and embankments. Cache only
 * the walking cell. A bridge has a second level below it, a bore one above. */
export function railWalkingGround(rail:IslandRail|undefined,surfaces?:PackedSurfaces){
  const lines=rail?.lines.filter(l=>l.structures);
  if(!surfaces||!lines?.length)return;
  const grid=32,key=(i:number,j:number)=>i+","+j;
  const corridor=new Map<string,{line:IslandRailLine;i:number}[]>();
  for(const line of lines)for(let i=1;i<line.points.length;i++){
    const {points}=line;
    const a=points[i-1],b=points[i],r=regionalCorridorHalfWidth;
    const edge={line,i};
    for(let z=Math.floor((Math.min(a[2],b[2])-r)/grid);z<=Math.floor((Math.max(a[2],b[2])+r)/grid);z++)
      for(let x=Math.floor((Math.min(a[0],b[0])-r)/grid);x<=Math.floor((Math.max(a[0],b[0])+r)/grid);x++){
        const id=key(x,z),list=corridor.get(id);
        if(list)list.push(edge);else corridor.set(id,[edge]);
      }
  }
  const patches=[...surfaces.railEarth,...surfaces.railTrackbed,...surfaces.railBallast];
  let last="",triangles:{p:SurfacePatch["positions"];a:number;b:number;c:number}[]=[];
  return (x:number,z:number,feet:number)=>{
    const ix=Math.floor(x/grid),iz=Math.floor(z/grid),id=key(ix,iz),edges=corridor.get(id);
    if(!edges)return;
    if(id!==last){
      last=id;triangles=[];
      const x0=ix*grid,z0=iz*grid;
      for(const {positions:p,indices,minX,maxX,minZ,maxZ} of patches){
        if(maxX<x0||maxZ<z0||minX>x0+grid||minZ>z0+grid)continue;
        for(let t=0;t<indices.length;t+=3){
          const a=indices[t]*3,b=indices[t+1]*3,c=indices[t+2]*3;
          if(Math.min(p[a],p[b],p[c])>x0+grid||Math.max(p[a],p[b],p[c])<x0||
             Math.min(p[a+2],p[b+2],p[c+2])>z0+grid||Math.max(p[a+2],p[b+2],p[c+2])<z0)continue;
          triangles.push({p,a,b,c});
        }
      }
    }
    let distance=Infinity,open=false,axisY=0;
    for(const {line:{points,structures},i} of edges){
      const s=segment(x,z,points[i-1],points[i]);
      if(s.distance>=distance)continue;
      distance=s.distance;axisY=s.height;open=structures![i-1]==="formation"||structures![i-1]==="cut";
    }
    if(distance>regionalCorridorHalfWidth||!open&&(feet<axisY-.58||feet>axisY+2))return;
    let floor:number|undefined;
    for(const {p,a,b,c} of triangles){
      const dx=x-p[a],dz=z-p[a+2],bx=p[b]-p[a],bz=p[b+2]-p[a+2],cx=p[c]-p[a],cz=p[c+2]-p[a+2];
      const det=bx*cz-bz*cx;
      if(det>=-1e-7)continue; // Only upward-facing triangles have a walking surface.
      const u=(dx*cz-dz*cx)/det,v=(dz*bx-dx*bz)/det;
      if(u<-.00001||v<-.00001||u+v>1.00001)continue;
      const h=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);
      if(!open&&Math.abs(axisY-h)>1)continue;
      if(floor===undefined||Math.abs(h-feet)<Math.abs(floor-feet))floor=h;
    }
    return floor;
  };
}
