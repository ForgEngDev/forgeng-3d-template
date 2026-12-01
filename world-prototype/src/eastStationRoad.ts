import type {Road,V3,World,XZ} from "./contracts.ts";
import {airportRoadConflict} from "./islandAir.ts";
import {trackRadius,unit,xz} from "./islandRailAlignment.ts";
import {formations,roadCrossings} from "./islandRing.ts";
import {Terrain} from "./terrain.ts";
import {corridorDistance} from "./woodland.ts";

const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);

/** Replace the acute fork with a side-street mouth outside the railway strip.
 * The far tie and the station frontage still serve the occupied blocks. */
export function reshapeEastStationJunction(world:World){
  const region=world.region!;
  const road=region.roads.find(r=>r.id==="island-link-bay"),rail=region.islandRail;
  if(!road||road.bridges?.length||road.tunnels?.length||!rail)return;
  const arm=region.roads.find(r=>r!==road&&r.id.startsWith("island-link-cape-")&&r.from===road.from);
  const opposite=region.roads.find(r=>r!==road&&r.id.startsWith("island-link-cape-")&&r.to===road.from);
  if(!arm||!opposite)return;
  const [start,first]=road.points;
  const axis=unit(xz(start),xz(arm.points[1]));
  const side=Math.sign(axis[0]*(first[2]-start[2])-axis[1]*(first[0]-start[0]));
  const normal:XZ=[-axis[1]*side,axis[0]*side];
  const oldWorks=world.earthworks.filter(e=>e.kind==="road"&&e.id===road.id&&
    e.points[0].every((value,i)=>value===start[i]));
  if(!side||!oldWorks.length)return;
  const occupied=corridorDistance(region.sites.map(s=>{
    const {width,depth}=region.models[s.model];
    return {points:[s.origin,s.origin],width:Math.hypot(width,depth)};
  }),24);
  const tracks=rail.lines.map(l=>({id:l.id,points:l.points} as Road));
  const otherRoads=[...world.roads,...region.roads.filter(r=>r!==road)];
  const t=new Terrain(world.settings,world.earthworks.filter(e=>!oldWorks.includes(e))).enableCache();
  const limit=Math.min(.079,world.settings.maxRoadGrade);

  for(const [index,end] of road.points.entries()){
    const span=run(start,end),next=road.points[index+1];
    if(span<110||span>145||!next)continue;
    const tangent=unit(xz(end),xz(next)),handle=span*.40;
    const curve:V3[]=[start],chain=[0],count=Math.ceil(span/3.5);
    for(let j=1;j<count;j++){
      const f=j/count,u=1-f;
      const point=[0,2].map((k,i)=>u*u*(1+2*f)*start[k]+f*f*(3-2*f)*end[k]+
        3*handle*f*u*(u*normal[i]-f*tangent[i]));
      curve.push([point[0],0,point[1]]);
    }
    curve.push(end);
    for(let i=1;i<curve.length;i++)chain.push(chain[i-1]+run(curve[i-1],curve[i]));
    const length=chain.at(-1)!,grade=(next[1]-end[1])/run(end,next);
    for(let i=1;i<curve.length-1;i++){
      const f=chain[i]/length,u=1-f;
      curve[i][1]=u*u*(1+2*f)*start[1]+f*f*(3-2*f)*end[1]-length*grade*u*f*f;
    }
    if(curve.some(([x,y,z],i)=>y<=t.waterLevel(x,z)+1||Math.abs(y-t.surface(x,z))>5||occupied(x,z)<road.width/2+2||
      i>0&&Math.abs(y-curve[i-1][1])>limit*(chain[i]-chain[i-1])||
      i>1&&trackRadius(xz(curve[i-2]),xz(curve[i-1]),[x,z])<23))continue;
    if(roadCrossings(curve,otherRoads,false).some(c=>c.station!==0)||roadCrossings(curve,tracks,false).length||
      rail.stations.some(s=>s.approach&&roadCrossings(curve,[{points:s.approach} as Road],false).length))continue;
    if(region.airports?.airports.some(a=>airportRoadConflict(a,{...road,points:curve})))continue;
    const works=oldWorks.map(e=>({e,k:e.points.findIndex(p=>p.every((value,i)=>value===end[i]))}));
    if(works.some(({k,e})=>k<0||k===e.points.length-1))continue;
    for(const {k,e} of works)e.points=e.points.slice(k);
    road.points=[...curve,...road.points.slice(index+1)];
    road.maxGrade=road.points.slice(1).reduce((max,p,i)=>Math.max(max,Math.abs(p[1]-road.points[i][1])/run(p,road.points[i])),0);
    world.earthworks.push(...formations({...road,points:curve}));
    return;
  }
}
