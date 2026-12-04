import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";

export const REFLECTION_SIZE=512;

/** Fit both built-up shores and a fringe in which their windows can see water
 * and hills. The texture stays 512²; oriented building volumes are independent
 * of the resolution of the underlying land-cover raster. */
export function reflectionExtent(region:Region){
  const size=REFLECTION_SIZE,cities=region.settlements?.filter(c=>c.id==="cape" || c.id==="terraces")??[];
  const bounds=cities.flatMap(c=>c.boundary?.length?c.boundary.map(([x,z])=>[x,z]):[[c.center[0],c.center[2]]]);
  if(!bounds.length)bounds.push([region.center[0],region.center[2]]);
  const xs=bounds.map(p=>p[0]),zs=bounds.map(p=>p[1]);
  const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
  const scale=Math.max(5,Math.ceil((Math.max(east-west,south-north)+800)/size));
  return {size,scale,left:Math.round((west+east-size*scale)/2),top:Math.round((north+south-size*scale)/2)};
}

/** Plan-view proxy for ray intersections with nearby roofs, streets and ground.
 * Each cell stores terrain altitude, building height, surface type and lot ID. */
export function reflectionField(region:Region,terrain:Terrain){
  const {size,scale,left,top}=reflectionExtent(region);
  const data=new Uint8Array(size*size*4),clamp=(k:number)=>Math.max(0,Math.min(size-1,k));
  const heights=region.models.map(m=>m.skyline.reduce((max,p)=>Math.max(max,p.center[1]+p.size[1]/2),0));
  for(let j=0;j<size;j+=4)for(let i=0;i<size;i+=4){
    const x=left+(i+2)*scale,z=top+(j+2)*scale,alt=terrain.surface(x,z),water=terrain.waterLevel(x,z);
    for(let y=j;y<j+4;y++)for(let u=i;u<i+4;u++){
      const k=4*(y*size+u);data[k]=Math.min(255,Math.max(0,Math.round(Math.max(water,alt)+32)));
      data[k+2]=alt<water?15:35;
    }
  }
  function raster(x0:number,z0:number,x1:number,z1:number,write:(x:number,z:number,k:number)=>void){
    if(x1<left||z1<top||x0>=left+scale*size||z0>=top+scale*size)return;
    for(let j=clamp(Math.floor((z0-top)/scale));j<=clamp(Math.floor((z1-top)/scale));j++)
      for(let i=clamp(Math.floor((x0-left)/scale));i<=clamp(Math.floor((x1-left)/scale));i++)
        write(left+(i+.5)*scale,top+(j+.5)*scale,4*(j*size+i));
  }
  for(const road of region.roads){
    for(let j=1;j<road.points.length;j++){
      const a=road.points[j-1],b=road.points[j],dx=b[0]-a[0],dz=b[2]-a[2],w=road.width/2+1;
      if(!dx&&!dz)continue;
      raster(Math.min(a[0],b[0])-w,Math.min(a[2],b[2])-w,Math.max(a[0],b[0])+w,Math.max(a[2],b[2])+w,(x,z,k)=>{
        const f=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
        if(Math.hypot(x-a[0]-f*dx,z-a[2]-f*dz)<w)data[k+2]=60;
      });
    }
  }
  region.sites.forEach((site,id)=>{
    const [cx,cy,cz]=site.origin,m=region.models[site.model],r=Math.hypot(m.width,m.depth)/2;
    const cs=Math.cos(site.yaw),sn=Math.sin(site.yaw);
    raster(cx-r,cz-r,cx+r,cz+r,(x,z,k)=>{
      const dx=x-cx,dz=z-cz;
      if(Math.abs(dx*cs+dz*sn)>m.width/2||Math.abs(dz*cs-dx*sn)>m.depth/2)return;
      data[k]=Math.min(255,Math.max(0,Math.round(cy+32)));
      data[k+1]=Math.min(255,Math.ceil(heights[site.model]/3));data[k+2]=95+10*site.model;data[k+3]=1+id%254;
    });
  });
  const x=left+16384,z=top+16384;
  data.set([x>>8,x&255,z>>8,z&255],0);
  data.set([scale,scale>5?128:64,0,0],4);
  return {data,size,left,top,scale};
}
