import {CAPE_WALK_LIFT,cityPavement,cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import {packCityWalk,walkFromGrid} from "./cityWalkGrid.ts";
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {invalidateBlockGround,planBlockGround,surveyBlockGround} from "./blockGround.ts";
import {inDistrict} from "./districtFootprint.ts";
import {entrancePlanes,setFrontageSeam,type FrontagePlane} from "./frontageSeam.ts";
import {clamp,polygonsOverlap,segment} from "./math.ts";
import {indexPeninsulaPlan,invalidatePeninsulaPlan,type PeninsulaBlock} from "./peninsulaPlan.ts";
import {prepareSetbackCourts} from "./setbackCourt.ts";
import {prepareUrbanBlockGrades} from "./urbanBlockGrade.ts";
import {urbanFoundationWalls} from "./urbanFoundations.ts";
import {fitUrbanBuildLines} from "./urbanBuildLines.ts";
import {capeCoreWalkPatches,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {Terrain} from "./terrain.ts";
import type {TownModel} from "./townArchitecture.ts";
import {localPoint,sitePoint,type TownSite} from "./townPlan.ts";

type RoadEdge={road:Road;a:V3;b:V3;index:number;length:number};
type Lot={site:TownSite;size:XZ};
const cellSize=32;
const approachGrade=.05;
const run=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const xyz=([x,z]:XZ,y:number):V3=>[x,y,z];
const xz=([x,,z]:V3):XZ=>[x,z];
function cells<T>(){
  const map=new Map<string,T[]>();
  const key=(i:number,j:number)=>i+","+j;
  return {
    insert(item:T,west:number,north:number,east:number,south:number){
      for(let z=Math.floor(north/cellSize);z<=Math.floor(south/cellSize);z++)
        for(let x=Math.floor(west/cellSize);x<=Math.floor(east/cellSize);x++){
          const code=key(x,z),items=map.get(code)??[];
          items.push(item);map.set(code,items);
        }
    },
    at(x:number,z:number){return map.get(key(Math.floor(x/cellSize),Math.floor(z/cellSize)))??[];},
  };
}

function buildingExtent(model:TownModel):XZ{
  const size:XZ=[model.width/2,model.depth/2];
  for(const plate of model.envelope?.plates??[])for(const [u,v] of plate){
    size[0]=Math.max(size[0],Math.abs(u));size[1]=Math.max(size[1],Math.abs(v));
  }
  return size;
}

function perimeterGround(site:TownSite,model:TownModel,terrain:Terrain,level:number,high:number,low:number){
  const w=model.width/2,d=model.depth/2;
  const plates=model.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]];
  const cells=new Map<number,XZ>();
  for(const plate of plates){
    let winding=0;
    for(let j=0;j<plate.length;j++){
      const [ax,az]=plate[j],[bx,bz]=plate[(j+1)%plate.length];
      winding+=ax*bz-az*bx;
    }
    for(let j=0;j<plate.length;j++){
      const [ax,az]=plate[j],[bx,bz]=plate[(j+1)%plate.length],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
      if(!len)continue;
      const offset=.20*Math.sign(winding)/len,n=Math.ceil(len/1.25);
      for(let k=0;k<=n;k++){
        const point=sitePoint(site,ax+dx*k/n+dz*offset,az+dz*k/n-dx*offset);
        const h=terrain.surface(...point),edge=terrain.surface(...sitePoint(site,ax+dx*k/n,az+dz*k/n));
        if(Math.max(h,edge)-level<=high&&level-Math.min(h,edge)<=low)continue;
        // Cover the incident triangles on both sides of the sampled point,
        // including a coarse neighbouring grid edge at oblique building walls.
        for(let j=4*Math.floor((point[1]-3.25)/4);j<=point[1]+3.25;j+=4)
          for(let i=4*Math.floor((point[0]-3.25)/4);i<=point[0]+3.25;i+=4)
            cells.set(i+j*32768,[i,j]);
      }
    }
  }
  return [...cells.values()];
}

/** A doorway can land exactly on the back of a sidewalk whose existing soil
 * mesh nevertheless falls sharply toward the kerb. In that case the entire
 * sidewalk band needs support at the street's longitudinal grade. */
function sidewalkLanding(site:TownSite,road:Road,curb:V3,ground:Terrain,id:string):Earthwork|undefined{
  if(!isCityStreet(road.id)||road.points.length!==2||road.bridges?.length||road.tunnels?.length)return;
  const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
  const ux=dx/length,uz=dz/length,side=Math.sign((curb[2]-a[2])*ux-(curb[0]-a[0])*uz);
  if(!side||length<.01)return;
  const nx=-uz*side,nz=ux*side,nearest=segment(curb[0],curb[2],a,b);
  const station=nearest.t*length,kerb=road.width/2,width=cityWalkWidth(road);
  const point=(along:number,offset:number):XZ=>[a[0]+ux*(station+along)+nx*offset,a[2]+uz*(station+along)+nz*offset];
  const mouth=(site.frontage?.width??2)/2,probe=Math.ceil((width-.3)/.38);
  let largestStep=0;
  for(const along of [-mouth,-mouth/2,0,mouth/2,mouth]){
    let previous=ground.surface(...point(along,kerb+.30));
    for(let i=1;i<=probe;i++){
      const height=ground.surface(...point(along,kerb+.30+(width-.30)*i/probe));
      largestStep=Math.max(largestStep,Math.abs(height-previous));
      previous=height;
    }
  }
  if(largestStep<.17)return;
  const halfLength=Math.min(station,length-station,Math.max(2.65,mouth+1.35));
  if(halfLength<mouth+.35)return;
  const inside=kerb-.08,outside=kerb+width+.88,mid=(inside+outside)/2;
  const outline=[point(-halfLength,inside),point(halfLength,inside),point(halfLength,outside),point(-halfLength,outside)];
  const [x,z]=point(0,mid),grade=(b[1]-a[1])/length;
  return {id,kind:"pad",points:[[x,nearest.height,z]],halfWidth:halfLength,halfDepth:(outside-inside)/2,
    yaw:-Math.atan2(uz,ux),blend:2.35,footprint:outline,gradient:[ux*grade,uz*grade],surfaceStep:1,operation:"cut-fill"};
}

/** Fit the final doorstep to the finished sidewalk. Earlier allotment surveys
 * cannot see a road that was moved, divided or regraded later in planning. */
export function applyUrbanFrontages(world:World,terrain?:Terrain){
  const planned=world.region;
  if(!planned?.models.length)return {fitted:0,examined:0};
  const region=planned;
  const ordinary=(site:TownSite,i:number)=>!site.civicParcel&&site.frontStreet!=="vip-bay-road"&&
    (site.frontStreet||(region.walks[i]?.length??0)>=2);
  const eligible=region.sites.filter(ordinary);
  const already=eligible.filter(site=>site.frontage).length;
  if(already===eligible.length)return {fitted:already,examined:eligible.length};
  fitUrbanBuildLines(world);
  const prior=terrain??new Terrain(world.settings,world.earthworks).enableCache();
  prepareUrbanBlockGrades(world,prior);
  const byRoad=new Map(region.roads.map(road=>[road.id,road]));
  for(const edit of world.earthworks){
    const road=edit.kind==="road"&&byRoad.get(edit.id);
    if(!road||!isCityStreet(road.id)||road.points.length!==2||edit.motorway||edit.cutOnly||edit.pavementCeiling)continue;
    // A formation often extends beyond the back of the sidewalk. Its extra
    // width is a private tie-in, where the adjoining surveyed plinth owns grade.
    const publicWidth=road.width/2+cityWalkWidth(road);
    if(edit.halfWidth>publicWidth)edit.pavementHalfWidth=publicWidth;
  }
  const ground=new Terrain(world.settings,world.earthworks).enableCache();
  const streets=cells<RoadEdge>(),lots=cells<Lot>(),edits:Earthwork[]=[];
  const joins:{site:TownSite;threshold:V3;curb:V3;original:number;reach:number;lift:number;walk:Earthwork;pad:Earthwork}[]=[];
  for(const road of region.roads){
    if(road.motorway||road.motorwayRamp||road.id.startsWith("ring-")||road.id.startsWith("island-link-"))continue;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],length=run(xz(a),xz(b));
      if(length<.01||road.bridges?.some(([lo,hi])=>i>lo&&i<=hi)||road.tunnels?.some(([lo,hi])=>i>lo&&i<=hi))continue;
      const reach=58;
      streets.insert({road,a,b,index:i,length},Math.min(a[0],b[0])-reach,Math.min(a[2],b[2])-reach,
        Math.max(a[0],b[0])+reach,Math.max(a[2],b[2])+reach);
    }
  }
  const extents=region.models.map(buildingExtent);
  for(const site of region.sites){
    const size=extents[site.model],radius=Math.hypot(...size),[x,,z]=site.origin;
    lots.insert({site,size},x-radius,z-radius,x+radius,z+radius);
  }
  function crossesLot(site:TownSite,a:XZ,b:XZ,width:number){
    const length=run(a,b),count=Math.ceil(length/.85);
    for(let k=1;k<=count;k++){
      const x=a[0]+(b[0]-a[0])*k/count,z=a[1]+(b[1]-a[1])*k/count;
      if(lots.at(x,z).some(other=>{
        if(other.site===site)return false;
        const p=localPoint(other.site,x,z);
        return Math.abs(p[0])<other.size[0]+width/2&&Math.abs(p[1])<other.size[1]+width/2;
      }))return true;
      if(streets.at(x,z).some(({road,a,b})=>segment(x,z,a,b).distance<road.width/2+width/2-.10))return true;
    }
    return false;
  }
  const footprint=(site:TownSite,size:XZ):XZ[]=>[[-size[0],-size[1]],[size[0],-size[1]],
    [size[0],size[1]],[-size[0],size[1]]].map(([u,v])=>sitePoint(site,u,v));
  function baseSurvey(site:TownSite){
    const extent=extents[site.model],size:XZ=[extent[0]+.38,extent[1]+.38];
    const outline=footprint(site,size),values:number[]=[];
    // The old doorway sample misses road formations or banks at the far end
    // of a long facade. Check the perimeter of the occupied plinth itself.
    for(let i=0;i<outline.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length],count=Math.max(2,Math.ceil(run(a,b)/6));
      for(let k=0;k<count;k++){
        const f=k/count;
        values.push(ground.surface(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f));
      }
    }
    return {size,outline,min:Math.min(...values),max:Math.max(...values)};
  }
  function clearRotation(site:TownSite){
    const size=extents[site.model],house=footprint(site,size);
    const [x,,z]=site.origin,radius=Math.hypot(...size),sill=site.origin[1]+region.models[site.model].entryHeight;
    const sample=[xz(site.origin),...house];
    for(const {road,a,b,length} of new Set(sample.flatMap(p=>streets.at(...p)))){
      const sidewalk=isCityStreet(road.id)&&road.points.length===2?cityWalkWidth(road):1.7;
      const half=road.width/2+sidewalk,nearest=segment(x,z,a,b);
      if(nearest.distance>radius+half+3)continue;
      const rise=nearest.height-sill;
      // A turning building also turns its far corners. Its whole footprint
      // must clear the public sidewalk and the bank beside a higher street.
      const highBank=road.id!==site.frontStreet&&rise>=.5;
      const clearance=highBank?Math.min(2.5,.65+.95*rise):.12;
      const nx=(a[2]-b[2])*(half+clearance)/length,nz=(b[0]-a[0])*(half+clearance)/length;
      const strip:XZ[]=[[a[0]+nx,a[2]+nz],[b[0]+nx,b[2]+nz],[b[0]-nx,b[2]-nz],[a[0]-nx,a[2]-nz]];
      if(polygonsOverlap(house,strip))return false;
    }
    const nearby=new Set(sample.flatMap(p=>lots.at(...p)));
    return ![...nearby].some(other=>other.site!==site&&polygonsOverlap(house,footprint(other.site,other.size),.23));
  }
  function fitSite(site:TownSite,index:number,rotated=false){
    if(rotated&&!clearRotation(site))return false;
    const model=region.models[site.model],entry=sitePoint(site,...model.entry);
    const outside=sitePoint(site,model.entry[0]+model.exit[0],model.entry[1]+model.exit[1]);
    const [x,z]=entry,original=site.origin[1]+model.entryHeight;
    const lanes=streets.at(x,z).flatMap(({road,a,b,length,index:arm})=>{
      const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length,side=Math.sign((z-a[2])*dx-(x-a[0])*dz);
      const distance=((z-a[2])*dx-(x-a[0])*dz)*side;
      const originalStreet=road.id===site.frontStreet;
      const facing=(outside[0]-x)*dz*side-(outside[1]-z)*dx*side;
      if(facing<(originalStreet?.33:.54)||distance>58)return [];
      const city=isCityStreet(road.id)&&road.points.length===2;
      const sidewalk=city?cityWalkWidth(road):1.7;
      const setback=road.width/2+sidewalk;
      if(distance<setback+.24)return [];
      const along=(x-a[0])*dx+(z-a[2])*dz;
      const endAt=arm===road.points.length-1?Math.min(length*.28,road.width*.75+1.9):.8;
      const startAt=arm===1?Math.min(length*.28,road.width*.75+1.9):.8;
      const lift=city?CAPE_WALK_LIFT:.071;
      // An old address can survive a split under a new road ID. Prefer that
      // same street whenever it still offers a safe and plausible landing.
      const likely=clamp(along,startAt,length-endAt);
      const stations=originalStreet?[likely,likely-3,likely+3,likely-6,likely+6]:[likely];
      return stations.flatMap(edge=>{
        if(edge<startAt||edge>length-endAt)return [];
        const join:XZ=[a[0]+dx*edge-dz*side*setback,a[2]+dz*edge+dx*side*setback];
        const reach=run(entry,join);
        if(reach<.24||reach>45||(join[0]-x)*(outside[0]-x)+(join[1]-z)*(outside[1]-z)<reach*.42)return [];
        const height=ground.surface(...join)+lift;
        if(height<=ground.waterLevel(...join)+.3)return [];
        const score=reach+(1-facing)*7+Math.abs(along-edge)*.75+(originalStreet?-10:0);
        return [{road,join,height,reach,score,lift}];
      });
    }).sort((a,b)=>a.score-b.score);
    for(const lane of lanes){
      const width=site.suburban?1.75:2.05;
      if(crossesLot(site,entry,lane.join,width))continue;
      const goal=lane.height;
      const low=goal-lane.reach*approachGrade,high=goal+lane.reach*approachGrade;
      const threshold=clamp(original,low,high);
      const movement=threshold-original;
      if(Math.abs(movement)>2.65)continue;
      const support=threshold-.075,survey=baseSurvey(site);
      const deviation=Math.max(survey.max-support,support-survey.min);
      if(deviation>world.settings.maxEarthwork)continue;
      const path:[V3,V3]=[xyz(entry,threshold),xyz(lane.join,goal)];
      site.origin[1]+=movement;
      site.frontage={points:path,width};
      site.frontStreet=lane.road.id;
      region.walks[index]=path;
      const needsPad=rotated||Math.abs(support-ground.surface(x,z))>.12||Math.abs(movement)>.12||deviation>.25;
      const pad:Earthwork={id:"urban-frontage-pad-"+index,kind:"pad",points:[[site.origin[0],support,site.origin[2]]],
        halfWidth:survey.size[0],halfDepth:survey.size[1],yaw:-site.yaw,blend:2.65,operation:"cut-fill",
        footprint:survey.outline,buildingPlinth:true};
      const walk:Earthwork={id:"urban-frontage-walk-"+index,kind:"access",points:[xyz(entry,support),xyz(lane.join,goal-lane.lift)],
        halfWidth:width/2+.60,blend:1.9,operation:"cut-fill"};
      if(needsPad)edits.push(pad);
      edits.push(walk);
      joins.push({site,threshold:path[0],curb:path[1],original,reach:lane.reach,lift:lane.lift,walk,pad});
      return true;
    }
    return false;
  }
  const unfitted:number[]=[];
  let fitted=already;
  for(const [index,site] of region.sites.entries()){
    if(site.frontage||!ordinary(site,index))continue;
    if(fitSite(site,index)){fitted++;continue;}
    const yaw=site.yaw,model=region.models[site.model],point=xz(site.origin);
    const options=streets.at(...point).map(({road,a,b})=>({road,a,b,near:segment(...point,a,b)}))
      .filter(({near,road})=>near.t>.08&&near.t<.92&&near.distance<47&&near.distance>road.width/2+4)
      .sort((a,b)=>a.near.distance-b.near.distance).slice(0,4);
    for(const {a,b,near} of options){
      const toX=a[0]+(b[0]-a[0])*near.t-point[0],toZ=a[2]+(b[2]-a[2])*near.t-point[1];
      site.yaw=Math.atan2(toZ,toX)-Math.atan2(model.exit[1],model.exit[0]);
      if(fitSite(site,index,true))break;
    }
    if(site.frontage){fitted++;continue;}
    site.yaw=yaw;
    unfitted.push(index);
  }
  // Retire stale pre-existing lot pads/entries for regraded sites so an earlier
  // survey pad at a different height cannot fight the new urban-frontage pad.
  const regradedSites=joins.filter(j=>edits.includes(j.pad)||Math.abs(j.threshold[1]-j.original)>.04);
  if(regradedSites.length){
    const padBins=cells<{origin:XZ;entry:XZ;pad:Earthwork}>();
    for(const j of regradedSites){
      const o=xz(j.site.origin),e=xz(j.threshold);
      padBins.insert({origin:o,entry:e,pad:j.pad},Math.min(o[0],e[0])-2,Math.min(o[1],e[1])-2,Math.max(o[0],e[0])+2,Math.max(o[1],e[1])+2);
    }
    const ensurePads=new Set<Earthwork>();
    world.earthworks=world.earthworks.filter(e=>{
      if(e.id.startsWith("urban-frontage-"))return true;
      const p=e.points[0];
      if(!p)return true;
      const nearby=padBins.at(p[0],p[2]);
      if(!nearby.length)return true;
      if(e.kind==="pad"&&e.id.includes("-pad-")){
        const hit=nearby.find(r=>Math.hypot(p[0]-r.origin[0],p[2]-r.origin[1])<.75);
        if(hit){ensurePads.add(hit.pad);return false;}
      }
      if(e.kind==="access"&&e.id.includes("-entry-")){
        const hit=nearby.find(r=>Math.hypot(p[0]-r.entry[0],p[2]-r.entry[1])<2.2);
        if(hit)return false;
      }
      return true;
    });
    for(const pad of ensurePads)if(!edits.includes(pad))edits.push(pad);
  }
  world.earthworks.push(...edits);
  // The base mesh interpolates across a native terrain cell, whose vertices
  // may also have contributions from another address in the same block.
  // Resample the assembled sidewalk before fastening each private threshold.
  const refreshPaved=(t:Terrain)=>{
    const nextCity=hasCivicInfrastructure(world)?cityPavement(region,planBlockGround(region).alleys,(x,z)=>t.surface(x,z)):undefined;
    return nextCity?walkFromGrid(packCityWalk(nextCity.surfaces.filter(p=>p.continuous)),true):()=>0;
  };
  const realized=new Terrain(world.settings,world.earthworks).enableCache();
  let paved=refreshPaved(realized);
  const curbLevel=(curb:V3,lift:number,terrain:Terrain)=>paved(curb[0],curb[2])||terrain.surface(curb[0],curb[2])+lift;
  const surveyed=joins.map(({curb,lift})=>curbLevel(curb,lift,realized));
  for(const [i,{site,threshold,curb,original,reach,lift,walk,pad}] of joins.entries()){
    const y=surveyed[i];
    const level=clamp(original,y-reach*approachGrade,y+reach*approachGrade);
    const movement=level-threshold[1];
    if(Math.abs(movement)>.08&&!edits.includes(pad))world.earthworks.push(pad);
    curb[1]=y;
    threshold[1]=level;
    site.origin[1]+=movement;
    walk.points[0][1]=pad.points[0][1]=level-.075;
    walk.points.at(-1)![1]=y-lift;
  }
  // Prepare setback courts AFTER thresholds match the surveyed sidewalks, and
  // keep a map by site so later landing/correction shifts update each court pad.
  const courtsBefore=world.earthworks.length;
  prepareSetbackCourts(world);
  const courtBySite=new Map<TownSite,Earthwork>();
  for(let k=courtsBefore;k<world.earthworks.length;k++){
    const ew=world.earthworks[k],match=/^urban-entry-court-(\d+)$/.exec(ew.id);
    if(match){const site=region.sites[Number(match[1])];if(site)courtBySite.set(site,ew);}
  }
  const syncCourt=(site:TownSite)=>{
    const court=courtBySite.get(site),path=site.frontage;
    if(!court||!path||path.points.length<2)return;
    const [door,curb]=path.points,dx=curb[0]-door[0],dz=curb[2]-door[2],len=Math.hypot(dx,dz);
    if(len<.01)return;
    const slope=(curb[1]-door[1])/len,finish=len-2.4;
    court.points[0][1]=door[1]+slope*finish/2-.075;
    court.gradient=[dx/len*slope,dz/len*slope];
  };
  // Renumber neither the world addresses nor their companion walks during the
  // survey. The declined lots become planted recesses once grading is final.
  const retiredCentres=new Set<string>(),retiredBlocks=new Set<PeninsulaBlock>();
  const oldPlans=unfitted.length?indexPeninsulaPlan(region):undefined;
  const cityByName=new Map((region.settlements??[]).map(city=>[city.id,city]));
  for(const index of unfitted.reverse()){
    const site=region.sites[index],size=extents[site.model];
    const planting:[number,number]=[Math.min(5,size[0]),Math.min(5,size[1])];
    region.gardens.push(footprint(site,planting));
    const position=xz(site.origin);
    region.trees.push(position);
    retiredCentres.add(position.join(","));
    const block=oldPlans?.locate(...position);
    const source=block&&region.peninsulaBlocks?.find(b=>b.polygon===block.polygon);
    if(source)retiredBlocks.add(source);
    const city=cityByName.get(site.frontStreet?.split("-",1)[0]??"")??
      (region.settlements??[]).find(city=>inDistrict(city,...position,0));
    if(city)city.count--;
    region.sites.splice(index,1);
    region.walks.splice(index,1);
  }
  if(retiredCentres.size){
    world.earthworks=world.earthworks.filter(e=>e.kind!=="pad"||!e.id.includes("-pad-")||
      !retiredCentres.has(xz(e.points[0]).join(",")));
    invalidatePeninsulaPlan(region);
    const replanned=indexPeninsulaPlan(region);
    for(const block of retiredBlocks){
      if(["civic","station","park","lakeside"].includes(block.use))continue;
      if(!replanned.blocks.find(b=>b.polygon===block.polygon)?.buildings.length)block.use="park";
    }
  }
  // Inspect the built terrain along the whole plinth, including courtyard
  // wings, ends and rear elevations on the uphill side of a street.
  const coarse=new Terrain(world.settings,world.earthworks).enableCache();
  const committed=new Set(world.earthworks);
  const refinements=joins.filter(({site,pad,threshold})=>{
    const spots=perimeterGround(site,region.models[site.model],coarse,threshold[1],.10,.42);
    if(spots.length)pad.plinthCells=spots.map(([x,z])=>[x,z,2]);
    return spots.length>0;
  });
  function fitCollar(site:TownSite,pad:Earthwork){
    const size=extents[site.model];
    pad.halfWidth=size[0]+1.45;pad.halfDepth=size[1]+1.45;
    pad.footprint=footprint(site,[pad.halfWidth,pad.halfDepth]);
    if(!committed.has(pad)){
      world.earthworks.push(pad);
      committed.add(pad);
    }
  }
  for(const {site,pad} of refinements){
    fitCollar(site,pad);
  }
  const roadById=new Map(region.roads.map(road=>[road.id,road]));
  let firstFinish=new Terrain(world.settings,world.earthworks).enableCache();
  let finer=false;
  // Each resolution applies only to its own failed wall samples. Raising
  // precision on the far corner must not retessellate the whole building.
  function localResolution(base:Earthwork,spots:XZ[],step:1|.5){
    const cells=new Map((base.plinthCells??[]).map(c=>[c[0]+c[1]*32768,c]));
    for(const [x,z] of spots)cells.set(x+z*32768,[x,z,step]);
    base.plinthCells=[...cells.values()];
  }
  const improved=refinements.map(j=>perimeterGround(j.site,region.models[j.site.model],firstFinish,j.threshold[1],.17,.55));
  for(const [i,{pad}] of refinements.entries()){
    if(!improved[i].length)continue;
    localResolution(pad,improved[i],1);
    finer=true;
  }
  if(finer)firstFinish=new Terrain(world.settings,world.earthworks).enableCache();
  const landings=joins.flatMap(({site,curb,walk})=>{
    const road=site.frontStreet&&roadById.get(site.frontStreet);
    const landing=road&&sidewalkLanding(site,road,curb,firstFinish,walk.id+"-public-landing");
    if(!landing)return [];
    const [x,,z]=landing.points[0],radius=Math.hypot(landing.halfWidth,landing.halfDepth??0)+landing.blend;
    const nearRail=region.islandRail?.lines.some(line=>line.points.slice(1).some((end,i)=>
      segment(x,z,line.points[i],end).distance<radius+6.2));
    return nearRail?[]:[landing];
  });
  world.earthworks.push(...landings);
  let finished=landings.length?new Terrain(world.settings,world.earthworks).enableCache():firstFinish;
  if(landings.length){
    // A severely distorted sidewalk can lie almost a metre off the surveyed
    // street plane. Bring the adjacent building pad and doorstep down with it.
    const revised=joins.flatMap(j=>{
      const height=curbLevel(j.curb,j.lift,finished);
      return Math.abs(height-j.curb[1])>.09?[{j,height}]:[];
    });
    for(const {j,height} of revised){
      const level=clamp(j.original,height-j.reach*approachGrade,height+j.reach*approachGrade);
      const movement=level-j.threshold[1];
      j.site.origin[1]+=movement;
      j.threshold[1]=level;
      j.curb[1]=height;
      j.walk.points[0][1]=j.pad.points[0][1]=level-.075;
      j.walk.points.at(-1)![1]=height-j.lift;
      syncCourt(j.site);
      if(!committed.has(j.pad)){world.earthworks.push(j.pad);committed.add(j.pad);}
    }
    if(revised.length)finished=new Terrain(world.settings,world.earthworks).enableCache();
  }
  // A corrected public landing or a neighbouring property's new bank can
  // change cells after the first pass. Resolve the rare confined corner
  // between a level plinth and the higher sidewalk on a cross street.
  for(let pass=0;pass<2;pass++){
    const finalCuts=joins.flatMap(j=>{
      const spots=perimeterGround(j.site,region.models[j.site.model],finished,j.threshold[1],.19,.68);
      return spots.length?[{...j,spots}]:[];
    });
    if(!finalCuts.length)break;
    for(const {site,pad,spots} of finalCuts){
      fitCollar(site,pad);
      localResolution(pad,spots,.5);
    }
    finished=new Terrain(world.settings,world.earthworks).enableCache();
  }
  // Refresh the assembled sidewalk grid on the finished terrain BEFORE tying
  // final thresholds, pads, and skewed frontage seams to the rendered sidewalk.
  paved=refreshPaved(finished);
  // A fine survey can shift the measured back of a narrow sidewalk. Tie the
  // finished floor AND its supporting pad to that elevation before furnishing
  // the facade. Otherwise the earlier pad can project through the final sill.
  for(let pass=0;pass<3;pass++){
    const corrections=joins.flatMap(j=>{
      if(!committed.has(j.pad))return [];
      const curb=curbLevel(j.curb,j.lift,finished);
      const support=clamp(j.original,curb-j.reach*approachGrade,curb+j.reach*approachGrade)-.075;
      return Math.abs(support-j.pad.points[0][1])>.012?[{j,support}]:[];
    });
    if(!corrections.length)break;
    for(const {j,support} of corrections){
      j.pad.points[0][1]=j.walk.points[0][1]=support;
      syncCourt(j.site);
    }
    finished=new Terrain(world.settings,world.earthworks).enableCache();
    paved=refreshPaved(finished);
  }
  for(const {site,threshold,curb,original,reach,lift} of joins){
    const y=curbLevel(curb,lift,finished);
    const level=clamp(original,y-reach*approachGrade,y+reach*approachGrade);
    curb[1]=y;
    site.origin[1]+=level-threshold[1];
    threshold[1]=level;
    syncCourt(site);
    const road=site.frontStreet&&roadById.get(site.frontStreet);
    if(road)setFrontageSeam(site,road,{surface:(x,z)=>{
      const height=paved(x,z);
      return height?height-lift:finished.surface(x,z);
    }},lift);
  }
  if(joins.length||retiredCentres.size){
    invalidatePeninsulaPlan(region);
    invalidateBlockGround(region);
    surveyBlockGround(region,finished);
    // Grade approved block alleys smoothly to match the exact back-of-sidewalk
    // elevation (minus CAPE_WALK_LIFT, which geometry.ts adds back at the curb).
    const alleyEdits:Earthwork[]=[];
    for(const alley of region.blockAlleys??[]){
      const pFrom=paved(alley.from[0],alley.from[1]);
      const pTo=alley.through?paved(alley.to[0],alley.to[1]):0;
      const tFrom=finished.surface(alley.from[0],alley.from[1]);
      const tTo=finished.surface(alley.to[0],alley.to[1]);
      const yFrom=pFrom?pFrom-CAPE_WALK_LIFT:tFrom;
      const yTo=alley.through?(pTo?pTo-CAPE_WALK_LIFT:tTo):tTo;
      const stepFrom=Math.abs(yFrom-tFrom),stepTo=alley.through?Math.abs(yTo-tTo):0;
      if(stepFrom<=.035&&stepTo<=.035)continue;
      const dx=alley.to[0]-alley.from[0],dz=alley.to[1]-alley.from[1],len=Math.hypot(dx,dz);
      if(len<1)continue;
      const ux=dx/len,uz=dz/len,hw=alley.width/2+.35;
      const count=Math.max(2,Math.ceil(len/5));
      const pts:V3[]=[];
      for(let s=0;s<=count;s++){
        const f=s/count,x=alley.from[0]+dx*f,z=alley.from[1]+dz*f;
        const linear=yFrom+(yTo-yFrom)*f;
        const nat=finished.surface(x,z);
        // Pin exact sidewalk level at the street end(s), blending smoothly into
        // the interior terrain over ~8 m so cross-block slopes stay natural.
        const endWeight=Math.max(Math.max(0,1-(f*len)/8),alley.through?Math.max(0,1-((1-f)*len)/8):0);
        const y=linear*endWeight+clamp(nat,linear-.22,linear+.22)*(1-endWeight);
        pts.push([x,y,z]);
      }
      alleyEdits.push({id:"block-alley-grade-"+alley.block,kind:"access",points:pts,
        halfWidth:hw,blend:1.35,surfaceStep:1,operation:"cut-fill"});
      // Where a road earthwork shoulder overlaps the alley mouth, a surveyed pad
      // with an explicit footprint takes precedence over the road shoulder.
      const addMouthPad=(tag:string,pt:XZ,dirX:number,dirZ:number,yEnd:number,yInner:number)=>{
        const span=3.2,mx=pt[0]+dirX*(span*.5),mz=pt[1]+dirZ*(span*.5);
        const nx=-dirZ*hw,nz=dirX*hw;
        const outline:XZ[]=[
          [pt[0]+nx,pt[1]+nz],[pt[0]+dirX*span+nx,pt[1]+dirZ*span+nz],
          [pt[0]+dirX*span-nx,pt[1]+dirZ*span-nz],[pt[0]-nx,pt[1]-nz],
        ];
        const slope=(yInner-yEnd)/span;
        alleyEdits.push({id:`block-alley-mouth-${alley.block}-${tag}`,kind:"pad",
          points:[[mx,(yEnd+yInner)*.5,mz]],halfWidth:span*.5,halfDepth:hw,
          yaw:-Math.atan2(dirZ,dirX),gradient:[dirX*slope,dirZ*slope],
          footprint:outline,blend:1.15,surfaceStep:1,operation:"cut-fill"});
      };
      if(stepFrom>.05){
        const innerY=yFrom+(yTo-yFrom)*Math.min(1,3.2/len);
        addMouthPad("start",alley.from,ux,uz,yFrom,innerY);
      }
      if(alley.through&&stepTo>.05){
        const innerY=yTo+(yFrom-yTo)*Math.min(1,3.2/len);
        addMouthPad("end",alley.to,-ux,-uz,yTo,innerY);
      }
    }
    if(alleyEdits.length)world.earthworks.push(...alleyEdits);
  }
  return {fitted,examined:eligible.length,withheld:unfitted.length};
}

interface DoorProbe {x:number;z:number;outX:number;outZ:number;sillY:number;primary:boolean}

function groundFloorDoors(site:TownSite,model:TownModel):DoorProbe[]{
  const sillY=site.origin[1]+model.entryHeight;
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  const toWorldDir=(lx:number,lz:number):XZ=>{
    const wx=c*lx-s*lz,wz=s*lx+c*lz,len=Math.hypot(wx,wz)||1;
    return [wx/len,wz/len];
  };
  const doors:DoorProbe[]=[];
  const [pex,pez]=sitePoint(site,model.entry[0],model.entry[1]);
  const [pox,poz]=toWorldDir(model.exit[0],model.exit[1]);
  doors.push({x:pex,z:pez,outX:pox,outZ:poz,sillY,primary:true});
  const seen:XZ[]=[[model.entry[0],model.entry[1]]];
  for(const leaf of model.entries??[]){
    const trig=leaf.trigger;
    if(!trig)continue;
    const leafY=leaf.pivot?leaf.pivot[1]:model.entryHeight;
    if(Math.abs(leafY-model.entryHeight)>.8)continue;
    const lx=trig[0],lz=trig[2];
    if(seen.some(([px,pz])=>Math.hypot(lx-px,lz-pz)<1.5))continue;
    seen.push([lx,lz]);
    const dxEdge=Math.abs(Math.abs(lx)-model.width/2);
    const dzEdge=Math.abs(Math.abs(lz)-model.depth/2);
    const [lox,loz]=dxEdge<dzEdge?[Math.sign(lx)||1,0]:[0,Math.sign(lz)||1];
    const [ox,oz]=toWorldDir(lox,loz);
    const [wx,wz]=sitePoint(site,lx,lz);
    doors.push({x:wx,z:wz,outX:ox,outZ:oz,sillY:site.origin[1]+leafY,primary:false});
  }
  return doors;
}

/** Final unified grading pass executed AFTER all regional & civic modules:
 * 1. Cuts any terrain still encroaching above a ground-floor door threshold.
 * 2. Generates gap-free concrete foundation stem walls (threshold 4 cm) on the
 *    true final terrain for every site without a built-in deep foundation.
 * 3. Adds concrete entrance landings & steps (> 8% grade) or smooth aprons for
 *    floating ground-floor doors, batched into region.furniture (kind: "stairs"). */
export function finalizeSiteGrading(world:World){
  const region=world.region;
  if(!region?.models.length)return;
  let terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const frontageWalk=urbanFrontageFloor(region.sites);
  const apronWalk=region.capeCoreAprons?.length?walkFromGrid(packCityWalk(capeCoreWalkPatches(region.capeCoreAprons)),true):()=>0;
  const driveWalk=region.capeCourtDrives?.length?walkFromGrid(packCityWalk(capeCoreWalkPatches(region.capeCourtDrives)),true):()=>0;
  const city=hasCivicInfrastructure(world)?cityPavement(region,planBlockGround(region).alleys,(x,z)=>terrain.surface(x,z)):undefined;
  let pavedWalk=city?walkFromGrid(packCityWalk(city.surfaces.filter(p=>p.continuous)),true):()=>0;

  // Build spatial index of all building footprints and roads to prevent door steps
  // from colliding with adjacent buildings or street carriageways.
  const siteExtents=region.models.map(buildingExtent);
  const buildingBins=cells<{site:TownSite;size:XZ}>();
  for(const site of region.sites){
    const size=siteExtents[site.model],r=Math.hypot(size[0],size[1]);
    buildingBins.insert({site,size},site.origin[0]-r,site.origin[2]-r,site.origin[0]+r,site.origin[2]+r);
  }
  const roadBins=cells<RoadEdge>();
  for(const road of region.roads){
    if(road.motorway||road.motorwayRamp)continue;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],len=run(xz(a),xz(b));
      if(len<.01||road.bridges?.some(([lo,hi])=>i>lo&&i<=hi)||road.tunnels?.some(([lo,hi])=>i>lo&&i<=hi))continue;
      const pad=road.width/2+6;
      roadBins.insert({road,a,b,index:i,length:len},Math.min(a[0],b[0])-pad,Math.min(a[2],b[2])-pad,Math.max(a[0],b[0])+pad,Math.max(a[2],b[2])+pad);
    }
  }
  const blockedSpot=(owner:TownSite,x:number,z:number,margin=.25)=>{
    for(const other of buildingBins.at(x,z)){
      if(other.site===owner)continue;
      const p=localPoint(other.site,x,z);
      if(Math.abs(p[0])<other.size[0]+margin&&Math.abs(p[1])<other.size[1]+margin)return true;
    }
    for(const {road,a,b} of roadBins.at(x,z)){
      if(segment(x,z,a,b).distance<road.width/2+.25)return true;
    }
    return false;
  };

  // Pass 1: Cut any remaining terrain mound encroaching above a ground-floor doorway.
  const doorCuts:Earthwork[]=[];
  for(const [i,site] of region.sites.entries()){
    const model=region.models[site.model];
    for(const [dIdx,door] of groundFloorDoors(site,model).entries()){
      const probe=door.primary?.45:.85;
      const px=door.x+door.outX*probe,pz=door.z+door.outZ*probe;
      // Skip if a surveyed civic apron/drive owns this doorway surface.
      if(apronWalk(px,pz)||driveWalk(px,pz))continue;
      const groundY=terrain.surface(px,pz);
      if(groundY>door.sillY+.025){
        const cx=px,cz=pz;
        const yaw=Math.atan2(door.outZ,door.outX);
        const pCells:[number,number,.5][]=[];
        for(let gz=4*Math.floor((cz-2)/4);gz<=cz+2;gz+=4)
          for(let gx=4*Math.floor((cx-2)/4);gx<=cx+2;gx+=4)pCells.push([gx,gz,.5]);
        doorCuts.push({id:`final-door-cut-${i}-${dIdx}`,kind:"pad",
          points:[[cx,door.sillY-.085,cz]],halfWidth:1.75,halfDepth:1.75,yaw:-yaw,
          blend:1.35,surfaceStep:1,plinthCells:pCells,pavementCeiling:true,operation:"cut-fill"});
      }
    }
  }
  if(doorCuts.length){
    world.earthworks.push(...doorCuts);
    terrain=new Terrain(world.settings,world.earthworks).enableCache();
    const nextCity=hasCivicInfrastructure(world)?cityPavement(region,planBlockGround(region).alleys,(x,z)=>terrain.surface(x,z)):undefined;
    pavedWalk=nextCity?walkFromGrid(packCityWalk(nextCity.surfaces.filter(p=>p.continuous)),true):()=>0;
  }

  // Pass 2: Rebuild all building foundation stem walls on the true final terrain
  // (removing any stale pre-cape stems first so there are zero duplicates).
  world.retainingWalls=(world.retainingWalls??[]).filter(w=>!w.id.includes("-stem-"));
  for(const [i,site] of region.sites.entries()){
    const model=region.models[site.model];
    const id=site.civicParcel?`civic-site-${i}`:`urban-frontage-pad-${i}`;
    const stems=urbanFoundationWalls(site,model,terrain,id);
    if(stems.length)world.retainingWalls.push(...stems);
  }

  // Pass 3: Generate concrete entrance landings & steps for floating ground-floor
  // doors (grade > 8% -> landing + steps; <= 8% gentle step/apron) batched into
  // region.furniture (kind: "stairs", zero extra draw calls, walkable in camera.ts).
  region.furniture=(region.furniture??[]).filter(p=>!p.id.startsWith("door-landing-")&&!p.id.startsWith("door-step-"));
  const sampleTop=(x:number,z:number)=>{
    const f=frontageWalk(x,z)||0,a=apronWalk(x,z)||0,d=driveWalk(x,z)||0,p=pavedWalk(x,z)||0,t=terrain.surface(x,z);
    return Math.max(f||-1e9,a||-1e9,d||-1e9,p||-1e9,t);
  };
  for(const [i,site] of region.sites.entries()){
    const model=region.models[site.model];
    for(const [dIdx,door] of groundFloorDoors(site,model).entries()){
      const probe=door.primary?.45:.85;
      const px=door.x+door.outX*probe,pz=door.z+door.outZ*probe;
      const groundY=sampleTop(px,pz);
      const drop=door.sillY-groundY;
      if(drop<=.15||drop>2.4)continue;
      // Do not build steps if there is an existing civic drive/apron flush or
      // if the immediate landing collides with another building or carriageway.
      if(blockedSpot(site,door.x+door.outX*.55,door.z+door.outZ*.55,.55))continue;
      const yaw=Math.atan2(door.outZ,door.outX);
      const width=1.85;
      // 1) Top concrete landing right outside the sill (0.05..0.95 m outward)
      const landingDepth=.90;
      const lx=door.x+door.outX*(landingDepth*.5),lz=door.z+door.outZ*(landingDepth*.5);
      const landTop=door.sillY-.012;
      const landBot=Math.min(terrain.surface(lx,lz),groundY)-.35;
      region.furniture.push({
        id:`door-landing-${i}-${dIdx}`,kind:"stairs",variant:0,tint:"#b5b2a8",
        center:[lx,(landTop+landBot)/2,lz],
        size:[landingDepth,Math.max(.08,landTop-landBot),width],
        yaw,
      });
      // 2) Descending steps from landing edge outward (riser <= 17 cm, tread 34 cm)
      const stepStart=landingDepth;
      const tread=.34;
      let curTop=landTop;
      for(let s=1;s<=10;s++){
        const dist=stepStart+(s-.5)*tread;
        const sx=door.x+door.outX*dist,sz=door.z+door.outZ*dist;
        if(blockedSpot(site,sx,sz,.55))break;
        const localGround=sampleTop(sx,sz);
        const remaining=curTop-localGround;
        if(remaining<=.11)break;
        const risersLeft=Math.max(1,Math.ceil(remaining/.17));
        const stepDrop=Math.min(.17,remaining/risersLeft);
        curTop-=stepDrop;
        if(curTop<=localGround+.03)break;
        const stepBot=Math.min(terrain.surface(sx,sz),localGround)-.30;
        region.furniture.push({
          id:`door-step-${i}-${dIdx}-${s}`,kind:"stairs",variant:0,tint:"#adaba1",
          center:[sx,(curTop+stepBot)/2,sz],
          size:[tread+.03,Math.max(.06,curTop-stepBot),width],
          yaw,
        });
      }
    }
  }
}

export function urbanFrontagePatches(sites:TownSite[]):FrontagePlane[]{
  return sites.flatMap(site=>site.frontage?entrancePlanes(site.frontage):[]);
}

export function urbanFrontageFloor(sites:TownSite[]){
  const floor=walkFromGrid(packCityWalk(urbanFrontagePatches(sites)));
  return (x:number,z:number)=>floor(x,z)||undefined;
}
