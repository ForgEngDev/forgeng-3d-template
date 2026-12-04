import type {RiverStation} from "./watershed.ts";
import type {World,V3,XZ} from "./contracts.ts";
import type {RenderTile,MeshData} from "./geometry.ts";
import {WEST,NORTH,MAP_SIZE} from "./terrain.ts";
import {isCityStreet} from "./cityPavement.ts";
import {airportDimensions,airportPoint} from "./islandAir.ts";
import {regionalCorridorHalfWidth} from "./regionalRailTrack.ts";

export const overviewStep=32;
const side=MAP_SIZE/overviewStep;

/** Retain the elevation beneath streets, buildings and flowing water.
 * Elsewhere the ordinary screen-error simplification can move terrain. */
export function terrainContact(world:World,channels:RiverStation[][]=[]){
  const cells=new Uint8Array(side*side);
  function mark(x0:number,z0:number,x1:number,z1:number){
    const imin=Math.max(0,Math.floor((x0-WEST)/overviewStep)),imax=Math.min(side-1,Math.floor((x1-WEST)/overviewStep));
    const jmin=Math.max(0,Math.floor((z0-NORTH)/overviewStep)),jmax=Math.min(side-1,Math.floor((z1-NORTH)/overviewStep));
    if(imin>imax || jmin>jmax)return;
    for(let j=jmin;j<=jmax;j++)cells.fill(1,j*side+imin,j*side+imax+1);
  }
  function path(points:V3[],margin:number){
    for(let i=1;i<points.length;i++){
      const [x,,z]=points[i-1],[bx,,bz]=points[i];
      mark(Math.min(x,bx)-margin,Math.min(z,bz)-margin,Math.max(x,bx)+margin,Math.max(z,bz)+margin);
    }
  }
  function polygon(points:XZ[],margin=0){
    if(!points.length)return;
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
    mark(Math.min(...xs)-margin,Math.min(...zs)-margin,Math.max(...xs)+margin,Math.max(...zs)+margin);
  }
  for(const reach of channels)for(let i=1;i<reach.length;i++){
    const a=reach[i-1],b=reach[i],margin=1.75*Math.max(a.width,b.width)+2;
    mark(Math.min(a.x,b.x)-margin,Math.min(a.z,b.z)-margin,Math.max(a.x,b.x)+margin,Math.max(a.z,b.z)+margin);
  }
  const region=world.region;
  for(const a of region?.airports?.airports??[]){
    path(a.profile.map(([u])=>airportPoint(a,u,0)),a.width/2+5);
    const d=airportDimensions(a.id==="airport");
    path([airportPoint(a,0,d.apronStart),a.terminal],d.apronHalf+3);
  }
  for(const line of region?.islandRail?.lines??[])for(let i=1;i<line.points.length;i++){
    const a=line.points[i-1],b=line.points[i],kind=line.structures?.[i-1];
    if(kind==="formation"||kind==="cut")path([a,b],regionalCorridorHalfWidth);
    else if(Math.min(Math.abs(b[1]-line.ground[i]),Math.abs(a[1]-line.ground[i-1]))<8)
      path([a,b],kind?8:5);
  }
  for(const s of region?.islandRail?.stations??[])path([s.point,s.access],10);
  for(const r of [...world.roads,...region?.roads??[]])path(r.points,r.width*.5+(isCityStreet(r.id)?6:4));
  for(const block of region?.civicBlocks??[])polygon(block.corners);
  for(const p of world.parcels)polygon(p.boundary,1);
  for(const p of region?.walks??[])path(p,2);
  for(const p of [...region?.plazas??[],...region?.gardens??[]])polygon(p,1);
  if(region?.vipCoast){
    const [x,,z]=region.vipCoast.sign;
    // Coarse ridge triangles can hide letters that clear the native terrain.
    mark(x-26,z-26,x+30,z+30);
  }
  if(region)for(const site of region.sites){
    const m=region.models[site.model],c=Math.abs(Math.cos(site.yaw)),s=Math.abs(Math.sin(site.yaw));
    const w=(c*m.width+s*m.depth)/2+1,d=(s*m.width+c*m.depth)/2+1,[x,,z]=site.origin;
    mark(x-w,z-d,x+w,z+d);
  }
  return (x:number,z:number)=>{
    const i=Math.floor((x-WEST)/overviewStep),j=Math.floor((z-NORTH)/overviewStep);
    return i>=0&&i<side&&j>=0&&j<side&&cells[j*side+i]===1;
  };
}

/** Keep the original ground triangles in contact cells. A neighbouring
 * coarse cell follows the same detailed edge, closing the transition without
 * moving the road, its stripes or the collision surface. */
export function contactOverview(tile:RenderTile,mesh:MeshData,n:number,mask:(x:number,z:number)=>boolean){
  const step=overviewStep,x0=tile.positions[0],z0=tile.positions[2],width=n-1;
  const locks=new Uint8Array(width*width);
  const locked=(i:number,j:number)=>i<0||j<0||i>=width||j>=width?
    mask(x0+(i+.5)*step,z0+(j+.5)*step):locks[j*width+i]===1;
  for(let j=0;j<width;j++)for(let i=0;i<width;i++)locks[j*width+i]=Number(mask(x0+(i+.5)*step,z0+(j+.5)*step));
  // A graded city terrace can already be one exact plane. Keep those cells
  // coarse when the native vertices agree to 0.1 mm, including on the edges.
  if(locks.some(Boolean)){
    const nonPlanar=new Uint8Array(width*width),retained=new Uint32Array(width*width),p=tile.positions;
    for(let k=0;k<tile.indices.length;k+=3){
      const a=3*tile.indices[k],b=3*tile.indices[k+1],c=3*tile.indices[k+2];
      const i=Math.floor(((p[a]+p[b]+p[c])/3-x0)/step),j=Math.floor(((p[a+2]+p[b+2]+p[c+2])/3-z0)/step);
      const cell=j*width+i;
      if(!locks[cell])continue;
      if(i>=0&&i<width&&j>=0&&j<width)retained[cell]+=3;
      if(nonPlanar[cell])continue;
      const v=3*(j*n+i)+1,y=mesh.positions[v];
      const gx=(mesh.positions[v+3]-y)/step,gz=(mesh.positions[v+3*n]-y)/step;
      const left=x0+i*step,top=z0+j*step;
      for(const idx of [a,b,c]){
        if(Math.abs(p[idx+1]-y-gx*(p[idx]-left)-gz*(p[idx+2]-top))>.0001){
          nonPlanar[cell]=1;break;
        }
      }
    }
    locks.set(nonPlanar);
    // These original triangles are appended after all cuts. The overview
    // already exceeds the index budget if the retained cells alone fill it.
    let retainedIndices=0;
    for(let i=0;i<locks.length;i++)if(locks[i])retainedIndices+=retained[i];
    if(retainedIndices>=tile.indices.length*.90)return false;
  }
  const adjacent=(i:number,j:number)=>locked(i,j-1)||locked(i,j+1)||locked(i-1,j)||locked(i+1,j);
  const around=Array.from({length:width},(_,i)=>locked(i,-1)||locked(i,width)||locked(-1,i)||locked(width,i));
  if(!locks.some(Boolean)&&!around.some(Boolean))return;
  const remap=new Map<number,number>();
  function copy(id:number){
    const existing=remap.get(id);if(existing!==undefined)return existing;
    const to=mesh.positions.length/3;
    for(let k=0;k<3;k++){mesh.positions.push(tile.positions[3*id+k]);mesh.normals.push(tile.normals[3*id+k]);}
    mesh.uvs.push(tile.uvs[2*id],tile.uvs[2*id+1]);remap.set(id,to);return to;
  }
  // Sample the native edge profile, including the half-metre lattice at
  // confined building cuts. Excavation vertices are inserted later.
  const edgeSamples=new Map<string,Map<number,number>>();
  const edgeKey=(i:number,j:number,vertical:boolean)=>i+","+j+","+Number(vertical);
  function insert(i:number,j:number,vertical:boolean,along:number,id:number){
    if(!locked(i,j) && !locked(i-Number(vertical),j-Number(!vertical)))return;
    const key=edgeKey(i,j,vertical);let pts=edgeSamples.get(key);
    if(!pts){pts=new Map();edgeSamples.set(key,pts);}pts.set(along,id);
  }
  for(let k=0;k<tile.positions.length;k+=3){
    const x=tile.positions[k]-x0,z=tile.positions[k+2]-z0;
    if(!Number.isInteger(2*x)||!Number.isInteger(2*z))continue;
    const i=Math.floor(x/step),j=Math.floor(z/step),u=x%step,v=z%step;
    if(!u && v)insert(i,j,true,v,k/3);
    if(!v && u)insert(i,j,false,u,k/3);
  }
  function edge(i:number,j:number,vertical:boolean,reverse:boolean){
    const entries=Array.from(edgeSamples.get(edgeKey(i,j,vertical))??[]).sort((a,b)=>a[0]-b[0]);
    if(reverse)entries.reverse();
    return entries.map(([,id])=>copy(id));
  }
  function centre(a:number,b:number){
    const to=mesh.positions.length/3;
    for(const [array,stride] of [[mesh.positions,3],[mesh.normals,3],[mesh.uvs,2]] as const)
      for(let k=0;k<stride;k++)array.push((array[a*stride+k]+array[b*stride+k])/2);
    return to;
  }
  mesh.indices.length=0;
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    if(locked(i,j))continue;
    const a=j*n+i,b=a+1,c=a+n,d=c+1;
    if(!adjacent(i,j)){mesh.indices.push(a,c,b,b,c,d);continue;}
    const boundary=[a,...edge(i,j,true,false),c,...edge(i,j+1,false,false),d,...edge(i+1,j,true,true),b,...edge(i,j,false,true)];
    const mid=centre(b,c);
    for(let k=0;k<boundary.length;k++)mesh.indices.push(mid,boundary[k],boundary[(k+1)%boundary.length]);
  }
  return ()=>{
    for(let k=0;k<tile.indices.length;k+=3){
      const a=tile.indices[k],b=tile.indices[k+1],c=tile.indices[k+2],p=tile.positions;
      const i=Math.floor(((p[3*a]+p[3*b]+p[3*c])/3-x0)/step),j=Math.floor(((p[3*a+2]+p[3*b+2]+p[3*c+2])/3-z0)/step);
      if(i>=0&&i<width&&j>=0&&j<width&&locks[j*width+i])mesh.indices.push(copy(a),copy(b),copy(c));
    }
  };
}
