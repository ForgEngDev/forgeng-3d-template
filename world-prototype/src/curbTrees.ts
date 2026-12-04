import type {BlockAlley} from "./blockGround.ts";
import {cityWalkWidth,isCityStreet} from "./cityPavement.ts";
import type {Road,V3,XZ} from "./contracts.ts";
import {segment} from "./math.ts";
import type {Region} from "./region.ts";
import {corridorDistance} from "./woodland.ts";
import {pulloutWidth} from "./capeSidewalk.ts";

interface CurbBed {center:XZ;polygon:XZ[];side:number}
export interface CurbTrees {
  bedsByRoad:Map<string,CurbBed[]>;
  soilHeights?:Map<XZ,number>;
  /** Original planting point to new trunk centre. Null reserves an unobstructed walk. */
  placements:Map<XZ,XZ|null>;
}
type TreeRegion=Pick<Region,"roads"|"streetFixtures">&Partial<Pick<Region,"trees"|"walks"|"furniture">>;
const clearWalk=1.8,soilWidth=1.3,soilLength=2.2,kerbMargin=.45;

/** Fit existing planting stations into the kerbside furniture zone. Each
 * sidewalk opening and its tree share the same surveyed footprint. */
export function planCurbTrees(r:TreeRegion,alleys:BlockAlley[]=[]):CurbTrees{
  const bedsByRoad=new Map<string,CurbBed[]>(),placements=new Map<XZ,XZ|null>();
  if(!r.trees?.length)return {bedsByRoad,placements};
  const key=(x:number,z:number)=>Math.floor(x/64)+","+Math.floor(z/64);
  type Edge={road:Road;a:V3;b:V3;length:number;dx:number;dz:number};
  const grid=new Map<string,Edge[]>(),junctionWidth=new Map<string,number>();
  const approaches=(r.walks??[]).map(walk=>{
    const end=walk.at(-1),before=walk.at(-2);
    if(!before||!end)return {points:walk,width:2.2};
    const dx=end[0]-before[0],dz=end[2]-before[2],run=Math.hypot(dx,dz);
    // Keep a clear sightline from a doorway through the furniture zone.
    const extension:V3=run>.05?[end[0]+4*dx/run,end[1],end[2]+4*dz/run]:end;
    return {points:[...walk,extension],width:2.2};
  });
  for(const lane of alleys)approaches.push({points:[[lane.from[0],0,lane.from[1]],[lane.to[0],0,lane.to[1]]],width:lane.width});
  const passage=corridorDistance(approaches,6);
  for(const road of r.roads){
    for(const node of [road.from,road.to])junctionWidth.set(node,Math.max(junctionWidth.get(node)??0,road.width));
    if(!isCityStreet(road.id))continue;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(length<.1)continue;
      const edge={road,a,b,length,dx:(b[0]-a[0])/length,dz:(b[2]-a[2])/length};
      const radius=road.width/2+cityWalkWidth(road)+.05;
      for(let z=Math.floor((Math.min(a[2],b[2])-radius)/64);z<=Math.floor((Math.max(a[2],b[2])+radius)/64);z++)
        for(let x=Math.floor((Math.min(a[0],b[0])-radius)/64);x<=Math.floor((Math.max(a[0],b[0])+radius)/64);x++){
          const id=x+","+z,edges=grid.get(id)??[];edges.push(edge);grid.set(id,edges);
        }
    }
  }
  const occupied=new Map<string,{x:number;z:number;radius:number}[]>();
  function obstacle(x:number,z:number,radius:number){
    const item={x,z,radius};
    for(let j=Math.floor((z-radius)/64);j<=Math.floor((z+radius)/64);j++)for(let i=Math.floor((x-radius)/64);i<=Math.floor((x+radius)/64);i++){
      const k=i+","+j,items=occupied.get(k)??[];items.push(item);occupied.set(k,items);
    }
  }
  for(const stop of r.streetFixtures?.stops??[])obstacle(stop.origin[0],stop.origin[2],5.6);
  for(const signal of r.streetFixtures?.signals??[])obstacle(signal.origin[0],signal.origin[2],3.8);
  for(const sign of r.streetFixtures?.signs??[])obstacle(sign.origin[0],sign.origin[2],2.2);
  for(const crossing of r.streetFixtures?.pedestrianCrossings??[])for(const end of crossing.ends)
    obstacle(end.origin[0],end.origin[2],2.2);
  for(const p of r.furniture??[])if(p.kind!=="paving"||p.size[1]>.2)
    obstacle(p.center[0],p.center[2],1.6+Math.hypot(p.size[0],p.size[2])/2);
  for(const tree of r.trees){
    let owner:Edge|undefined,station=0,nearest=Infinity;
    for(const edge of grid.get(key(...tree))??[]){
      const {road,a,b,length}=edge,at=segment(...tree,a,b);
      const boundary=at.distance-road.width/2;
      if(boundary>cityWalkWidth(road)+.02||boundary>=nearest)continue;
      owner=edge;nearest=boundary;station=at.t*length;
    }
    if(!owner)continue;
    placements.set(tree,null);
    const {road,a,length,dx,dz}=owner,walkWidth=cityWalkWidth(road);
    if(road.points.length!==2||road.motorway||road.bridges?.length||road.tunnels?.length||nearest<.18||
      walkWidth<kerbMargin+soilWidth+clearWalk)continue;
    const side=Math.sign((tree[1]-a[2])*dx-(tree[0]-a[0])*dz);
    if(!side)continue;
    const setbacks=(node:string)=>Math.max(13,(junctionWidth.get(node)??road.width)/2+8);
    const lampCount=Math.round(length/(road.width>=10?27:39));
    const half=soilLength/2;
    const pos=(u:number,out:number):XZ=>[a[0]+dx*u-dz*side*(road.width/2+out),a[2]+dz*u+dx*side*(road.width/2+out)];
    const beds=bedsByRoad.get(road.id)??[];
    for(const shift of [0,-2.4,2.4,-4.8,4.8]){
      const at=station+shift;
      if(at-half<setbacks(road.from)||length-at-half<setbacks(road.to))continue;
      if(road.pullout?.parking&&[at-half,at,at+half].some(s=>pulloutWidth(road,s,side)>.02))continue;
      if(lampCount&&Math.abs((at/length*lampCount%1)-.5)*length/lampCount<2.8)continue;
      const center=pos(at,kerbMargin+soilWidth/2),[x,z]=center;
      if(passage(x,z)<half+.7||occupied.get(key(x,z))?.some(p=>Math.hypot(p.x-x,p.z-z)<p.radius)||
        beds.some(b=>Math.hypot(b.center[0]-x,b.center[1]-z)<8))continue;
      const polygon=[pos(at-half,kerbMargin),pos(at+half,kerbMargin),
        pos(at+half,kerbMargin+soilWidth),pos(at-half,kerbMargin+soilWidth)];
      beds.push({center,polygon,side});bedsByRoad.set(road.id,beds);
      placements.set(tree,center);break;
    }
  }
  return {bedsByRoad,placements};
}
