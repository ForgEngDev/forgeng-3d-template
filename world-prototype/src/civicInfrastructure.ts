import plan from "../civic-cape-block-plan.json" with {type:"json"};
import type {Earthwork,V3,World,XZ} from "./contracts.ts";
import {isPublishedIsland} from "./contracts.ts";
import {clamp,inside,segment,smooth} from "./math.ts";
import {ribbonPolygons} from "./roadRibbon.ts";
import {excavation} from "./excavationMesh.ts";
import type {MeshData} from "./geometry.ts";
import type {Terrain} from "./terrain.ts";
import {packCityWalk,walkFromGrid} from "./cityWalkGrid.ts";
import {CAPE_CURB_GUARD_DROP,CAPE_WALK_LIFT,type cityPavement,subtract,type Surface} from "./cityPavement.ts";
import {invalidateBlockGround} from "./blockGround.ts";
import {capeParking} from "./capeStationParking.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {capeCivicParcels,capeCivicStreets,capeCoreIds,capeCoreLocal,capeCoreOpenSpaces,capeStreetTrees,layOutCapeCore} from "./capeCoreStreets.ts";
import {sidewalkGuards} from "./sidewalkGuards.ts";
import {pavingContacts} from "./pavingContacts.ts";
export {capeCoreOverview} from "./capeCoreStreets.ts";

const xz = ([x,,z]:V3):XZ => [x,z];
const polygon = (points:number[][]) => points as XZ[];
const xyz = (points:number[][]) => points as V3[];
const point = (a:V3,b:V3,t:number):V3 => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const blocks = new Set(plan.blocks.map(block=>block.sourceBlock));
const plannedStreets=new Map(capeCivicStreets.map(street=>[street.id,street]));
const square=polygon(plan.publicSpaces[0].boundaryXZ);
const beds=plan.publicRealm.squareTreesXZ.map(([x,z])=>rectangle(x,z,plan.publicRealm.soilBedWidthM/2));
const [squareWalk,squareCrossing]=plan.stationWalk.legs;
const crossing=xyz(squareCrossing.xyz);
const squareStreet=plannedStreets.get("cape-8-13_cape-9-13")!;
const [squareStreetStart,squareStreetEnd]=xyz(squareStreet.centreXYZ);
const streetLevel=(p:V3,a:V3,b:V3)=>segment(p[0],p[2],a,b).height+CAPE_WALK_LIFT;
const squarePoint=xyz(squareWalk.xyz)[0],squareAhead=xyz(squareWalk.xyz)[1];
squarePoint[1]=streetLevel(squarePoint,squareStreetStart,squareStreetEnd);
squareAhead[1]=streetLevel(squareAhead,squareStreetStart,squareStreetEnd);
export const civicStart={point:squarePoint,ahead:squareAhead};
export const civicStation=plan.stationInterface.streetEntranceXYZ as V3;

export function hasCivicInfrastructure(world:World|undefined) {
  const station=world?.region?.islandRail?.stations.find(s=>s.id===plan.stationInterface.id);
  return !!station && !!world?.settings && isPublishedIsland(world.settings)
    && (station.groundPlatforms===true||Math.hypot(...station.access.map((v,i)=>v-civicStation[i]))<.25);
}
export function civicCrossingClearance(x:number,z:number) {
  return x>5766&&x<5778&&z>303&&z<323&&segment(x,z,crossing[0],crossing[1]).distance<2.35;
}

function rectangle(x:number,z:number,half:number):XZ[] {
  return [[x-half,z-half],[x+half,z-half],[x+half,z+half],[x-half,z+half]];
}

type Finish="sidewalks"|"sidewalkJoints"|"plazas"|"roads"|"cityCrossings"|"curbs"|"gardens";
type Patch={polygon:XZ[];x:number;z:number;h:number;gx:number;gz:number;finish:Finish;closedEdges?:boolean};
const structural:Patch[]=[];
const previewSurfaces=new Set<Patch>();
const frontageGrades:Earthwork[]=[];
const retainingParapets:BuildingPart[]=[];
function patch(a:V3,b:V3,outline:XZ[],finish:Finish):Patch {
  const dx=b[0]-a[0],dz=b[2]-a[2],den=dx*dx+dz*dz;
  const slope=den ? (b[1]-a[1])/den : 0;
  return {polygon:outline,x:a[0],z:a[2],h:a[1],gx:dx*slope,gz:dz*slope,finish};
}
function strip(path:V3[],width:number,finish:Finish,append:(p:Patch)=>void) {
  let i=1;
  ribbonPolygons(path,width,false,0,outline=>{
    append(patch(path[i-1],path[i],outline,finish));
    i++;
  });
}

const elevation=(p:Patch,x:number,z:number)=>p.h+(x-p.x)*p.gx+(z-p.z)*p.gz;
function subgrade(id:string,p:Patch,blend:number,margin=0){
  const outline=p.polygon;
  const [x,z]=outline.reduce<XZ>(([a,b],[x,z])=>[a+x/outline.length,b+z/outline.length],[0,0]);
  const outward=([a,b]:XZ,[c,d]:XZ):XZ=>{
    const dx=c-a,dz=d-b,run=Math.hypot(dx,dz),sign=Math.sign(dz*(a-x)-dx*(b-z));
    return [sign*dz/run,-sign*dx/run];
  };
  const footprint=margin ? outline.map((q,i):XZ=>{
    const a=outward(outline[(i+outline.length-1)%outline.length],q),b=outward(q,outline[(i+1)%outline.length]);
    const miter=margin/Math.max(.42,1+a[0]*b[0]+a[1]*b[1]);
    return [q[0]+miter*(a[0]+b[0]),q[1]+miter*(a[1]+b[1])];
  }) : outline;
  frontageGrades.push({id:"cape-civic-grade-"+id,kind:"pad",footprint,points:[[x,elevation(p,x,z)-.15,z]],
    halfWidth:Math.max(...footprint.map(v=>Math.abs(v[0]-x))),halfDepth:Math.max(...footprint.map(v=>Math.abs(v[1]-z))),
    blend,gradient:[p.gx,p.gz],surfaceStep:2,operation:"cut-fill"});
}
function supported(id:string,p:Patch,blend:number,margin=1.75){
  structural.push(p);
  subgrade(id,p,blend,margin);
}

function triangle(a:V3,b:V3,c:V3):Patch {
  const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2];
  const det=dx*ez-dz*ex,dy=b[1]-a[1],ey=c[1]-a[1];
  return {polygon:[xz(a),xz(b),xz(c)],x:a[0],z:a[2],h:a[1],
    gx:(dy*ez-ey*dz)/det,gz:(dx*ey-ex*dy)/det,finish:"plazas"};
}

const squareSlope=patch(squareStreetStart,squareStreetEnd,square,"plazas");
squareSlope.h+=CAPE_WALK_LIFT;
subgrade("square",squareSlope,6);
const squarePatches=beds.reduce((parts,bed)=>parts.flatMap(part=>subtract(part,bed)),[square]);
for(const part of squarePatches)structural.push({...squareSlope,polygon:part});
strip(xyz(squareWalk.xyz),3,"plazas",p=>supported("square-crossing-link",{...squareSlope,polygon:p.polygon},4));

// The civic crossing is the only bespoke street crossing. The surrounding
// districts use their own sidewalks, junctions and pedestrian crossings.
strip(crossing,4,"sidewalks",({polygon:[al,ar,br,bl]})=>{
  const at=(u:number,v:number):XZ=>{
    const corner=(a:XZ,b:XZ):XZ=>[a[0]+u*(b[0]-a[0]),a[1]+u*(b[1]-a[1])];
    const [a,b]=[corner(al,ar),corner(bl,br)];
    return [a[0]+v*(b[0]-a[0]),a[1]+v*(b[1]-a[1])];
  };
  const stripFraction=.47,bands=9;
  for(let i=0;i<bands;i++){
    const start=i/bands,split=(i+stripFraction)/bands,end=(i+1)/bands;
    const [x,z]=at(.5,(start+split)/2);
    const onRoad=segment(x,z,squareStreetStart,squareStreetEnd).distance<squareStreet.carriagewayM/2-.35;
    for(const [lo,hi,finish] of [[start,split,onRoad?"cityCrossings":"sidewalks"],[split,end,"sidewalks"]] as const)
      structural.push({...squareSlope,polygon:[at(0,lo),at(1,lo),at(1,hi),at(0,hi)],finish});
  }
});
structural.push(...capeParking.surfaces);
for(const p of capeParking.surfaces)previewSurfaces.add(p);
for(const block of plan.blocks){
  const lane=xyz(block.serviceLane.xyz);
  if(capeCoreIds.has(block.id))continue;
  // Each service entrance meets the cross street's own formation. Set the
  // footway across the driveway at curb level and ease the change beyond it.
  const mouth=(a:V3,b:V3)=>{
    const road=block.perimeterRoads.map(id=>plannedStreets.get(id)!).filter(Boolean).reduce((best,street)=>{
      const [p,q]=xyz(street.centreXYZ),[r,s]=xyz(best.centreXYZ);
      return segment(a[0],a[2],p,q).distance<segment(a[0],a[2],r,s).distance?street:best;
    });
    const [p,q]=xyz(road.centreXYZ);
    const run=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const roadLength=Math.hypot(q[0]-p[0],q[2]-p[2]);
    const angle=Math.abs(((b[0]-a[0])*(q[2]-p[2])-(b[2]-a[2])*(q[0]-p[0]))/(run*roadLength));
    const curb=road.carriagewayM/(2*angle),outer=curb+road.sidewalkEachSideM/angle;
    const ease=Math.max(.4,Math.min(3.4,run-outer-.12));
    return [0,curb-1.1,curb+.23,outer,outer+ease].filter(d=>d<run-.1).map(d=>{
      const v=point(a,b,d/run);
      const live=segment(v[0],v[2],p,q).height+CAPE_WALK_LIFT*smooth((d-curb+1.1)/1.33);
      v[1]=live+(v[1]-live)*smooth((d-outer)/ease);
      return v;
    });
  };
  const profile=[...mouth(lane[0],lane[1]),...lane.slice(1,-1),...mouth(lane.at(-1)!,lane.at(-2)!).reverse()];
  strip(profile,block.serviceLane.widthM,"roads",
    p=>supported("lane-"+block.id+"-"+frontageGrades.length,p,7,2.4));
}

export const civicParcelAccess=new Map(capeCivicParcels.map(parcel=>{
  if(capeCoreIds.has(parcel.id[0])){
    const corners=polygon(parcel.footprintXZ).map(([x,z],i):V3=>[x,parcel.groundAtFootprintCornersM[i],z]);
    const [begin,end]=xyz(parcel.deliveryPathXYZ);
    const path=xyz(parcel.frontPathXYZ);
    return [parcel.id,{publicPath:path,deliveryPath:[begin,end],cornerLevels:corners.map(p=>p[1])}];
  }
  const id=parcel.id,door=[...parcel.publicDoorXYZ] as V3;
  const [from,to]=xyz(plannedStreets.get(parcel.frontageRoad)!.centreXYZ);
  const street=plannedStreets.get(parcel.frontageRoad)!;
  const [dx,dz]=[to[0]-from[0],to[2]-from[2]],span=Math.hypot(dx,dz);
  const distance=(q:V3)=>((q[0]-from[0])*dz-(q[2]-from[2])*dx)/span;
  const a=parcel.frontPathXYZ[0] as V3;
  const sidewalkEdge=street.carriagewayM/2+street.sidewalkEachSideM-.2;
  const t=(distance(door)-Math.sign(distance(door))*sidewalkEdge)/(distance(door)-distance(a));
  const approach=point(door,a,t);
  approach[1]=streetLevel(approach,from,to);
  const run=Math.hypot(door[0]-approach[0],door[2]-approach[2]);
  const landingLength=Math.min(2,run*.48),limit=.046*(run-landingLength);
  door[1]=clamp(door[1],approach[1]-limit,approach[1]+limit);

  const landing=point(door,approach,landingLength/run);
  landing[1]=door[1];
  const nx=(door[2]-approach[2])/run,nz=(approach[0]-door[0])/run;
  const edge=(v:V3,u:number):XZ=>[v[0]+nx*u,v[2]+nz*u];
  const [left,right]=polygon(parcel.frontEdgeXZ),frontLength=Math.hypot(right[0]-left[0],right[1]-left[1]);
  const faceDirection=Math.sign(nx*(right[0]-left[0])+nz*(right[1]-left[1]));
  const face=(side:number):XZ=>[door[0]+side*faceDirection*(right[0]-left[0])*.489,
    door[2]+side*faceDirection*(right[1]-left[1])*.489];
  const width=id==="G1"?6.4:id.startsWith("A")?4.6:2.8;
  const laneWidth=width/2;
  const squareFront=id.startsWith("A");
  const plaza=patch(landing,door,[edge(landing,-laneWidth),edge(landing,laneWidth),
    squareFront?face(1):edge(door,laneWidth),squareFront?face(-1):edge(door,-laneWidth)],"plazas");
  supported(id+"-forecourt",plaza,5.5);
  const walk=patch(approach,landing,[edge(approach,-laneWidth),edge(approach,laneWidth),edge(landing,laneWidth),edge(landing,-laneWidth)],"plazas");
  supported(id+"-walk",walk,5.5);
  // Draw one cross-section for the whole parcel. The street-facing wings follow
  // the public footway; the two returns meet the independently surveyed service floor.
  const ring=polygon(parcel.footprintXZ);
  const kerb=(p:XZ):V3=>{
    const hit=segment(...p,from,to);
    const x=from[0]+dx*hit.t,z=from[2]+dz*hit.t,side=Math.sign(distance([p[0],0,p[1]]));
    return [x+side*dz/span*sidewalkEdge,hit.height+CAPE_WALK_LIFT,z-side*dx/span*sidewalkEdge];
  };
  const corners:V3[]=ring.map((p,i)=>[p[0],i>=2?parcel.rearDoorXYZ[1]:
    squareFront?door[1]:kerb(p)[1]+.01,p[1]]);
  const quad=(key:string,a:V3,b:V3,c:V3,d:V3,paved:boolean,soilInset=0)=>{
    const baseA=point(a,d,soilInset),baseB=point(b,c,soilInset);
    const fill=[triangle(baseA,baseB,c),triangle(baseA,c,d)];
    for(const [n,t] of [triangle(a,b,c),triangle(a,c,d)].entries()){
      if(paved)structural.push(t);
      subgrade(id+"-"+key+"-"+n,fill[n],soilInset?.75:2.8,paved?.22:0);
    }
  };
  quad("building",corners[0],corners[1],corners[2],corners[3],false);
  for(const i of [0,1]){
    const q=corners[i],back=kerb(ring[i]),side=Math.sign(nx*(q[0]-door[0])+nz*(q[2]-door[2]));
    const atDoor=edge(door,side*laneWidth),atWalk=edge(approach,side*laneWidth);
    if(!squareFront)quad("front-"+i,q,back,[atWalk[0],approach[1],atWalk[1]],[atDoor[0],door[1],atDoor[1]],true);
  }
  // The flagstones occupy the maintenance margin around the building. Mitred
  // outer corners keep the strip continuous where the side and rear grades meet.
  const outer=corners.map(([x,y,z],i):V3=>{
    const side=i===0||i===3?-1:1;
    const tx=(right[0]-left[0])/frontLength,tz=(right[1]-left[1])/frontLength;
    const rear=i>=2?1.1:0;
    return [x+1.05*side*tx+rear*(door[0]-approach[0])/run,y,
      z+1.05*side*tz+rear*(door[2]-approach[2])/run];
  });
  for(let i=1;i<4;i++){const j=(i+1)%4;quad("return-"+i,corners[i],corners[j],outer[j],outer[i],true);}
  // A corner parcel has a second street frontage. Continue its public footway
  // along the side. A retained edge takes up the difference to the service walk.
  const block=plan.blocks.find(b=>b.id===id[0])!;
  for(const i of [1,3]){
    const j=(i+1)%4;
    for(const roadId of block.perimeterRoads){
      if(roadId===parcel.frontageRoad)continue;
      const road=plannedStreets.get(roadId);
      if(!road)continue;
      const [a,b]=xyz(road.centreXYZ),width=road.carriagewayM/2+road.sidewalkEachSideM;
      const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      const hits=[i,j].map(k=>segment(...xz(corners[k]),a,b));
      if(hits.some(h=>h.t<=0||h.t>=1||h.distance<width+.95||h.distance>width+10))continue;
      const edge=([x,,z]:V3):V3=>{
        const h=segment(x,z,a,b),side=Math.sign((x-a[0])*dz-(z-a[2])*dx);
        return [a[0]+dx*h.t+side*dz/len*(width-.035),h.height+CAPE_WALK_LIFT,
          a[2]+dz*h.t-side*dx/len*(width-.035)];
      };
      const p=outer[i],q=outer[j],pStreet=edge(p),qStreet=edge(q);
      const upper=(v:V3,s:V3):V3=>[v[0],streetLevel(v,a,b)+.012*Math.hypot(s[0]-v[0],s[2]-v[2]),v[2]];
      const pRim=upper(p,pStreet),qRim=upper(q,qStreet);
      quad("sidewalk-"+i,pRim,qRim,qStreet,pStreet,true,.63);
      const front=i===1?i:j,corner=corners[front],mainEdge=kerb(xz(corner)),sideEdge=edge(corner);
      const mainX=(to[0]-from[0])/span,mainZ=(to[2]-from[2])/span;
      const cross=mainX*dz/len-mainZ*dx/len;
      if(!squareFront&&Math.abs(cross)>.4){
        const along=((sideEdge[0]-mainEdge[0])*dz-(sideEdge[2]-mainEdge[2])*dx)/(len*cross);
        const meeting:V3=[mainEdge[0]+mainX*along,0,mainEdge[2]+mainZ*along];
        meeting[1]=(streetLevel(meeting,a,b)+streetLevel(meeting,from,to))/2;
        quad("corner-"+front,corner,mainEdge,meeting,sideEdge,true,.15);
      }
      const count=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[2]-p[2])/2.7));
      const rimSection=(t:number)=>{
        const low=point(p,q,t)[1],high=point(pRim,qRim,t)[1];
        const base=Math.max(low,high),height=.94*smooth((Math.abs(high-low)-.40)/.32);
        return {top:base+height,height};
      };
      for(let n=0;n<count;n++){
        const u=point(p,q,n/count),v=point(p,q,(n+1)/count),mid=point(u,v,.5);
        const start=rimSection(n/count),end=rimSection((n+1)/count);
        const height=Math.max(start.height,end.height),length=Math.hypot(v[0]-u[0],v[2]-u[2]);
        if(height<.08)continue;
        retainingParapets.push({id:"civic-return-"+id+"-"+i+"-"+n,kind:"wall",variant:0,
          center:[mid[0],(start.top+end.top-height-.07)/2,mid[2]],shearYx:(end.top-start.top)/length,
          yaw:Math.atan2(v[2]-u[2],v[0]-u[0]),size:[length,height+.07,.18],
          tint:"#928e84"});
      }
      break;
    }
  }

  const delivery=xyz(parcel.deliveryPathXYZ),bay=delivery[1];
  supported(id+"-loading",patch(bay,bay,polygon(parcel.loadingBayXZ),"roads"),5);
  let part=0;
  strip(delivery,3.2,"roads",p=>supported(id+"-delivery-"+part++,p,5.5));
  return [id,{publicPath:[approach,landing,door],deliveryPath:delivery,cornerLevels:corners.map(p=>p[1])}];
}));

export function civicStreetView(id:string){
  const parcel=capeCivicParcels.find(p=>p.id===id)!;
  const [a,b]=xyz(plannedStreets.get(parcel.frontageRoad)!.centreXYZ);
  const {publicPath}=civicParcelAccess.get(id)!;
  const [curb]=publicPath,door=publicPath.at(-1)!;
  const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
  const run=Math.hypot(door[0]-curb[0],door[2]-curb[2]);
  const eye:V3=[curb[0]+12*dx/length-.8*(door[0]-curb[0])/run,0,
    curb[2]+12*dz/length-.8*(door[2]-curb[2])/run];
  eye[1]=streetLevel(eye,a,b);
  return {point:eye,ahead:[door[0],door[1]+1.65,door[2]] as V3};
}

export function capeCoreWalkView(id:"cape-core-passage"|"cape-core-rear"){
  const {passages,rearSidewalk}=capeCoreOpenSpaces[0];
  const [a,b,c,d]=id==="cape-core-passage"?passages[0]:rearSidewalk;
  const [start,end]=id==="cape-core-passage"?[point(a,b,.5),point(d,c,.5)]:[point(a,d,.50),point(b,c,.5)];
  const eye=point(start,end,.12),ahead=point(start,end,.76);
  ahead[1]+=1.65;
  return {point:eye,ahead};
}


// One owner per deck surface. In particular, keep plaza and ramp planes out
// of sections already occupied by the main route.
const patches:Patch[]=[];
const boxes:ReturnType<typeof excavation>[]=[];
const previewPatches:Patch[]=[];
const previewBoxes:ReturnType<typeof excavation>[]=[];
for(const source of structural){
  let free=[source.polygon];
  const bounds=excavation(source.polygon);
  for(let i=0;i<boxes.length&&free.length;i++){
    const other=boxes[i];
    if(other.xmax<=bounds.xmin||other.xmin>=bounds.xmax||other.zmax<=bounds.zmin||other.zmin>=bounds.zmax)continue;
    const x=(Math.max(bounds.xmin,other.xmin)+Math.min(bounds.xmax,other.xmax))/2;
    const z=(Math.max(bounds.zmin,other.zmin)+Math.min(bounds.zmax,other.zmax))/2;
    if(Math.abs(elevation(source,x,z)-elevation(patches[i],x,z))>1.8)continue;
    free=free.flatMap(poly=>subtract(poly,patches[i].polygon));
  }
  for(const part of free){
    const surface={...source,polygon:part},box=excavation(part);
    patches.push(surface);boxes.push(box);
    if(previewSurfaces.has(source)){previewPatches.push(surface);previewBoxes.push(box);}
  }
}

const floor=walkFromGrid(packCityWalk(patches));
const previewFloor=walkFromGrid(packCityWalk(previewPatches));
export function civicFloor(x:number,z:number,feet?:number,preview=false) {
  if(x<5690||x>6290||z<140||z>445)return undefined;
  return (preview?previewFloor:floor)(x,z,feet)||undefined;
}

export function civicPlantingFootprints(world:World) {
  if(!hasCivicInfrastructure(world))return [];
  const region=world.region!;
  return [...(region.capeCorePreview?previewPatches:patches).map(p=>p.polygon),
    ...(region.capeCoreAprons??[]).map(points=>points.map(xz)),
    ...(region.capeCourtDrives??[]).map(points=>points.map(xz))];
}

const legacyStationGrades=new Set(["cape-station-walk-bed","cape-station-parking-pad",
  "cape-station-parking-drive","cape-station-parking-walk","cape-station-forecourt-ground","cape-station-forecourt-drive"]);

export function applyCivicFrontageGrades(world:World){
  if(!hasCivicInfrastructure(world))return;
  const needsNewGrades=!world.earthworks.some(edit=>edit.id===frontageGrades[0].id);
  const obsolete=(id:string)=>legacyStationGrades.has(id)||/^civic-(front|rear)-/.test(id)
    ||needsNewGrades&&id.startsWith("cape-civic-grade-");
  if(world.earthworks.some(edit=>obsolete(edit.id)))
    world.earthworks=world.earthworks.filter(edit=>!obsolete(edit.id));
  if(!world.earthworks.some(edit=>edit.id===frontageGrades[0].id)){
    const streets=new Map(world.region!.roads?.filter(road=>road.points.length===2).map(road=>[road.id,road.points]));
    for(const edit of world.earthworks){
      if(edit.kind!=="road"||edit.points.length<=2||edit.motorway||edit.cutOnly)continue;
      const section=plannedStreets.get(edit.id),street=streets.get(edit.id);
      if(!section||!street)continue;
      const [a,b]=street;
      if(section.centreXYZ.some(p=>segment(p[0],p[2],a,b).distance>.03))continue;
      // Keep the measured junction elevations and strike one grade through
      // the civic block. Its sidewalks and door paths use that same surface.
      if(edit.points.some(p=>Math.abs(p[1]-segment(p[0],p[2],a,b).height)>.075))edit.points=street;
    }
    world.earthworks.push(...frontageGrades);
  }
  const furniture=world.region?.furniture;
  if(furniture&&(needsNewGrades||!furniture.some(p=>p.id===retainingParapets[0]?.id))){
    world.region!.furniture=furniture.filter(p=>!p.id.startsWith("civic-return-"));
    world.region!.furniture.push(...retainingParapets);
  }
  for(const edit of capeParking.earthworks)
    if(!world.earthworks.some(existing=>existing.id===edit.id))world.earthworks.push(edit);
}

export function applyCivicInfrastructure(world:World) {
  if(!hasCivicInfrastructure(world))return;
  const region=world.region!;
  for(const street of region.roads){
    const section=plannedStreets.get(street.id);
    if(section)street.sidewalkWidth=section.sidewalkEachSideM;
  }
  if(region.civicInfrastructurePrepared){
    if(layOutCapeCore(world))region.trees.push(...capeStreetTrees());
    return;
  }
  region.civicInfrastructurePrepared=true;
  const boundaries=plan.blocks.map(block=>polygon(block.boundaryXZ));
  const inBlocks=(p:XZ)=>p[0]>5690&&p[0]<6300&&p[1]>140&&p[1]<445&&boundaries.some(b=>inside(p,b));
  const inWorks=(p:XZ)=>inBlocks(p)||civicFloor(...p)!==undefined;
  const oldSites=region.sites;
  const removed=new Set(oldSites.flatMap((site,i)=>inWorks(xz(site.origin))?[i]:[]));
  region.sites=oldSites.filter((_,i)=>!removed.has(i));
  region.walks=region.walks.filter((_,i)=>!removed.has(i));
  world.earthworks=world.earthworks.filter(edit=>
    !/^(cape-pad-|cape-access-)/.test(edit.id)||!inBlocks(xz(edit.points[0])));
  region.civicBlocks=region.civicBlocks?.filter(b=>!b.corners.every(p=>boundaries.some(q=>q.some(v=>Math.hypot(p[0]-v[0],p[1]-v[1])<.05))));
  region.blockCourts=region.blockCourts?.filter(c=>!blocks.has(c.block));
  region.blockAlleys=region.blockAlleys?.filter(c=>!blocks.has(c.block));
  const middle=(p:XZ[]):XZ=>[p.reduce((n,v)=>n+v[0],0)/p.length,p.reduce((n,v)=>n+v[1],0)/p.length];
  region.plazas=region.plazas.filter(p=>!inWorks(middle(p)));
  region.gardens=region.gardens.filter(p=>!inWorks(middle(p)));
  region.trees=region.trees.filter(p=>!inWorks(p));
  region.rocks=region.rocks.filter(r=>!inWorks(xz(r.origin)));
  region.furniture=region.furniture.filter(p=>!inWorks(xz(p.center)));
  if(region.streetFixtures){
    region.streetFixtures.signals=region.streetFixtures.signals.filter(s=>!civicCrossingClearance(...xz(s.origin)));
    region.streetFixtures.stops=region.streetFixtures.stops.filter(s=>!civicCrossingClearance(...xz(s.origin)));
  }
  for(const bed of beds)region.gardens.push(bed);
  for(const p of polygon(plan.publicRealm.squareTreesXZ))region.trees.push(p);
  if(layOutCapeCore(world))region.trees.push(...capeStreetTrees());
  for(const [x,z] of plan.publicRealm.seatsXZ)region.furniture.push({id:"civic-square-seat",kind:"paving",variant:0,
    size:[1.85,.46,.55],center:[x,elevation(squareSlope,x,z)+.23,z]});
  invalidateBlockGround(region);
}

const blank=():MeshData=>({positions:[],normals:[],uvs:[],indices:[]});
export function capeCoreWalkPatches(aprons:V3[][]=[]){
  return aprons.flatMap(outline=>outline.slice(1,-1).flatMap((b,i)=>{
    const a=outline[0],c=outline[i+2];
    const area=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
    return Math.abs(area)>1e-7?[{...triangle(a,b,c),finish:"sidewalks" as const,surveyed:true}]:[];
  }));
}

type Footprints=Pick<import("./streetFootprints.ts").StreetFootprints,"areas"|"outside">;

export function civicMeshes(terrain:Terrain,surfaces:Surface[]=[],preview=false,aprons:V3[][]=[],curbFaces:V3[][]=[],
  publicWalks?:Footprints,roads?:Footprints,approaches:V3[][]=[],approachBounds?:Footprints,
  curbDrops:ReturnType<typeof cityPavement>["curbDrops"]=[],
  curbWallSides?:ReturnType<typeof cityPavement>["curbWallSides"],drives:V3[][]=[],
  driveEdges:import("./capeGardenCourts.ts").CapeCourtDriveEdge[]=[],driveMarkings:XZ[][]=[],curbJoints:V3[][]=[],
  byFacade?:(x:number,z:number,inward:XZ)=>boolean,apronOutline=aprons){
  const layers:Record<Finish,MeshData>={sidewalks:blank(),sidewalkJoints:blank(),plazas:blank(),roads:blank(),
    cityCrossings:blank(),curbs:blank(),gardens:blank()};
  const terrainCuts:ReturnType<typeof excavation>[]=[];
  const outsidePublic=(p:Patch)=>publicWalks?.outside(p.polygon).map(polygon=>({...p,polygon}))??[p];
  const surveyed:Patch[]=surfaces.filter(s=>s.surveyed).map(s=>({...s,
    finish:s.kind==="curb"||s.kind==="curbCap"?"curbs":s.kind==="medianSoil"?"gardens":
      s.kind==="warning"?"sidewalkJoints":"sidewalks",
    closedEdges:s.kind==="curbCap",
  }));
  const plannedWalks=surveyed.flatMap(p=>"continuous" in p&&p.continuous?
    (roads?.outside(p.polygon).map(polygon=>({...p,polygon}))??[p]):outsidePublic(p));
  function apronPatches(outline:V3[][]){
    const frontages=capeCoreWalkPatches(outline).flatMap(p=>
      approachBounds?.outside(p.polygon).map(polygon=>({...p,polygon}))??[p]);
    return [...capeCoreWalkPatches(approaches),...frontages].flatMap(outsidePublic).flatMap(p=>
      roads?.outside(p.polygon).map(polygon=>({...p,polygon}))??[p]);
  }
  const cityAprons=apronPatches(aprons);
  // Slope changes subdivide the visible paving, but leave one terrain cut
  // per original paved outline instead of clipping the ground at each new seam.
  const apronCuts=(apronOutline===aprons?cityAprons:apronPatches(apronOutline)).map(p=>excavation(p.polygon));
  const pavedAprons=new Set<Patch>(cityAprons);
  terrainCuts.push(...apronCuts);
  const courtDrives:Patch[]=capeCoreWalkPatches(drives).flatMap(p=>
    (roads?.outside(p.polygon)??[p.polygon]).map(polygon=>({...p,polygon,finish:"roads"})));
  const courtPavement=[...cityAprons,...courtDrives];
  const combined=[...plannedWalks,...(preview?previewPatches:patches).flatMap(outsidePublic),...courtPavement];
  const solidAprons=new Set<Patch>(courtPavement);
  const streetWalks=new Set<Patch>(plannedWalks);
  const guards=sidewalkGuards();
  const paving=walkFromGrid(packCityWalk(combined));
  const contacts=pavingContacts(combined);
  function protectEdge(a:V3,b:V3,[nx,nz]:XZ){
    guards.edge(a,b,[nx,nz],(x,y,z)=>{
      if(byFacade?.(x,z,[nx,nz]))return 0;
      const outX=x-nx*.045,outZ=z-nz*.045;
      const adjoining=paving(outX,outZ,y)||terrain.surface(outX,outZ);
      if(y-adjoining<.55)return 0;
      // Mount the guard only where the high side can support its setback.
      const high=paving(x+nx*.105,z+nz*.105,y);
      return high&&Math.abs(high-y)<.20?y-adjoining:0;
    });
  }
  for(const [a,b,inward] of driveEdges)protectEdge(a,b,inward);
  for(const {upper:[a,b],lower:[lo,hi],inward} of curbDrops){
    const dx=b[0]-a[0],dz=b[2]-a[2],span=dx*dx+dz*dz;
    guards.edge(a,b,inward,(x,y,z)=>byFacade?.(x,z,inward)?0:
      y-lo[1]-(hi[1]-lo[1])*((x-a[0])*dx+(z-a[2])*dz)/span,CAPE_CURB_GUARD_DROP);
  }
  function face(mesh:MeshData,points:V3[],normal:V3) {
    const start=mesh.positions.length/3;
    for(const p of points){
      mesh.positions.push(...p);mesh.normals.push(...normal);
      mesh.uvs.push(...(mesh===layers.sidewalks?capeCoreLocal(xz(p)):xz(p)));
    }
    for(let j=1;j<points.length-1;j++)mesh.indices.push(start,start+j,start+j+1);
  }
  for(const joint of curbJoints){
    const [a,b,c]=joint;
    const normalY=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    face(layers.sidewalkJoints,normalY<0?[...joint].reverse():joint,[0,1,0]);
  }
  if(driveMarkings.length){
    const box=(polygon:XZ[])=>{
      const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
      return {minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
    };
    const marks=driveMarkings.map(polygon=>({polygon,...box(polygon)}));
    for(const drive of courtDrives){
      const {minX,maxX,minZ,maxZ}=box(drive.polygon),scale=Math.hypot(drive.gx,1,drive.gz);
      for(const mark of marks){
        if(mark.maxX<=minX||mark.minX>=maxX||mark.maxZ<=minZ||mark.minZ>=maxZ)continue;
        // Paint follows each underlying asphalt plane, including the break at the garage threshold.
        const pieces:XZ[][]=[];
        subtract(drive.polygon,mark.polygon,pieces);
        for(const polygon of pieces){
          const area=polygon.reduce((sum,[x,z],i)=>{const [u,v]=polygon[(i+1)%polygon.length];return sum+z*u-x*v;},0);
          if(Math.abs(area)<1e-8)continue;
          const points=polygon.map(([x,z]):V3=>[x,elevation(drive,x,z)+.014,z]);
          if(area<0)points.reverse();
          face(layers.cityCrossings,points,[-drive.gx/scale,1/scale,-drive.gz/scale]);
        }
      }
    }
  }
  for(const vertices of curbFaces){
    const [a,b,highB,highA]=vertices,dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    if(run<.001)continue;
    const side=curbWallSides?.get(vertices);
    if(!side){
      face(layers.curbs,vertices,[-dz/run,0,dx/run]);
      face(layers.curbs,[...vertices].reverse(),[dz/run,0,-dx/run]);
      continue;
    }
    const normal:V3=[dz/run*side.higherSide,0,-dx/run*side.higherSide];
    const parts=side.roadContact?Math.ceil(run/.75):1;
    for(let i=0;i<parts;i++){
      const top=(t:number)=>point(highA,highB,t);
      const bottom=(t:number):V3=>{
        const [x,y,z]=point(a,b,t);
        return [x,side.roadContact?Math.min(top(t)[1]-.04,terrain.surface(x,z)-.28):y,z];
      };
      const u=i/parts,v=(i+1)/parts;
      const quad=[bottom(u),bottom(v),top(v),top(u)];
      face(layers.curbs,side.higherSide>0?quad.reverse():quad,normal);
    }
  }
  for(const p of combined){
    const y=(x:number,z:number)=>p.h+(x-p.x)*p.gx+(z-p.z)*p.gz;
    const surface=p.polygon.map(([x,z]):V3=>[x,y(x,z),z]);
    const area=p.polygon.reduce((n,[x,z],i)=>{const [u,v]=p.polygon[(i+1)%p.polygon.length];return n+z*u-x*v;},0);
    if(area<0)surface.reverse();
    const scale=Math.hypot(p.gx,1,p.gz);
    face(layers[p.finish],surface,[-p.gx/scale,1/scale,-p.gz/scale]);
    // Continuous sidewalks carry a sealed footprint from before their tree pits were cut.
    // Separate elevated decks keep the terrain clearances underneath them.
    if(!pavedAprons.has(p)&&!("continuous" in p&&p.continuous))terrainCuts.push(solidAprons.has(p)?excavation(p.polygon):
      excavation(p.polygon,{outline:p.polygon,x:p.x,z:p.z,gx:p.gx,gz:p.gz,floor:p.h-.10,roof:p.h+80}));
    if(p.closedEdges)continue;
    const protect=p.finish==="sidewalks"&&(solidAprons.has(p)||streetWalks.has(p));
    for(let k=0;k<surface.length;k++){
      const a=surface[k],b=surface[(k+1)%surface.length],dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
      if(run<.01)continue;
      if(protect)protectEdge(a,b,[dz/run,-dx/run]);
      const outward:XZ=[-dz/run,dx/run];
      for(const {lo,hi,adjoining} of contacts(a,b,outward,p)){
        const parts=adjoining?1:Math.ceil((hi-lo)*run/.85);
        for(let j=0;j<parts;j++){
          const u=point(a,b,lo+(hi-lo)*j/parts),v=point(a,b,lo+(hi-lo)*(j+1)/parts);
          if(adjoining){
            const level=(q:V3)=>adjoining.h+(q[0]-adjoining.x)*adjoining.gx+(q[2]-adjoining.z)*adjoining.gz;
            const du=u[1]-level(u),dv=v[1]-level(v);
            if(Math.max(du,dv)>.002){
              const foot=(q:V3,drop:number):V3=>[q[0],q[1]-Math.max(0,drop)-.025,q[2]];
              face(layers.curbs,[v,u,foot(u,du),foot(v,dv)],[outward[0],0,outward[1]]);
            }
          }else{
            // Sample slightly outside the cut edge as well so coarse terrain triangles
            // sloping steeply away from a sidewalk never expose a sky-blue tear underneath,
            // AND retain higher grassy embankments cleanly with an upward concrete curb wall.
            const terrainSamples=(q:V3)=>[
              terrain.surface(q[0],q[2]),
              terrain.surface(q[0]+outward[0]*.45,q[2]+outward[1]*.45),
              terrain.surface(q[0]+outward[0]*1.15,q[2]+outward[1]*1.15),
            ];
            const su=terrainSamples(u),sv=terrainSamples(v);
            const lowU=Math.min(...su),lowV=Math.min(...sv);
            const highU=Math.max(...su),highV=Math.max(...sv);
            const fu:V3=[u[0],Math.min(u[1]-.16,lowU-.55),u[2]];
            const fv:V3=[v[0],Math.min(v[1]-.16,lowV-.55),v[2]];
            face(layers.curbs,[v,u,fu,fv],[outward[0],0,outward[1]]);
            if(Math.max(highU-u[1],highV-v[1])>.03){
              const tu:V3=[u[0],Math.max(u[1]+.06,highU+.14),u[2]];
              const tv:V3=[v[0],Math.max(v[1]+.06,highV+.14),v[2]];
              const bu:V3=[u[0],u[1]-.12,u[2]],bv:V3=[v[0],v[1]-.12,v[2]];
              // CCW front face oriented toward the sidewalk (-outward) so normals never invert on double-sided curbs.
              face(layers.curbs,[bv,bu,tu,tv],[-outward[0],0,-outward[1]]);
              // Subtle concrete coping cap on top of the retaining cheek wall (+Y front face).
              const cu:V3=[tu[0]+outward[0]*.22,tu[1],tu[2]+outward[1]*.22];
              const cv:V3=[tv[0]+outward[0]*.22,tv[1],tv[2]+outward[1]*.22];
              face(layers.curbs,[tv,tu,cu,cv],[0,1,0]);
            }
          }
        }
      }
    }
  }
  const owned=[...(preview?previewBoxes:boxes),...apronCuts,...courtDrives.map(p=>excavation(p.polygon))];
  const publicCuts=publicWalks?.areas.map(({polygon})=>excavation(polygon))??[];
  return {layers,terrainCuts,ownershipCuts:owned,publicCuts,walks:[...plannedWalks,...courtPavement],
    guardMesh:guards.mesh,guardColliders:guards.colliders};
}
