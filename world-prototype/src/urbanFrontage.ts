import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {Earthwork,Road,V3,XZ} from "./contracts.ts";
import {clamp,inside,polygonsOverlap,segment} from "./math.ts";
import type {TownModel} from "./townArchitecture.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

interface Lots {sites:TownSite[];walks:V3[][];foundations:Earthwork[]}

/** Built-to-street uses share the public footway. Houses, public campuses
 * and loading yards have their own frontage and yard programmes. */
export function usesStreetWall(site:TownSite,model:TownModel){
  const street=site.frontStreet??"";
  return !site.civicParcel&&(isCityStreet(street)||street.startsWith("town-"))&&
    (model.family==="residential"||!site.suburban&&
      (model.family==="office"||model.family==="tower"||model.family==="hotel"));
}

/** Fit a complete building parcel and its entrance against the actual block
 * edges. Adjacent developments use the same curb and doorway clearances. */
export function streetFrontage(district:string,urban:boolean,suburban:boolean,corners:{point:V3}[],streets:Road[],
  models:TownModel[],elevation:(x:number,z:number,street:Road)=>number,lots:Lots,streetClearance?:(x:number,z:number)=>number,
  naturalGround?:(x:number,z:number)=>number,maximumEntryGrade=.15,maxEarthwork=1.8){
  const polygon=corners.map(({point:p}):XZ=>[p[0],p[2]]),occupied:XZ[][]=[],reservations:XZ[][]=[];
  // Some catalogue houses have an occupied wing beyond the main frame.
  // Reserve the conservative rectangle around the complete ground plate.
  const extent=new Map<number,[number,number]>();
  function place(id:number,k:number,along:number,setback:number,point?:XZ){
    const model=models[id],a=corners[k].point,b=corners[(k+1)%corners.length].point;
    let size=extent.get(id);
    if(!size){
      size=[model.width/2,model.depth/2];
      for(const plate of model.envelope?.plates??[])for(const [u,v] of plate){
        size[0]=Math.max(size[0],Math.abs(u));size[1]=Math.max(size[1],Math.abs(v));
      }
      extent.set(id,size);
    }
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len;
    const yaw=Math.atan2(-ux,uz)-Math.atan2(model.exit[1],model.exit[0]);
    const depth=Math.abs(model.exit[0])*size[0]+Math.abs(model.exit[1])*size[1];
    const offset=streets[k].width/2+(urban?Math.max(cityWalkWidth(streets[k])+.85,setback):setback)+depth;
    const x=point?.[0]??a[0]+ux*along*len-uz*offset,z=point?.[1]??a[2]+uz*along*len+ux*offset;
    const site:TownSite={origin:[x,0,z],model:id,yaw};
    if(urban){site.frontStreet=streets[k].id;site.suburban=suburban;}
    const hw=size[0]+.85,hd=size[1]+.85;
    const lot=[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([u,v])=>sitePoint(site,u,v));
    if(lot.some(q=>!inside(q,polygon) || streetClearance&&streetClearance(...q)<1.1 || corners.some((c,j)=>{
      // A zero-width edge is a private side or rear boundary on a single-sided
      // street lot. Reserve its yard without allocating a second sidewalk.
      const road=streets[j],setback=road.width===0?1.2:road.width/2+(urban?cityWalkWidth(road)-.65:1.55);
      return segment(...q,c.point,corners[(j+1)%corners.length].point).distance<setback;
    })))return false;
    if(occupied.some(p=>polygonsOverlap(p,lot,.65))||reservations.some(p=>polygonsOverlap(p,lot)))return false;
    const entry=sitePoint(site,...model.entry),lead=sitePoint(site,model.entry[0]+model.exit[0]*.70,model.entry[1]+model.exit[1]*.70);
    const foot=segment(...lead,a,b),curb=streets[k].width/2+.9;
    const cx=a[0]+dx*foot.t-uz*curb,cz=a[2]+dz*foot.t+ux*curb;
    const approach=Math.hypot(cx-lead[0],cz-lead[1]);
    if(approach<.25 || foot.t<=.01 || foot.t>=.99)return false;
    const curbY=elevation(cx,cz,streets[k]);
    let y:number;
    if(naturalGround){
      // Survey the entire footprint and balance cut and fill. A doorway must
      // also meet the adjacent street without an abrupt drop across its path.
      let lowest=Infinity,highest=-Infinity;
      const across=Math.max(2,Math.ceil(2*hw/12)),back=Math.max(2,Math.ceil(2*hd/12));
      const rise=maximumEntryGrade*approach;
      for(let j=0;j<=back;j++)for(let i=0;i<=across;i++){
        const p=sitePoint(site,hw*(2*i/across-1),hd*(2*j/back-1)),h=naturalGround(p[0],p[1]);
        lowest=Math.min(lowest,h);highest=Math.max(highest,h);
        if(highest-lowest>2*maxEarthwork)return false;
      }
      const minLevel=Math.max(highest-maxEarthwork,curbY-rise);
      const maxLevel=Math.min(lowest+maxEarthwork,curbY+rise);
      if(minLevel>maxLevel)return false;
      y=clamp((lowest+highest)/2,minLevel,maxLevel);
    }else y=elevation(x,z,streets[k]);
    site.origin[1]=y-model.entryHeight+.10;
    const walk:V3[]=[[entry[0],y,entry[1]],[lead[0],y,lead[1]],[cx,curbY,cz]];
    lots.foundations.push({id:district+"-pad-"+lots.sites.length,kind:"pad",points:[[x,y,z]],halfWidth:hw,halfDepth:hd,yaw:-yaw,blend:2.2,operation:"cut-fill"});
    if(naturalGround)lots.foundations.push({id:district+"-entry-"+lots.sites.length,kind:"access",points:walk,
      halfWidth:1.35,blend:2,operation:"cut-fill"});
    occupied.push(lot);lots.sites.push(site);
    lots.walks.push(walk);
    return true;
  }
  // Survey two addresses as one architectural group. A rejected second
  // footprint must leave room for the ordinary subdivision of this block.
  function placePair(model:number,a:[number,number,number],b:[number,number,number]){
    const count=lots.sites.length,walks=lots.walks.length,pads=lots.foundations.length,boxes=occupied.length;
    if(!place(model,...a))return false;
    if(place(model,...b)){
      const p=lots.sites[count].origin,q=lots.sites[count+1].origin;
      if(Math.abs(p[1]-q[1])<3 && Math.hypot(p[0]-q[0],p[2]-q[2])>=30)return true;
    }
    lots.sites.length=count;lots.walks.length=walks;lots.foundations.length=pads;occupied.length=boxes;
    return false;
  }
  return {occupied,place,placePair,reserve:(area:XZ[])=>{reservations.push(area);}};
}

/** A planted court is admitted only where both the garden and its access
 * through the street frontage fit between the surrounding buildings. */
export function residentialCourt(center:XZ,corners:{point:V3}[],streets:Road[],lots:XZ[][],
  gardens:XZ[][],paving:XZ[][],trees:XZ[]){
  if(lots.length<3)return;
  const polygon=corners.map(({point:p}):XZ=>[p[0],p[2]]);
  if(!inside(center,polygon)||lots.some(lot=>inside(center,lot)))return;
  let clear=20;
  for(const loop of [polygon,...lots])for(let j=0;j<loop.length;j++){
    const a=loop[j],b=loop[(j+1)%loop.length];
    clear=Math.min(clear,segment(...center,[a[0],0,a[1]],[b[0],0,b[1]]).distance);
  }
  if(clear<6)return;
  for(let k=0;k<streets.length;k++){
    const a=corners[k].point,b=corners[(k+1)%corners.length].point;
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),back=streets[k].width/2+cityWalkWidth(streets[k]);
    for(const fraction of [.5,.3,.7,.16,.84]){
      const x=a[0]+dx*fraction-dz*back/len,z=a[2]+dz*fraction+dx*back/len;
      const run=Math.hypot(center[0]-x,center[1]-z),ux=(center[0]-x)/run,uz=(center[1]-z)/run;
      const path:XZ[]=[[x-uz*1.3,z+ux*1.3],[x+uz*1.3,z-ux*1.3],
        [center[0]+uz*1.3,center[1]-ux*1.3],[center[0]-uz*1.3,center[1]+ux*1.3]];
      if(lots.some(lot=>polygonsOverlap(lot,path,.4)))continue;
      // Two beds flank the path, which continues to the middle of the court.
      for(const side of [-1,1]){
        const size=clear*.26,offset=1.4+size;
        const at=(along:number,right:number):XZ=>[center[0]+along*ux-uz*right*side,center[1]+along*uz+ux*right*side];
        const bed=[at(-size,.9+size*.4),at(-size*.6,1.5),at(size*.7,1.5),at(size,2.0+size*.4),at(size*.7,offset+size),at(-size*.8,offset+size)];
        gardens.push(bed);trees.push(at(0,offset));
      }
      paving.push(path);return;
    }
  }
}
