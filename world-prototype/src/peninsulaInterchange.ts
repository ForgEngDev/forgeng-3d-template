import {isPublishedIsland,type Road,type V3,type World} from "./contracts.ts";
import {airportRoadConflict} from "./islandAir.ts";
import {formations,roadCrossings,spans,split} from "./islandRing.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import {motorwayRoute,type MotorwayRoute} from "./motorwayNetwork.ts";
import {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";
import {invalidateBlockGround} from "./blockGround.ts";
import {invalidatePeninsulaPlan} from "./peninsulaPlan.ts";

const peninsulaJunction = {
  id:"south-peninsula", road:"island-link-peninsula-flyover-", city:"bay",
  destination:"BAY AVENUE", code:"M2",
};

const run=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const stationing=(points:V3[])=>{
  let length=0;
  return points.map((p,i)=>i?(length+=run(points[i-1],p)):0);
};
const rampWidth=3.75, gradeLimit=.065;
type Mouth={road:Road;index:number;station:number;node:string};
type Arm={road:Road;mouth:Mouth;terminal:number;streets:Road[]};

function slip(ring:MotorwayRoute,mouth:Mouth,side:number,outbound:boolean,end:V3,armLength:number,wing:number){
  const axis=side*(outbound?1:-1),start=mouth.station;
  const lead=70,points:V3[]=[];
  // The first 70 metres follow the actual shoulder as the lane peels away.
  for(let d=0;d<=lead;d+=3.5){
    const f=ring.frame(start+axis*d),s=d/lead,off=side*(f.halfWidth-1+wing*s*s);
    points.push([f.p[0]-f.dz*off,f.p[1]+motorwayCrossfall(off),f.p[2]+f.dx*off]);
  }
  const a=points.at(-1)!,previous=points.at(-2)!,length=run(previous,a);
  const f=ring.frame(start+axis*lead),tail=Math.min(armLength,run(a,end)*.60);
  const bx=a[0]+(a[0]-previous[0])/length*tail,bz=a[2]+(a[2]-previous[2])/length*tail;
  const cx=end[0]-(f.dx*axis*.93+f.dz*side*.37)*tail*.74;
  const cz=end[2]-(f.dz*axis*.93-f.dx*side*.37)*tail*.74;
  const intervals=Math.max(14,Math.ceil(run(a,end)/3));
  const leadIndex=points.length-1;
  for(let i=1;i<=intervals;i++){
    const t=i/intervals,u=1-t;
    points.push([u**3*a[0]+3*u*u*t*bx+3*u*t*t*cx+t**3*end[0],0,
      u**3*a[2]+3*u*u*t*bz+3*u*t*t*cz+t**3*end[2]]);
  }
  const stations=stationing(points),begin=stations[leadIndex],reach=stations.at(-1)!-begin;
  const grade=(a[1]-previous[1])/length;
  const first=Math.min(26,reach*.18),last=Math.min(22,reach*.15);
  const climb=(end[1]-a[1]-.5*grade*first)/(reach-.5*(first+last));
  for(let i=leadIndex+1;i<points.length;i++){
    const d=stations[i]-begin,rise=Math.min(first,d),fall=Math.max(0,d-reach+last);
    points[i][1]=a[1]+climb*d+(grade-climb)*rise*(1-rise/(2*first))-climb*fall*fall/(2*last);
  }
  points[points.length-1]=end;
  const maxGrade=Math.max(...points.slice(1).map((p,i)=>Math.abs(p[1]-points[i][1])/(stations[i+1]-stations[i])));
  if(maxGrade>gradeLimit)return;
  const radius=Math.min(...points.slice(2).map((c,i)=>{
    const a=points[i],b=points[i+1];
    const area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
    return area>1e-5?run(a,b)*run(b,c)*run(a,c)/(2*area):Infinity;
  }));
  if(radius<21)return;
  const id="ring-ramp-"+peninsulaJunction.id+"-"+(side===1?"positive":"negative")+"-"+(outbound?"off":"on");
  if(!outbound)points.reverse();
  return {id,points,width:rampWidth,maxGrade,motorwayRamp:{side,entering:outbound,
    destination:{code:peninsulaJunction.code,label:peninsulaJunction.destination}}} satisfies Partial<Road>;
}

/** A diamond around an existing overpass. Survey each arm independently and
 * commit all four together so neither direction can lose its return movement. */
export function addPeninsulaInterchange(world:World){
  if(!isPublishedIsland(world.settings)||!world.region)return;
  const region=world.region,roads=region.roads,ring=motorwayRoute(roads);
  const overpass=roads.find(r=>r.id.startsWith(peninsulaJunction.road));
  if(!ring||!overpass||overpass.id.includes("-section-")||!overpass.bridges?.length||
    roads.some(r=>r.motorwayRamp?.destination?.code===peninsulaJunction.code))return;
  const cover=overpass.bridges[0],terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const tracks=[...(region.islandRail?.lines??[]).map(l=>({points:l.points,width:18})),
    ...(region.transit?.reaches??[]).map(l=>({points:l.track,width:16}))];
  const trackDistance=corridorDistance(tracks,24);
  const otherRoads=roads.filter(r=>r!==overpass&&!r.id.startsWith("ring-ramp-feeder-"));
  const airport=region.airports?.airports??[];
  for(const [host,offset] of ring.offsets){
    const cross=roadCrossings(host.points,[overpass],false).find(c=>c.angle>.7);
    if(!cross||host.points[cross.station][1]>cross.height-6.5)continue;
    const metres=stationing(host.points),center=offset+metres[cross.station];
    const reference=ring.frame(center);
    const nearby=region.sites.filter(s=>run(s.origin,reference.p)<485).map(s=>{
      const m=region.models[s.model];
      return {site:s,x:s.origin[0],z:s.origin[2],c:Math.cos(s.yaw??0),s:Math.sin(s.yaw??0),u:m.width/2,v:m.depth/2};
    });
    const occupied=(road:Road)=>nearby.filter(b=>road.points.some(([x,,z])=>
      Math.abs((x-b.x)*b.c+(z-b.z)*b.s)<b.u+4.0&&Math.abs((z-b.z)*b.c-(x-b.x)*b.s)<b.v+4.0));
    const streets=otherRoads.filter(r=>r.points.some(p=>run(p,reference.p)<650));
    const sideOf=(p:V3)=>Math.sign((p[2]-reference.p[2])*reference.dx-(p[0]-reference.p[0])*reference.dz);
    const graph=new Map<string,{id:string;road:Road}[]>();
    for(const road of roads)if(!road.motorway&&!road.motorwayRamp)
      for(const [a,b] of [[road.from,road.to],[road.to,road.from]]){
        const row=graph.get(a)??[];row.push({id:b,road});graph.set(a,row);
      }
    const gate=region.settlements?.find(s=>s.id===peninsulaJunction.city)?.gate.id;
    const detours=new Map<string,boolean>();
    function connected(retired:Set<Road>){
      const key=[...retired].map(r=>r.id).sort().join("/");
      if(detours.has(key))return detours.get(key);
      // A completely retired cul-de-sac has no road or retained frontage
      // to reach. Every live junction must still have a route into town.
      const live=(id:string)=>graph.get(id)?.some(edge=>!retired.has(edge.road));
      const required=new Set([gate,...[...retired].flatMap(r=>[r.from,r.to]).filter(live)]);
      const visited=new Set([overpass!.to]),open=[overpass!.to];
      for(let i=0;i<open.length&&required.size;i++){
        required.delete(open[i]);
        for(const {id,road} of graph.get(open[i])??[]){
          if(retired.has(road)||visited.has(id))continue;
          visited.add(id);open.push(id);
        }
      }
      detours.set(key,required.size===0);
      return required.size===0;
    }
    const arms:Arm[]=[];
    for(const side of [-1,1])for(const outbound of [true,false]){
      const axis=side*(outbound?1:-1);
      const taken=arms.filter(a=>a.road.motorwayRamp!.side===side);
      const terminals=overpass.points.map((p,i)=>({p,i})).filter(({p,i})=>sideOf(p)===side && (i<cover[0]-1||i>cover[1]+1)
        &&run(p,reference.p)>31&&run(p,reference.p)<82&&taken.every(a=>run(overpass.points[a.terminal],p)>8));
      const noses=metres.map((s,i)=>({i,station:offset+s,reach:axis*(center-offset-s)}))
        .filter(({i,station,reach})=>i>0&&i<metres.length-1&&reach>=160&&reach<=465 &&
          [-85,-35,0,35,70].every(d=>!ring.frame(station+axis*d).elevated));
      let best:Arm|undefined,score=Infinity;
      for(const end of terminals)for(const nose of noses.filter((_,i)=>i%6===0)){
        const mouth={road:host,index:nose.i,station:nose.station,node:peninsulaJunction.id+"-"+side+"-"+(outbound?"off":"on")};
        for(const wing of [6,10,14])for(const length of [36,58,83]){
          const ramp=slip(ring,mouth,side,outbound,end.p,length,wing);
          if(!ramp)continue;
          const terminal=end.i===0?overpass.from:end.i===overpass.points.length-1?overpass.to:
            peninsulaJunction.id+"-collector-"+end.i;
          const road:Road={...ramp,to:outbound?terminal:mouth.node,from:outbound?mouth.node:terminal};
          if(road.points.some(([x,y,z])=>trackDistance(x,z,{y,tolerance:9})<6||
            y<terrain.waterLevel(x,z)+.7||terrain.base(x,z)-y>8))continue;
          if(airport.some(a=>airportRoadConflict(a,road)))continue;
          const overlaps=roadCrossings(road.points,[...streets,overpass,...arms.map(a=>a.road)],false)
            .filter(c=>run(road.points[c.station],end.p)>6&&Math.abs(road.points[c.station][1]-c.height)<7.5);
          const removals=[...new Set(overlaps.map(c=>c.road))];
          if(removals.length>2||removals.some(r=>r.width>7.2||!/^(bay-south-shore|gardens-lakeside)-/.test(r.id)))continue;
          if(!connected(new Set([...arms.flatMap(a=>a.streets),...removals])))continue;
          const lots=occupied(road);
          if(lots.length>7||lots.some(b=>region.models[b.site.model].floors>6))continue;
          let value=200*removals.length+150*lots.length+Math.abs(nose.reach-240)*.20+run(end.p,reference.p)*.22;
          for(const p of road.points)value+=Math.abs(terrain.base(p[0],p[2])-p[1])*.12;
          if(value>=score)continue;
          score=value;best={mouth,road,terminal:end.i,streets:removals};
        }
      }
      if(best)arms.push(best);
    }
    if(arms.length!==4)continue;
    const retired=new Set(arms.flatMap(a=>a.streets));
    const retiredIds=new Set([...retired].map(r=>r.id));
    const displaced=new Set(arms.flatMap(a=>occupied(a.road)).map(b=>b.site));
    for(const s of region.sites)if(s.frontStreet&&retiredIds.has(s.frontStreet))displaced.add(s);
    if(displaced.size>22)continue;
    for(const arm of arms){
      const types=arm.road.points.map(()=>0);
      arm.road.bridges=spans(arm.road.points.map((p,i,pts)=>i>10&&i<pts.length-10&&p[1]-terrain.base(p[0],p[2])>6),
        types,1,5);
    }
    const motorway=split(host,new Map(arms.map(a=>[a.mouth.index,a.mouth.node])));
    const collector=split(overpass,new Map(arms.map(a=>[a.terminal,a.road.motorwayRamp!.entering?a.road.to:a.road.from])));
    // Keep all splits on the retained regional connector, including its older bridge.
    collector.forEach((r,i)=>r.id=overpass.id+"-m2-"+i);
    roads.splice(roads.indexOf(host),1,...motorway);
    roads.splice(roads.indexOf(overpass),1,...collector,...arms.map(a=>a.road));
    region.roads=roads.filter(r=>!retired.has(r));
    const removed=new Set(region.sites.flatMap((site,i)=>displaced.has(site)?[i]:[]));
    for(const site of displaced){
      const city=region.settlements?.find(s=>site.frontStreet?.startsWith(s.id+"-"));
      if(city)city.count--;
    }
    region.sites=region.sites.filter((_,i)=>!removed.has(i));
    region.walks=region.walks.filter((_,i)=>!removed.has(i));
    region.civicBlocks=region.civicBlocks?.filter(b=>!b.roads.some(id=>retiredIds.has(id)));
    world.earthworks=world.earthworks.filter(edit=>!retiredIds.has(edit.id));
    for(const arm of arms)world.earthworks.push(...formations(arm.road).map(e=>({...e,motorway:true,halfWidth:rampWidth/2+1.5,blend:15})));
    invalidatePeninsulaPlan(region);
    invalidateBlockGround(region);
    return arms;
  }
}
