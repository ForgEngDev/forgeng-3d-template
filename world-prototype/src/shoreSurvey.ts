import type {RenderTile} from "./geometry.ts";
import {CHUNK_SIZE,terrainStep} from "./terrain.ts";
import {inLakeBasin,type LakeBasin} from "./lakeBasin.ts";

export function seaTile(tile:RenderTile){
  const p=tile.positions,x=p[0],z=p[2],sx=terrainStep(x),sz=terrainStep(z),stride=1+CHUNK_SIZE/sx;
  let low=Infinity,high=-Infinity;
  for(let i=1;i<p.length;i+=3){low=Math.min(low,p[i]);high=Math.max(high,p[i]);}
  function height(wx:number,wz:number){
    const u=(wx-x)/sx,v=(wz-z)/sz,i=Math.min(Math.floor(u),stride-2),j=Math.min(Math.floor(v),CHUNK_SIZE/sz-1);
    const fx=u-i,fz=v-j,k=3*(j*stride+i)+1;
    const a=p[k],b=p[k+3],c=p[k+3*stride],d=p[k+3*stride+3];
    return fx+fz<=1?a+(b-a)*fx+(c-a)*fz:d+(c-d)*(1-fx)+(b-d)*(1-fz);
  }
  return {x,z,sx,sz,low,high,height};
}
type Tile=ReturnType<typeof seaTile>;
type Point=[number,number,number];
interface Span {x:number;z:number;dx:number;dz:number;length2:number;nx:number;nz:number;slope:number}
const key=(x:number,z:number)=>z*65536+x;
const radius=86;

// Intersect the beach profile with mean sea level. Signed shore distance is a
// continuous phase coordinate even where sand flats change grade offshore.
export function shoreSurvey(tiles:Tile[],level:number,lakes:LakeBasin[]=[]){
  const buckets=new Map<number,Span[]>();
  function triangle(a:Point,b:Point,c:Point){
    const points=[a,b,c],cuts:number[][]=[];
    for(let i=0;i<3;i++){
      const p=points[i],q=points[(i+1)%3];
      if((p[1]>level)===(q[1]>level))continue;
      const t=(level-p[1])/(q[1]-p[1]);cuts.push([p[0]+(q[0]-p[0])*t,p[2]+(q[2]-p[2])*t]);
    }
    if(cuts.length!==2)return;
    const [[x,z],[bx,bz]]=cuts,dx=bx-x,dz=bz-z,length2=dx*dx+dz*dz;
    if(lakes.some(lake=>inLakeBasin(lake,(x+bx)/2,(z+bz)/2)))return;
    if(length2<1e-8)return;
    const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],det=ux*vz-uz*vx;
    const gx=((b[1]-a[1])*vz-(c[1]-a[1])*uz)/det,gz=(ux*(c[1]-a[1])-vx*(b[1]-a[1]))/det,slope=Math.hypot(gx,gz);
    const span={x,z,dx,dz,length2,nx:gx/slope,nz:gz/slope,slope};
    for(let j=Math.floor((Math.min(z,bz)-radius)/48);j<=Math.floor((Math.max(z,bz)+radius)/48);j++)
      for(let i=Math.floor((Math.min(x,bx)-radius)/48);i<=Math.floor((Math.max(x,bx)+radius)/48);i++){
        const k=key(i,j),group=buckets.get(k);
        if(group)group.push(span);else buckets.set(k,[span]);
      }
  }
  for(const t of tiles){
    if(t.low>level||t.high<=level)continue;
    const sx=Math.max(8,t.sx),sz=Math.max(8,t.sz);
    for(let z=t.z;z<t.z+CHUNK_SIZE;z+=sz)for(let x=t.x;x<t.x+CHUNK_SIZE;x+=sx){
      const a:Point=[x,t.height(x,z),z],b:Point=[x+sx,t.height(x+sx,z),z];
      const c:Point=[x,t.height(x,z+sz),z+sz],d:Point=[x+sx,t.height(x+sx,z+sz),z+sz];
      triangle(a,b,c);triangle(d,c,b);
    }
  }
  const empty={distance:radius,nx:0,nz:0,slope:.1},cache=new Map<number,typeof empty>();
  function nearest(x:number,z:number){
    const group=buckets.get(key(Math.floor(x/48),Math.floor(z/48)));if(!group)return empty;
    const k=key(x,z),stored=cache.get(k);if(stored)return stored;
    let best=radius*radius,found:Span|undefined;
    for(const s of group){
      const u=Math.max(0,Math.min(1,((x-s.x)*s.dx+(z-s.z)*s.dz)/s.length2));
      const ds=(x-s.x-u*s.dx)**2+(z-s.z-u*s.dz)**2;if(ds<best){best=ds;found=s;}
    }
    const result=found?{distance:Math.sqrt(best),nx:found.nx,nz:found.nz,slope:found.slope}:empty;
    cache.set(k,result);return result;
  }
  return nearest;
}
