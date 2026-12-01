import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {airportDevelopmentClearance} from "./islandAir.ts";
import {inside,polygonsOverlap,segment} from "./math.ts";
import {indexPeninsulaPlan,invalidatePeninsulaPlan} from "./peninsulaPlan.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import {usesStreetWall} from "./urbanFrontage.ts";

const positionKey=([x,,z]:V3)=>x+","+z;
type Reservation={polygon:XZ[];owner?:TownSite;road?:Road};

/** Stake the street wall from the final road survey. A moved road can put a
 * retained apartment block well behind its original building line. Keep the
 * original address when the proposed footprint would take another right of way. */
export function fitUrbanBuildLines(world:World){
  const r=world.region;
  if(!r)return;
  const streets=new Map(r.roads.map(road=>[road.id,road]));
  const originalTown=r.roads.filter(road=>road.id.startsWith("town-"));
  const blocks=indexPeninsulaPlan(r);
  const cells=new Map<string,Reservation[]>();
  function keys(polygon:XZ[],margin:number){
    const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]),result:string[]=[];
    for(let z=Math.floor((Math.min(...zs)-margin)/32);z<=Math.floor((Math.max(...zs)+margin)/32);z++)
      for(let x=Math.floor((Math.min(...xs)-margin)/32);x<=Math.floor((Math.max(...xs)+margin)/32);x++)
        result.push(x+","+z);
    return result;
  }
  function reserve(polygon:XZ[],owner?:TownSite){
    const item={polygon,owner};
    for(const key of keys(polygon,0)){
      const cell=cells.get(key)??[];cell.push(item);cells.set(key,cell);
    }
    return item;
  }
  function corridor(points:V3[],half:number,road?:Road){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      const nx=-dz*half/len,nz=dx*half/len;
      const strip:Reservation=reserve([[a[0]+nx,a[2]+nz],[b[0]+nx,b[2]+nz],[b[0]-nx,b[2]-nz],[a[0]-nx,a[2]-nz]]);
      strip.road=road;
    }
  }
  const backOfWalk=(road:Road)=>road.width/2+(isCityStreet(road.id)&&road.points.length===2?cityWalkWidth(road):1.7);
  for(const road of [...(world.roads??[]),...r.roads])corridor(road.points,backOfWalk(road),road);
  for(const line of r.islandRail?.lines??[])corridor(line.points,12.5);
  for(const station of r.islandRail?.stations??[])if(station.approach)corridor(station.approach,4);
  for(const reach of r.transit?.reaches??[])reserve(reach.outline);
  for(const trail of r.trails??[])corridor(trail,2);
  for(const bed of r.gardens)reserve(bed);
  for(const e of world.earthworks)if(e.footprint&&e.id.includes("station-forecourt"))reserve(e.footprint);
  const sizes=r.models.map(m=>{
    const w=m.width/2,d=m.depth/2,points=m.envelope?.plates.flat()??[];
    const left=Math.min(-w,...points.map(p=>p[0])),right=Math.max(w,...points.map(p=>p[0]));
    const front=Math.min(-d,...points.map(p=>p[1])),rear=Math.max(d,...points.map(p=>p[1]));
    return [[left,front],[right,front],[right,rear],[left,rear]] as XZ[];
  });
  const records=new Map<TownSite,Reservation>();
  for(const site of r.sites)records.set(site,reserve(sizes[site.model].map(p=>sitePoint(site,...p)),site));
  const pads=new Map<string,Earthwork[]>(),entries=new Map<string,Earthwork[]>();
  for(const e of world.earthworks){
    const targets=e.kind==="pad"&&e.id.includes("-pad-")?pads:e.kind==="access"&&e.id.includes("-entry-")?entries:undefined;
    if(!targets)continue;
    const key=positionKey(e.points[0]),items=targets.get(key)??[];
    items.push(e);targets.set(key,items);
  }
  let moved=false;
  const treadSites=new Set<number>();
  for(const [i,site] of r.sites.entries()){
    if(site.frontage||site.civicParcel)continue;
    const walk=r.walks[i],tip=walk?.at(-1),model=r.models[site.model];
    if(!tip)continue;
    // The original downtown plan records its sidewalk landing but predates
    // explicit street IDs. Recover the address from that landing itself.
    const road=site.frontStreet?streets.get(site.frontStreet):
      originalTown.map(road=>({road,d:Math.abs(segment(tip[0],tip[2],road.points[0],road.points[1]).distance-road.width/2-1)}))
        .sort((a,b)=>a.d-b.d).find(p=>p.d<.75)?.road;
    if(!road||road.points.length!==2||road.bridges?.length||road.tunnels?.length)continue;
    const streetWall=usesStreetWall({...site,frontStreet:road.id},model);
    if(!streetWall&&!(isCityStreet(road.id)&&model.family==="house"))continue;
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    if(length<1)continue;
    const side=Math.sign((site.origin[2]-a[2])*dx-(site.origin[0]-a[0])*dz);
    const nx=-dz*side/length,nz=dx*side/length;
    const entry=sitePoint(site,...model.entry),out=sitePoint(site,model.entry[0]+model.exit[0],model.entry[1]+model.exit[1]);
    if((entry[0]-out[0])*nx+(entry[1]-out[1])*nz<.65)continue;
    const record=records.get(site)!,offset=(p:XZ)=>(p[0]-a[0])*nx+(p[1]-a[2])*nz;
    const travel=streetWall?Math.max(0,Math.min(...record.polygon.map(offset))-backOfWalk(road)-.58):0;
    if(travel>38)continue;
    let tx=-travel*nx,tz=-travel*nz;
    const curbLine=record.polygon.map(([x,z]):XZ=>[x+tx,z+tz]);
    const sill=segment(...entry,a,b).height+.15;
    // Reserve a strip along an uphill cross street for the bank or retaining
    // wall. Move along the building line rather than setting the whole row back.
    let lateral=0;
    for(const other of new Set(keys(curbLine,3).flatMap(key=>cells.get(key)??[]))){
      const cross=other.road;
      if(!cross||cross===road||cross.points.length!==2||!isCityStreet(cross.id))continue;
      const [p,q]=cross.points,crossLength=Math.hypot(q[0]-p[0],q[2]-p[2]);
      const crossSide=Math.sign((site.origin[2]-p[2])*(q[0]-p[0])-(site.origin[0]-p[0])*(q[2]-p[2]));
      const crossDot=crossSide*((q[0]-p[0])*dz-(q[2]-p[2])*dx)/(length*crossLength);
      if(!Number.isFinite(crossDot)||Math.abs(crossDot)<.55)continue;
      for(const corner of curbLine){
        const nearest=segment(...corner,p,q),gap=nearest.distance-backOfWalk(cross);
        const rise=nearest.height-sill;
        if(rise<.5||nearest.t===0||nearest.t===1)continue;
        const clearance=Math.min(2.5,.65+.95*rise);
        if(gap>=clearance)continue;
        const move=(clearance-gap)/crossDot;
        if(Math.abs(move)>Math.abs(lateral))lateral=move;
      }
    }
    if(Math.abs(lateral)>3.5)continue;
    tx+=lateral*dx/length;tz+=lateral*dz/length;
    if(Math.hypot(tx,tz)<.15)continue;
    const polygon=record.polygon.map(([x,z]):XZ=>[x+tx,z+tz]);
    const block=blocks.locate(site.origin[0],site.origin[2]);
    if(block&&polygon.some(p=>!inside(p,block.polygon)))continue;
    if(r.airports&&polygon.some(p=>airportDevelopmentClearance(r.airports!.airports,...p,2)))continue;
    const conflicts=new Set(keys(polygon,.24).flatMap(key=>cells.get(key)??[]));
    if([...conflicts].some(p=>p.owner!==site&&polygonsOverlap(polygon,p.polygon,.24)))continue;
    if(travel>4){
      // Legacy corner lots can face across a different street or parcel.
      // Check all four swept edges as well as the proposed end footprint.
      const sweep=record.polygon.map((a,k)=>[a,record.polygon[(k+1)%4],polygon[(k+1)%4],polygon[k]]);
      if(sweep.some(edge=>{
        if(Math.abs((edge[1][0]-edge[0][0])*tz-(edge[1][1]-edge[0][1])*tx)<.01)return false;
        const candidates=new Set(keys(edge,.24).flatMap(key=>cells.get(key)??[]));
        return [...candidates].some(p=>p.owner!==site&&polygonsOverlap(edge,p.polygon,.24));
      }))continue;
    }
    const door=segment(entry[0]+tx,entry[1]+tz,a,b);
    const endTrim=Math.min(length*.28,road.width*.75+1.9);
    if(door.t*length<endTrim||door.t*length>length-endTrim)continue;
    const shift=(p:V3):V3=>[p[0]+tx,p[1],p[2]+tz];
    const oldDoor=positionKey(walk[0]);
    for(const pad of pads.get(positionKey(site.origin))??[]){
      pad.points=pad.points.map(shift);
      if(pad.footprint)pad.footprint=pad.footprint.map(([x,z])=>[x+tx,z+tz]);
    }
    site.origin=shift(site.origin);site.frontStreet=road.id;
    const landing=backOfWalk(road);
    const path:V3[]=[[entry[0]+tx,walk[0][1],entry[1]+tz],[a[0]+door.t*dx+nx*landing,tip[1],a[2]+door.t*dz+nz*landing]];
    for(const e of entries.get(oldDoor)??[])e.points=path.map(p=>[...p]);
    r.walks[i]=path;
    for(const key of keys(record.polygon,0)){
      const cell=cells.get(key)!;cell.splice(cell.indexOf(record),1);
    }
    records.set(site,reserve(polygon,site));
    if(road.id.startsWith("town-"))treadSites.add(i);
    moved=true;
  }
  if(treadSites.size)r.furniture=r.furniture.filter(part=>{
    const match=/^entry-tread-(\d+)-/.exec(part.id);
    return !match||!treadSites.has(Number(match[1]));
  });
  if(moved)invalidatePeninsulaPlan(r);
}
