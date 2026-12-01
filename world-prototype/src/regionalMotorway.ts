import type {Road,V3,World} from "./contracts.ts";
import {formations,roadCrossings,spans,split} from "./islandRing.ts";
import {motorwayCrossfall,motorwayHalfWidth} from "./motorwayFormation.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import {airportRoadConflict} from "./islandAir.ts";
import {refineOpenMotorway} from "./motorwayCurves.ts";
import {Terrain} from "./terrain.ts";
import {inDistrict} from "./districtFootprint.ts";
import {corridorDistance} from "./woodland.ts";
import {reshapeEastStationJunction} from "./eastStationRoad.ts";

const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const chain=(points:V3[])=>{
  let s=0;
  return points.map((p,i)=>i?(s+=run(points[i-1],p)):0);
};
const covered=(r:Road,i:number)=>[...r.bridges??[],...r.tunnels??[]].some(([a,b])=>i>=a&&i<=b);
const shifted=(p:V3,dx:number,dz:number,off:number):V3=>[p[0]-dz*off,p[1]+motorwayCrossfall(off),p[2]+dx*off];

/** The earlier rural surveys are used to site districts, airports and the A4.
 * Publish the final rights of way after those plans have been laid out. */
export function retireRuralLinks(world:World){
  const region=world.region!;
  const motorwayNodes=new Set(region.roads.filter(r=>r.motorway).flatMap(r=>[r.from,r.to]));
  const legacy=(id:string)=>id.startsWith("ring-ramp-")||id.startsWith("island-link-")||id==="regional-link";
  const airportAccess=new Set(region.airports?.airports.map(a=>a.accessRoadId));
  const urban=region.roads.filter(r=>!r.motorway&&!r.motorwayRamp&&!legacy(r.id)&&!airportAccess.has(r.id));
  const urbanNodes=new Set(urban.flatMap(r=>[r.from,r.to]));
  const streets=corridorDistance(urban,80);
  const candidates=region.roads.filter(r=>legacy(r.id)&&!r.motorway&&!r.motorwayRamp&&
    !r.id.startsWith("ring-ramp-")&&!motorwayNodes.has(r.from)&&!motorwayNodes.has(r.to));
  const access=new Set<Road>();
  // Keep only the shortest existing landside approach from each terminal
  // to an urban street. The rest of the former coastal through-road retires.
  for(const feeder of region.roads.filter(r=>airportAccess.has(r.id))){
    const pending=[{node:feeder.from,distance:0,path:[] as Road[]}],visited=new Set<string>();
    while(pending.length){
      pending.sort((a,b)=>b.distance-a.distance);
      const {node,distance,path}=pending.pop()!;
      if(visited.has(node))continue;
      if(urbanNodes.has(node)){for(const r of path)access.add(r);break;}
      visited.add(node);
      for(const r of candidates){
        if(r.from!==node&&r.to!==node)continue;
        const next=r.from===node?r.to:r.from;
        if(!visited.has(next))pending.push({node:next,distance:distance+chain(r.points).at(-1)!,path:[...path,r]});
      }
    }
  }
  region.roads=region.roads.filter(road=>{
    if(road.motorway||road.motorwayRamp)return true;
    if(road.id.startsWith("island-link-peninsula-flyover-")&&/-m2-\d+$/.test(road.id))return true;
    if(motorwayNodes.has(road.from)||motorwayNodes.has(road.to))return false;
    if(!legacy(road.id))return true;
    return access.has(road)||!road.id.startsWith("ring-ramp-")&&(
      road.points.every(([x,,z])=>streets(x,z)<75)||
      (region.settlements??[]).some(city=>road.points.every(([x,,z])=>inDistrict(city,x,z,12))));
  });
  const degree=new Map<string,number>();
  for(const road of [...world.roads,...region.roads])for(const node of [road.from,road.to]){
    degree.set(node,(degree.get(node)??0)+1);
  }
  const frontages=new Set(region.sites.map(site=>site.frontStreet));
  const stationDistance=corridorDistance((region.islandRail?.stations??[]).map(s=>({
    points:s.approach??[s.access,s.access],width:4,
  })),30);
  // A clipped survey leg can survive the district proximity check while ending
  // at a former exit. Keep the shared approach up to the last live connection.
  const stubs=region.roads.filter(r=>legacy(r.id)&&!r.motorway&&!r.motorwayRamp&&!access.has(r)&&
    r.id.includes("-urban-leg-")&&!frontages.has(r.id)&&
    [r.from,r.to].some(node=>node.startsWith("island-link-")&&node.includes("-exit-")&&degree.get(node)===1)&&
    r.points.every(([x,,z])=>stationDistance(x,z)>8));
  if(stubs.length)region.roads=region.roads.filter(r=>!stubs.includes(r));
  const protectedIds=new Set(region.roads.filter(r=>r.motorway||r.motorwayRamp)
    .flatMap(r=>[r.id,r.id+"-deck-clearance"]));
  const retained=corridorDistance(region.roads.filter(r=>!r.motorway&&!r.motorwayRamp),90);
  const stubDistance=corridorDistance(stubs,60);
  world.earthworks=world.earthworks.flatMap(e=>{
    if(e.kind!=="road"||!legacy(e.id)||protectedIds.has(e.id))return [e];
    // Preserve the surveyed grade of occupied frontages and retained accesses.
    const parts:typeof world.earthworks=[];
    let first=-1;
    for(let i=0;i<e.points.length;i++){
      const [x,,z]=e.points[i];
      const distance=retained(x,z);
      if(distance<(stubDistance(x,z)<42?15:70)){if(first<0)first=Math.max(0,i-1);}
      else if(first>=0){parts.push({...e,points:e.points.slice(first,i+1)});first=-1;}
    }
    if(first>=0&&first<e.points.length-1)parts.push({...e,points:e.points.slice(first)});
    return parts;
  });
  reshapeEastStationJunction(world);
}

/** Reuse the reserved valley corridor. Terminate the two carriageways at the
 * noses of the forks, so no pavement or median extends through the interchange. */
export function addRegionalMotorway(world:World){
  for(const offset of [670,550,430,1120,1220,1360]){
    if(surveyMotorway(world,offset))return;
  }
}
function surveyMotorway(world:World,eastTarget:number){
  const region=world.region!,roads=region.roads,ring=motorwayRoute(roads);
  const branches=roads.filter(r=>r.id.startsWith("island-link-cross-island"));
  // Some islands already have local junctions inside the reservation.
  // Keep their public access until a separate interchange can serve it.
  if(!ring||branches.length!==1)return;
  const old=branches[0],dist=chain(old.points),total=dist.at(-1)!;
  const trim=(east:boolean)=>old.points.map((_,i)=>i).filter(i=>i>1&&i<dist.length-2&&!covered(old,i)&&
    (east?total-dist[i]:dist[i])>400&&(east?total-dist[i]:dist[i])<1450)
    .sort((a,b)=>Math.abs((east?total-dist[a]:dist[a])-(east?eastTarget:550))-Math.abs((east?total-dist[b]:dist[b])-(east?eastTarget:550)))[0];
  const west=trim(false),east=trim(true);
  if(west===undefined||east===undefined||dist[east]-dist[west]<800)return;
  const ends=new Map([[west,"a4-west"],[east,"a4-east"]]);
  const trunk=split(old,ends)[1];
  Object.assign(trunk,{id:old.id,motorway:true,motorwayCode:"A4",width:2*motorwayHalfWidth});
  refineOpenMotorway(trunk);
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const ramps:Road[]=[],cuts=new Map<Road,Map<number,string>>();
  const obstacles=roads.filter(r=>r!==old);
  const tracks=(region.islandRail?.lines??[]).map(l=>({points:l.points,width:12,id:l.id} as Road));
  for(const eastern of [false,true]){
    const index=eastern?east:west,sign=eastern?-1:1,terminal=ends.get(index)!;
    const p=old.points[index],q=old.points[index+sign],d=run(p,q),tx=(q[0]-p[0])/d,tz=(q[2]-p[2])/d;
    const divide=eastern?old.to:old.from;
    const junction=[...ring.offsets].find(([r])=>r.from===divide)?.[1];
    if(junction===undefined)return;
    for(const northern of [false,true]){
      const towards=(northern?-1:1)*sign;
      const desired=northern?1000:95;
      const candidates:{r:Road;i:number;s:number;cost:number}[]=[];
      for(const [r,base] of ring.offsets){
        let s=base;
        for(let i=1;i<r.points.length-1;i++){
          s+=run(r.points[i-1],r.points[i]);
          const gap=(junction-s)*towards;
          if(gap<45||gap>desired+440||covered(r,i))continue;
          if([-25,0,25].some(delta=>ring.frame(s+delta).elevated))continue;
          candidates.push({r,i,s,cost:Math.abs(gap-desired)});
        }
      }
      const tie=candidates.sort((a,b)=>a.cost-b.cost)[0];
      if(!tie)return;
      const node=terminal+(northern?"-north":"-coast"),nodes=cuts.get(tie.r)??new Map<number,string>();
      cuts.set(tie.r,nodes);nodes.set(tie.i,node);
      for(const entering of [true,false]){
        const travel=entering?1:-1,side=towards*travel,points:V3[]=[];
        // Follow the actual curved shoulder, then open the diverge gradually.
        for(let s=0;s<=100;s+=5){
          const along=Math.min(s,40),f=ring.frame(tie.s+towards*along),ahead=ring.frame(tie.s+towards*(along+1));
          const origin:V3=[f.p[0]+(s-along)*towards*f.dx,f.p[1]+(s-along)*(ahead.p[1]-f.p[1]),f.p[2]+(s-along)*towards*f.dz];
          points.push(shifted(origin,f.dx,f.dz,side*(f.halfWidth-1+18*(s/100)**2)));
        }
        const innerLane=(northern===entering)!==eastern;
        const offset=travel*(innerLane?2.675:6.425),fan=190;
        const target=shifted(p,tx,tz,offset),a=points.at(-1)!,prev=points.at(-2)!;
        const tip:V3=[target[0]-tx*fan-tz*offset*8,0,target[2]-tz*fan+tx*offset*8];
        const length=run(a,tip),arm=Math.min(length*.33,240);
        const b=[a[0]+arm*(a[0]-prev[0])/run(prev,a),a[2]+arm*(a[2]-prev[2])/run(prev,a)];
        const c=[tip[0]-arm*tx,tip[2]-arm*tz],count=Math.ceil(length/5);
        for(let i=1;i<=count;i++){
          const v=i/count,u=1-v;
          points.push([u**3*a[0]+3*u*u*v*b[0]+3*u*v*v*c[0]+v**3*tip[0],0,
            u**3*a[2]+3*u*u*v*b[1]+3*u*v*v*c[1]+v**3*tip[2]]);
        }
        for(let i=1;i<=40;i++){
          const u=1-i/40,lateral=offset*8*u*u*(3-2*u);
          points.push([target[0]-tx*fan*u-tz*lateral,0,target[2]-tz*fan*u+tx*lateral]);
        }
        const stations=chain(points),end=stations.at(-1)!,lead=stations[20],startY=a[1];
        const g0=(a[1]-prev[1])/run(a,prev),g1=(q[1]-p[1])/d;
        for(let i=21;i<points.length;i++){
          const t=(stations[i]-lead)/(end-lead),u=1-t;
          points[i][1]=u*u*(1+2*t)*startY+t*t*(3-2*t)*target[1]+(end-lead)*t*u*(g0*u-g1*t);
        }
        // Retain clearance at actual intersections. Reserve the whole road
        // width under the deck, including the approaches to an oblique crossing.
        const fly=points.map(()=>false),bore=points.map(()=>false),crossings=roadCrossings(points,[...obstacles,...tracks,...ramps],false);
        const limit=.065,lower=points.map(()=>-Infinity),upper=points.map(()=>Infinity);
        const design=points.map(p=>p[1]);
        const clampGrade=(ys:number[],up:boolean)=>{
          for(const direction of [1,-1]){
            for(let j=1;j<ys.length;j++){
              const i=direction>0?j:ys.length-1-j,k=i-direction,delta=limit*Math.abs(stations[i]-stations[k]);
              ys[i]=up?Math.max(ys[i],ys[k]-delta):Math.min(ys[i],ys[k]+delta);
            }
          }
        };
        for(let i=0;i<points.length;i++)if(stations[i]<30||end-stations[i]<20)lower[i]=upper[i]=design[i];
        clampGrade(lower,true);clampGrade(upper,false);
        for(const cross of crossings){
          const j=cross.station,s=stations[j],flat=Math.min(80,(cross.road.width/2+5)/Math.max(.16,cross.angle));
          const over=cross.height+10,under=cross.height-10;
          let overCost=0,underCost=0;
          for(let i=0;i<points.length;i++)if(Math.abs(stations[i]-s)<=flat){
            overCost=Math.max(overCost,over-design[i]+40*Math.max(0,over-upper[i]));
            underCost=Math.max(underCost,design[i]-under+40*Math.max(0,lower[i]-under));
          }
          for(let i=0;i<points.length;i++)if(Math.abs(stations[i]-s)<=flat){
            if(overCost<=underCost){lower[i]=Math.max(lower[i],Math.min(upper[i],over));fly[i]=true;}
            else {
              upper[i]=Math.min(upper[i],Math.max(lower[i],under));
              if(!cross.road.bridges?.some(([a,b])=>cross.index>a&&cross.index<=b))bore[i]=true;
            }
          }
          clampGrade(lower,true);clampGrade(upper,false);
        }
        clampGrade(design,true);
        for(let i=0;i<points.length;i++)design[i]=Math.min(upper[i],Math.max(lower[i],design[i]));
        const underground=points.map(()=>false);
        for(let i=0;i<points.length;i++){
          const pp=points[i];
          pp[1]=design[i];
          if(stations[i]>30&&end-stations[i]>20){
            let sum=0,weight=0;
            for(let j=Math.max(0,i-12);j<Math.min(points.length,i+13);j++){
              const w=Math.max(0,1-Math.abs(stations[i]-stations[j])/18)*(stations[Math.min(j+1,points.length-1)]-stations[Math.max(0,j-1)]);
              sum+=w*design[j];weight+=w;
            }
            pp[1]=sum/weight;
          }
          const ground=terrain.height(pp[0],pp[2]);
          if(stations[i]>50&&end-stations[i]>28){
            if(bore[i]&&!fly[i])underground[i]=true;
            else if(pp[1]-ground>4.5||pp[1]<terrain.waterLevel(pp[0],pp[2])+1)fly[i]=true;
            else if(ground-pp[1]>8&&!fly[i])underground[i]=true;
          }
        }
        // Project the filtered profile into the grade envelopes of both
        // endpoints. This also keeps the short joins to the tangents bounded.
        let previous=points[0][1];
        for(let i=1;i<points.length;i++){
          const step=limit*(stations[i]-stations[i-1]),remaining=limit*(end-stations[i]);
          const lo=Math.max(previous-step,target[1]-remaining),hi=Math.min(previous+step,target[1]+remaining);
          points[i][1]=previous=Math.min(hi,Math.max(lo,points[i][1]));
        }
        if(!entering){points.reverse();fly.reverse();underground.reverse();}
        const types=points.map(()=>0),bridges=spans(fly,types,1,2);
        const tunnels=spans(underground.map((v,i)=>v&&!types[i]&&!types[i-1]&&!types[i+1]),types,2,2);
        const ramp:Road={id:"ring-ramp-"+node+(entering?"-in":"-out"),from:entering?node:terminal,to:entering?terminal:node,
          width:3.75,points,maxGrade:Math.max(...points.slice(1).map((v,i)=>Math.abs(v[1]-points[i][1])/run(v,points[i]))),
          motorwayRamp:{side,entering},bridges,tunnels};
        ramps.push(ramp);
      }
    }
  }
  const airports=region.airports?.airports??[];
  if([trunk,...ramps].some(r=>airports.some(a=>airportRoadConflict(a,r))))return;
  // A different seed may bring an existing road or railway into a ramp's
  // grade envelope. Keep the previous network if a complete junction cannot fit.
  for(const [i,ramp] of ramps.entries()){
    const crossed=roadCrossings(ramp.points,[...obstacles,...tracks,...ramps.slice(0,i),trunk],false);
    if(crossed.some(c=>Math.abs(ramp.points[c.station][1]-c.height)<7.5))return;
  }
  for(const [road,nodes] of cuts){
    const pieces=split(road,nodes);
    for(const piece of pieces.slice(1))piece.id=road.id+"-"+piece.from;
    roads.splice(roads.indexOf(road),1,...pieces);
  }
  roads.splice(roads.indexOf(old),1,trunk,...ramps);
  world.earthworks=world.earthworks.filter(e=>e.id!==old.id&&e.id!==old.id+"-deck-clearance");
  world.earthworks.push(...formations(trunk));
  for(const r of ramps)world.earthworks.push(...formations(r).map(e=>({...e,motorway:true,halfWidth:r.width/2+1.5,blend:15})));
  return true;
}
