import type {Earthwork,Road,V3,XZ} from "./contracts.ts";
import {clip} from "./excavationMesh.ts";
import {clamp,inside,mix,segment,smooth} from "./math.ts";
import type {Region} from "./region.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import type {TownModel} from "./townArchitecture.ts";
import {usesStreetWall} from "./urbanFrontage.ts";
import {planCurbTrees} from "./curbTrees.ts";
import type {BlockAlley} from "./blockGround.ts";
import {pulloutWidth} from "./capeSidewalk.ts";
import {packCityWalk,walkFromGrid} from "./cityWalkGrid.ts";
import {capeArrow,capeLaneAllows,capeLaneLayout,capeSolidApproach,capeStopBeforeCrossing} from "./capeRoadRules.ts";

export const CAPE_WALK_LIFT=.15;
export const CAPE_CURB_GUARD_DROP=.30;
export function isCityStreet(id:string){
  return id.startsWith("cape-")||id.startsWith("terraces-")||id.startsWith("east-")||id.startsWith("bay-")||id.startsWith("gardens-");
}
const lip=.20, asphalt=0, ramp=.055;
export function cityWalkWidth(road:Road){return road.sidewalkWidth??(road.width>=17?5.8:road.width>=10?4.6:3.2);}
export function cityCrossingStation(connectedWidths:number[],road:Road){
  return Math.min(Math.hypot(road.points[1][0]-road.points[0][0],road.points[1][2]-road.points[0][2])*.30,
    Math.max(3.15,...connectedWidths.map(w=>w*.5))+3.7);
}

type Approach=Pick<Arm,"road"|"dx"|"dz"|"length">;
export function cityApproachCrossing(arm:Approach,connected:Approach[]){
  if(connected.length<3 || !connected.some(a=>a.road.width>=10||a.road.markCentreLine))return;
  const heading=Math.atan2(arm.dz,arm.dx);
  const neighbors=connected.filter(a=>a.road!==arm.road).map(a=>({a,
    turn:(Math.atan2(a.dz,a.dx)-heading+2*Math.PI)%(2*Math.PI)})).sort((a,b)=>a.turn-b.turn);
  if(neighbors.length<2)return;
  const trim=(a:Approach,side:number)=>{
    const sn=side*(arm.dx*a.dz-arm.dz*a.dx),cs=arm.dx*a.dx+arm.dz*a.dz;
    return Math.abs(sn)>.03?Math.min(arm.length*.39,(a.road.width+arm.road.width*cs)/2/sn):0;
  };
  const distance=Math.max(cityCrossingStation(neighbors.map(n=>n.a.road.width),arm.road),
    3+trim(neighbors[0].a,1),3+trim(neighbors.at(-1)!.a,-1));
  if(distance+3<arm.length*.48)return distance;
}
export interface CivicBlock { corners:XZ[]; roads:string[]; beds:XZ[][];
  crossing?:{district:string;paths:{toe:XZ;landing:XZ}[]};
  publicView?:{kind:"square"|"passage"|"greenway";district:string;point:V3;ahead:V3} }
export function publicSpaceId(v:NonNullable<CivicBlock["publicView"]>){
  const city=v.kind!=="square"&&v.district.startsWith("terraces")?"terraces":v.district;
  return city+"-"+v.kind;
}
export interface Surface {kind:"curb"|"curbCap"|"walk"|"warning"|"forecourt"|"medianSoil"|"medianEdge"; polygon:XZ[]; x:number; z:number; h:number; gx:number; gz:number; surveyed?:boolean; continuous?:boolean; treeBed?:boolean}
export interface MedianLamp {point:XZ; normal:XZ}
interface Arm {road:Road; start:boolean; p:V3; dx:number; dz:number; length:number}
function lateral(a:XZ,b:XZ):XZ{return [a[0]+b[0],a[1]+b[1]];}
function area(p:XZ[]){let sum=0;for(let k=1;k<p.length-1;k++)
  sum+=(p[k][0]-p[0][0])*(p[k+1][1]-p[0][1])-(p[k][1]-p[0][1])*(p[k+1][0]-p[0][0]);return sum*.5;}
const convexQuad=(a:XZ,b:XZ,c:XZ,d:XZ)=>area([a,b,c])*area([a,c,d])>0&&area([b,c,d])*area([b,d,a])>0;
const straightSection=([a,...rest]:XZ[])=>{
  const b=rest.at(-1)!,dx=b[0]-a[0],dz=b[1]-a[1],length=dx*dx+dz*dz;
  return rest.every(([x,z])=>{
    const along=(x-a[0])*dx+(z-a[1])*dz;
    return Math.abs(dx*(z-a[1])-dz*(x-a[0]))<1e-6&&along>=-1e-6&&along<=length+1e-6;
  });
};

// Subtract a convex planting bed or building footprint. Each fragment remains
// convex so the same terrain-triangle drape can be used at every distance.
export function subtract(subject:XZ[],hole:XZ[],intersections?:XZ[][]){
  const out:XZ[][]=[];let remaining=subject;
  const sign=area(hole)>0?1:-1;
  let intersection=subject;
  for(let i=0;i<hole.length;i++){
    const a=hole[i],b=hole[(i+1)%hole.length],nx=(b[1]-a[1])*sign,nz=(a[0]-b[0])*sign;
    intersection=clip(intersection,nx,nz,a[0]*nx+a[1]*nz);
    if(intersection.length<3)return [subject];
  }
  if(Math.abs(area(intersection))<1e-8)return [subject];
  intersections?.push(intersection);
  for(let i=0;i<hole.length && remaining.length>2;i++){
    const a=hole[i],b=hole[(i+1)%hole.length],nx=(b[1]-a[1])*sign,nz=(a[0]-b[0])*sign,k=a[0]*nx+a[1]*nz;
    const outside=clip(remaining,-nx,-nz,-k);
    if(Math.abs(area(outside))>1.e-5)out.push(outside);
    remaining=clip(remaining,nx,nz,k);
  }
  return out;
}

/** Project each exposed street-facing wing onto the back of its sidewalk.
 * Recessed shop doors and stepped apartment wings share the same frontage.
 * Only the threshold apron is paved where a protected setback must remain. */
export function streetWallAprons(site:TownSite,model:TownModel,road:Road):Surface[]{
  if(!usesStreetWall(site,model)||!site.frontage||road.points.length<2)return [];
  const entrance=site.frontage.points.at(-1)!;
  let nearest=Infinity,index=1;
  for(let i=1;i<road.points.length;i++){
    const d=segment(entrance[0],entrance[2],road.points[i-1],road.points[i]).distance;
    if(d<nearest){index=i;nearest=d;}
  }
  const a=road.points[index-1],b=road.points[index],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
  if(length<.1)return [];
  const sx=dx/length,sz=dz/length,side=Math.sign((site.origin[2]-a[2])*sx-(site.origin[0]-a[0])*sz);
  const nx=-sz*side,nz=sx*side;
  const urban=isCityStreet(road.id)&&road.points.length===2;
  const edge=road.width/2+(urban?cityWalkWidth(road):1.7);
  const dist=([x,z]:XZ)=>(x-a[0])*nx+(z-a[2])*nz-edge;
  const w=model.width/2,d=model.depth/2;
  const plates=(model.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]])
    .map(plate=>plate.map(([u,v])=>sitePoint(site,u,v)));
  const strips:Surface[]=[];
  for(const plate of plates){
    const sign=Math.sign(area(plate));
    for(let j=0;j<plate.length;j++){
      const p=plate[j],q=plate[(j+1)%plate.length],u=q[0]-p[0],v=q[1]-p[1];
      if(sign*(u*nz-v*nx)<.45*Math.hypot(u,v))continue;
      const dp=dist(p),dq=dist(q);
      if(Math.min(dp,dq)<-.05||Math.max(dp,dq)<.015)continue;
      const reach=site.frontage.plantedSetback||Math.min(dp,dq)>8?2.4:Infinity;
      const project=(v:XZ,h:number):XZ=>[v[0]-nx*Math.min(h,reach),v[1]-nz*Math.min(h,reach)];
      const outline=[p,q,project(q,dq),project(p,dp)];
      let pieces=[clip(clip(outline,-sx,-sz,-a[0]*sx-a[2]*sz),sx,sz,b[0]*sx+b[2]*sz)];
      for(const hole of [...plates,...strips.map(s=>s.polygon)])pieces=pieces.flatMap(part=>part.length>=3?subtract(part,hole):[]);
      const connected=Math.max(dp,dq)<=reach,lip=connected?(urban?CAPE_WALK_LIFT:.071):.075;
      const grade=connected?(.075-lip)/Math.max(dp,dq):0;
      for(const part of pieces)if(Math.abs(area(part))>.005)strips.push({kind:"forecourt",polygon:part,
        x:a[0]+nx*edge,z:a[2]+nz*edge,h:lip,gx:nx*grade,gz:nz*grade});
    }
  }
  return strips;
}

function streetArms(roads:Road[]){
  const junctions=new Map<string,Arm[]>();
  // Shared district corners and tie-ins to the regional network can have a
  // different name from the city street whose sidewalk ends there.
  const urbanNodes=new Set<string>();
  for(const road of roads)if(isCityStreet(road.id) && road.points.length===2){
    urbanNodes.add(road.from);urbanNodes.add(road.to);
  }
  for(const road of roads){
    for(const start of [true,false]){
      const id=start?road.from:road.to;if(!urbanNodes.has(id) && !isCityStreet(id))continue;
      const p=start?road.points[0]:road.points.at(-1)!,q=start?road.points[1]:road.points.at(-2)!;
      const length=Math.hypot(q[0]-p[0],q[2]-p[2]);if(length<.1)continue;
      const arm={road,start,p,dx:(q[0]-p[0])/length,dz:(q[2]-p[2])/length,length};
      const list=junctions.get(id)??[];list.push(arm);junctions.set(id,list);
    }
  }
  for(const list of junctions.values()){
    list.sort((a,b)=>Math.atan2(a.dz,a.dx)-Math.atan2(b.dz,b.dx));
  }
  function corner(a:Arm,side:number,band:number|"back"):XZ{
    const list=junctions.get(a.start?a.road.from:a.road.to)!;
    const neighbor=list[(list.indexOf(a)+side+list.length)%list.length];
    const offset=({road,start}:Arm)=>{
      const width=start?road.width:road.boulevard?.taper?.endWidth??road.width;
      return width*.5+(isCityStreet(road.id)?(band==="back"?cityWalkWidth(road):band):0);
    };
    const n=offset(a),sn=side*(a.dx*neighbor.dz-a.dz*neighbor.dx),cs=a.dx*neighbor.dx+a.dz*neighbor.dz;
    const trim=Math.abs(sn)>1.e-7?(offset(neighbor)+n*cs)/sn:0;
    // Nearly collinear arms of different widths taper into one shared
    // cross-section instead of producing two offsets that overlap at the node.
    if(cs<-.85 && (Math.abs(sn)<.03 || Math.abs(trim)>Math.min(a.length,neighbor.length)*.35)){
      const other=offset(neighbor);
      return [a.p[0]+side*(neighbor.dz*other-a.dz*n)/2,a.p[2]+side*(a.dx*n-neighbor.dx*other)/2];
    }
    return [a.p[0]+trim*a.dx-side*a.dz*n,a.p[2]+trim*a.dz+side*a.dx*n];
  }
  return {junctions,corner};
}

/** The outer corner of a sidewalk can extend beyond both rounded roadbeds.
 * Support that short diagonal to keep the walking surface off the sloping verge. */
export function sidewalkCornerBeds(roads:Road[]):Earthwork[]{
  const {junctions,corner}=streetArms(roads),beds:Earthwork[]=[];
  for(const [id,arms] of junctions){
    if(arms.length!==2 || !arms.every(a=>isCityStreet(a.road.id)))continue;
    const [a,b]=arms,turn=a.dx*b.dz-a.dz*b.dx;
    if(Math.abs(turn)<.15)continue;
    const [x,z]=corner(a,-Math.sign(turn),"back"),dx=x-a.p[0],dz=z-a.p[2];
    const span=Math.hypot(dx,dz);
    if(span<1 || span>Math.min(a.length,b.length)*.4)continue;
    beds.push({id:id+"-sidewalk-corner",kind:"pad",points:[[(a.p[0]+x)/2,a.p[1],(a.p[2]+z)/2]],
      yaw:-Math.atan2(dz,dx),halfWidth:span/2+2,halfDepth:4.5,blend:10,operation:"cut-fill"});
  }
  return beds;
}

export function cityPavement(region:Pick<Region,"roads"|"sites"|"models"|"civicBlocks"|"streetFixtures"|"regionalRoutes">
  & Partial<Pick<Region,"trees"|"walks"|"furniture">>,alleys:BlockAlley[]=[],
  ground?:(x:number,z:number)=>number,gradeUnsurveyed=true){
  const surfaces:Surface[]=[],markings:XZ[][]=[],laneDashes:XZ[][]=[],carriageways:XZ[][]=[],medians:XZ[][]=[];
  const curbFaces:V3[][]=[];
  const curbJoints:V3[][]=[];
  const curbWallSides=new Map<V3[],{higherSide:number;roadContact:boolean}>();
  const curbDrops:{lower:[V3,V3];upper:[V3,V3];inward:XZ}[]=[];
  const sidewalkBacks:{road:string;edge:[V3,V3];towardLots:XZ}[]=[];
  const terrainCovers:XZ[][]=[];
  const medianPlanting:XZ[]=[],medianTrees:XZ[]=[],medianLamps:MedianLamp[]=[];
  const curbTrees=planCurbTrees(region,alleys);
  const stairTrees=new Set<XZ>();
  let treeOpenings:XZ[][]=[];
  let drivewayOpenings:XZ[][]=[];
  let surveyed=false,continuous=false,recordCover=false;
  const roads=region.roads.filter(r=>isCityStreet(r.id) && r.points.length===2);
  const byRoad=new Map<string,[Arm,Arm]>(),{junctions,corner}=streetArms(region.roads);
  type Return = {span:number;edge:XZ[];cap:XZ[]};
  const returns=new Map<Arm,Map<number,Return>>();
  function canRound({road}:Arm){
    return !!ground&&isCityStreet(road.id)&&road.points.length===2&&!road.bridges?.length&&!road.tunnels?.length&&
      (gradeUnsurveyed||road.courtSidewalk===0||
        road.surveyedSidewalk&&road.id.startsWith("cape-core-")&&!road.id.startsWith("cape-core-station-"));
  }
  for(const list of junctions.values()){
    if(list.length<3)continue;
    for(let i=0;i<list.length;i++){
      const a=list[i],b=list[(i+1)%list.length];
      if(!canRound(a)||!canRound(b))continue;
      const cross=a.dx*b.dz-a.dz*b.dx,dot=a.dx*b.dx+a.dz*b.dz;
      if(cross<.72||dot<-.45)continue;
      const vertex=corner(a,1,0);
      const reach=(arm:Arm)=>{
        const station=(vertex[0]-arm.p[0])*arm.dx+(vertex[1]-arm.p[2])*arm.dz;
        const crossing=cityApproachCrossing(arm,list);
        const {boulevard,pullout}=arm.road;
        const changes=[boulevard?.taper,pullout].flatMap(band=>band?[arm.start?band.start:arm.length-band.end]:[]);
        return Math.min(arm.length*.24,(crossing??Infinity)-1.5,...changes)-station;
      };
      const tangent=(1+dot)/cross;
      const radius=Math.min(a.road.width>=10||b.road.width>=10?3.1:2.55,reach(a)/tangent,reach(b)/tangent);
      if(radius<1.25)continue;
      const span=radius*tangent;
      const center:XZ=[vertex[0]+span*a.dx-radius*a.dz,vertex[1]+span*a.dz+radius*a.dx];
      const sweep=Math.atan2(cross,-dot),heading=Math.atan2(-a.dx,a.dz);
      const count=10;
      const arc=(r:number)=>Array.from({length:count+1},(_,j)=>{
        const t=heading-j*sweep/count;
        return [center[0]+Math.cos(t)*r,center[1]+Math.sin(t)*r] as XZ;
      });
      const edge=arc(radius),cap=arc(radius-lip);
      // These explicit endpoints also close the seam with unequal-width streets.
      edge[0]=[vertex[0]+a.dx*span,vertex[1]+a.dz*span];
      edge[count]=[vertex[0]+b.dx*span,vertex[1]+b.dz*span];
      cap[0]=[edge[0][0]-a.dz*lip,edge[0][1]+a.dx*lip];
      cap[count]=[edge[count][0]+b.dz*lip,edge[count][1]-b.dx*lip];
      for(let j=0;j<count;j++)carriageways.push([vertex,edge[j],edge[j+1]]);
      for(const [arm,side,left] of [[a,1,true],[b,-1,false]] as const){
        const half=(p:XZ[])=>left?p.slice(0,count/2+1).reverse():p.slice(count/2);
        const sections=returns.get(arm)??new Map<number,Return>();
        sections.set(side,{span,edge:half(edge),cap:half(cap)});
        returns.set(arm,sections);
      }
    }
  }
  const drives=new Map<string,{p:XZ;half:number}[]>();
  for(const lane of alleys)if(lane.kind==="service"){
    for(const [id,p] of [[lane.startRoad,lane.from],[lane.endRoad,lane.to]] as const){
      if(!id)continue;
      const entries=drives.get(id)??[];entries.push({p,half:lane.width/2+.2});drives.set(id,entries);
    }
  }
  for(const road of roads){
    const start=junctions.get(road.from)!.find(a=>a.road===road)!;
    const end=junctions.get(road.to)!.find(a=>a.road===road)!;
    byRoad.set(road.id,[start,end]);
  }
  function add(kind:Surface["kind"],p:XZ[],h:number,gx=0,gz=0,x=p[0][0],z=p[0][1]){
    if(Math.abs(area(p))<=.00001)return;
    if(recordCover)terrainCovers.push(p);
    let pieces=[p];
    if(kind==="walk"||kind==="warning")for(const bed of treeOpenings){
      const soil:XZ[][]=[];
      pieces=pieces.flatMap(part=>subtract(part,bed,continuous?soil:undefined));
      // The tree pit is a depression in this exact sidewalk plane. Each piece
      // of the opening owns a soil cap at the same grade as the adjacent slab.
      for(const polygon of soil)surfaces.push({kind:"medianSoil",treeBed:true,polygon,h:h-.055,gx,gz,x,z,surveyed,continuous});
    }
    if(kind==="walk"||kind==="curb"||kind==="curbCap")for(const outline of drivewayOpenings)
      pieces=pieces.flatMap(part=>subtract(part,outline));
    for(const polygon of pieces)surfaces.push({kind,polygon,h,gx,gz,x,z,surveyed,continuous});
  }
  function tri(kind:Surface["kind"],a:XZ,b:XZ,c:XZ,ha:number,hb:number,hc:number){
    const u=b[0]-a[0],v=b[1]-a[1],w=c[0]-a[0],y=c[1]-a[1],det=u*y-v*w;
    if(Math.abs(det)<1.e-5)return;
    add(kind,[a,b,c],ha,((hb-ha)*y-(hc-ha)*v)/det,(u*(hc-ha)-w*(hb-ha))/det);
  }
  function band(kind:Surface["kind"],a:XZ,b:XZ,c:XZ,d:XZ,ha:number,hb:number,hc:number,hd:number){
    if(ha===hb && hb===hc && hc===hd&&convexQuad(a,b,c,d))
      add(kind,[a,b,c,d],ha);
    else {tri(kind,a,b,c,ha,hb,hc);tri(kind,a,c,d,ha,hc,hd);}
  }
  const civic=new Set<typeof region.sites[number]>();
  for(const block of region.civicBlocks??[]){
    const inner=block.roads.map((id,i)=>{
      const [a,b]=byRoad.get(id)!;
      const p=block.corners[i],start=Math.hypot(a.p[0]-p[0],a.p[2]-p[1])<.1;
      return corner(start?a:b,1,"back");
    });
    const center=inner.reduce<XZ>((c,p)=>lateral(c,[p[0]/inner.length,p[1]/inner.length]),[0,0]);
    const holes=block.beds.slice();
    for(const site of region.sites){
      if(!site.frontStreet || !inside([site.origin[0],site.origin[2]],inner))continue;
      const m=region.models[site.model],hw=m.width/2,hd=m.depth/2;
      // The landmark stands on three narrow wings. Removing its bounding
      // rectangle used to leave more than a hectare of grass inside the plaza.
      const plates=m.envelope?.plates??[[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]] as XZ[]];
      holes.push(...plates.map(plate=>plate.map(([u,v])=>sitePoint(site,u,v))));
      civic.add(site);
    }
    for(let i=0;i<inner.length;i++){
      let parts=[[center,inner[i],inner[(i+1)%inner.length]]];
      for(const hole of holes)parts=parts.flatMap(p=>subtract(p,hole));
      for(const p of parts)add("forecourt",p,CAPE_WALK_LIFT);
    }
  }
  // Between two streets the kerb mitres define one common junction face.
  // A circular cap on a wide approach used to protrude into the opposite
  // pavement at a T intersection.
  for(const list of junctions.values()){
    // A junction with no city street is owned by its own road renderer.
    // Ground-draped kerb mitres would create pavement below flyover forks.
    if(!list.some(({road})=>byRoad.has(road.id)))continue;
    const corners=list.map(a=>corner(a,1,0));
    if(corners.length>2 && Math.abs(area(corners))>.01)carriageways.push(corners);
  }
  const controlled=new Set((region.streetFixtures?.signals??[]).map(s=>s.roadId+"/"+s.junction));
  const cape=new Map(region.streetFixtures?.capeApproaches?.map(a=>[a.roadId+"/"+a.junction,a]));
  const bayCollector=new Set(region.regionalRoutes?.find(route=>route.id==="bay-approach")?.roadIds);
  for(const road of roads){
    const [a,b]=byRoad.get(road.id)!;
    const pos=(u:number,v:number):XZ=>[a.p[0]+a.dx*u-a.dz*v,a.p[2]+a.dz*u+a.dx*v];
    const taper=road.boulevard?.taper;
    const widthAt=(at:number)=>{
      if(!taper)return road.width;
      const f=Math.max(0,Math.min(1,(at-taper.start)/(taper.end-taper.start)));
      return road.width+(taper.endWidth-road.width)*f;
    };
    let edges=[corner(a,1,0),corner(a,-1,0)];
    for(const at of taper?[taper.start,taper.end,Infinity]:[Infinity]){
      const next=at===Infinity?[corner(b,-1,0),corner(b,1,0)]:
        [pos(at,widthAt(at)/2),pos(at,-widthAt(at)/2)];
      carriageways.push([edges[0],next[0],next[1],edges[1]]);
      edges=next;
    }
    const crossings=[a,b].flatMap(arm=>{
      const group=junctions.get(arm.start?road.from:road.to)!;
      const distance=cityApproachCrossing(arm,group);
      return distance===undefined?[]:[arm.start?distance:a.length-distance];
    });
    const bay=road.pullout;
    const bayStations=bay?[bay.start,bay.start+bay.taper,bay.end-bay.taper,bay.end]:[];
    const bayWidth=(at:number)=>bay?pulloutWidth(road,at,bay.side):0;
    if(bay){
      const edge=bay.side*road.width/2;
      for(let i=1;i<bayStations.length;i++){
        const u=bayStations[i-1],v=bayStations[i];
        const polygon=[pos(u,edge),pos(v,edge),pos(v,edge+bay.side*bayWidth(v)),pos(u,edge+bay.side*bayWidth(u))];
        carriageways.push(polygon.filter((p,j)=>!polygon.slice(0,j).some(q=>q[0]===p[0]&&q[1]===p[1])));
      }
      if(bay.parking){
        const [start,end]=bayStations.slice(1,3);
        const inside=edge-bay.side*.55,outside=edge+bay.side*(bay.width-.1);
        for(let u=start;u<=end+.01;u+=6){
          const v=Math.min(u,end-.08);
          laneDashes.push([pos(v,inside),pos(v+.08,inside),pos(v+.08,outside),pos(v,outside)]);
          if(u+6<=end+.01)laneDashes.push([pos(u+.20,inside),pos(u+5.8,inside),
            pos(u+5.8,inside+bay.side*.08),pos(u+.20,inside+bay.side*.08)]);
        }
      }else for(let u=bay.start+4;u+2.3<bay.end-4;u+=5.1)
        markings.push([pos(u,edge-.075),pos(u+2.3,edge-.075),pos(u+2.3,edge+.075),pos(u,edge+.075)]);
    }
    const divided=!!road.boulevard||road.width>=17&&a.length>49;
    const capeApproach=(arm:Arm)=>cape.get(road.id+"/"+(arm.start?road.from:road.to));
    const solidRange=(arm:Arm)=>{
      const approach=capeApproach(arm);
      if(!approach||capeLaneLayout(road,arm.start).divider===undefined)return;
      const near=approach.crossing+capeStopBeforeCrossing,far=near+capeSolidApproach;
      return arm.start?[near,far]:[a.length-far,a.length-near];
    };
    const solids=[solidRange(a),solidRange(b)];
    let medianEnd=0;
    if(divided){
      const half=road.boulevard?road.boulevard.medianWidth/2:Math.min(1.55,(road.width-13)/2);
      const start=Math.max(15,...crossings.filter(s=>s<a.length/2).map(s=>s+4.2));
      const end=Math.min(taper?taper.start+4:a.length-15,...crossings.filter(s=>s>=a.length/2).map(s=>s-4.2));
      if(end-start>(taper?5:11)){
        medianEnd=end;
        const outline=(inset:number)=>{
          const h=half-inset,u=start+inset,v=end-inset;
          return [[u,0],[u+.35*h,-.76*h],[u+h,-h],[v-h,-h],[v-.35*h,-.76*h],[v,0],
            [v-.35*h,.76*h],[v-h,h],[u+h,h],[u+.35*h,.76*h]].map(([x,y])=>pos(x,y));
        };
        const rim=outline(0),soil=outline(.22);
        medians.push(rim);add("medianSoil",soil,.17);
        if(road.boulevard && end-start>=26){
          const stations:number[]=[];
          const count=Math.floor((end-start)/16);
          for(let i=0;i<count;i++){
            const u=start+(i+.5)*(end-start)/count;
            stations.push(u);medianTrees.push(pos(u,0));
          }
          for(let i=1;i<stations.length;i+=2)
            medianLamps.push({point:pos((stations[i-1]+stations[i])/2,0),normal:[-a.dz,a.dx]});
        }else for(let u=start+4;u<=end-4;u+=4.3)medianPlanting.push(pos(u,.16*Math.sin(u)));
        for(let i=0;i<rim.length;i++){const j=(i+1)%rim.length;
          band("medianEdge",rim[i],rim[j],soil[j],soil[i],0,0,.17,.17);
        }
      }
    }
    if(road.width>=10||road.markCentreLine||bayCollector.has(road.id))for(let u=16;u<a.length-14;u+=road.markCentreLine?8:12){
      if(crossings.some(s=>Math.abs(s-(u+1.5))<5))continue;
      const centred=taper&&u>=medianEnd+1;
      if(!divided||centred)laneDashes.push([pos(u,-.08),pos(u+3,-.08),pos(u+3,.08),pos(u,.08)]);
      if(divided&&(!taper||u+3<taper.start+(taper.end-taper.start)*.6)){
        const offset=(at:number)=>road.boulevard?(widthAt(at)+road.boulevard.medianWidth)/4:road.width*.25+.72;
        for(const side of [-1,1]){
          const solid=solids[side<0?0:1];
          if(solid&&u<solid[1]&&u+3>solid[0])continue;
          const v=side*offset(u),w=side*offset(u+3);
          laneDashes.push([pos(u,v-.08),pos(u+3,w-.08),pos(u+3,w+.08),pos(u,v+.08)]);
        }
      }
    }
    for(const station of crossings)for(let v=-road.width*.5+.34;v<road.width*.5-.58;v+=1.05)
      markings.push([pos(station-1.45,v),pos(station+1.45,v),pos(station+1.45,v+.51),pos(station-1.45,v+.51)]);
    for(const arm of [a,b]){
      const approach=capeApproach(arm);
      if(approach){
        const {inner,outer,divider}=capeLaneLayout(road,arm.start);
        const bar=approach.crossing+capeStopBeforeCrossing;
        const local=(u:number,v:number)=>pos(arm.start?u:a.length-u,(arm.start?-1:1)*v);
        const stripe=(u:number,w:number,v:number,q:number)=>[local(u,v),local(w,v),local(w,q),local(u,q)];
        if(approach.control==="signal"||approach.control==="stop")
          markings.push(stripe(bar-.20,bar+.20,inner+.16,outer-.22));
        if(approach.control==="yield"){
          const step=(outer-inner-.40)/Math.max(3,Math.floor((outer-inner)/.7));
          for(let v=inner+.20;v+step<=outer-.19;v+=step)
            markings.push([local(bar-.23,v),local(bar-.23,v+step*.77),local(bar+.48,v+step*.385)]);
        }
        if(divider!==undefined){
          const end=Math.min(bar+capeSolidApproach,a.length*.48);
          if(end>bar){
            laneDashes.push(stripe(bar,end,divider-.085,divider+.085));
            laneDashes.push(stripe(bar,end,inner+.06,inner+.17),stripe(bar,end,outer-.26,outer-.15));
          }
          for(const [side,v] of [["left",(inner+divider)/2],["right",(divider+outer)/2]] as const){
            const allowed=approach.turns.filter(turn=>capeLaneAllows(side,turn));
            if(bar+7<a.length*.5)
              for(const arrow of capeArrow(allowed))markings.push(arrow.map(([u,z])=>local(bar+5.4-u,v+z)));
          }
        }
        continue;
      }
      if(!controlled.has(road.id+"/"+(arm.start?road.from:road.to)))continue;
      const crossing=crossings.find(u=>arm.start?u<a.length/2:u>a.length/2);
      if(crossing===undefined)continue;
      const u=crossing+(arm.start?3:-3),side=arm.start?-1:1;
      markings.push([pos(u,side*.22),pos(u+.40,side*.22),pos(u+.40,side*(road.width/2-.24)),pos(u,side*(road.width/2-.24))]);
    }
    const driveways=road.driveways??(road.driveway?[road.driveway]:[]);
    drivewayOpenings=driveways.flatMap(d=>d.footprints);
    const dy=b.p[1]-a.p[1],grade=dy/a.length;
    for(const side of [-1,1]){
      const court=road.courtSidewalk===0||side===road.courtSidewalk;
      const lane=cityWalkWidth(road);
      const existingSurvey=court||road.surveyedSidewalk&&road.id.startsWith("cape-core-")&&!road.id.startsWith("cape-core-station-");
      const curbGround=(gradeUnsurveyed||existingSurvey)&&!road.bridges?.length&&!road.tunnels?.length?ground:undefined;
      surveyed=!!road.surveyedSidewalk||court||!!curbGround;
      treeOpenings=(curbTrees.bedsByRoad.get(road.id)??[]).filter(b=>b.side===side).map(b=>b.polygon);
      if(!curbGround)for(const polygon of treeOpenings){
        const from=surfaces.length;
        if(surveyed)add("medianSoil",polygon,a.p[1]+CAPE_WALK_LIFT-.018,a.dx*grade,a.dz*grade,a.p[0],a.p[2]);
        else add("medianSoil",polygon,CAPE_WALK_LIFT-.018);
        for(let i=from;i<surfaces.length;i++)surfaces[i].treeBed=true;
      }
      // A continuous curb is depressed at the crossing. Use an additional
      // transverse section beyond the ramp so the through pedestrian route stays level.
      const widths=curbGround?[0,lip,.45,Math.min(2.28,lane-.16),lane]:[0,lip,1.65,lane];
      const edge=(arm:Arm,side:number)=>widths.map(w=>corner(arm,side,w===lane?"back":w));
      let previous=edge(a,side);
      const finish=edge(b,-side);
      const station=(p:XZ)=>(p[0]-a.p[0])*a.dx+(p[1]-a.p[2])*a.dz;
      const begin=Math.max(...previous.map(station)),end=Math.min(...finish.map(station));
      // Transverse sections start beyond the mitre on an oblique corner.
      const depressions=crossings.map(station=>({station,half:1.45}));
      const courtMouths:{lo:number;hi:number;edges?:[V3,V3][]}[]=[];
      for(const driveway of driveways){
        if(side*((driveway.mouth[1]-a.p[2])*a.dx-(driveway.mouth[0]-a.p[0])*a.dz)<=0)continue;
        if(road.courtSidewalk===0){
          const u=station(driveway.mouth),half=driveway.width/2;
          const edgeAt=([[x,,z]]:[V3,V3])=>station([x,z]);
          const edges=driveway.shoulders&&[...driveway.shoulders].sort((a,b)=>edgeAt(a)-edgeAt(b));
          courtMouths.push({lo:u-half,hi:u+half,edges});
        }else depressions.push({station:station(driveway.mouth),half:driveway.width/2});
      }
      for(const drive of drives.get(road.id)??[]){
        if(side*((drive.p[1]-a.p[2])*a.dx-(drive.p[0]-a.p[0])*a.dz)>0)
          depressions.push({station:station(drive.p),half:drive.half});
      }
      const heightAt=(distance:number)=>a.p[1]+distance*grade;
      const edgeBreaks=[...(bay?.side===side?bayStations:[]),...(taper?[taper.start,taper.end]:[])];
      if(curbGround){
        // The curb stations anchor the zebras. Ease the longer inner mitre into
        // that stationing, so both faces share one corner even on a steep block.
        const first=previous,last=finish.slice(),from=station(first[0]),to=station(last[0]);
        const settle=Math.min((to-from)*.49,Math.max(3,2.4*Math.max(begin-from,to-end)));
        const straight=(at:number,i:number)=>{
          const s=at+(station(first[i])-from)*clamp(1-(at-from)/settle,0,1)+
            (station(last[i])-to)*clamp(1-(to-at)/settle,0,1);
          const w=widths[i],widen=bay?.side===side?bayWidth(s):0;
          const offset=bay?.parking&&w>.45?w-widen*(w-.45)/(lane-.45):w;
          return pos(s,side*(widthAt(s)/2+offset+widen));
        };
        const startReturn=returns.get(a)?.get(side),endReturn=returns.get(b)?.get(-side);
        const profiled=(at:number,i:number):XZ=>{
          const d0=at-from,d1=to-at;
          const curve=startReturn&&d0<=startReturn.span?startReturn:endReturn&&d1<=endReturn.span?endReturn:undefined;
          if(!curve)return straight(at,i);
          const first=curve===startReturn,approach=first?d0:d1;
          const t=clamp(approach/curve.span,0,1),k=t*(curve.edge.length-1);
          const index=Math.min(curve.edge.length-2,Math.floor(k)),f=k-index;
          const sample=(p:XZ[]):XZ=>[mix(p[index][0],p[index+1][0],f),mix(p[index][1],p[index+1][1],f)];
          if(i===0)return sample(curve.edge);
          const boundary=first?from:to,sign=first?1:-1;
          const tangent=straight(boundary+sign*curve.span,1),cap=sample(curve.cap),tip=curve.cap.at(-1)!;
          cap[0]+=(tangent[0]-tip[0])*t;cap[1]+=(tangent[1]-tip[1])*t;
          if(i===1)return cap;
          const back=straight(at,widths.length-1),u=(widths[i]-lip)/(lane-lip);
          return [mix(cap[0],back[0],u),mix(cap[1],back[1],u)];
        };
        if(startReturn)previous=widths.map((_,i)=>profiled(from,i));
        if(endReturn)for(let i=0;i<finish.length;i++)finish[i]=profiled(to,i);
        const drops=depressions.map(({station,half},i)=>{
          const lo=Math.max(from+2.0,station-half),hi=Math.min(to-2.0,station+half);
          return {lo,hi,first:Math.max(from,lo-2.25),last:Math.min(to,hi+2.25),zebra:i<crossings.length};
        }).filter(({lo,hi})=>lo<hi);
        const roadHeight=(at:number)=>curbGround(...profiled(at,0));
        const cornerA=curbGround(...previous[0]),cornerB=curbGround(...finish[0]);
        const average=(at:number)=>{
          const sample=(delta:number)=>roadHeight(clamp(at+delta,from,to));
          return (sample(-5)+2*sample(-2.5)+3*sample(0)+2*sample(2.5)+sample(5))/9;
        };
        const followFormation=road.surveyedSidewalk&&road.id.startsWith("cape-core-")&&!road.id.startsWith("cape-core-station-")&&!court;
        const pathHeight=followFormation?average:heightAt;
        const tie=Math.min(court?9:15,(to-from)/2),correctionA=cornerA-pathHeight(from),correctionB=cornerB-pathHeight(to);
        const level=(at:number)=>pathHeight(at)+correctionA*(1-smooth((at-from)/tie))+correctionB*(1-smooth((to-at)/tie))+CAPE_WALK_LIFT;
        const crossingTies=court?[]:drops.map(d=>{
          const middle=(d.lo+d.hi)/2;
          const edge=Array.from({length:5},(_,i)=>roadHeight(mix(d.lo,d.hi,i/4))).sort((a,b)=>a-b)[2];
          const limit=Math.max(.12,Math.abs(grade)+.035);
          const slope=clamp((roadHeight(d.hi)-roadHeight(d.lo))/(d.hi-d.lo),-limit,limit);
          const difference=Math.abs(level(middle)-edge-CAPE_WALK_LIFT);
          // A recessed or raised asphalt edge must not twist the corner slab.
          // Ease the whole walk toward the curb before forming the short ramp.
          const lead=clamp(2+7*difference,3,14);
          return {...d,begin:Math.max(from,d.first-lead),end:Math.min(to,d.last+lead),middle,edge,slope};
        });
        const gradeAt=(at:number)=>{
          const base=level(at);
          let weight=0,top=base;
          for(const {first,last,begin,end,middle,edge,slope} of crossingTies){
            const factor=at<=from||at>=to?0:at<first?smooth(clamp((at-begin)/Math.max(.001,first-begin),0,1)):
              at>last?smooth(clamp((end-at)/Math.max(.001,end-last),0,1)):1;
            if(factor<=weight)continue;
            weight=factor;
            top=mix(base,edge+(at-middle)*slope+CAPE_WALK_LIFT,weight);
          }
          return top;
        };
        const apronTie=2.25;
        let stairs:{start:number;end:number;from:number;rise:number;step:number;count:number}|undefined;
        if(!court&&!bay&&!taper&&lane>=3.3&&Math.abs(grade)>.12&&to-from>28){
          const clear=[from+8,...crossingTies.flatMap(({begin,end})=>[begin,end])
            .filter(s=>s>from+8&&s<to-8),to-8].sort((a,b)=>a-b);
          const spans=clear.slice(1).map((hi,i)=>[clear[i],hi]).filter(([lo,hi])=>
            hi-lo>=8&&!crossingTies.some(d=>d.begin<hi&&d.end>lo))
            .sort(([lo,hi],[a,b])=>(b-a)-(hi-lo));
          for(const [lo,hi] of spans){
            const middle=(lo+hi)/2,half=Math.min(6,(hi-lo)/2),start=middle-half,end=middle+half;
            const from=level(start),rise=level(end)-from,count=Math.ceil(Math.abs(rise)/.155);
            if(Math.abs(rise)<(end-start)*.115||[.25,.5,.75].some(f=>Math.abs(level(mix(start,end,f))-mix(from,from+rise,f))>.12))continue;
            stairs={start,end,from,rise,step:(end-start)/count,count};
            break;
          }
        }
        if(stairs){
          const beds=curbTrees.bedsByRoad.get(road.id)??[];
          const clear=beds.filter(bed=>{
            if(bed.side!==side||station(bed.center)<stairs!.start-1.6||station(bed.center)>stairs!.end+1.6)return true;
            stairTrees.add(bed.center);
            return false;
          });
          curbTrees.bedsByRoad.set(road.id,clear);
          treeOpenings=clear.filter(bed=>bed.side===side).map(bed=>bed.polygon);
        }
        const section=(points:XZ[],at:number)=>{
          const roadY=curbGround(...points[0]);
          const lowered=at===from||at===to?0:Math.max(0,...drops.map(({lo,hi,first,last})=>
            at<lo?clamp((at-first)/Math.max(.001,lo-first),0,1):
            at>hi?clamp((last-at)/Math.max(.001,last-hi),0,1):1));
          const top=gradeAt(at),toe=top+(roadY-top)*lowered;
          const cap=Math.max(roadY,toe+.018*(1-lowered)),heights=[cap,toe,lowered?toe:top,top,top];
          const mouth=courtMouths.find(({lo,hi,edges})=>edges&&at>=lo-apronTie&&at<=hi+apronTie);
          if(mouth){
            const low=at<(mouth.lo+mouth.hi)/2,[p,q]=mouth.edges![low?0:1];
            const weight=1-clamp(Math.abs(at-(low?mouth.lo:mouth.hi))/apronTie,0,1);
            const rampHeights=points.map(([x,z],i)=>mix(heights[i],segment(x,z,p,q).height,weight));
            return {roadY,heights:rampHeights,shaped:true};
          }
          return {roadY,heights,shaped:!!lowered};
        };
        const wall=(p:XZ,q:XZ,y0:number,y1:number,h0:number,h1:number,highSide:number,embed:number)=>{
          if(Math.max(h0-y0,h1-y1)<.002)return;
          const vertices:V3[]=[[p[0],y0,p[1]],[q[0],y1,q[1]],[q[0],h1,q[1]],[p[0],h0,p[1]]];
          curbFaces.push(vertices);
          curbWallSides.set(vertices,{higherSide:highSide,roadContact:embed>0});
          if(Math.max(h0-y0,h1-y1)<CAPE_CURB_GUARD_DROP+embed)return;
          const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);
          if(len<.001)return;
          curbDrops.push({lower:[[p[0],y0+embed,p[1]],[q[0],y1+embed,q[1]]],
            upper:[[p[0],h0,p[1]],[q[0],h1,q[1]]],inward:[-dz/len*highSide,dx/len*highSide]});
        };
        const count=Math.ceil((to-from)/(followFormation||court?3.2:9.5));
        const risers=stairs?Array.from({length:stairs.count},(_,i)=>stairs!.start+(i+.5)*stairs!.step):[];
        const arcStations=(curve:Return|undefined,origin:number,sign:number)=>curve?.edge.slice(1).map(
          (_,i)=>origin+sign*curve.span*(i+1)/(curve.edge.length-1))??[];
        const stations=[...Array.from({length:Math.max(0,count-1)},(_,i)=>from+(i+1)*(to-from)/count),
          ...arcStations(startReturn,from,1),...arcStations(endReturn,to,-1),
          from+settle,to-settle,from+tie,to-tie,...edgeBreaks,...drops.flatMap(({lo,hi,first,last})=>[first,lo,hi,last]),
          ...crossingTies.flatMap(({begin,first,last,end})=>[begin,(begin+first)/2,(last+end)/2,end]),
          ...(stairs?[stairs.start,...risers,stairs.end]:[]),
          ...courtMouths.flatMap(({lo,hi})=>[lo-apronTie,lo,hi,hi+apronTie])]
          .filter(s=>s>from+.0001&&s<to-.0001).sort((x,y)=>x-y).filter((s,i,all)=>!i||s-all[i-1]>.0001);
        continuous=true;
        // Driveway aprons may lower the curb. The public walk behind them stays continuous.
        const openings=drivewayOpenings;
        if(road.courtSidewalk!==0)drivewayOpenings=[];
        let prior=from,start=section(previous,from);
        for(const at of [...stations,to]){
          const next=at===to?finish:widths.map((_,i)=>profiled(at,i));
          const end=section(next,at),middle=(prior+at)/2;
          if(courtMouths.some(({lo,hi})=>middle>lo&&middle<hi)){
            previous=next;prior=at;start=end;
            continue;
          }
          const warning=drops.some(({lo,hi,zebra})=>zebra&&middle>lo&&middle<hi);
          const perimeter=[previous[0],next[0],next[4],previous[4]] as const;
          // A straight strip needs one mask. A mitre that folds or fans out
          // must use the actual slab faces to seal its corners.
          recordCover=!(convexQuad(...perimeter)&&straightSection(previous)&&straightSection(next));
          if(!recordCover)terrainCovers.push([...perimeter]);
          const [h0,h1,,,h4]=start.heights,[j0,j1,,,j4]=end.heights;
          sidewalkBacks.push({road:road.id,edge:[[previous[4][0],h4,previous[4][1]],[next[4][0],j4,next[4][1]]],
            towardLots:[-a.dz*side,a.dx*side]});
          const tread=stairs&&middle>stairs.start&&middle<stairs.end?
            stairs.from+stairs.rise*Math.round((middle-stairs.start)/stairs.step)/stairs.count:undefined;
          band("curbCap",previous[0],next[0],next[1],previous[1],h0,j0,j0,h0);
          const jointSpacing=1.65;
          for(let seam=Math.ceil(prior/jointSpacing)*jointSpacing;seam<at;seam+=jointSpacing){
            const point=(u:number,i:number):V3=>{
              const t=clamp((u-prior)/(at-prior),0,1);
              return [mix(previous[i][0],next[i][0],t),mix(h0,j0,t)+.005,mix(previous[i][1],next[i][1],t)];
            };
            const lo=seam-.009,hi=seam+.009;
            curbJoints.push([point(lo,0),point(hi,0),point(hi,1),point(lo,1)]);
          }
          wall(previous[0],next[0],start.roadY-.08,end.roadY-.08,h0,j0,side,.08);
          wall(previous[1],next[1],tread??h1,tread??j1,h0,j0,-side,0);
          if(tread!==undefined){
            const frac=(1.70-lip)/(lane-lip);
            const split=(points:XZ[]):XZ=>[mix(points[1][0],points[4][0],frac),mix(points[1][1],points[4][1],frac)];
            const left=split(previous),right=split(next);
            add("walk",[previous[1],next[1],right,left],tread);
            band("walk",left,right,next[4],previous[4],h4,j4,j4,h4);
          }else if(start.shaped||end.shaped){
            for(let i=1;i<4;i++)band(warning&&i===1?"warning":"walk",previous[i],next[i],next[i+1],previous[i+1],
              start.heights[i],end.heights[i],end.heights[i+1],start.heights[i+1]);
          }else band("walk",previous[1],next[1],next[4],previous[4],h4,j4,j4,h4);
          previous=next;prior=at;start=end;
        }
        drivewayOpenings=openings;continuous=false;recordCover=false;
        continue;
      }
      const heights=(level:number,rise:number)=>[asphalt+level,rise+level,CAPE_WALK_LIFT+level,CAPE_WALK_LIFT+level];
      let previousH=heights(surveyed?a.p[1]:0,CAPE_WALK_LIFT);
      const transition=surveyed?[Math.max(begin+1,10),Math.min(end-1,a.length-10)]:[];
      const rampRun=1.4;
      const breaks=[...transition,...edgeBreaks,
        ...depressions.flatMap(({station:s,half})=>[s-half-rampRun,s-half,s+half,s+half+rampRun])]
        .filter(s=>s>begin && s<end).sort((x,y)=>x-y).filter((s,i,all)=>!i||s-all[i-1]>.0001);
      for(const at of [...breaks,Infinity]){
        const widen=bay?.side===side?bayWidth(at):0;
        const next=at===Infinity?finish:widths.map(w=>pos(at,side*(widthAt(at)/2+w+(bay?.parking&&w===lane?0:widen))));
        const delta=Math.min(...depressions.map(({station,half})=>Math.abs(station-at)-half));
        const height=at===Infinity?CAPE_WALK_LIFT:ramp+(CAPE_WALK_LIFT-ramp)*Math.min(1,Math.max(0,delta/1.4));
        const level=surveyed?at===Infinity?b.p[1]:heightAt(at):0;
        const hs=heights(level,height);
        for(let j=0;j<widths.length-1;j++)band(j?"walk":"curb",previous[j],next[j],next[j+1],previous[j+1],
          previousH[j],hs[j],hs[j+1],previousH[j+1]);
        previous=next;previousH=hs;
      }
    }
    surveyed=false;
    drivewayOpenings=[];
  }
  // Each frontage has one owner. Wide commercial aprons meet the facade.
  // A recessed door keeps a narrow walk inside its own frontage rectangle.
  const addresses=new Map(region.roads.map(r=>[r.id,r]));
  for(const site of region.sites){
    const model=region.models[site.model],road=addresses.get(site.frontStreet??"");
    // Surveyed civic parcels already own their approach and foundation
    // paving. Draping a second forecourt over them brings back the raw grade.
    if(site.civicParcel&&road?.surveyedSidewalk)continue;
    if(road&&usesStreetWall(site,model)&&site.frontage){
      if(!civic.has(site))surfaces.push(...streetWallAprons(site,model,road));
      continue;
    }
    if(site.frontage&&site.suburban)continue;
    const a=site.frontStreet?byRoad.get(site.frontStreet)?.[0]:undefined;
    if(!a)continue;
    const m=region.models[site.model],entry=sitePoint(site,...m.entry);
    const side=Math.sign((entry[1]-a.p[2])*a.dx-(entry[0]-a.p[0])*a.dz);
    const nx=-a.dz*side,nz=a.dx*side;
    const depth=(Math.abs(m.exit[0])*m.width+Math.abs(m.exit[1])*m.depth)/2;
    const face=(site.origin[0]-a.p[0])*nx+(site.origin[2]-a.p[2])*nz-depth;
    const edge=a.road.width*.5+cityWalkWidth(a.road);
    if(!civic.has(site)){
      const u=(site.origin[0]-a.p[0])*a.dx+(site.origin[2]-a.p[2])*a.dz;
      const e=(entry[0]-a.p[0])*a.dx+(entry[1]-a.p[2])*a.dz;
      const span=((Math.abs(m.exit[1])*m.width+Math.abs(m.exit[0])*m.depth)/2);
      const start=site.suburban?e-1.05:u-span,end=site.suburban?e+1.05:u+span;
      const pos=(s:number,d:number):XZ=>[a.p[0]+a.dx*s+nx*d,a.p[2]+a.dz*s+nz*d];
      const inner=site.frontage?.plantedSetback?Math.max(edge,face-2.4):edge;
      const apronLift=site.frontage?.plantedSetback ? .074 : CAPE_WALK_LIFT;
      if(face>inner+.01)band("forecourt",pos(start,inner),pos(end,inner),pos(end,face),pos(start,face),
        apronLift,apronLift,.074,.074);
    }
    const door=(entry[0]-a.p[0])*nx+(entry[1]-a.p[2])*nz;
    if(!site.frontage&&door-face>.01){
      const dx=a.dx*.97,dz=a.dz*.97;
      const reach=door-face;
      add("forecourt",[[entry[0]-dx,entry[1]-dz],[entry[0]+dx,entry[1]+dz],
        [entry[0]+dx-nx*reach,entry[1]+dz-nz*reach],[entry[0]-dx-nx*reach,entry[1]-dz-nz*reach]],.074);
    }
  }
  const soil=surfaces.filter(p=>p.treeBed);
  for(const [tree,center] of curbTrees.placements)
    if(center&&stairTrees.has(center))curbTrees.placements.set(tree,null);
  if(ground&&soil.length){
    const absolute=walkFromGrid(packCityWalk(soil.filter(p=>p.surveyed)),true);
    const draped=walkFromGrid(packCityWalk(soil.filter(p=>!p.surveyed)),true);
    curbTrees.soilHeights=new Map();
    for(const beds of curbTrees.bedsByRoad.values())for(const {center} of beds){
      const height=absolute(...center),lift=draped(...center);
      if(height||lift)curbTrees.soilHeights.set(center,height||ground(...center)+lift);
    }
  }
  return {surfaces,markings,laneDashes,carriageways,medians,medianPlanting,medianTrees,medianLamps,curbTrees,curbFaces,curbJoints,curbWallSides,curbDrops,sidewalkBacks,terrainCovers};
}

export function cityPatchLift(s:Surface,x:number,z:number){return s.h+(x-s.x)*s.gx+(z-s.z)*s.gz;}
export function cityWalkingSurface(surfaces:Surface[]){
  const cells=new Map<string,Surface[]>();
  for(const s of surfaces){
    const xs=s.polygon.map(p=>p[0]/24),zs=s.polygon.map(p=>p[1]/24);
    for(let z=Math.floor(Math.min(...zs));z<=Math.floor(Math.max(...zs));z++)
      for(let x=Math.floor(Math.min(...xs));x<=Math.floor(Math.max(...xs));x++){
        const key=x+","+z,items=cells.get(key)??[];items.push(s);cells.set(key,items);
      }
  }
  return (x:number,z:number)=>{
    for(const p of cells.get(Math.floor(x/24)+","+Math.floor(z/24))??[])
      if(!p.surveyed&&inside([x,z],p.polygon))return cityPatchLift(p,x,z);
    return 0;
  };
}
