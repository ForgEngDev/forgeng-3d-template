import type {Road,V3,World,XZ} from "./contracts.ts";
import {cityPavement, isCityStreet, subtract} from "./cityPavement.ts";
import {excavation} from "./excavationMesh.ts";
import {ribbonPolygons} from "./roadRibbon.ts";
import {Terrain} from "./terrain.ts";
import {planBlockGround} from "./blockGround.ts";
import {civicMeshes,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {urbanFrontagePatches} from "./urbanFrontageFinish.ts";
import {entranceBeds} from "./frontageSeam.ts";
import {capeStationAccessSurface,capeStationParkingAccess} from "./capeStationAccess.ts";
import {capeParking} from "./capeStationParking.ts";
import {capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";

// The same planar boundaries cut the terrain, the asphalt and adjoining paving.
// Bridges and tunnels retain the independent surface above or below their deck.
function capsule(road: Road): XZ[] {
  const [a,b] = road.points;
  const heading = Math.atan2(b[2]-a[2], b[0]-a[0]), radius = road.width/2;
  const polygon: XZ[] = [];
  for (const [center, start] of [[b,heading-Math.PI/2],[a,heading+Math.PI/2]] as const)
    for (let j=0;j<=8;j++) {
      const angle = start + j*Math.PI/8;
      polygon.push([center[0]+radius*Math.cos(angle),center[2]+radius*Math.sin(angle)]);
    }
  return polygon;
}

function bounds(p: XZ[]) {
  const xs=p.map(v=>v[0]), zs=p.map(v=>v[1]);
  return {xmin:Math.min(...xs), xmax:Math.max(...xs), zmin:Math.min(...zs), zmax:Math.max(...zs)};
}

export class StreetFootprints {
  readonly areas: {polygon:XZ[]; box:ReturnType<typeof bounds>}[] = [];
  private cells=new Map<string,number[]>();
  private *keys(b:ReturnType<typeof bounds>){
    for(let j=Math.floor(b.zmin/80);j<=Math.floor(b.zmax/80);j++)
      for(let i=Math.floor(b.xmin/80);i<=Math.floor(b.xmax/80);i++)yield i+","+j;
  }
  add(polygon:XZ[]) {
    const box=bounds(polygon),id=this.areas.length;
    this.areas.push({polygon,box});
    for(const key of this.keys(box)){
      const ids=this.cells.get(key);
      if(ids)ids.push(id);else this.cells.set(key,[id]);
    }
  }
  outside(polygon:XZ[],intersections?:XZ[][]):XZ[][] {
    const b=bounds(polygon);
    let result=[polygon];
    const nearby=new Set<number>();
    for(const key of this.keys(b))for(const id of this.cells.get(key)??[])nearby.add(id);
    for (const id of [...nearby].sort((a,b)=>a-b)) {
      const {polygon:hole,box}=this.areas[id];
      if (box.xmin>=b.xmax || box.xmax<=b.xmin || box.zmin>=b.zmax || box.zmax<=b.zmin) continue;
      result=result.flatMap(part=>subtract(part,hole,intersections));
      if (!result.length) break;
    }
    return result;
  }
}

// Merge adjacent ribbon quads only when both physical pavement edges remain
// straight. A sharply limited miter can taper one end of a straight centreline.
function roadbedPolygons(points:V3[],width:number,roundEnds:boolean,add:(p:XZ[])=>void){
  let previous:XZ[]|undefined;
  const straight=(a:XZ,b:XZ,c:XZ)=>{
    const dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-b[0],ez=c[1]-b[1];
    return dx*ex+dz*ez>=0&&Math.abs(dx*ez-dz*ex)<1e-7*Math.hypot(dx,dz);
  };
  ribbonPolygons(points,width,roundEnds,0,p=>{
    if(previous?.length===4&&p.length===4&&previous[3]===p[0]&&previous[2]===p[1]&&
       Math.hypot(p[3][0]-previous[0][0],p[3][1]-previous[0][1])<=96&&
       straight(previous[0],p[0],p[3])&&straight(previous[1],p[1],p[2])){
      previous[2]=p[2];previous[3]=p[3];return;
    }
    if(previous)add(previous);
    previous=p;
  });
  if(previous)add(previous);
}

export function streetLayout(world:World,terrain?:Terrain) {
  const region=world.region, city=region?.civicBlocks && cityPavement(region,planBlockGround(region).alleys);
  const streets=new StreetFootprints(), roadIds=new Set<string>(), asphalt:XZ[][]=[];
  for (const polygon of city?.carriageways??[]) {
    streets.add(polygon);
    asphalt.push(polygon);
  }
  for (const road of region?.roads??[]) {
    if (road.points.length!==2 || road.bridges?.length || road.tunnels?.length ||
      road.motorway || /^(ring-|island-link-|regional-link$)/.test(road.id)) continue;
    roadIds.add(road.id);
    if (city && isCityStreet(road.id)) continue;
    const polygon=capsule(road);
    asphalt.push(...streets.outside(polygon));
    streets.add(polygon);
  }
  const regionalBed:XZ[][]=[],ruralAsphalt=new Map<Road,XZ[][]>(),shoulder=new Map<Road,XZ[][]>();
  const links=[...world.roads??[],...region?.roads??[]].filter(r=>!r.motorway && !r.motorwayRamp &&
    (/^(island-link-|ring-ramp-|approach|regional-link$)/.test(r.id)||r.id===region?.vipCoast?.roadId||
      capeStationAccessSurface(r)||capeWaterfrontParkRoad(r)));
  if(links.length){
    const ground=terrain??new Terrain(world.settings,world.earthworks).enableCache();
    const verges=new Map<Road,XZ[][]>();
    for(const r of links){
      if(roadIds.has(r.id))continue;
      const surface:XZ[][]=[];
      const edges:XZ[][]=[];verges.set(r,edges);
      ruralAsphalt.set(r,surface);
      const bed=(polygon:XZ[])=>{
        const parts=streets.outside(polygon);
        for(const p of parts)surface.push(p);
        if(polygon.some(([x,z])=>ground.surface(x,z)<=ground.waterLevel(x,z)))return;
        if(!capeWaterfrontParkRoad(r))regionalBed.push(...parts);
        streets.add(polygon);
      };
      function segment(points:V3[],round:boolean){
        roadbedPolygons(points,r.width,round,bed);
        const vergeWidth=r.id.startsWith("ring-")?.82:.90;
        ribbonPolygons(points,r.width+2*vergeWidth,round,r.width,p=>edges.push(p));
      }
      const spans=[...r.bridges??[],...r.tunnels??[]].sort(([a],[b])=>a-b);
      let first=0;
      for(const [lo,hi] of spans){
        if(lo>first)segment(r.points.slice(first,lo+1),false);
        first=hi;
      }
      if(first<r.points.length-1)segment(r.points.slice(first),!spans.length&&!r.id.startsWith("ring-"));
    }
    // Keep the verge out of junction asphalt. Its dry footprint also owns the
    // terrain surface when viewed at a grazing angle or through the far LOD.
    for(const [r,edges] of verges){
      const owned:XZ[][]=[];shoulder.set(r,owned);
      const free=capeStationParkingAccess(r)?edges.flatMap(p=>subtract(p,capeParking.pavedOutline)):edges;
      for(const p of free)for(const part of streets.outside(p)){
        owned.push(part);
        if(part.some(([x,z])=>ground.surface(x,z)<=ground.waterLevel(x,z)))continue;
        regionalBed.push(part);streets.add(part);
      }
    }
  }
  const civic=hasCivicInfrastructure(world)
    ?civicMeshes(terrain??new Terrain(world.settings,world.earthworks).enableCache(),city?.surfaces,
      region?.capeCorePreview,region?.capeCoreAprons):undefined;
  const frontages=urbanFrontagePatches(region?.sites??[]);
  const entranceGround=entranceBeds(region?.sites??[]);
  return {city,streets,roadIds,asphalt,regionalBed,ruralAsphalt,shoulder,civic,frontages,entranceGround,
    cuts:[...streets.areas.map(a=>excavation(a.polygon)),...civic?.terrainCuts??[],...entranceGround.map(b=>excavation(b.outline,b))]};
}
