import type {V3,World,XZ} from "./contracts.ts";
import {Terrain,CORE_NORTH,NORTH} from "./terrain.ts";
import {islandRoad,type RoadNode} from "./islandRoads.ts";
import {corridorDistance} from "./woodland.ts";

/** Public road from the terraces to the low northern shore. Its inland end
 * and northern turnaround are surveyed in metres for the active seed. */
export function addNorthernRoad(world:World,entries:RoadNode[]){
  const region=world.region;
  if(!region || !entries.length)return;
  const t=new Terrain(world.settings,world.earthworks).enableCache();
  const roads=corridorDistance(region.roads,38);
  const buildings=corridorDistance(region.sites.map(s=>({points:[s.origin,s.origin],
    width:Math.hypot(region.models[s.model].width,region.models[s.model].depth)})),22);
  const starts=entries.slice().sort((a,b)=>a.point[2]-b.point[2]).slice(0,16);
  const mouths=corridorDistance(starts.map(n=>({points:[n.point,n.point],width:0})),82);
  const clear=(x:number,z:number)=>z<CORE_NORTH || buildings(x,z)>4 && (roads(x,z)>11 || mouths(x,z)<80);
  const endX=4490;
  let tip:V3|undefined;
  for(let z=NORTH+200;z<CORE_NORTH-300;z+=20){
    const h=t.base(endX,z);
    if(h>t.settings.water+7 && t.gridNormal(endX,z)[1]>.985){tip=[endX,h,z];break;}
  }
  if(!tip)return;
  const road=islandRoad("island-link-northern-shore",starts,{id:"northern-shore",point:tip},t,clear);
  if(!road)return;
  region.roads.push(road);
  let start=0;
  for(const [a,b] of [...road.bridges??[],[road.points.length-1,road.points.length-1]]){
    if(a>start)world.earthworks.push({id:road.id,kind:"road",points:road.points.slice(start,a+1),
      halfWidth:road.width/2+8,blend:12,operation:"cut-fill"});
    start=b;
  }
  const [x,y,z]=tip;
  world.earthworks.push({id:"northern-shore-turn",kind:"pad",points:[[x,y,z]],halfWidth:11,halfDepth:11,blend:6,operation:"cut-fill"});
  region.plazas.push(Array.from({length:12},(_,i):XZ=>[x+9*Math.cos(i*Math.PI/6),z+9*Math.sin(i*Math.PI/6)]));
}
