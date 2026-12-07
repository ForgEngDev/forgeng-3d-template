import type {V3} from "./contracts.ts";
import type {Plant} from "./planting.ts";
import type {Region} from "./region.ts";
import type {SurfacePatch} from "./surfacePatches.ts";
import {planCurbTrees} from "./curbTrees.ts";
import {isCityStreet} from "./cityPavement.ts";
import {StreetGrid} from "./cityStreets.ts";

// The street meshes can be streamed from an older bake. Only plant new roots
// where the visible soil actually covers the surveyed location.
function soilSampler(patches:readonly SurfacePatch[]){
  type Triangle={x:number;y:number;z:number;ux:number;uy:number;uz:number;vx:number;vy:number;vz:number;det:number};
  const grid=new StreetGrid<Triangle>();
  for(const {positions:p,indices:ix} of patches)for(let i=0;i<ix.length;i+=3){
    const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2];
    const x=p[a],y=p[a+1],z=p[a+2],ux=p[b]-x,uz=p[b+2]-z,vx=p[c]-x,vz=p[c+2]-z;
    const det=ux*vz-uz*vx;
    if(Math.abs(det)<1e-8)continue;
    grid.add({x,y,z,ux,uy:p[b+1]-y,uz,vx,vy:p[c+1]-y,vz,det},
      Math.min(x,p[b],p[c]),Math.min(z,p[b+2],p[c+2]),Math.max(x,p[b],p[c]),Math.max(z,p[b+2],p[c+2]));
  }
  return (x:number,z:number,grade:number)=>{
    let height:number|undefined;
    for(const t of grid.at(x,z)){
      const dx=x-t.x,dz=z-t.z,u=(dx*t.vz-dz*t.vx)/t.det,v=(t.ux*dz-t.uz*dx)/t.det;
      if(u<-.0001||v<-.0001||u+v>1.0001)continue;
      const y=t.y+u*t.uy+v*t.vy;
      if(Math.abs(y-grade)<3&&(height===undefined||Math.abs(y-grade)<Math.abs(height-grade)))height=y;
    }
    return height;
  };
}

export function avenueRows(region:Region|undefined,plants:Plant[],gardens:readonly SurfacePatch[]){
  if(!region||!gardens.length)return plants;
  const soil=soilSampler(gardens),beds=planCurbTrees(region,region.blockAlleys).bedsByRoad;
  const original=new StreetGrid<Plant>(),replaced=new Set<Plant>(),rows:Plant[]=[];
  for(const p of plants){
    if(!["palm","oak","beech","hornbeam","pine","poplar","birch"].includes(p.kind))continue;
    const [x,,z]=p.origin;
    original.add(p,x-.8,z-.8,x+.8,z+.8);
  }
  for(const road of region.roads){
    if(road.points.length!==2||road.motorway||road.bridges?.length||road.tunnels?.length)continue;
    const [a,b]=road.points,length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(length<1)continue;
    const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
    const at=(x:number,z:number)=>(x-a[0])*dx+(z-a[2])*dz;
    const level=(u:number)=>a[1]+(b[1]-a[1])*u/length+.15;
    const root=(u:number):V3=>[a[0]+dx*u,level(u),a[2]+dz*u];
    function plant(x:number,y:number,z:number,row:"sidewalk"|"median"){
      const v=.5+.5*Math.sin(x*.51+z*.27);
      const sidewalkKind=v>.66?"oak":v>.33?"beech":"alderB";
      rows.push({kind:row==="median"?"palm":sidewalkKind,streetRow:row,
        plantedMedian:row==="median",origin:[x,y-.025,z],yaw:x*.23,scale:row==="median"?14.8+v*2.6:14.2+v*2.0});
    }
    for(const bed of beds.get(road.id)??[]){
      const [x,z]=bed.center,y=soil(x,z,level(at(x,z)));
      if(y===undefined)continue;
      for(const p of original.at(x,z))if(Math.hypot(x-p.origin[0],z-p.origin[2])<.72)replaced.add(p);
      // Keep the bole entirely within the bed, towards its curbside edge.
      plant(x+dz*bed.side*.24,y,z-dx*bed.side*.24,"sidewalk");
    }
    if(!road.boulevard&&!(isCityStreet(road.id)&&road.width>=17&&length>49))continue;
    let start:number|undefined;
    function fill(end:number){
      if(start===undefined||end-start<9)return;
      const existing=new Set<Plant>();
      for(let u=start;u<=end+.6;u+=.7){
        const [x,,z]=root(u);
        for(const p of original.at(x,z)){
          const v=at(p.origin[0],p.origin[2]);
          if(v>=start-.7&&v<=end+.7&&Math.hypot(p.origin[0]-a[0]-dx*v,p.origin[2]-a[2]-dz*v)<.72)existing.add(p);
        }
      }
      const stations=[...existing].map(p=>at(p.origin[0],p.origin[2])).sort((a,b)=>a-b);
      for(const p of existing)replaced.add(p);
      // Retain the original row spacing around the median lamps. On a
      // shrub-only island lay out a new row between its tapered ends.
      if(!stations.length){
        const count=Math.max(1,Math.floor((end-start)/15));
        for(let i=0;i<count;i++)stations.push(start+(i+.5)*(end-start)/count);
      }
      for(const u of stations){
        const [x,h,z]=root(u),y=soil(x,z,h);
        if(y!==undefined)plant(x,y,z,"median");
      }
    }
    for(let u=7;u<=length-6;u++){
      const [x,y,z]=root(u);
      const inSoil=u<=length-7&&soil(x,z,y)!==undefined&&
        soil(x-dz*.38,z+dx*.38,y)!==undefined&&soil(x+dz*.38,z-dx*.38,y)!==undefined;
      if(inSoil)start??=u;
      else if(start!==undefined){fill(u-1);start=undefined;}
    }
    if(start!==undefined)fill(length-7);
  }
  return [...plants.filter(p=>!replaced.has(p)),...rows];
}
