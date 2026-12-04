import type {XZ} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import type {Bore} from "./highwayStructures.ts";

type Plane={nx:number;nz:number;limit:number};
export function excavation(outline:XZ[],bore?:Bore){
  const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]);
  const area=outline.reduce((sum,p,i)=>sum+p[0]*zs[(i+1)%zs.length]-p[1]*xs[(i+1)%xs.length],0),dir=Math.sign(area);
  return {xmin:Math.min(...xs),xmax:Math.max(...xs),zmin:Math.min(...zs),zmax:Math.max(...zs),bore,
    planes:outline.map(([x,z],i)=>{const j=(i+1)%xs.length,nx=(zs[j]-z)*dir,nz=(x-xs[j])*dir;return {nx,nz,limit:x*nx+z*nz};})};
}
type Cut=ReturnType<typeof excavation>;
/** Work in the triangle's barycentric plane: a vertical retaining wall or LOD
 * skirt has zero XZ area, but can still run right through a tunnel. */
export function cutTerrain(data:MeshData,cuts:Cut[],boreInterior=false){
  if(!cuts.length)return;
  const cells=new Map<number,Cut[]>(),cell=64;
  const key=(x:number,z:number)=>x+65536*z;
  for(const cut of cuts){
    for(let z=Math.floor(cut.zmin/cell);z<=Math.floor(cut.zmax/cell);z++)
      for(let x=Math.floor(cut.xmin/cell);x<=Math.floor(cut.xmax/cell);x++){
        const id=key(x,z),list=cells.get(id);
        if(list)list.push(cut);else cells.set(id,[cut]);
      }
  }
  const original=data.indices;data.indices=[];
  const pos=data.positions;
  for(let k=0;k<original.length;k+=3){
    const ia=original[k],ib=original[k+1],ic=original[k+2],a=ia*3,b=ib*3,c=ic*3;
    const x=pos[a],y=pos[a+1],z=pos[a+2],dx=pos[b]-x,dz=pos[b+2]-z,ex=pos[c]-x,ez=pos[c+2]-z;
    const xmin=Math.min(x,pos[b],pos[c]),xmax=Math.max(x,pos[b],pos[c]);
    const zmin=Math.min(z,pos[b+2],pos[c+2]),zmax=Math.max(z,pos[b+2],pos[c+2]);
    const left=Math.floor(xmin/cell),right=Math.floor(xmax/cell),top=Math.floor(zmin/cell),bottom=Math.floor(zmax/cell);
    let nearby:Iterable<Cut>|undefined;
    if(left===right&&top===bottom)nearby=cells.get(key(left,top));
    else{
      const hits=new Set<Cut>();
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)
        for(const cut of cells.get(key(i,j))??[])hits.add(cut);
      nearby=hits;
    }
    let polygons:XZ[][]|undefined;
    for(const cut of nearby??[]){
      if(xmax<cut.xmin||xmin>cut.xmax||zmax<cut.zmin||zmin>cut.zmax)continue;
      const planes=cut.planes.map(p=>({nx:p.nx*dx+p.nz*dz,nz:p.nx*ex+p.nz*ez,limit:p.limit-p.nx*x-p.nz*z}));
      if(cut.bore&&!cut.bore.openCut){
        const q=cut.bore,limit=q.roof+(x-q.x)*q.gx+(z-q.z)*q.gz-y;
        const nx=pos[b+1]-y-dx*q.gx-dz*q.gz,nz=pos[c+1]-y-ex*q.gx-ez*q.gz;
        planes.push({nx,nz,limit});
        if(boreInterior||q.floor!==undefined)planes.push({nx:-nx,nz:-nz,limit:(q.floor===undefined?7.5:q.roof-q.floor)-limit});
      }
      // Reject using all three original vertices before splitting fragments.
      if(planes.some(p=>Math.min(0,p.nx,p.nz)>p.limit))continue;
      if(planes.every(p=>Math.max(0,p.nx,p.nz)<=p.limit)){polygons=[];break;}
      const next:XZ[][]=[];
      let changed=false;
      for(const poly of polygons??[[[0,0],[1,0],[0,1]] as XZ[]]){
        let rem=poly;
        for(const p of planes){rem=clip(rem,p.nx,p.nz,p.limit);if(rem.length<3)break;}
        if(rem.length<3){next.push(poly);continue;}
        changed=true;rem=poly;
        for(const p of planes){
          if(rem.some(([u,v])=>u*p.nx+v*p.nz>p.limit)){
            const strip=clip(rem,-p.nx,-p.nz,-p.limit);
            if(strip.length>=3)next.push(strip);
          }
          rem=clip(rem,p.nx,p.nz,p.limit);
        }
      }
      if(changed)polygons=next;
      if(polygons?.length===0)break;
    }
    if(!polygons){data.indices.push(ia,ib,ic);continue;}
    for(const poly of polygons){
      const first=data.positions.length/3;
      for(const [u,v] of poly){
        for(const [array,stride] of [[pos,3],[data.normals,3],[data.uvs,2]] as const){
          for(let j=0;j<stride;j++){
            const va=array[ia*stride+j];
            array.push(va+u*(array[ib*stride+j]-va)+v*(array[ic*stride+j]-va));
          }
        }
      }
      const [u,v]=poly[0];
      for(let j=1;j<poly.length-1;j++){
        const [ax,ay]=poly[j],[bx,by]=poly[j+1];
        if(Math.abs((ax-u)*(by-v)-(ay-v)*(bx-u))>1e-10)data.indices.push(first,first+j,first+j+1);
      }
    }
  }
}

/** Clip a convex footprint against one half-plane in the XZ projection. */
export function clip(polygon: XZ[], nx: number, nz: number, limit: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length];
    const da = a[0] * nx + a[1] * nz - limit,
      db = b[0] * nx + b[1] * nz - limit;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

