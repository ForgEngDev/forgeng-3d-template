import type {Road,V3,World,XZ} from "./contracts.ts";
import {Terrain,WEST,NORTH,MAP_SIZE,CORE_NORTH} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";
import {formations,split,spans,roadCrossings} from "./islandRing.ts";
import {distance} from "./islandRingAlignment.ts";
import {motorwayDesign,motorwayConnection} from "./motorwayProfile.ts";
import {islandRoad} from "./islandRoads.ts";

const horizontal=(a:XZ,b:XZ)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const xz=(p:V3):XZ=>[p[0],p[2]];
const lerp=(a:XZ,b:XZ,f:number):XZ=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const structures=(r:Road)=>[...r.bridges??[],...r.tunnels??[]];
const covered=(r:Road,i:number,pad=0)=>structures(r).some(([a,b])=>i>=a-pad&&i<=b+pad);

function stations(points:XZ[],spacing:number){
  const result:XZ[]=[points[0]];
  let remaining=spacing;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],run=horizontal(a,b);
    while(remaining<run){result.push(lerp(a,b,remaining/run));remaining+=spacing;}
    remaining-=run;
  }
  // Keep the last interval long enough to have a stable tangent.
  if(horizontal(result.at(-1)!,points.at(-1)!)<spacing*.4)result.pop();
  result.push(points.at(-1)!);
  return result;
}
function round(points:XZ[],passes:number){
  for(let pass=0;pass<passes;pass++){
    const next:XZ[]=[points[0]];
    for(let i=1;i<points.length;i++)next.push(lerp(points[i-1],points[i],.25),lerp(points[i-1],points[i],.75));
    next.push(points.at(-1)!);points=next;
  }
  return points;
}

/** Two on-grade stations on one existing section. The old through route
 * stays open as an arterial between both interchanges. Its other exits and
 * the surveyed city portals remain where the settlement planner put them. */
function gateways(roads:Road[],westX:number,eastX:number){
  let best:{road:Road;a:number;b:number;score:number}|undefined;
  for(const road of roads.filter(r=>r.motorway)){
    const candidates=road.points.map((p,i)=>({p,i})).filter(({p,i})=>
      i>=3&&i<road.points.length-3&&p[2]<-1450&&!covered(road,i,1)&&road.points[i+1][0]>road.points[i-1][0]);
    if(!candidates.length)continue;
    function nearest(x:number,z:number){
      return candidates.reduce((a,b)=>Math.hypot(b.p[0]-x,b.p[2]-z)<Math.hypot(a.p[0]-x,a.p[2]-z)?b:a);
    }
    const a=nearest(westX,-2900),b=nearest(eastX,-2950);
    if(b.i-a.i<55||b.p[0]-a.p[0]<1000)continue;
    const score=Math.hypot(a.p[0]-westX,a.p[2]+2900)+Math.hypot(b.p[0]-eastX,b.p[2]+2950);
    if(!best||best.score>score)best={road,a:a.i,b:b.i,score};
  }
  return best;
}

function tangent(road:Road,i:number){
  const a=road.points[i-1],b=road.points[i+1],run=distance(a,b);
  return {dx:(b[0]-a[0])/run,dz:(b[2]-a[2])/run,g:(b[1]-a[1])/run};
}

/** Survey alternative alignments in a kilometre-wide swath on each side of
 * the regional corridor. The control reaches identify the coastal valleys.
 * The active terrain, protected buildings and roads determine the stations. */
function northernSurvey(road:Road,a:number,b:number,t:Terrain,clear:(x:number,z:number)=>boolean):XZ[]{
  const start=xz(road.points[a]),end=xz(road.points[b]);
  const first=tangent(road,a),last=tangent(road,b);
  const guide=(u:number,v:number):XZ=>[WEST+MAP_SIZE*u,NORTH+MAP_SIZE*v];
  const guides=[start,[start[0]+first.dx*240,start[1]+first.dz*240] as XZ,
    guide(.145,.30),guide(.12,.22),guide(.15,.15),guide(.23,.12),guide(.31,.19),
    guide(.395,.13),guide(.46,.16),guide(.55,.145),guide(.65,.13),guide(.74,.17),
    guide(.84,.165),guide(.9,.225),guide(.85,.29),guide(.79,.34),guide(.70,.30),
    guide(.61,.30),[end[0]+400,end[1]-1000] as XZ,[end[0]-150,end[1]-500] as XZ,
    [end[0]-last.dx*210,end[1]-last.dz*210] as XZ,end];
  const center=stations(round(guides,3),145);
  const crossStep=56,bands=33,middle=(bands-1)/2;
  const rows=center.map((p,i)=>{
    const prev=center[Math.max(0,i-1)],next=center[Math.min(center.length-1,i+1)],run=horizontal(prev,next)||1;
    const nx=-(next[1]-prev[1])/run,nz=(next[0]-prev[0])/run;
    const maxOffset=Math.min(900,i*32,(center.length-1-i)*32);
    return Array.from({length:bands},(_,j)=>{
      const off=(j-middle)*crossStep,q:XZ=[p[0]+nx*off,p[1]+nz*off],h=t.base(...q);
      const valid=Math.abs(off)<=maxOffset&&clear(...q);
      // Deep bays can be crossed, but shoulders above ordinary high water,
      // gentler foothills and short approaches cost substantially less.
      const water=t.waterLevel(...q),depth=Math.max(0,water+2-h);
      const penalty=.0000025*off*off+.0018*Math.max(0,h-water-45)+Math.min(14,depth*.08)+(depth?1.6:0);
      return {q,h,valid,penalty,cost:Infinity,parent:-1};
    });
  });
  rows[0][middle].cost=0;
  for(let i=1;i<rows.length;i++)for(const [j,node] of rows[i].entries()){
    if(!node.valid)continue;
    for(let k=Math.max(0,j-3);k<=Math.min(bands-1,j+3);k++){
      const prev=rows[i-1][k];if(!Number.isFinite(prev.cost))continue;
      const gap=horizontal(prev.q,node.q),rise=Math.abs(node.h-prev.h);
      const cost=prev.cost+gap*(1+(node.penalty+prev.penalty)*.5)+rise*3+(k-j)**2*14;
      if(cost>=node.cost)continue;
      let ok=true;for(let m=1;m<Math.ceil(gap/20);m++)if(!clear(...lerp(prev.q,node.q,m/Math.ceil(gap/20)))){ok=false;break;}
      if(ok){node.cost=cost;node.parent=k;}
    }
  }
  let k=middle;
  if(!Number.isFinite(rows.at(-1)![k].cost))return [];
  const coarse:XZ[]=[];
  for(let i=rows.length-1;i>=0;i--){const node=rows[i][k];coarse.push(node.q);k=node.parent;}
  const path=stations(round(coarse.reverse(),3),17);
  return path.every(q=>clear(...q))?path:[];
}

export function addNorthernMotorway(world:World){
  const region=world.region!,terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const occupied=corridorDistance([...region.sites.map(site=>({points:[site.origin,site.origin],width:Math.hypot(region.models[site.model].width,region.models[site.model].depth)})),
    ...region.trails.map(points=>({points,width:4})),
    ...region.roads.filter(r=>!r.motorway&&!r.id.startsWith("island-link-")&&!r.id.startsWith("ring-ramp-"))],58);
  const a1=corridorDistance(region.roads.filter(r=>r.motorway),48);
  let selected:{road:Road;a:number;b:number;path:XZ[]}|undefined;
  const attempted=new Set<string>();
  // The ridge/shore survey is continuous but the first or last approach
  // sometimes faces a protected footpath or an occupied street.
  // Slide the connection along the existing alignment in that case.
  for(const [westX,eastX] of [[750,5300],[1100,5300],[500,5300],[1500,5300],[750,4900],[1100,5500],[1500,4550],[1900,5300]]){
    const gate=gateways(region.roads,westX,eastX);if(!gate)continue;
    const {road,a,b}=gate,id=road.id+"/"+a+"/"+b;if(attempted.has(id))continue;attempted.add(id);
    const clear=(x:number,z:number)=>occupied(x,z)>26&&(a1(x,z)>20||
      [a,b].some(i=>Math.hypot(x-road.points[i][0],z-road.points[i][2])<520));
    const path=northernSurvey(road,a,b,terrain,clear);
    if(path.length){selected={road,a,b,path};break;}
  }
  if(!selected){world.warnings.push("Nije pronađen slobodan koridor za severni krak A1.");return;}
  const {road,a,b,path}=selected;
  const dist=[0],points:V3[]=path.map(([x,z],i)=>{if(i)dist.push(dist[i-1]+horizontal(path[i-1],path[i]));return [x,terrain.height(x,z),z];});
  const n=points.length,original=points.map(p=>p[1]);
  const minimum=points.map(([x,h,z])=>{const water=terrain.waterLevel(x,z);return water+(h<water+1.4?8:1.5);});
  const local=region.roads.filter(r=>r.id.startsWith("island-link-")||r.id.startsWith("ring-ramp-"));
  const crossings=roadCrossings(points,local,false).map(cross=>{
    const half=Math.min(16,Math.ceil((cross.road.width/2+20)/(Math.max(.08,cross.angle)*16))+1);
    return {station:cross.station,first:Math.max(1,cross.station-half),last:Math.min(n-2,cross.station+half),roadY:cross.height};
  });
  for(const {first,last,roadY} of crossings)for(let i=first;i<=last;i++)
    minimum[i]=Math.max(minimum[i],roadY+7.6);
  const grade=(i:number,j:number)=>(road.points[j][1]-road.points[i][1])/distance(road.points[i],road.points[j]);
  const profile=motorwayConnection(points,minimum,dist,world.settings.maxRoadGrade,
    {height:road.points[a][1],grade:grade(a-1,a)},{height:road.points[b][1],grade:grade(b,b+1)});
  for(let i=0;i<n;i++)points[i][1]=profile[i];
  points[0]=road.points[a];points[n-1]=road.points[b];
  const overpass=new Uint8Array(n),underpass=new Uint8Array(n);
  for(const {station,first,last,roadY} of crossings){
    // A constrained approach can already pass beneath an established hillside
    // street. Keeping the roadbed/roof intact preserves its original grade.
    const structure=profile[station]<roadY-7.35?underpass:overpass;
    structure.fill(1,first,last+1);
  }
  const bridge=points.map(([x,y,z],i)=>!underpass[i]&&(!!overpass[i]||original[i]<terrain.waterLevel(x,z)+1.3||y-original[i]>9));
  const tunnel=points.map((p,i)=>!bridge[i]&&(!!underpass[i]||original[i]-p[1]>10));
  const types=Array(n).fill(0),bridges=spans(bridge,types,1,1);
  const tunnels=spans(tunnel.map((v,i)=>v&&!types[i]&&!types[i-1]&&!types[i+1]),types,2,3);
  const start="ring-western-divide",end="ring-eastern-divide";
  const extension:Road={id:"ring-northern",from:start,to:end,motorway:true,points,
    width:road.width,maxGrade:motorwayDesign.maxGrade,bridges,tunnels};
  const [left,old,right]=split(road,new Map([[a,start],[b,end]]));
  // Keep the cross-island shortcut and its grade-separated crossings. The new
  // through route has the divided carriageway and continuous A1 stationing.
  old.id="island-link-cross-island";old.motorway=false;old.width=8.2;
  region.roads.splice(region.roads.indexOf(road),1,left,extension,right,old);
  // The old ring was graded as one unsplit corridor. Retire its roadbed here
  // and grade the active A1 sections and the narrower cross-island road using
  // their actual classifications. Otherwise the wider superseded roadbed can
  // win ownership at the fork and rise through the outer through lane.
  for(let i=world.earthworks.length-1;i>=0;i--){
    const e=world.earthworks[i];
    if(e.motorway&&(e.id==="ring-coastal"||e.id==="ring-coastal-deck-clearance"))world.earthworks.splice(i,1);
  }
  world.earthworks.push(...formations(old));
  for(const section of region.roads.filter(r=>r.motorway))world.earthworks.push(...formations(section));
  connectNorthShore(world,extension,terrain);
  // The earlier rockfall pass predates the new earthworks. Remove only loose
  // talus inside the new graded works or shore feeder's working shoulder.
  const works=corridorDistance(region.roads.filter(r=>r.id.startsWith("ring-northern")||r.id==="ring-ramp-north-shore"),16);
  region.rocks=region.rocks.filter(r=>works(r.origin[0],r.origin[2])>r.length+2);
  return extension;
}

/** An actual feeder, connected at both graph nodes on dry approaches outside
 * the bridge and bore limits, gives the north-shore road its own exit. */
function connectNorthShore(world:World,trunk:Road,t:Terrain){
  const region=world.region!;
  const local=region.roads.filter(r=>r.id.startsWith("island-link-northern-shore"));
  const candidates:{r:Road;i:number;j:number;distance:number}[]=[];
  for(let i=8;i<trunk.points.length-8;i+=4){
    const p=trunk.points[i];if(p[2]>CORE_NORTH-1200||covered(trunk,i,2))continue;
    for(const r of local)for(let j=3;j<r.points.length-3;j+=4){
      const d=distance(p,r.points[j]);
      if(d>=65&&d<1000&&!covered(r,j,1))candidates.push({r,i,j,distance:d});
    }
  }
  const sites=corridorDistance(region.sites.map(s=>({points:[s.origin,s.origin],width:Math.hypot(region.models[s.model].width,region.models[s.model].depth)})),36);
  const highwayGap=corridorDistance([trunk],60),shoreRoadGap=corridorDistance(local,35);
  for(const {r,i,j} of candidates.sort((a,b)=>a.distance-b.distance).slice(0,60)){
    const start={point:trunk.points[i],id:"ring-north-shore-exit"},end={point:r.points[j],id:"north-shore-interchange"};
    const clear=(x:number,z:number)=>sites(x,z)>20&&
      (highwayGap(x,z)>4||Math.hypot(x-start.point[0],z-start.point[2])<32)&&
      (shoreRoadGap(x,z)>4||Math.hypot(x-end.point[0],z-end.point[2])<24);
    const ramp=islandRoad("ring-ramp-north-shore",[start],end,t,clear);
    if(!ramp)continue;
    region.roads.splice(region.roads.indexOf(trunk),1,...split(trunk,new Map([[i,start.id]])));
    region.roads.splice(region.roads.indexOf(r),1,...split(r,new Map([[j,end.id]])));
    region.roads.push(ramp);world.earthworks.push(...formations(ramp));return;
  }
}
