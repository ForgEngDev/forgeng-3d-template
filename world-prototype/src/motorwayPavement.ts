import type {Road,V3,XZ} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import type {MotorwayRoute} from "./motorwayNetwork.ts";
import {StreetFootprints} from "./streetFootprints.ts";
import {Terrain,terrainStep} from "./terrain.ts";
import {mix,smooth} from "./math.ts";

type Section={p:V3;nx:number;nz:number};
type Edge={a:Section;b:Section;w0:number;w1:number};

/** The receiving carriageway retains its draped street surface. Bring both
 * the final metres of ramp asphalt and the walking floor to the same grade. */
export function rampTerminalGrade(t:Terrain,x:number,z:number,designed:number,terminal?:V3){
  if(!terminal)return designed;
  const distance=Math.hypot(x-terminal[0],z-terminal[2]);
  return distance>=24?designed:mix(t.surface(x,z),designed,smooth((distance-6)/18));
}

/** All clipped pieces retain the original carriageway triangle's plane and
 * uphill normal, including the outer stripe across a widening merge lane. */
export function pavedStrip(mesh:MeshData,corners:V3[],mask?:StreetFootprints,uv?:XZ[],openingOffset?:number,edgeLines?:StreetFootprints,paintU?:number){
  for(const [i,j,k] of [[0,1,2],[0,2,3]]){
    const a=corners[i],b=corners[j],c=corners[k];
    const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],det=ax*bz-az*bx;
    if(Math.abs(det)<.0000001)continue;
    const ay=b[1]-a[1],by=c[1]-a[1],gx=(ay*bz-az*by)/det,gz=(ax*by-ay*bx)/det;
    const n=Math.hypot(gx,1,gz),triangle:XZ[]=[[a[0],a[2]],[b[0],b[2]],[c[0],c[2]]];
    const opening:XZ[][]=[];
    const outside=mask?mask.outside(triangle,openingOffset===undefined?undefined:opening):[triangle];
    function emit(polygon:XZ[],offset:number,constantU?:number){
      const first=mesh.positions.length/3;
      for(const [x,z] of polygon){
        mesh.positions.push(x,a[1]+(x-a[0])*gx+(z-a[2])*gz,z);
        mesh.normals.push(-gx/n,1/n,-gz/n);
        if(uv){
          const u=((x-a[0])*bz-(z-a[2])*bx)/det,v=(ax*(z-a[2])-az*(x-a[0]))/det;
          mesh.uvs.push(constantU??(offset+uv[i][0]+u*(uv[j][0]-uv[i][0])+v*(uv[k][0]-uv[i][0])),
            uv[i][1]+u*(uv[j][1]-uv[i][1])+v*(uv[k][1]-uv[i][1]));
        }else mesh.uvs.push(x,z);
      }
      for(let i=1;i+1<polygon.length;i++){
        if(det<0)mesh.indices.push(first,first+i,first+i+1);
        else mesh.indices.push(first,first+i+1,first+i);
      }
    }
    for(const polygon of outside)emit(polygon,0);
    for(const polygon of opening){
      const stripe:XZ[][]=[];
      for(const part of edgeLines?.outside(polygon,stripe)??[polygon])emit(part,openingOffset!);
      for(const part of stripe)emit(part,0,paintU);
    }
  }
}

/** Only the outer lip follows the terrain. Split it at the exact grid and
 * diagonal edges of the native ground triangles, including a change of LOD. */
export function gravelVerge(mesh:MeshData,inner:V3,innerEnd:V3,outer:V3,outerEnd:V3,t:Terrain,merges:StreetFootprints){
  const grid=[0,1],stations=[0,1];
  for(const axis of [0,2]){
    const a=outer[axis],b=outerEnd[axis],lo=Math.min(a,b),hi=Math.max(a,b);
    let next=(Math.floor(lo/terrainStep(lo))+1)*terrainStep(lo);
    while(next<hi){grid.push((next-a)/(b-a));next+=terrainStep(next);}
  }
  grid.sort((a,b)=>a-b);
  const along=(a:V3,b:V3,f:number):V3=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
  const gradeCells:number[]=[];
  for(let i=1;i<grid.length;i++){
    const lo=grid[i-1],hi=grid[i],[x,,z]=along(outer,outerEnd,(lo+hi)/2);
    if(!t.hasPlinthSurvey?.(x,z))continue;
    for(const axis of [0,2]){
      const origin=outer[axis],delta=outerEnd[axis]-origin;
      const a=origin+lo*delta,b=origin+hi*delta;
      for(let edge=(Math.floor(Math.min(a,b)/4)+1)*4;edge<Math.max(a,b);edge+=4)gradeCells.push((edge-origin)/delta);
    }
  }
  if(gradeCells.length){grid.push(...gradeCells);grid.sort((a,b)=>a-b);}
  for(let i=1;i<grid.length;i++){
    const lo=grid[i-1],hi=grid[i];
    if(hi-lo<1e-9)continue;
    const [x,,z]=along(outer,outerEnd,(lo+hi)/2),bx=terrainStep(x),bz=terrainStep(z);
    const step=Math.min(t.detailStep(Math.floor(x/bx)*bx,Math.floor(z/bz)*bz),t.plinthStep?.(x,z)??Infinity);
    const sx=Math.min(bx,step),sz=Math.min(bz,step),a=along(outer,outerEnd,lo),b=along(outer,outerEnd,hi);
    const ax=a[0]/sx,az=a[2]/sz,bx1=b[0]/sx,bz1=b[2]/sz;
    stations.push(hi);
    for(const [start,end] of [[ax,bx1],[az,bz1],[ax+az,bx1+bz1]]){
      for(let k=Math.floor(Math.min(start,end))+1;k<Math.max(start,end);k++)
        stations.push(lo+(hi-lo)*(k-start)/(end-start));
    }
  }
  stations.sort((a,b)=>a-b);
  let last=0,previous=outer;
  previous[1]=t.surface(previous[0],previous[2])+.001;
  for(const f of stations){
    if(f<=last+1e-8)continue;
    const next=along(outer,outerEnd,f);
    next[1]=t.surface(next[0],next[2])+.001;
    pavedStrip(mesh,[along(inner,innerEnd,last),previous,next,along(inner,innerEnd,f)],merges);
    previous=next;last=f;
  }
}

export class MotorwayTieIn {
  footprint=new StreetFootprints();
  edges:Edge[]=[];
  /** A feeder emerges at the precise outer edge of the asphalt, then blends
   * back to its own roadbed. An elevated crossing keeps the lower road intact. */
  heightCorrection(x:number,z:number,t:Terrain){
    const feather=6;
    let nearest=feather,height=0;
    for(const {a,b,w0,w1} of this.edges){
      const ax=a.p[0]+a.nx*w0,az=a.p[2]+a.nz*w0;
      const dx=b.p[0]+b.nx*w1-ax,dz=b.p[2]+b.nz*w1-az;
      const f=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
      const distance=Math.hypot(x-ax-dx*f,z-az-dz*f);
      if(distance>=nearest)continue;
      nearest=distance;
      const grade=a.p[1]+(b.p[1]-a.p[1])*f;
      height=grade+motorwayCrossfall(w0+(w1-w0)*f);
    }
    if(nearest===feather)return 0;
    const f=nearest/feather;
    return (height-t.surface(x,z))*(1-f*f*(3-2*f));
  }
}

export function motorwayPavementTieIns(route?:MotorwayRoute){
  const roads=new Map<Road,MotorwayTieIn>();
  for(const exit of route?.exits??[])roads.set(exit.road,new MotorwayTieIn());
  function add(a:Section,b:Section,start:number,length:number,widths:[number,number][],polygon:XZ[],elevated=false){
    if(!route)return;
    for(const exit of route.exits){
      if(elevated&&!exit.road.motorwayRamp?.bridgeMouth)continue;
      const delta=Math.abs(start+length/2-exit.station);
      if(Math.min(delta,route.length-delta)>220+length/2)continue;
      const join=roads.get(exit.road)!;
      join.footprint.add(polygon);
      for(const [w0,w1] of widths)join.edges.push({a,b,w0,w1});
    }
  }
  return {roads,add};
}
