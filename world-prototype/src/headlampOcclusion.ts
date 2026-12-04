import type {Solid} from "../../src/scene/physics.ts";
import type {V3} from "./contracts.ts";

export const roadBeamTag=-49;
export const roadBeamSlope=.024;
export const roadBeamSpread=.56;
const sampleCount=9;

export type RoadLightSolids=(x:number,z:number,radius:number)=>Solid[];

type PreparedSolid={
  minX:number;maxX:number;minZ:number;maxZ:number;
  slopeX:number;slopeZ:number;bottom:number;top:number;
  edges:number[];
};
const preparedSolids=new WeakMap<Solid,PreparedSolid>();

function prepareSolid(solid:Solid):PreparedSolid{
  const existing=preparedSolids.get(solid);
  if(existing)return existing;
  const {points}=solid,[x,z]=points[0];
  const slopeX=solid.slopeX??0,slopeZ=solid.slopeZ??0;
  let minX=x,maxX=x,minZ=z,maxZ=z,area=0;
  for(let i=0;i<points.length;i++){
    const [ax,az]=points[i],[bx,bz]=points[(i+1)%points.length];
    minX=Math.min(minX,ax);maxX=Math.max(maxX,ax);minZ=Math.min(minZ,az);maxZ=Math.max(maxZ,az);
    area+=(ax-x)*(bz-z)-(bx-x)*(az-z);
  }
  const edges:number[]=[];
  if(Math.abs(area)>=1e-8){
    const sign=Math.sign(area);
    for(let i=0;i<points.length;i++){
      const [ax,az]=points[i],[bx,bz]=points[(i+1)%points.length];
      const nx=-sign*(bz-az),nz=sign*(bx-ax);
      edges.push(nx,nz,-nx*ax-nz*az);
    }
  }
  const offset=slopeX*(solid.origin?.[0]??0)+slopeZ*(solid.origin?.[1]??0);
  const prepared={minX,maxX,minZ,maxZ,slopeX,slopeZ,bottom:solid.bottom-offset,top:solid.top-offset,edges};
  preparedSolids.set(solid,prepared);
  return prepared;
}

/** First intersection with the convex footprint and both sloped faces. */
export function beamHit(solid:Solid,origin:V3,ray:V3,limit:number):number {
  return hitPrepared(prepareSolid(solid),origin,ray,limit);
}

function hitPrepared(solid:PreparedSolid,origin:V3,ray:V3,limit:number):number {
  const [x,y,z]=origin,[dx,dy,dz]=ray;
  let enter=.03,exit=limit;
  if(Math.abs(dx)>1e-8){
    const a=(solid.minX-x)/dx,b=(solid.maxX-x)/dx;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  }else if(x<solid.minX||x>solid.maxX)return limit;
  if(Math.abs(dz)>1e-8){
    const a=(solid.minZ-z)/dz,b=(solid.maxZ-z)/dz;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  }else if(z<solid.minZ||z>solid.maxZ)return limit;
  if(enter>exit||!solid.edges.length)return limit;

  const vertical=y-solid.slopeX*x-solid.slopeZ*z;
  const rate=dy-solid.slopeX*dx-solid.slopeZ*dz;
  if(Math.abs(rate)>1e-8){
    const a=(solid.bottom-vertical)/rate,b=(solid.top-vertical)/rate;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  }else if(vertical<solid.bottom||vertical>solid.top)return limit;
  if(enter>exit)return limit;

  for(let i=0;i<solid.edges.length;i+=3){
    const nx=solid.edges[i],nz=solid.edges[i+1];
    const distance=nx*x+nz*z+solid.edges[i+2],speed=nx*dx+nz*dz;
    if(Math.abs(speed)<1e-8){
      if(distance<0)return limit;
      continue;
    }
    const crossing=-distance/speed;
    if(speed>0)enter=Math.max(enter,crossing);
    else exit=Math.min(exit,crossing);
    if(enter>exit)return limit;
  }
  return enter;
}

/** Nine distances across the beam. The renderer interpolates between adjacent rays. */
export function roadBeamProfile(data:Float32Array,matrix:Float32Array,origin:V3,height:number,range:number,
  solids:readonly Solid[]):void {
  const horizontal=Math.hypot(matrix[0],matrix[2])||1;
  const fx=matrix[0]/horizontal,fz=matrix[2]/horizontal;
  data[0]=matrix[4];data[1]=matrix[5];data[2]=matrix[6];data[3]=height;
  const ray:V3=[0,matrix[1]/horizontal-roadBeamSlope,0];
  const obstacles:PreparedSolid[]=[];
  for(const entry of solids){
    const solid=prepareSolid(entry);
    const x=(solid.minX+solid.maxX)*.5-origin[0],z=(solid.minZ+solid.maxZ)*.5-origin[2];
    const rx=(solid.maxX-solid.minX)*.5,rz=(solid.maxZ-solid.minZ)*.5;
    const ahead=fx*x+fz*z,halfLength=Math.abs(fx)*rx+Math.abs(fz)*rz;
    if(ahead+halfLength<=0||ahead-halfLength>=range)continue;
    const lateral=Math.abs(-fz*x+fx*z),halfWidth=Math.abs(fz)*rx+Math.abs(fx)*rz;
    if(lateral-halfWidth>roadBeamSpread*Math.min(range,ahead+halfLength))continue;
    obstacles.push(solid);
  }
  for(let i=0;i<sampleCount;i++){
    const side=roadBeamSpread*(2*i/(sampleCount-1)-1);
    ray[0]=fx-fz*side;ray[2]=fz+fx*side;
    let limit=range;
    for(const solid of obstacles)limit=hitPrepared(solid,origin,ray,limit);
    data[4+i]=limit;
  }
  data[13]=roadBeamSpread;
  data[14]=0;
  data[15]=roadBeamTag;
}
