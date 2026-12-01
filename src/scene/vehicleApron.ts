import type {BuildingPart,Rect} from './buildingData.ts';
/** A four-corner graded apron: both far corners match terrain, both near corners match the floor. */
export function vehicleApron(rect:Rect,width:number,depth:number,near:number,terrain:(x:number)=>number):BuildingPart[]{
 const a=[rect.x0,terrain(rect.x0),rect.z0],b=[rect.x1,terrain(rect.x1),rect.z0],c=[rect.x1,near,rect.z1],d=[rect.x0,near,rect.z1];
 return [[a,b,c],[a,c,d]].map(([a,b,c],i)=>{
  const ux=(b[0]-a[0])/1000,uz=(b[2]-a[2])/1000,vx=(c[0]-a[0])/1000,vz=(c[2]-a[2])/1000,uy=(b[1]-a[1])/1000,vy=(c[1]-a[1])/1000,det=ux*vz-uz*vx;
  return {id:'vehicle:approach:'+i,kind:'paving',variant:0,group:'yard',shape:'triFloor',basis:[ux,uz,vx,vz],slopeXZ:[(uy*vz-vy*uz)/det,(ux*vy-vx*uy)/det],size:[.001,.18,.001],center:[((a[0]+b[0]+c[0])/3-width/2)/1000,(a[1]+b[1]+c[1])/3000-.09,((a[2]+b[2]+c[2])/3-depth/2)/1000],tint:'#919995'};
 });
}
