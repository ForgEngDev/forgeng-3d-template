import type {Road,V3,World,XZ} from "./contracts.ts";
import type {IslandRailLine,RailStation,RailStructure} from "./islandRail.ts";
import {horizontal,offset,unit,xz} from "./islandRailAlignment.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";
import {roadCrossings} from "./islandRing.ts";
import {mix,segment,smooth} from "./math.ts";
import type {Terrain} from "./terrain.ts";
import {localPoint} from "./townPlan.ts";

export const branchGradeLimit=.03;
const limit=branchGradeLimit;
export const at=([x,z]:XZ,y:number):V3=>[x,y,z];
const distance=(a:V3,b:V3)=>horizontal(xz(a),xz(b));
export const chainage=(points:XZ[])=>{
  let metres=0;
  return points.map((p,i)=>i?(metres+=horizontal(p,points[i-1])):0);
};
export const nearest=(points:XZ[],p:XZ)=>points.reduce((best,q,i)=>horizontal(p,q)<horizontal(p,points[best])?i:best,0);

export function alignment(knots:XZ[],headings:Map<number,XZ>){
  const points:XZ[]=[knots[0]],indexes=[0];
  const tangents=knots.map((_,i)=>headings.get(i)??unit(knots[Math.max(0,i-1)],knots[Math.min(i+1,knots.length-1)]));
  for(let i=1;i<knots.length;i++){
    const a=knots[i-1],b=knots[i],d=horizontal(a,b),count=Math.ceil(d/5);
    for(let j=1;j<=count;j++){
      const t=j/count,u=1-t;
      points.push([0,1].map(k=>u*u*(1+2*t)*a[k]+t*t*(3-2*t)*b[k]+
        d*t*u*(u*tangents[i-1][k]-t*tangents[i][k])) as XZ);
    }
    indexes.push(points.length-1);
  }
  return {points,indexes};
}

/** Choose the accessible side of a platform and tie the approach to a real
 * street. The elevated or recessed deck follows a continuous walking grade. */
function stationAccess(axis:V3,dir:XZ,side:number,roads:Road[],t:Terrain){
  const landing=offset(xz(axis),dir,-8,side*13.0);
  let entry:V3|undefined,score=Infinity;
  for(const r of roads){
    if(r.motorway||r.motorwayRamp||r.bridges?.length||r.tunnels?.length)continue;
    for(let i=1;i<r.points.length;i++){
      const a=r.points[i-1],b=r.points[i],q=segment(...landing,a,b);
      if(q.distance>245||q.distance<2)continue;
      const x=mix(a[0],b[0],q.t),z=mix(a[2],b[2],q.t);
      const range=q.distance,dx=(landing[0]-x)/range,dz=(landing[1]-z)/range;
      const d=(x-axis[0])*(-dir[1])+(z-axis[2])*dir[0];
      if(d*side<12)continue;
      const pad=r.width/2+1.0,u=x+dx*pad,v=z+dz*pad;
      const y=t.surface(u,v),h=t.surface(...landing);
      const grade=Math.abs(h-y)/Math.max(1,range-pad);
      if(grade>.092)continue;
      const value=range+grade*1100;
      if(value<score){score=value;entry=[u,y+.04,v];}
    }
  }
  if(!entry)return;
  const h=t.surface(...landing)+.09,access=at(landing,h),count=Math.max(3,Math.ceil(distance(entry,access)/8));
  const approach=Array.from({length:count+1},(_,i):V3=>[mix(entry![0],access[0],i/count),
    mix(entry![1],h,i/count),mix(entry![2],access[2],i/count)]);
  return {access,approach};
}

export function transferStation(id:string,name:string,axis:V3,dir:XZ,side:number,roads:Road[],t:Terrain,transfer?:RailStation["transfer"]):RailStation|undefined{
  const access=stationAccess(axis,dir,side,roads,t);if(!access)return;
  const point=at(offset(xz(axis),dir,0,transfer?side*regionalTrackOffset:0),axis[1]);
  const platform=at(offset(xz(point),dir,0,side*3.5),axis[1]+1.02);
  const footings=[[-15,3.7],[15,3.7],[-7,7],[7,7]].map(([u,v])=>{
    const p=offset(xz(point),dir,u,v*side);return at(p,t.surface(...p)-.35);
  });
  return {id,name,point,platform,direction:dir,side,metro:false,doubleTrack:!!transfer,footings,...access,
    transfer};
}

/** Lead the footway to the front court. Its last segment stays outside the hall walls. */
export function streetHallAccess(s:RailStation,roads:Road[]){
  const entry=s.approach?.[0];
  if(!entry)return false;
  const end=at(offset(xz(s.point),s.direction,-8,s.side*17),s.access[1]),run=distance(entry,end);
  if(run<3||Math.abs(entry[1]-end[1])/run>.065||roadCrossings([entry,end],roads,false).length)return false;
  const n=Math.ceil(run/6);
  s.approach=Array.from({length:n+1},(_,i):V3=>[mix(entry[0],end[0],i/n),mix(entry[1],end[1],i/n),mix(entry[2],end[2],i/n)]);
  s.streetHall=true;
  return true;
}
export function reserveRailParcels(region:NonNullable<World["region"]>,line:IslandRailLine){
  for(let i=region.sites.length-1;i>=0;i--){
    const s=region.sites[i],model=region.models[s.model];
    if(!model)continue;
    const [x,y,z]=s.origin,w=model.width/2+3.65,d=model.depth/2+3.65,reach=Math.hypot(w,d);
    const roof=model.near.reduce((top,p)=>Math.max(top,p.center[1]+p.size[1]/2),0);
    const conflict=line.points.some((p,k)=>{
      const last=line.points[k-1];if(!last||Math.abs(p[0]-x)>reach+6||Math.abs(p[2]-z)>reach+6) return false;
      if(line.structures![k-1]==="tunnel")return false;
      const low=Math.min(last[1],p[1]),high=Math.max(last[1],p[1]);
      if(high<y-7||low>y+roof+2.3)return false;
      // Check the swept rail strip against the oriented building envelope.
      const a=localPoint(s,last[0],last[2]),b=localPoint(s,p[0],p[2]);
      const limits=[0,1];
      for(const [j,edge] of [[0,w],[1,d]] as const){
        const delta=b[j]-a[j];
        if(Math.abs(delta)<1e-8){if(Math.abs(a[j])>edge)return false;continue;}
        const u=(-edge-a[j])/delta,v=(edge-a[j])/delta;
        limits[0]=Math.max(limits[0],Math.min(u,v));
        limits[1]=Math.min(limits[1],Math.max(u,v));
      }
      return limits[0]<=limits[1];
    });
    if(!conflict)continue;
    const city=region.settlements?.find(c=>s.frontStreet?.startsWith(c.id+"-"));
    if(city)city.count--;
    region.sites.splice(i,1);region.walks.splice(i,1);
  }
}

type Obstacle={height:number;low:number;high:number};
/** Keep the platform levels, choose a single grade-separated crossing at a
 * time, then fit a continuous alignment within the resulting envelopes. */
export function vertical(points:XZ[],stops:number[],pins:Map<number,number>,roads:Road[],tracks:Road[],t:Terrain){
  const chain=chainage(points),ground=points.map(p=>t.surface(...p)),last=points.length-1;
  const domain=[0],stopChain=stops.map(i=>chain[i]);
  for(let i=1;i<=last;i++){
    const mid=(chain[i-1]+chain[i])/2;
    const scale=smooth((Math.min(...stopChain.map(s=>Math.abs(s-mid)))-24)/88);
    domain.push(domain[i-1]+scale*(chain[i]-chain[i-1]));
  }
  const water=points.map((p,i)=>ground[i]<t.waterLevel(...p)+.28?t.waterLevel(...p)+8.0:-Infinity);
  const floor=water.slice(),ceiling=water.map(()=>Infinity);
  for(const [i,y] of pins)floor[i]=ceiling[i]=y;
  function close(lo:number[],hi:number[]){
    for(const sign of [1,-1])for(let j=1;j<=last;j++){
      const i=sign===1?j:last-j,k=i-sign,d=limit*Math.abs(domain[i]-domain[k]);
      lo[i]=Math.max(lo[i],lo[k]-d);hi[i]=Math.min(hi[i],hi[k]+d);
    }
    return lo.every((v,i)=>v<=hi[i]+1e-6);
  }
  if(!close(floor,ceiling))return;
  const raw=points.map((p,i)=>at(p,ground[i]));
  const obstacles:Obstacle[]=[];
  for(const c of roadCrossings(raw,[...roads,...tracks],false)){
    const width=(c.road.width/2+8.5)/Math.max(.26,c.angle);
    let low=c.station,high=c.station;
    while(low>0&&chain[c.station]-chain[low]>-1&&chain[c.station]-chain[low]<width)low--;
    while(high<last&&chain[high]-chain[c.station]<width)high++;
    obstacles.push({height:c.height,low,high});
  }
  const protectedBy:("viaduct"|"tunnel"|undefined)[]=points.map(()=>undefined);
  for(const obstacle of obstacles){
    let best:{lo:number[];hi:number[];over:boolean;cost:number}|undefined;
    for(const over of [true,false]){
      const lo=floor.slice(),hi=ceiling.slice();
      for(let i=obstacle.low;i<=obstacle.high;i++){
        if(over)lo[i]=Math.max(lo[i],obstacle.height+8.1);
        else hi[i]=Math.min(hi[i],obstacle.height-8.1);
      }
      if(!close(lo,hi))continue;
      const mid=(obstacle.low+obstacle.high)>>1;
      const cost=Math.abs(Math.max(lo[mid],Math.min(hi[mid],ground[mid]))-ground[mid])+(over?0:1.8);
      if(!best||cost<best.cost)best={lo,hi,over,cost};
    }
    if(!best)return;
    for(let i=0;i<=last;i++){floor[i]=best.lo[i];ceiling[i]=best.hi[i];}
    protectedBy.fill(best.over?"viaduct":"tunnel",obstacle.low,obstacle.high+1);
  }
  const filtered=ground.map((h,i)=>{
    let n=0,total=0;
    for(let j=i;j>=0&&chain[i]-chain[j]<125;j--){n++;total+=ground[j];}
    for(let j=i+1;j<=last&&chain[j]-chain[i]<125;j++){n++;total+=ground[j];}
    return Math.max(floor[i],Math.min(ceiling[i],total/n+.65));
  });
  const h=filtered.slice(),back=filtered.slice();
  for(const [sign,heights] of [[1,h],[-1,back]] as const)for(let j=1;j<=last;j++){
    const i=sign===1?j:last-j,k=i-sign,d=limit*Math.abs(domain[i]-domain[k]);
    heights[i]=Math.max(floor[i],heights[k]-d,Math.min(ceiling[i],heights[k]+d,heights[i]));
  }
  for(let i=0;i<=last;i++)h[i]=(h[i]+back[i])/2;
  for(let pass=0;pass<230;pass++){
    let changed=0;
    for(let j=1;j<last;j++){
      const i=pass%2?last-j:j,ab=chain[i]-chain[i-1],bc=chain[i+1]-chain[i];
      const left=h[i-1],right=h[i+1],chord=(left*bc+right*ab)/(ab+bc),error=.00060*ab*bc/2;
      const g0=limit*(domain[i]-domain[i-1]),g1=limit*(domain[i+1]-domain[i]);
      const lo=Math.max(floor[i],left-g0,right-g1),hi=Math.min(ceiling[i],left+g0,right+g1);
      if(lo>hi+1e-7)continue;
      const value=Math.max(lo,Math.min(hi,chord+error,Math.max(chord-error,h[i])));
      changed=Math.max(changed,Math.abs(h[i]-value));h[i]=value;
    }
    if(changed<1e-7)break;
  }
  const structures:RailStructure[]=points.slice(1).map((_,i)=>{
    if(Number.isFinite(water[i])||Number.isFinite(water[i+1]))return "viaduct";
    const fill=(h[i]+h[i+1]-ground[i]-ground[i+1])/2;
    // Passing above a lower tunnel can still require a bore through the hill.
    if(fill< -6.1||protectedBy[i]==="tunnel"||protectedBy[i+1]==="tunnel")return "tunnel";
    if(fill>5.8||protectedBy[i]==="viaduct"||protectedBy[i+1]==="viaduct")return "viaduct";
    return fill<-.5?"cut":"formation";
  });
  // Keep portals and abutments out of short gaps between matching structures.
  for(let i=1;i<structures.length-1;i++){
    const kind=structures[i-1];
    if(kind!=="viaduct"&&kind!=="tunnel"||structures[i]===kind)continue;
    let end=i;
    while(end<structures.length&&structures[end]!==kind&&chain[end]-chain[i]<30)end++;
    if(structures[end]===kind&&(kind!=="viaduct"||!structures.slice(i,end).includes("tunnel")))structures.fill(kind,i,end);
  }
  return {points:points.map((p,i)=>at(p,h[i])),ground,structures,piers:protectedBy.map((s,i)=>!s||!obstacles.some(c=>i>=c.low&&i<=c.high)),
    leftFoot:points.map((p,i)=>t.surface(...offset(p,unit(points[Math.max(0,i-1)],points[Math.min(last,i+1)]),0,-3.6))),
    rightFoot:points.map((p,i)=>t.surface(...offset(p,unit(points[Math.max(0,i-1)],points[Math.min(last,i+1)]),0,3.6)))};
}

export function terminalTurnout(spine:IslandRailLine,chain:number[],stop:number,begin:V3,t:Terrain,roads:Road[],direction:-1|1,length:number){
  const main=spine.points;
  let lo=stop,projection=segment(begin[0],begin[2],main[lo],main[lo+1]);
  for(let i=Math.max(1,stop-14);i<Math.min(stop+15,main.length-2);i++){
    const candidate=segment(begin[0],begin[2],main[i],main[i+1]);
    if(candidate.distance<projection.distance){lo=i;projection=candidate;}
  }
  const from=mix(chain[lo],chain[lo+1],projection.t),start=main[lo],next=main[lo+1];
  const heading=unit(xz(start),xz(next));
  const lateral=(begin[2]-start[2])*heading[0]-(begin[0]-start[0])*heading[1];
  const target=direction*regionalTrackOffset;
  if(Math.sign(lateral)!==direction||Math.abs(lateral)<=regionalTrackOffset)return;
  const rise=begin[1]-projection.height;
  const points=[begin];
  for(let u=5;u<=length;u+=5){
    const station=from+direction*u;
    while(lo>0&&chain[lo]>station)lo--;
    while(lo+1<chain.length-1&&chain[lo+1]<station)lo++;
    const a=main[lo],b=main[lo+1],f=(station-chain[lo])/(chain[lo+1]-chain[lo]);
    const d0=unit(xz(main[lo-1]),xz(b)),d1=unit(xz(a),xz(main[lo+2]));
    const weight=smooth(u/length);
    const join=offset([mix(a[0],b[0],f),mix(a[2],b[2],f)],
      [mix(d0[0],d1[0],f),mix(d0[1],d1[1],f)],0,mix(lateral,target,weight));
    points.push(at(join,mix(a[1],b[1],f)+rise*(1-weight)));
  }
  if(points.some(p=>p[1]-t.surface(p[0],p[2])<1.5)||
    roadCrossings(points,roads,false).some(c=>points[c.station][1]-c.height<7.4))return;
  return points;
}
