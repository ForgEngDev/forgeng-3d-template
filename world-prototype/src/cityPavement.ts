import type {Earthwork,Road,V3,XZ} from "./contracts.ts";
import {clip} from "./excavationMesh.ts";
import {inside,segment} from "./math.ts";
import type {Region} from "./region.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import type {TownModel} from "./townArchitecture.ts";
import {usesStreetWall} from "./urbanFrontage.ts";
import {planCurbTrees} from "./curbTrees.ts";
import type {BlockAlley} from "./blockGround.ts";

export const CAPE_WALK_LIFT=.15;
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
export interface Surface {kind:"curb"|"walk"|"forecourt"|"medianSoil"|"medianEdge"; polygon:XZ[]; x:number; z:number; h:number; gx:number; gz:number; surveyed?:boolean}
export interface MedianLamp {point:XZ; normal:XZ}
interface Arm {road:Road; start:boolean; p:V3; dx:number; dz:number; length:number}
function lateral(a:XZ,b:XZ):XZ{return [a[0]+b[0],a[1]+b[1]];}
function area(p:XZ[]){let sum=0;for(let k=1;k<p.length-1;k++)
  sum+=(p[k][0]-p[0][0])*(p[k+1][1]-p[0][1])-(p[k][1]-p[0][1])*(p[k+1][0]-p[0][0]);return sum*.5;}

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
  & Partial<Pick<Region,"trees"|"walks"|"furniture">>,alleys:BlockAlley[]=[]){
  const surfaces:Surface[]=[],markings:XZ[][]=[],laneDashes:XZ[][]=[],carriageways:XZ[][]=[],medians:XZ[][]=[];
  const medianPlanting:XZ[]=[],medianTrees:XZ[]=[],medianLamps:MedianLamp[]=[];
  const curbTrees=planCurbTrees(region,alleys);
  let treeOpenings:XZ[][]=[];
  let drivewayOpenings:XZ[][]=[];
  let surveyed=false;
  const roads=region.roads.filter(r=>isCityStreet(r.id) && r.points.length===2);
  const byRoad=new Map<string,[Arm,Arm]>(),{junctions,corner}=streetArms(region.roads);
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
    let pieces=[p];
    if(kind==="walk")for(const bed of treeOpenings)pieces=pieces.flatMap(part=>subtract(part,bed));
    if(kind==="walk"||kind==="curb")for(const outline of drivewayOpenings)
      pieces=pieces.flatMap(part=>subtract(part,outline));
    for(const polygon of pieces)surfaces.push({kind,polygon,h,gx,gz,x,z,surveyed});
  }
  function tri(kind:Surface["kind"],a:XZ,b:XZ,c:XZ,ha:number,hb:number,hc:number){
    const u=b[0]-a[0],v=b[1]-a[1],w=c[0]-a[0],y=c[1]-a[1],det=u*y-v*w;
    if(Math.abs(det)<1.e-5)return;
    add(kind,[a,b,c],ha,((hb-ha)*y-(hc-ha)*v)/det,(u*(hc-ha)-w*(hb-ha))/det);
  }
  function band(kind:Surface["kind"],a:XZ,b:XZ,c:XZ,d:XZ,ha:number,hb:number,hc:number,hd:number){
    if(ha===hb && hb===hc && hc===hd)add(kind,[a,b,c,d],ha);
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
    const bayWidth=(at:number)=>bay?bay.width*Math.max(0,Math.min(1,
      (at-bay.start)/bay.taper,(bay.end-at)/bay.taper)):0;
    if(bay){
      const edge=bay.side*road.width/2;
      for(let i=1;i<bayStations.length;i++){
        const u=bayStations[i-1],v=bayStations[i];
        const polygon=[pos(u,edge),pos(v,edge),pos(v,edge+bay.side*bayWidth(v)),pos(u,edge+bay.side*bayWidth(u))];
        carriageways.push(polygon.filter((p,j)=>!polygon.slice(0,j).some(q=>q[0]===p[0]&&q[1]===p[1])));
      }
      for(let u=bay.start+4;u+2.3<bay.end-4;u+=5.1)
        markings.push([pos(u,edge-.075),pos(u+2.3,edge-.075),pos(u+2.3,edge+.075),pos(u,edge+.075)]);
    }
    const divided=!!road.boulevard||road.width>=17&&a.length>49;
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
          const v=side*offset(u),w=side*offset(u+3);
          laneDashes.push([pos(u,v-.08),pos(u+3,w-.08),pos(u+3,w+.08),pos(u,v+.08)]);
        }
      }
    }
    for(const station of crossings)for(let v=-road.width*.5+.34;v<road.width*.5-.58;v+=1.05)
      markings.push([pos(station-1.45,v),pos(station+1.45,v),pos(station+1.45,v+.51),pos(station-1.45,v+.51)]);
    for(const arm of [a,b]){
      if(!controlled.has(road.id+"/"+(arm.start?road.from:road.to)))continue;
      const crossing=crossings.find(u=>arm.start?u<a.length/2:u>a.length/2);
      if(crossing===undefined)continue;
      const u=crossing+(arm.start?3:-3),side=arm.start?-1:1;
      markings.push([pos(u,side*.22),pos(u+.40,side*.22),pos(u+.40,side*(road.width/2-.24)),pos(u,side*(road.width/2-.24))]);
    }
    surveyed=!!road.surveyedSidewalk;
    const driveways=road.driveways??(road.driveway?[road.driveway]:[]);
    drivewayOpenings=driveways.flatMap(d=>d.footprints);
    const dy=b.p[1]-a.p[1],grade=dy/a.length;
    for(const side of [-1,1]){
      const lane=cityWalkWidth(road);
      treeOpenings=(curbTrees.bedsByRoad.get(road.id)??[]).filter(b=>b.side===side).map(b=>b.polygon);
      for(const polygon of treeOpenings){
        if(surveyed)add("medianSoil",polygon,a.p[1]+CAPE_WALK_LIFT-.018,a.dx*grade,a.dz*grade,a.p[0],a.p[2]);
        else add("medianSoil",polygon,CAPE_WALK_LIFT-.018);
      }
      // A continuous curb is depressed at the crossing. Use an additional
      // transverse section beyond the ramp so the through pedestrian route stays level.
      const widths=[0,lip,1.65,lane];
      const edge=(arm:Arm,side:number)=>widths.map(w=>corner(arm,side,w===lane?"back":w));
      let previous=edge(a,side),previousH=[asphalt,CAPE_WALK_LIFT,CAPE_WALK_LIFT,CAPE_WALK_LIFT];
      const finish=edge(b,-side);
      const station=(p:XZ)=>(p[0]-a.p[0])*a.dx+(p[1]-a.p[2])*a.dz;
      const begin=Math.max(...previous.map(station)),end=Math.min(...finish.map(station));
      // Transverse sections start beyond the mitre on an oblique corner.
      const depressions=crossings.map(station=>({station,half:1.45}));
      for(const driveway of driveways){
        if(side*((driveway.mouth[1]-a.p[2])*a.dx-(driveway.mouth[0]-a.p[0])*a.dz)>0)
          depressions.push({station:station(driveway.mouth),half:driveway.width/2});
      }
      for(const drive of drives.get(road.id)??[]){
        if(side*((drive.p[1]-a.p[2])*a.dx-(drive.p[0]-a.p[0])*a.dz)>0)
          depressions.push({station:station(drive.p),half:drive.half});
      }
      const heightAt=(distance:number)=>a.p[1]+distance*grade;
      if(surveyed)previousH=previousH.map(h=>a.p[1]+h);
      const transition=surveyed?[Math.max(begin+1,10),Math.min(end-1,a.length-10)]:[];
      const edgeBreaks=[...(bay?.side===side?bayStations:[]),...(taper?[taper.start,taper.end]:[])];
      const breaks=[...new Set([...transition,...edgeBreaks,...depressions.flatMap(({station:s,half})=>[s-half-1.4,s-half,s+half,s+half+1.4])])]
        .filter(s=>s>begin && s<end).sort((x,y)=>x-y);
      for(const at of [...breaks,Infinity]){
        const widen=bay?.side===side?bayWidth(at):0;
        const next=at===Infinity?finish:widths.map(w=>pos(at,side*(widthAt(at)/2+w+widen)));
        const delta=Math.min(...depressions.map(({station,half})=>Math.abs(station-at)-half));
        const height=at===Infinity?CAPE_WALK_LIFT:ramp+(CAPE_WALK_LIFT-ramp)*Math.min(1,Math.max(0,delta/1.4));
        const level=surveyed?at===Infinity?b.p[1]:heightAt(at):0;
        const hs=[asphalt,height,CAPE_WALK_LIFT,CAPE_WALK_LIFT].map(h=>h+level);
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
  return {surfaces,markings,laneDashes,carriageways,medians,medianPlanting,medianTrees,medianLamps,curbTrees};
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
