import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import type {V3} from "./contracts.ts";
import type {QuayBox} from "./quayVista.ts";
import {modelVolumes} from "./reflectionVolumes.ts";

// Static silhouettes for the two shores. Reflected decks, pylons and piers use
// the triangles from the street bake, including the gap under each span.
export function quayReflectionMesh(region:Region,terrain:Terrain,surfaces:PackedSurfaces,elevations:QuayBox[][]){
  const vertices:number[]=[],indices:number[]=[];
  const terminal=region.ferry?.terminals;
  if(!terminal)return {vertices:new Float32Array(),indices:new Uint32Array()};
  const color=(hex:string)=>[1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255)**2.2);
  function quad(points:V3[],normal:V3,rgb:number[],kind:number){
    const i=vertices.length/10;
    for(const p of points)vertices.push(...p,...normal,...rgb,kind);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function box(b:QuayBox,kind=0){
    const [x,y,z]=b.center,[w,h,d]=b.size,c=Math.cos(b.yaw),s=Math.sin(b.yaw),rgb=color(b.tint);
    const cp=Math.cos(b.pitch??0),sp=Math.sin(b.pitch??0);
    const corner=(u:number,v:number,k:number):V3=>{
      const depth=sp*v*h+cp*k*d;
      return [x+.5*(c*u*w-s*depth),y+.5*(cp*v*h-sp*k*d),z+.5*(s*u*w+c*depth)];
    };
    for(const sign of [-1,1]){
      quad([corner(-1,-1,sign),corner(1,-1,sign),corner(1,1,sign),corner(-1,1,sign)],[-s*cp*sign,-sp*sign,c*cp*sign],rgb,kind);
      quad([corner(sign,-1,-1),corner(sign,-1,1),corner(sign,1,1),corner(sign,1,-1)],[c*sign,0,s*sign],rgb,kind);
      quad([corner(-1,sign,-1),corner(-1,sign,1),corner(1,sign,1),corner(1,sign,-1)],[-s*sp*sign,cp*sign,c*sp*sign],rgb,0);
    }
  }
  const shapes=region.models.map(modelVolumes);
  for(const site of region.sites){
    const [x,y,z]=site.origin;if(x<5000||x>7450||z< -2500||z>350)continue;
    const m=region.models[site.model];if(!m)continue;
    const tint=m.skyline.find(p=>p.finish==="plain"&&p.tint)?.tint??"#959b9a";
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    for(const v of shapes[site.model])if(v.high>v.low)
      box({center:[x+c*v.x-s*v.z,y+(v.low+v.high)/2,z+s*v.x+c*v.z],
        size:[v.w,v.high-v.low,v.d],yaw:site.yaw+v.yaw,tint},1);
  }
  for(const group of elevations)for(const b of group)box(b);
  for(const p of region.furniture)if(p.id?.startsWith("ferry-")&&p.size.every(n=>n>0))
    box({center:p.center,size:p.size,yaw:p.yaw??0,tint:p.tint??"#99938a"});
  for(const patches of [surfaces.structures,surfaces.waterfrontConcrete,surfaces.railConcrete,surfaces.railSteel,surfaces.railBallast]){
    for(const p of patches??[]){
      if(p.maxX<5000||p.minX>7450||p.maxZ< -2500||p.minZ>350)continue;
      const base=vertices.length/10;
      for(let k=0;k<p.positions.length;k+=3)vertices.push(p.positions[k],p.positions[k+1],p.positions[k+2],
        p.normals[k],p.normals[k+1],p.normals[k+2],.40,.39,.35,0);
      for(const i of p.indices)indices.push(base+i);
    }
  }
  const start=vertices.length/10,step=44,cols=60,rows=68;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=4920+i*step,z=-2520+j*step,h=terrain.surface(x,z);
    const land=Math.max(0,Math.min(1,(h-1)/10));
    vertices.push(x,h,z,0,1,0,.50-.35*land,.41-.20*land,.26-.18*land,0);
    if(i&&j){const k=start+j*cols+i;indices.push(k-cols-1,k-cols,k,k-cols-1,k,k-1);}
  }
  return {vertices:Float32Array.from(vertices),indices:Uint32Array.from(indices)};
}
