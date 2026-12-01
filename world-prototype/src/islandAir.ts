import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {Terrain,EAST,NORTH,SOUTH,WEST,CORE_WEST,CORE_NORTH,CORE_SIZE} from "./terrain.ts";
import {peninsulaShore} from "./coastline.ts";
import {inside} from "./math.ts";
import {fenceDistance} from "./fences.ts";
import {metroCentre,metroRadii} from "./metroZoning.ts";
import {corridorDistance} from "./woodland.ts";
import {ruralAlignment} from "./ruralAlignment.ts";
import {furnishAirport} from "./islandAirBuildings.ts";
import {planAirportFlight,type AirportFlight} from "./islandAirService.ts";

export interface IslandAirport {
  id:"airport"|"airfield"; name:string; center:V3; yaw:number; length:number; width:number;
  gradient:XZ; profile:XZ[]; terminal:V3; accessRoadId:string; settlement:string;
}
export interface IslandAirNetwork {
  airports:IslandAirport[];
  routes:{from:string;to:string;distance:number;flight?:AirportFlight}[];
}
type Site={airport:IslandAirport;host:Road;index:number;approach:Road;score:number};
type Clearance=(x:number,z:number)=>number;
type RoadTie={road:Road;i:number;node?:string};

function urbanEdgeTies(world:World):RoadTie[]{
  const r=world.region!,ties:RoadTie[]=[];
  for(const city of r.settlements??[]){
    if(!["bay","east","gardens"].includes(city.id))continue;
    const boundary=new Set(city.boundary?.flatMap(([x,z,u,v])=>[x+","+z,u+","+v]));
    for(const road of r.roads)if(road.id.startsWith(city.id+"-"))
      for(const [i,node] of [[0,road.from],[road.points.length-1,road.to]] as const){
        const [x,,z]=road.points[i];
        if(boundary.has(x+","+z))ties.push({road,i,node});
      }
  }
  return ties;
}

function feederTies(roads:Road[],spacing:number) {
  const ties:RoadTie[]=[];
  for(const road of roads.filter(r=>r.id.startsWith("island-link-"))){
    let last:V3|undefined;
    for(let i=2;i<road.points.length-2;i++){
      const p=road.points[i];
      if(last && Math.hypot(last[0]-p[0],last[2]-p[2])<spacing ||
         [...(road.bridges??[]),...(road.tunnels??[])].some(([a,b])=>i>=a-2&&i<=b+2))continue;
      ties.push({road,i});last=p;
    }
  }
  return ties;
}

/** The runway axis follows the world yaw convention. Local +v points landside. */
export function airportSegment(a:IslandAirport,u:number) {
  const p=a.profile,i=Math.max(1,Math.min(p.length-1,Math.floor((u/a.length+.5)*(p.length-1))+1));
  const [x,y]=p[i-1],slope=(p[i][1]-y)/(p[i][0]-x);
  return {height:y+(u-x)*slope,slope};
}
export function airportGradient(a:IslandAirport,u:number):XZ {
  const c=Math.cos(a.yaw),s=Math.sin(a.yaw),cross=s*a.gradient[0]+c*a.gradient[1];
  const {slope}=airportSegment(a,u);
  return [c*slope+s*cross,-s*slope+c*cross];
}
export function airportPoint(a:IslandAirport,u:number,v:number):V3 {
  const c=Math.cos(a.yaw),s=Math.sin(a.yaw),dx=c*u+s*v,dz=-s*u+c*v;
  return [a.center[0]+dx,airportSegment(a,u).height+(s*a.gradient[0]+c*a.gradient[1])*v,a.center[2]+dz];
}
export function airportDimensions(major:boolean,length=1050) {
  if(!major)return {apronHalf:32,back:71,apronStart:32,terminalWidth:23};
  return length<=650?{apronHalf:40,back:87,apronStart:37,terminalWidth:35}:{apronHalf:58,back:113,apronStart:54,terminalWidth:54};
}
export function airportClearance(airports:readonly IslandAirport[],x:number,z:number,margin=0) {
  for(const a of airports){
    const dx=x-a.center[0],dz=z-a.center[2],c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    const u=Math.abs(dx*c-dz*s),v=dx*s+dz*c;
    const d=airportDimensions(a.id==="airport",a.length);
    if(u<a.length/2+45+margin && Math.abs(v)<a.width/2+15+margin ||
       u<d.apronHalf+7+margin && v>0-margin && v<d.back+margin)return true;
  }
  return false;
}

/** Leave a grass margin beside the runway and widening open land beyond its
 * thresholds. A neighborhood, factory yard or future lot must all respect it. */
export function airportDevelopmentClearance(airports:readonly IslandAirport[],x:number,z:number,margin=0){
  if(airportClearance(airports,x,z,margin))return true;
  return airports.some(a=>{
    const dx=x-a.center[0],dz=z-a.center[2],c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    const beyond=Math.abs(dx*c-dz*s)-a.length/2,across=Math.abs(dx*s+dz*c);
    return beyond<(a.id==="airport"?600:440)+margin &&
      across<a.width/2+45+margin+.12*Math.max(0,beyond);
  });
}

/** Test the entire paved road between stations in runway coordinates. Allow
 * the airport's own public spur into the forecourt on the landside only. */
export function airportRoadConflict(a:IslandAirport, road:Pick<Road,"id"|"width"|"points">){
  const c=Math.cos(a.yaw),s=Math.sin(a.yaw),[cx,,cz]=a.center;
  const d=airportDimensions(a.id==="airport",a.length),margin=road.width/2;
  const back=road.id===a.accessRoadId?d.back-6:d.back;
  const reach=Math.hypot(a.length/2+45+margin,Math.max(back,a.width/2+15)+margin);
  for(let i=1;i<road.points.length;i++){
    const p=road.points[i-1],q=road.points[i];
    if(Math.min(p[0],q[0])>cx+reach||Math.max(p[0],q[0])<cx-reach||
       Math.min(p[2],q[2])>cz+reach||Math.max(p[2],q[2])<cz-reach)continue;
    const x=(p[0]+q[0])/2-cx,z=(p[2]+q[2])/2-cz,dx=(q[0]-p[0])/2,dz=(q[2]-p[2])/2;
    const u=x*c-z*s,v=x*s+z*c,du=dx*c-dz*s,dv=dx*s+dz*c;
    // Separating axes for a segment and a rectangle: the runway axes and
    // the normal to the road. Expand by the pavement half-width at corners.
    const touches=(halfU:number,minV:number,maxV:number)=>{
      const hu=halfU+margin,hv=(maxV-minV)/2+margin,cv=v-(maxV+minV)/2;
      return Math.abs(u)<=hu+Math.abs(du)&&Math.abs(cv)<=hv+Math.abs(dv)&&
        Math.abs(u*dv-cv*du)<=hu*Math.abs(dv)+hv*Math.abs(du);
    };
    if(touches(a.length/2+45,-a.width/2-15,a.width/2+15)||touches(d.apronHalf+7,0,back))return true;
  }
  return false;
}

function obstacles(world:World) {
  const region=world.region!,occupied:{points:V3[];width:number}[]=[...world.roads,...region.roads,
    ...region.trails.map(points=>({points,width:3}))];
  const add=(p:V3,r:number)=>occupied.push({points:[p,p],width:r*2});
  for(const site of region.sites){
    const m=region.models[site.model];add(site.origin,Math.hypot(m.width,m.depth)*.5);
  }
  for(const b of world.buildings){
    const {min,max}=b.bounds;add([(min[0]+max[0])/2,max[1],(min[2]+max[2])/2],Math.hypot(min[0]-max[0],min[2]-max[2])/2);
  }
  for(const rock of region.rocks)add(rock.origin,Math.max(rock.width,rock.length));
  return corridorDistance(occupied,52);
}

function* feederSites(ties:RoadTie[],major:boolean){
  for(const {road:host,i:index} of ties){
    const source=host.points[index];
    const prev=host.points[index-2],next=host.points[index+2],bearing=Math.atan2(next[2]-prev[2],next[0]-prev[0]);
    for(const offset of [major?185:125,245,275,325,430,550,680,750,850])for(const turn of [0,-.27,.27,-.5,.5,-.67,.67,-.84,.84,-1.08,1.08])for(const side of [0,Math.PI]){
      const angle=bearing+turn+side,c=Math.cos(angle),s=Math.sin(angle);
      yield {x:source[0]+s*offset,z:source[2]-c*offset,angle};
    }
  }
}

/** Keep the metropolitan airfield on the outer plain. The runway heading is
 * surveyed independently of the feeder, including the landside of each axis. */
function* peninsulaAirfieldSites(world:World,ties:RoadTie[]){
  const centre=metroCentre(world.region!);
  if(!centre)return;
  const outline=peninsulaShore.map(([u,v]):XZ=>[CORE_WEST+u*CORE_SIZE,CORE_NORTH+v*CORE_SIZE]);
  const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]),east=Math.max(...xs),south=Math.max(...zs);
  for(let x=Math.min(...xs);x<=east;x+=32){
    for(let z=Math.min(...zs);z<=south;z+=32){
      if(Math.hypot(x-centre[0],z-centre[1])<metroRadii.urban||!inside([x,z],outline)||
        !outline.some((p,i)=>fenceDistance(x,z,p,outline[(i+1)%outline.length])<440)||
        !ties.some(({road,i})=>Math.hypot(x-road.points[i][0],z-road.points[i][2])<1470))continue;
      for(let heading=0;heading<36;heading++)yield {x,z,angle:heading*Math.PI/18};
    }
  }
}
function candidates(world:World,t:Terrain,clear:Clearance,major:boolean,existing:IslandAirport[],length:number,periphery=false) {
  const region=world.region!,cities=region.settlements??[],width=major?(length<=650?24:30):18,d=airportDimensions(major,length);
  const options:Site[]=[],ties=feederTies(region.roads,55);
  if(periphery)ties.push(...urbanEdgeTies(world));
  for(const {x,z,angle} of periphery?peninsulaAirfieldSites(world,ties):feederSites(ties,major)){
    const c=Math.cos(angle),s=Math.sin(angle);
    if(x<WEST+length/2 || x>EAST-length/2 || z<NORTH+length/2 || z>SOUTH-length/2 ||
      existing.some(a=>Math.hypot(x-a.center[0],z-a.center[2])<2800) || clear(x,z)<width/2+20)continue;
    const h=t.base(x,z);
    if(h<t.settings.water+4 || h>165)continue;
    const l=length/2;
    const low=t.base(x-l*c,z-l*s),high=t.base(x+l*c,z+l*s),slope=(high-low)/length;
    const grade=major?(length<=650?.020:.018):.022;
    if(Math.abs(slope)>grade+.004 || Math.abs(h-(high+low)/2)>4+l*grade*.8)continue;
    const cross=(t.base(x-s*22,z+c*22)-t.base(x+s*22,z-c*22))/44;
    const sideSlope=Math.max(-.012,Math.min(.012,cross));
    // Survey a longitudinal profile. The bounded envelope allows a gentle crest or sag.
    const half=Math.ceil(l/65),step=l/half;
    const levels=Array.from({length:2*half+1},(_,i)=>t.base(x+(i-half)*step*c,z+(i-half)*step*s));
    const upper=[...levels],lower=[...levels];
    for(const dir of [1,-1])for(let j=1;j<levels.length;j++){
      const i=dir>0?j:levels.length-1-j;
      upper[i]=Math.max(upper[i],upper[i-dir]-step*grade);lower[i]=Math.min(lower[i],lower[i-dir]+step*grade);
    }
    const mid=upper.map((p,i)=>(p+lower[i])/2);
    const profile=mid.map((p,i):XZ=>[(i-half)*step,(2*p+(mid[i-1]??p)+(mid[i+1]??p))/4]);
    // The stand and terminal share one plane across the central two stations.
    profile[half][1]=(profile[half-1][1]+profile[half+1][1])/2;
    const y=profile[half][1];
    const city=cities.filter(p=>!major || p.id==="cape" || p.id==="terraces")
      .sort((a,b)=>Math.hypot(x-a.center[0],z-a.center[2])-Math.hypot(x-b.center[0],z-b.center[2]))[0];
    const id=major?"airport":"airfield",airport:IslandAirport={id,name:major?(length<=650?"Regionalni aerodrom · kratka pista":"Regionalni aerodrom"):
      periphery?"Sportski aerodrom · Južno poluostrvo":"Sportski aerodrom",
      center:[x,y,z],yaw:-angle,gradient:[c*slope-s*sideSlope,s*slope+c*sideSlope],profile,length,width,terminal:[0,0,0],
      accessRoadId:id+"-access",settlement:city?.id??""};
    const regionalDistance=city?Math.hypot(x-city.center[0],z-city.center[2]):0;
    const errorLimit=Math.min(3.1,world.settings.maxEarthwork);
    let worst=0,squared=0,count=0;
    function survey(u:number,v:number,gap:number){
      const [px,py,pz]=airportPoint(airport,u,v),ground=t.base(px,pz),error=Math.abs(ground-py);
      if(error>errorLimit || Math.min(ground,py)<t.waterLevel(px,pz)+1.5 || clear(px,pz)<gap)return false;
      squared+=error*error;count++;worst=Math.max(worst,error);return true;
    }
    let valid=true;
    for(const u of [-l,-l*.5,0,l*.5,l]){
      if(!survey(u,0,width/2+20)){valid=false;break;}
    }
    if(!valid)continue;
    for(let k=0;k<=Math.ceil(length/22);k++){
      const u=-l+length*k/Math.ceil(length/22);
      if(![-width/2-4,0,width/2+4].every(v=>survey(u,v,17))){valid=false;break;}
    }
    if(!valid)continue;
    for(let u=-d.apronHalf;u<=d.apronHalf;u+=d.apronHalf/4){
      for(let v=width/2;v<=d.back+1;v+=(d.back-width/2)/6){
        if(!survey(u,v,12)){valid=false;break;}
      }
      if(!valid)break;
    }
    if(!valid)continue;
    // Reject rising terrain across the approach funnel at either threshold.
    for(const end of [-1,1]){
      const threshold=airportPoint(airport,end*l,0);
      for(let run=30;run<=510;run+=40)for(const across of [-1,0,1]){
        const [px,,pz]=airportPoint(airport,end*(l+run),across*(width/2+run*.09));
        if(t.base(px,pz)>threshold[1]+run*.045 || run<65&&clear(px,pz)<8){valid=false;break;}
      }
    }
    if(!valid)continue;
    airport.terminal=airportPoint(airport,0,d.back+.5);
    // A dedicated two-way public entrance reaches the terminal forecourt from an existing feeder.
    const nearby=ties.map(tie=>{
      const p=tie.road.points[tie.i],dist=Math.hypot(p[0]-airport.terminal[0],p[2]-airport.terminal[2]);
      const outward=(p[0]-airport.terminal[0])*(-s)+(p[2]-airport.terminal[2])*c;
      return {...tie,dist,outward};
    }).filter(k=>k.dist>26 && k.dist<(periphery?1500:1200) && k.outward>12).sort((a,b)=>a.dist-b.dist);
    for(const {road,i,node,dist} of nearby.slice(0,periphery?32:14)){
      const start=road.points[i],before=road.points[Math.max(0,i-1)],after=road.points[Math.min(road.points.length-1,i+1)];
      const bearing=Math.atan2(after[2]-before[2],after[0]-before[0]),nx=-Math.sin(bearing),nz=Math.cos(bearing);
      const dir=Math.sign((airport.terminal[0]-start[0])*nx+(airport.terminal[2]-start[2])*nz)||1;
      const ground=(px:number,pz:number)=>{
        // The final metres are on the already surveyed terminal forecourt.
        const du=(px-x)*c+(pz-z)*s,v=(pz-z)*c-(px-x)*s;
        const blend=Math.max(0,Math.min(1,(d.back+14-v)/14,(d.apronHalf+8-Math.abs(du))/8));
        const h=t.height(px,pz);
        return h+blend*(airportPoint(airport,du,v)[1]-h);
      };
      const onward=i===0?-1:1;
      const direction:XZ=node?[onward*Math.cos(bearing),onward*Math.sin(bearing)]:[dir*nx,dir*nz];
      const route=ruralAlignment({start:{point:start,direction},
        end:{point:airport.terminal,direction:[s,-c]},ground,water:t.settings.water,limit:world.settings.maxRoadGrade,
        allowed:(px,pz)=>Math.hypot(px-start[0],pz-start[2])<20 || clear(px,pz)>5.5 &&
          (px-x)*(-s)+(pz-z)*c>d.back-6 && t.height(px,pz)>t.waterLevel(px,pz)+1});
      if(!route || route.points.some(([px,py,pz])=>Math.abs(t.height(px,pz)-py)>world.settings.maxEarthwork))continue;
      const approach:Road={id:airport.accessRoadId,from:node??id+"-junction",to:id+"-terminal",width:major?7.2:5.8,points:route.points,maxGrade:route.maxGrade};
      const score=3*Math.sqrt(squared/count)+worst+.002*dist+regionalDistance*(major?.0012:.0007)
        +(existing[0]?.settlement===city?.id?3:0);
      options.push({airport,host:road,index:i,approach,score});break;
    }
  }
  return options.sort((a,b)=>a.score-b.score);
}

function connect(world:World,site:Site) {
  const {host,index,approach,airport:a}=site,region=world.region!,d=airportDimensions(a.id==="airport",a.length);
  // Split the feeder at the shared station so route finding and surface geometry agree.
  const cut=(lo:number,hi:number,spans?:[number,number][])=>spans?.filter(([x,y])=>x>=lo&&y<=hi).map(([x,y]):[number,number]=>[x-lo,y-lo]);
  if(index>0&&index<host.points.length-1){
    const tail:Road={...host,id:host.id+"-"+a.id,from:approach.from,points:host.points.slice(index),
      bridges:cut(index,Infinity,host.bridges),tunnels:cut(index,Infinity,host.tunnels)};
    const head:Road={...host,to:approach.from,points:host.points.slice(0,index+1),
      bridges:cut(0,index,host.bridges),tunnels:cut(0,index,host.tunnels)};
    region.roads.splice(region.roads.indexOf(host),1,head,tail);
  }
  region.roads.push(approach);
  const pad=(id:string,u:number,v:number,halfWidth:number,halfDepth:number):Earthwork=>({
    id:a.id+"-"+id,kind:"pad",points:[airportPoint(a,u,v)],halfWidth,halfDepth,yaw:a.yaw,gradient:airportGradient(a,u),blend:8,operation:"cut-fill"});
  for(let i=1;i<a.profile.length;i++){
    const u=a.profile[i-1][0],v=a.profile[i][0];
    world.earthworks.push(pad("runway-"+i,(u+v)/2,0,(v-u)/2+3,a.width/2+5));
  }
  world.earthworks.push(
    pad("apron",0,(d.back+d.apronStart)/2,d.apronHalf+3,(d.back-d.apronStart)/2+4),
    pad("taxiway",-d.apronHalf*.67,d.apronStart*.56,a.width*.35+4,d.apronStart*.48),
    {id:approach.id,kind:"road",points:approach.points,halfWidth:approach.width/2+.8,blend:6,operation:"cut-fill"});
  region.furniture.push(...furnishAirport(a));
}

export function addIslandAirports(world:World,t:Terrain):IslandAirNetwork {
  const airports:IslandAirport[]=[];
  for(const major of [true,false]){
    const clear=obstacles(world);
    const roads=[...world.roads,...world.region!.roads];
    survey:for(const periphery of major?[false]:[true,false])for(const length of major?[1050,850,720,610]:[610,480,420]){
      const site=candidates(world,t,clear,major,airports,length,periphery).find(({airport,approach})=>
        !roads.some(road=>airportRoadConflict(airport,road))&&!airportRoadConflict(airport,approach)&&
        !airports.some(other=>airportRoadConflict(other,approach)));
      if(site){connect(world,site);airports.push(site.airport);break survey;}
    }
  }
  const [a,b]=airports;
  const routes=a&&b?[{from:a.id,to:b.id,distance:Math.hypot(a.center[0]-b.center[0],a.center[2]-b.center[2])}]:[];
  return {airports,routes};
}

/** Survey the operating flight after every city roof and approach road exists. */
export function finishAirportFlight(world:World,t:Terrain){
  const network=world.region?.airports;
  if(!network)return;
  for(const route of network.routes){
    const a=network.airports.find(field=>field.id===route.from),b=network.airports.find(field=>field.id===route.to);
    if(a&&b)route.flight=planAirportFlight(world,t,a,b);
  }
}
