import type {Road,V3} from "./contracts.ts";
import type {Region} from "./region.ts";
import type {RegionalRoute} from "./regionalRoutes.ts";
import {motorwaySection,motorwayCrossfall} from "./motorwayFormation.ts";
import {mix} from "./math.ts";

interface RegionalRoadPlace {
  id:string;name:string;kind:"highway";route:RegionalRoute;roads:Road[];point:V3;ahead:V3;
}

const cache=new WeakMap<Region,RegionalRoadPlace[]>();
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);

function sample(points:V3[],start:number,end:number,metres:number):V3{
  for(let i=start+1;i<=end;i++){
    const a=points[i-1],b=points[i],length=run(a,b);
    if(length>0&&metres<=length){
      const t=metres/length;
      return [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
    }
    metres-=length;
  }
  return points[end];
}

/** Both the map pin and the camera refer to an open stretch of the built carriageway. */
export function regionalRoadPlaces(region?:Region):RegionalRoadPlace[]{
  if(!region?.regionalRoutes?.length)return [];
  const cached=cache.get(region);
  if(cached)return cached;
  const byId=new Map(region.roads.map(r=>[r.id,r]));
  const places:RegionalRoadPlace[]=[];
  for(const route of region.regionalRoutes){
    const roads=route.roadIds.map(id=>byId.get(id)).filter((r):r is Road=>!!r);
    let node=route.from,bestLength=0,bestIsNew=false,view:{point:V3;ahead:V3}|undefined;
    if(route.id==="bay-approach"){
      const bridge=roads.find(r=>r.bridges?.length);
      if(bridge){
        const [start,end]=bridge.bridges![0],middle=Math.floor((start+end)/2);
        const point=bridge.points[middle],ahead=bridge.points[Math.min(middle+3,end)];
        places.push({id:"road-"+route.id,name:route.code+" · "+route.name,kind:"highway",route,roads,point,ahead});
        continue;
      }
    }
    for(const road of roads){
      const forward=road.from===node;
      node=forward?road.to:road.from;
      if(road.motorway&&!road.motorwayCode)continue;
      const structures=[...(road.bridges??[]),...(road.tunnels??[])];
      if(road.id==="island-link-terrace-valley"&&road.tunnels?.length){
        const portal=forward?road.tunnels[0][0]:road.tunnels.at(-1)![1],direction=forward?1:-1;
        const approach=portal-2*direction;
        if(road.points[approach]&&!structures.some(([a,b])=>approach>=a&&approach<=b)){
          view={point:road.points[approach],ahead:road.points[portal+direction]};
          break;
        }
      }
      let start=0,length=0;
      for(let i=1;i<=road.points.length;i++){
        if(i<road.points.length&&!structures.some(([a,b])=>i>a&&i<=b)){
          length+=run(road.points[i-1],road.points[i]);
          continue;
        }
        const newAlignment=length>=70&&(road.id.startsWith("island-link-regional-")||
          road.id==="island-link-west-valley"||road.id==="island-link-terrace-valley");
        if(newAlignment&&!bestIsNew||newAlignment===bestIsNew&&length>bestLength){
          bestIsNew=newAlignment;bestLength=length;
          const middle=length/2,look=Math.min(48,length*.32)*(forward?1:-1);
          view={point:sample(road.points,start,i-1,middle),ahead:sample(road.points,start,i-1,middle+look)};
          if(road.motorwayCode&&look){
            const [p,q]=[view.point,view.ahead],d=run(p,q)||1,off=motorwaySection(road.width/2).travelCenter;
            const dx=(q[0]-p[0])/d,dz=(q[2]-p[2])/d;
            const lane=([x,y,z]:V3):V3=>[x-dz*off,y+motorwayCrossfall(off),z+dx*off];
            view={point:lane(p),ahead:lane(q)};
          }
        }
        start=i;length=0;
      }
    }
    if(view)places.push({id:"road-"+route.id,name:route.code+" · "+route.name,kind:"highway",route,roads,...view});
  }
  cache.set(region,places);
  return places;
}
