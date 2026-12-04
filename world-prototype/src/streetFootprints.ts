import type {Road,V3,World,XZ} from "./contracts.ts";
import {cityPavement, isCityStreet, subtract} from "./cityPavement.ts";
import {excavation} from "./excavationMesh.ts";
import {ribbonPolygons} from "./roadRibbon.ts";
import {Terrain} from "./terrain.ts";
import {planBlockGround} from "./blockGround.ts";
import {civicMeshes,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {urbanFrontagePatches} from "./urbanFrontageFinish.ts";
import {entranceBeds,tieFrontageToSidewalk} from "./frontageSeam.ts";
import {capeStationAccessSurface,capeStationParkingAccess} from "./capeStationAccess.ts";
import {capeParking} from "./capeStationParking.ts";
import {capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";
import {capeCoreDoorApproaches} from "./capeCoreTerraces.ts";
import {packCityWalk,walkFromGrid} from "./cityWalkGrid.ts";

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
  private readonly span:number;
  constructor(span=80){this.span=span;}
  private *keys(b:ReturnType<typeof bounds>){
    for(let j=Math.floor(b.zmin/this.span);j<=Math.floor(b.zmax/this.span);j++)
      for(let i=Math.floor(b.xmin/this.span);i<=Math.floor(b.xmax/this.span);i++)yield i+","+j;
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
  const region=world.region;
  const ground=()=>terrain??=new Terrain(world.settings,world.earthworks).enableCache();
  const civicIsland=hasCivicInfrastructure(world);
  const city=region?.civicBlocks && cityPavement(region,planBlockGround(region).alleys,
    (x,z)=>ground().surface(x,z),civicIsland);
  const streets=new StreetFootprints(), roadIds=new Set<string>(), asphalt:XZ[][]=[];
  const publicWalks=new StreetFootprints(24);
  for(const polygon of city?.terrainCovers??[])publicWalks.add(polygon);
  for (const polygon of city?.carriageways??[]) {
    asphalt.push(...streets.outside(polygon));
    streets.add(polygon);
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
    const land=ground();
    const verges=new Map<Road,XZ[][]>();
    for(const r of links){
      if(roadIds.has(r.id))continue;
      const surface:XZ[][]=[];
      const edges:XZ[][]=[];verges.set(r,edges);
      ruralAsphalt.set(r,surface);
      const bed=(polygon:XZ[])=>{
        const parts=streets.outside(polygon);
        for(const p of parts)surface.push(p);
        if(polygon.some(([x,z])=>land.surface(x,z)<=land.waterLevel(x,z)))return;
        if(!capeWaterfrontParkRoad(r))regionalBed.push(...parts);
        streets.add(polygon);
      };
      function segment(points:V3[],round:boolean){
        roadbedPolygons(points,r.width,round,bed);
        const vergeWidth=r.id.startsWith("ring-")?.82:.90;
        const [a]=r.points,b=r.points.at(-1)!;
        const dx=b[0]-a[0],dz=b[2]-a[2];
        ribbonPolygons(points,r.width+2*vergeWidth,round,r.width,p=>{
          // The surveyed city sidewalk shares this edge of Park Road's asphalt.
          if(capeWaterfrontParkRoad(r)&&r.courtSidewalk===-1&&p.reduce((sum,[x,z])=>sum+dx*(z-a[2])-dz*(x-a[0]),0)<0)return;
          edges.push(p);
        });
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
        if(part.some(([x,z])=>land.surface(x,z)<=land.waterLevel(x,z)))continue;
        regionalBed.push(part);streets.add(part);
      }
    }
  }
  const sidewalk=new StreetFootprints(24);
  const streetSurfaces=city?.surfaces.flatMap(p=>{
    if(!p.continuous)return [p];
    const pieces=sidewalk.outside(p.polygon);
    if(pieces.length)sidewalk.add(p.polygon);
    return pieces.map(polygon=>({...p,polygon}));
  });
  const walk=walkFromGrid(packCityWalk(streetSurfaces?.filter(p=>p.continuous)??[]),true);
  let civic:ReturnType<typeof civicMeshes>|undefined;
  if(civicIsland){
    const approaches=capeCoreDoorApproaches(world,walk),approachBounds=new StreetFootprints();
    for(const outline of approaches)approachBounds.add(outline.map(([x,,z])=>[x,z]));
    civic=civicMeshes(ground(),streetSurfaces,region?.capeCorePreview,region?.capeCoreAprons,city?.curbFaces,
      publicWalks,streets,approaches,approachBounds,city?.curbDrops,city?.curbWallSides,
      region?.capeCourtDrives,region?.capeCourtDriveEdges,region?.capeCourtMarkings);
  }
  const roads=new Map(region?.roads.map(road=>[road.id,road]));
  const sites=(region?.sites??[]).map(site=>{
    const road=roads.get(site.frontStreet??"");
    return road?tieFrontageToSidewalk(site,road,walk):site;
  });
  const frontages=urbanFrontagePatches(sites);
  const entranceGround=entranceBeds(sites);
  return {city,streets,roadIds,asphalt,regionalBed,ruralAsphalt,shoulder,civic,frontages,entranceGround,
    cuts:[...streets.areas.map(a=>excavation(a.polygon)),...civic?.terrainCuts??[],
      ...(city?.terrainCovers??[]).map(outline=>excavation(outline)),...entranceGround.map(b=>excavation(b.outline))]};
}
