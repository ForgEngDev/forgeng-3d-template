import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3,XZ} from "./contracts.ts";
import {segment} from "./math.ts";
import type {Region} from "./region.ts";
import type {Terrain} from "./terrain.ts";
import type {CanalReach} from "./urbanTransit.ts";

export interface Spill {outline:XZ[];up:number;down:number}
export interface DrainageBranch {source:V3;open:V3[];conduit:V3[];outlet:V3;apron:Spill}
export interface Drainage {branches:DrainageBranch[];inlets:{grate:V3;mouth:V3}[]}
export function midpoint(a:XZ,b:XZ,y:number):V3{return [(a[0]+b[0])/2,y,(a[1]+b[1])/2];}
/** The water is translucent. Close the surveyed excavation with two submerged
 * slab triangles, including where the oblique banks form a trapezoid. */
export function channelInvert(parts:BuildingPart[],id:string,{outline,up,down}:Spill,depth:number){
  const stage=[up,down,down,up];
  for(const tri of [[0,1,2],[0,2,3]]){
    const [i,j,k]=tri;
    const a=outline[i],b=outline[j],c=outline[k];
    const ux=b[0]-a[0],uz=b[1]-a[1],vx=c[0]-a[0],vz=c[1]-a[1],det=ux*vz-vx*uz;
    if(Math.abs(det)<1e-6)continue;
    const dy=stage[j]-stage[i],ey=stage[k]-stage[i];
    parts.push({id,kind:"paving",variant:0,shape:"triFloor",size:[1,.30,1],
      center:[(a[0]+b[0]+c[0])/3,(stage[i]+stage[j]+stage[k])/3-depth-.15,(a[1]+b[1]+c[1])/3],
      basis:det>0?[ux,uz,vx,vz]:[vx,vz,ux,uz],slopeXZ:[(dy*vz-ey*uz)/det,(ey*ux-dy*vx)/det],tint:"#686c66"});
  }
}
function endOf(r:CanalReach,right:boolean){
  const a=r.outline;return right?midpoint(a[1],a[2],r.level):midpoint(a[0],a[3],r.level);
}
function centre(r:CanalReach){
  const a=endOf(r,false),b=endOf(r,true);return midpoint([a[0],a[2]],[b[0],b[2]],r.level);
}
interface SiteBound {x:number;z:number;radius:number}
interface StreetSpan {a:V3;b:V3;width:number}
function outfall(start:V3,t:Terrain,sites:SiteBound[],roads:StreetSpan[]){
  const sea=t.settings.water, candidates:{d:number;dx:number;dz:number}[]=[];
  const [x,level,z]=start;
  if(level<sea+.9)return;
  for(let angle=0;angle<80;angle++){
    const dx=Math.cos(angle*Math.PI/40),dz=Math.sin(angle*Math.PI/40);
    for(let d=16;d<1400;d+=16){
      const px=x+d*dx,pz=z+d*dz;
      if(t.base(px,pz)>sea-.9||t.landscape.coreCoastDistance(px,pz)>-2)continue;
      if(t.base(px+48*dx,pz+48*dz)>sea-.5)break;
      candidates.push({d,dx,dz});break;
    }
  }
  for(const {d,dx,dz} of candidates.sort((a,b)=>a.d-b.d)){
    const pos=(s:number,h:number):V3=>[x+s*dx,h,z+s*dz];
    const surface=(s:number)=>t.surface(x+s*dx,z+s*dz);
    let mouth=d+12;
    if(surface(mouth)>sea-.25)continue;
    while(mouth>4&&surface(mouth-2)<sea-.25)mouth-=2;
    let portal=mouth-2;
    while(portal>8&&surface(portal)<sea+2.9)portal-=2;
    if(portal<12||mouth-portal>56)continue;
    const toe=pos(mouth,sea+.018),face=pos(portal,sea+.34);
    // The buried easement clears foundations. Only the short exposed spillway
    // needs to avoid crossings; water mains may pass below streets.
    if(sites.some(p=>segment(p.x,p.z,start,toe).distance<p.radius+3))continue;
    let clear=true;
    for(let s=portal;s<=mouth&&clear;s+=2){
      const p=pos(s,0);
      clear=!roads.some(r=>segment(p[0],p[2],r.a,r.b).distance<r.width/2+2.7);
    }
    if(!clear)continue;
    const first=level-.35,conduit:V3[]=[pos(0,first)],steps=Math.ceil(portal/8);
    let previous=first;
    for(let i=1;i<steps;i++){
      const s=portal*i/steps;
      const design=first+(face[1]-first)*s/portal;
      const h=Math.min(design,surface(s)-2.35,previous-.003*portal/steps);
      if(h<face[1]+.003*(portal-s)){clear=false;break;}
      conduit.push(pos(s,h));previous=h;
    }
    if(!clear)continue;
    conduit.push(face);
    const corner=(p:V3,offset:number):XZ=>[p[0]-dz*offset,p[2]+dx*offset];
    const apron:Spill={outline:[corner(face,-1.15),corner(toe,-2.05),corner(toe,2.05),corner(face,1.15)],up:face[1],down:toe[1]};
    return {conduit,outlet:toe,apron};
  }
}

/** A drain is long enough to be read at street level. Its opening sits in the
 * bank above normal basin water. Grilles, mouths and pipes share coordinates. */
export function gutterInlet(r:CanalReach,t:Terrain,parts:BuildingPart[]){
  const [a,b,width]=r.bridges[0],[[nx,nz],[ex,ez]]=r.outline;
  const tangent=Math.atan2(ez-nz,ex-nx),dx=Math.cos(tangent),dz=Math.sin(tangent);
  const cross=Math.atan2(b[2]-a[2],b[0]-a[0]),sx=Math.cos(cross),sz=Math.sin(cross);
  const gx=a[0]+.16*(b[0]-a[0])+(width/2-.58)*dx,gz=a[2]+.16*(b[2]-a[2])+(width/2-.58)*dz;
  const grate:V3=[gx,t.surface(gx,gz)+.035,gz];
  const mx=nx+.14*(ex-nx)+sx*.54,mz=nz+.14*(ez-nz)+sz*.54;
  const mouth:V3=[mx,Math.min(r.level+.58,t.surface(mx,mz)-.75),mz];
  if(grate[1]<mouth[1]+.6)return;
  const box=(id:string,center:V3,size:V3,yaw:number,tint:string)=>parts.push({id:"storm-"+id,kind:"paving",center,size,yaw,tint,variant:0});
  box("gutter",grate,[1.45,.035,.53],cross,"#313a39");
  for(const f of [-.52,-.26,0,.26,.52])
    box("grate",[gx+sx*f,grate[1]+.025,gz+sz*f],[.065,.026,.52],cross,"#939895");
  box("inlet-mouth",mouth,[1.25,.72,.17],tangent,"#273733");
  for(const f of [-.51,-.26,0,.26,.51])
    box("inlet-screen",[mx+dx*f+sx*.12,mouth[1],mz+dz*f+sz*.12],[.055,.70,.065],tangent,"#8a9289");
  box("inlet-lintel",[mx,mouth[1]+.43,mz],[1.50,.18,.35],tangent,"#aaa99d");
  return {grate,mouth};
}

function furnishOutlet({apron,conduit}:DrainageBranch,t:Terrain,parts:BuildingPart[]){
  channelInvert(parts,"storm-outfall-invert",apron,.13);
  const p=conduit.at(-1)!,q=midpoint(apron.outline[1],apron.outline[2],apron.down);
  const yaw=Math.atan2(q[2]-p[2],q[0]-p[0]),dx=Math.cos(yaw),dz=Math.sin(yaw);
  const at=(along:number,across:number,y:number):V3=>[p[0]+dx*along-dz*across,y,p[2]+dz*along+dx*across];
  const box=(name:string,center:V3,size:V3,angle:number,tint:string,slope=0)=>
    parts.push({id:"storm-outfall-"+name,kind:"paving",variant:0,center,size,yaw:angle,tint,shearYx:slope});
  const h=p[1],top=Math.max(h+1.7,t.surface(p[0],p[2])+.18);
  box("throat",at(.03,0,h+.6),[.14,1.2,2.25],yaw,"#273530");
  box("lintel",at(0,0,(top+h+1.2)/2),[1.35,top-h-1.2,3.35],yaw,"#918e83");
  for(const side of [-1,1]){
    box("jamb",at(0,side*1.35,h+.62),[1.35,1.50,.40],yaw,"#949187");
    const a=apron.outline[side<0?0:3],b=apron.outline[side<0?1:2];
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const h0=top-.16,h1=Math.max(apron.down+.12,t.surface(...b)+.13);
    const depth=h0-h+.6;
    box("wing",[(a[0]+b[0])/2,(h0+h1-depth)/2,(a[1]+b[1])/2],
      [length,depth,.34],Math.atan2(b[1]-a[1],b[0]-a[0]),"#929386",(h1-h0)/length);
  }
}

export function connectStormDrainage(r:Region,t:Terrain){
  const transit=r.transit;if(!transit?.reaches.length)return;
  const {reaches}=transit,parts=r.furniture;
  const peak=reaches.reduce((best,reach,i)=>reach.level>reaches[best].level?i:best,0);
  const bounds=r.sites.map(s=>({x:s.origin[0],z:s.origin[2],radius:Math.hypot(r.models[s.model].width,r.models[s.model].depth)/2}));
  const spans=r.roads.flatMap(road=>road.points.slice(1).map((b,i)=>({a:road.points[i],b,width:road.width})));
  const branches:DrainageBranch[]=[];
  for(const direction of [-1,1]){
    const ordered=direction<0?reaches.slice(0,peak+1).reverse():reaches.slice(peak);
    const terminal=endOf(ordered.at(-1)!,direction>0);
    const nearby=bounds.filter(p=>Math.hypot(p.x-terminal[0],p.z-terminal[2])<1450+p.radius);
    const streets=spans.filter(p=>segment(terminal[0],terminal[2],p.a,p.b).distance<1470);
    const exit=outfall(terminal,t,nearby,streets);if(!exit)continue;
    const open=[centre(ordered[0])];
    for(const [i,reach] of ordered.entries()){
      if(i){const at=open.at(-1)!;open.push([at[0],reach.level,at[2]]);}
      open.push(endOf(reach,direction>0));
    }
    const branch={source:open[0],open,...exit};
    furnishOutlet(branch,t,parts);branches.push(branch);
  }
  if(!branches.length)return;
  const inlets=reaches.flatMap(reach=>{const inlet=gutterInlet(reach,t,parts);return inlet?[inlet]:[];});
  transit.drainage={branches,inlets};
}
