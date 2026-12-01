import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {Road,V3,XZ} from "./contracts.ts";
import type {TownModel} from "./townArchitecture.ts";

export interface TownSite {
  origin:V3; yaw:number; model:number; frontStreet?:string; suburban?:boolean; civicParcel?:string;
  frontage?:{points:V3[];width:number;sidewalkEdge?:[V3,V3];plantedSetback?:boolean};
}
export function sitePoint(site:TownSite,x:number,z:number):XZ {
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  return [site.origin[0]+c*x-s*z,site.origin[2]+s*x+c*z];
}
export function localPoint(site:TownSite,x:number,z:number):XZ {
  const dx=x-site.origin[0],dz=z-site.origin[2],c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  return [dx*c+dz*s,dz*c-dx*s];
}
export function sitePart(site:TownSite,p:BuildingPart):BuildingPart{
  const [x,z]=sitePoint(site,p.center[0],p.center[2]);
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw),b=p.basis;
  return {...p,center:[x,p.center[1]+site.origin[1],z],yaw:(p.yaw??0)+site.yaw,
    basis:b?[c*b[0]-s*b[1],s*b[0]+c*b[1],c*b[2]-s*b[3],s*b[2]+c*b[3]]:undefined};
}

// Junctions follow a bent high street. The lanes on either side end at different stations.
const knots:XZ[][]=[
  [[-170,-107],[-61,-116],[54,-98],[158,-71]],
  [[-156,-40],[-55,-52],[48,-29],[164,-13]],
  [[-146,28],[-76,21],[43,44],[168,62]],
  [[-117,103],[-55,105],[55,117],[145,137]],
];
// One block can hold a street wall, several courtyard wings, or a single public square.
// Entries use normalized block coordinates and a rotation relative to the frontage.
type Lot=[number,number,number,number];
const blocks:Lot[][]=[
  [[0,.29,.26,0],[1,.74,.28,180],[2,.20,.73,90],[0,.63,.74,180]],
  [[4,.16,.29,90],[3,.54,.24,180],[7,.74,.76,0]],
  [[1,.23,.28,0],[0,.66,.28,180],[2,.77,.64,90]],
  [[2,.24,.26,90],[0,.65,.24,0],[1,.65,.72,180]],
  [[6,.21,.31,0],[4,.22,.77,90],[5,.73,.58,180]],
  [[3,.29,.30,0],[4,.81,.30,90],[7,.62,.77,180]],
  [[2,.23,.29,90],[1,.72,.28,0],[2,.53,.79,180]],
  [[0,.28,.23,0],[1,.80,.24,180],[2,.21,.73,-90],[0,.63,.77,180]],
  [[8,.55,.57,0],[4,.15,.28,90],[2,.80,.22,-90]],
];
export function townPlan(center:V3,models:TownModel[]){
  const [cx,cy,cz]=center;
  const node=(i:number,j:number):V3=>[cx+knots[j][i][0],cy,cz+knots[j][i][1]];
  const junction=(i:number,j:number)=>'town-'+i+'-'+j;
  const roads:Road[]=[],sites:TownSite[]=[],walks:V3[][]=[],plazas:XZ[][]=[], markings:XZ[][]=[],gardens:XZ[][]=[],trees:XZ[]=[];
  const furniture:BuildingPart[]=[];
  function street(i:number,j:number,di:number,dj:number,width:number){
    const a=node(i,j),b=node(i+di,j+dj),main=di===1&&j===1;
    const road={id:junction(i,j)+(di?"-east":"-south"),from:junction(i,j),to:junction(i+di,j+dj),points:[a,b],width,maxGrade:0};
    roads.push(road);
    const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
    const pt=(u:number,v:number):XZ=>[a[0]+ux*u-uz*v,a[2]+uz*u+ux*v];
    const stripe=(u:number,v:number,l:number,w:number)=>markings.push([pt(u,v),pt(u+l,v),pt(u+l,v+w),pt(u,v+w)]);
    if(main){
      for(let k=14;k<length-16;k+=10) stripe(k,-.075,3,.15);
      for(const k of [8,length-11]) for(let v=-width/2+.7;v<width/2-.5;v+=1) stripe(k,v,2.8,.43);
    }
    if(main || di && j===2) for(let k=12;k<length-9;k+=13){
      for(const side of [-1,1]){
        const v=side*(width/2+2);
        trees.push(pt(k,v));
        gardens.push([pt(k-2.1,v-.85),pt(k+2.1,v-.85),pt(k+2.1,v+.85),pt(k-2.1,v+.85)]);
      }
    }
  }
  for(let j=0;j<4;j++) for(let i=0;i<4;i++){
    if(i<3) street(i,j,1,0,j===1?11:j===2?7:5.6);
    if(j<3) street(i,j,0,1,i===2?7:5.5);
  }
  for(let j=0;j<3;j++) for(let i=0;i<3;i++){
    const a=node(i,j),b=node(i+1,j),c=node(i+1,j+1),d=node(i,j+1);
    const at=(u:number,v:number):XZ=>[0,2].map(k=>(1-v)*(a[k]*(1-u)+b[k]*u)+v*(d[k]*(1-u)+c[k]*u)) as XZ;
    const angle=Math.atan2(b[2]-a[2],b[0]-a[0]);
    for(const [m,u,v,degrees] of blocks[j*3+i]){
      const [x,z]=at(u,v);
      sites.push({model:m,origin:[x,cy-.19,z],yaw:angle+degrees*Math.PI/180});
    }
    const rectangle=(u:number,v:number,u1:number,v1:number)=>[at(u,v),at(u1,v),at(u1,v1),at(u,v1)];
    if(j===1&&i>0 || j===2&&i===2){
      plazas.push(rectangle(.035,.055,.964,.946));
      // Stone seats and tree islands give the square edges at walking height.
      gardens.push(rectangle(.32,.097,.69,.149));
      for(const u of [.35,.49,.63]){
        const [x,z]=at(u,.12);
        trees.push([x,z]);
        furniture.push({id:"stone-seat",kind:"paving",variant:0,size:[3.2,.46,.65],
          center:[x,cy+.23,z+1.8],yaw:angle,tint:"#b9afa0"});
      }
    } else {
      plazas.push(rectangle(.045,.075,.955,.41));
      if(j===0 || i===0) plazas.push(rectangle(.055,.60,.94,.915));
    }
  }
  const blocked=(x:number,z:number,owner:TownSite)=>sites.some(s=>{
    if(s===owner)return false;
    const [u,v]=localPoint(s,x,z),m=models[s.model];
    return Math.abs(u)<m.width/2+.8 && Math.abs(v)<m.depth/2+.8;
  });
  for(const site of sites){
    const m=models[site.model],entry=sitePoint(site,...m.entry);
    const lead=sitePoint(site,m.entry[0]+2*m.exit[0],m.entry[1]+2*m.exit[1]);
    let best=Infinity,endpoint=lead;
    for(const r of roads){
      const [a,b]=r.points, dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      const t=Math.max(.05,Math.min(.95,((lead[0]-a[0])*dx+(lead[1]-a[2])*dz)/(len*len)));
      const x=a[0]+dx*t,z=a[2]+dz*t,dist=Math.hypot(x-lead[0],z-lead[1]);
      const end:XZ=[x+(lead[0]-x)*(r.width/2+1)/dist,z+(lead[1]-z)*(r.width/2+1)/dist];
      const [u,v]=localPoint(site,...end);
      if((u-m.entry[0])*m.exit[0]+(v-m.entry[1])*m.exit[1]<-1)continue;
      let clear=true;
      for(let s=0;s<1;s+=2/dist) if(blocked(lead[0]+s*(end[0]-lead[0]),lead[1]+s*(end[1]-lead[1]),site)){clear=false;break;}
      if(clear && dist<best){best=dist;endpoint=end;}
    }
    walks.push([entry,lead,endpoint].map(([x,z]):V3=>[x,cy,z]));
  }
  return {roads,sites,walks,plazas,markings,gardens,trees,furniture,node,junction};
}
