import {airportClearance} from "./islandAir.ts";
import {motorwayPlanting} from "./motorwayPlanting.ts";
import {regionalBankReach} from "./regionalRailTrack.ts";
import {stationCirculation} from "./islandRailStation.ts";
import {inDistrict} from "./districtFootprint.ts";
import {islandClimate,exposure,meadow,meadowOpening} from "./habitat.ts";
import {localPoint} from "./townPlan.ts";
import type { V3, World, XZ } from "./contracts.ts";
import { SIDEWALK_WIDTH } from "./sidewalks.ts";
import { parkPath } from "./park.ts";
import { WEST, EAST, NORTH, SOUTH, CORE_NORTH, CORE_SIZE, Terrain } from "./terrain.ts";
import { fenceDistance } from "./fences.ts";
import { rockSurface } from "./outcrops.ts";
import { beachPlantCutoff, beachSand } from "./beachSand.ts";
import { fieldNoise, inside, random, seedOf, smooth, transform } from "./math.ts";
import {capeParking} from "./capeStationParking.ts";
import {hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {planCurbTrees,type CurbTrees} from "./curbTrees.ts";
import {cityPavement} from "./cityPavement.ts";
import {capeCoreLocal,capeCorePoint} from "./capeCoreStreets.ts";
import {capeParkFence,inCapeParkMeadow} from "./capeCentralPark.ts";
import {capeSportsGround} from "./capeSportsGround.ts";

export type PlantKind =
  "alderA" | "alderB" | "hornbeam" | "oak" | "beech" | "birch" | "pine" | "fir" | "poplar" | "willow" | "cherry" | "scrub" | "palm" | "fern" | "boxwood" | "oleander" | "grass" | "reeds" | "daisies" | "gardenBed";
/** Vegetation above a covered bore remains part of the hillside. */
export function railPlantingCorridors(world:World){
  const corridors:{points:V3[];width:number}[]=[];
  for(const s of world.region?.islandRail?.stations??[]){
    if(s.approach)corridors.push({points:s.approach,width:3.6});
    if(s.streetHall){
      const {slabs,ramps}=stationCirculation(s);
      for(const {a,b,width,top} of slabs)corridors.push({points:[[a[0],top,a[1]],[b[0],top,b[1]]],width:width+.4});
      for(const {a,b,width} of ramps)corridors.push({points:[a,b],width:width+.4});
    }
  }
  for(const line of world.region?.islandRail?.lines??[]){
    let run:V3[]=[],lastWidth=0;
    for(let i=1;i<line.points.length;i++){
      const a=line.points[i-1],b=line.points[i];
      const kind=line.structures?.[i-1],cover=Math.min(line.ground[i-1]-a[1],line.ground[i]-b[1]);
      if(cover>(kind==="tunnel"?7.8:6.4)&&(!kind||kind==="tunnel")){run=[];continue;}
      let width=9;
      if(kind){
        // Keep the contact line and the slopes of the earthwork clear. The
        // original ground samples on both sides can differ on a sidehill.
        const daylight=(k:number)=>Math.max(...[line.leftFoot[k],line.rightFoot[k]].map(h=>{
          const depth=h-line.points[k][1]+.62;
          return Math.min(line.singleTrack?9:regionalBankReach,depth>0?1.5*depth:-2*depth);
        }));
        const bank=kind==="formation"||kind==="cut"?Math.max(daylight(i-1),daylight(i)):0;
        width=2*((line.singleTrack?4:6)+Math.ceil(bank));
      }
      if(!run.length||lastWidth!==width){run=[a];corridors.push({points:run,width});lastWidth=width;}
      run.push(b);
    }
  }
  return corridors;
}
export function isTree(kind: PlantKind) {
  return kind === "fir" || kind === "willow" || kind === "poplar" || kind === "palm" || kind === "pine" || kind === "alderA" || kind === "alderB" || kind === "hornbeam" || kind === "cherry" || kind === "oak" || kind === "beech" || kind === "birch";
}
export function isShrub(kind:PlantKind) {return kind==="boxwood" || kind==="scrub" || kind==="oleander";}
const spread:Record<PlantKind,number>={
  palm:.48, willow:.52, poplar:.24, fir:.36, pine:.44, hornbeam:.48, alderA:.37, alderB:.37, cherry:.44, oak:.55, beech:.45, birch:.29,
  boxwood:.52, scrub:.65, oleander:.54, grass:.56, reeds:.38, fern:.38, daisies:.38, gardenBed:.42,
};
export const plantRadius=(kind:PlantKind,scale:number)=>spread[kind]*scale;
const parkingPavement=capeParking.surfaces.filter(p=>p.finish!=="cityCrossings").map(p=>p.polygon);
const parkingCorners=parkingPavement.flat();
const parkingMinX=Math.min(...parkingCorners.map(p=>p[0])),parkingMaxX=Math.max(...parkingCorners.map(p=>p[0]));
const parkingMinZ=Math.min(...parkingCorners.map(p=>p[1])),parkingMaxZ=Math.max(...parkingCorners.map(p=>p[1]));
export interface Plant {
  kind: PlantKind;
  origin: V3;
  scale: number;
  yaw: number;
  plantedMedian?:boolean;
  streetRow?:"sidewalk"|"median";
  widthFactor?:number;
  dryness?:number;
}

/** Select woodland species from positions shared by procedural and baked planting. */
export function woodlandTreeKind<Kind extends PlantKind>(kind:Kind,x:number,z:number,scale:number):Kind|"oak"|"beech"|"birch" {
  if(kind!=="hornbeam" || Math.fround(scale)<11)return kind;
  // Quantize to the same precision as the opening packet before assigning stands.
  x=Math.fround(x);z=Math.fround(z);
  const s=Math.imul(Math.floor(x*8),0x9e3779b1)^Math.imul(Math.floor(z*8),0x85ebca77);
  const pick=(Math.imul(s^(s>>>15),0x2c1b3c6d)>>>0)/0x100000000;
  const stand=fieldNoise(x/80,z/80,491);
  if(pick<.13+.10*Math.max(0,stand))return "oak";
  if(pick<.22+.10*Math.max(0,-stand))return "beech";
  return pick<.31?"birch":kind;
}

export function planPlanting(world: World, t = new Terrain(world.settings, world.earthworks).enableCache(),medianPlanting:XZ[]=[],curbPlan?:CurbTrees,medianTrees?:XZ[]): Plant[] {
  const clearMotorway=motorwayPlanting(world.region?.roads??[]);
  const parking=hasCivicInfrastructure(world);
  const region=world.region,centralPark=region?.capeCentralPark,sports=region?.capeSportsDistrict;
  const sportsFootprints=[...sports?.hardscape??[],...capeSportsGround(sports)?.stone??[]];
  const gardenRealm=region?.capeGardenHeights?.publicRealm;
  const courtSurfaces=[...(gardenRealm?.parks??[]).flatMap(p=>[
    ...p.paths,...p.square?[p.square]:[],...p.playground?[p.playground]:[],
  ]),...(region?.capeCourtDrives??[]).map(outline=>outline.map(([x,,z]):XZ=>[x,z]))].map(polygon=>{
    const x=polygon.map(p=>p[0]),z=polygon.map(p=>p[1]);
    return {polygon,west:Math.min(...x),east:Math.max(...x),north:Math.min(...z),south:Math.max(...z)};
  });
  let parkSites:NonNullable<World["region"]>["sites"]=[];
  if(region&&centralPark){
    const grounds=[...centralPark.boundary,...sports?.bounds??[]];
    const xs=grounds.map(p=>p[0]),zs=grounds.map(p=>p[1]);
    const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
    parkSites=region.sites.filter(site=>{
      const model=region.models[site.model],reach=Math.hypot(model.width,model.depth)/2+11;
      const [x,,z]=site.origin;
      return x>=west-reach&&x<=east+reach&&z>=north-reach&&z<=south+reach;
    });
  }
  const plants: Plant[] = [];
  const treeCells = new Map<string, Plant[]>();
  const lots = world.parcels.filter((p) => p.validation.accepted);
  const stoneAt = rockSurface(world.region?.rocks ?? []);
  const lanes: { a: XZ; b: XZ; radius: number; beneathCanopy?:boolean }[] = [];
  function path(points: V3[], radius: number, tunnels?:[number,number][],beneathCanopy=false) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      if(tunnels?.some(([start,end])=>i>start && i<=end) &&
        t.height(a[0],a[2])-a[1]>10 && t.height(b[0],b[2])-b[1]>10)continue;
      lanes.push({ a: [a[0], a[2]], b: [b[0], b[2]], radius,beneathCanopy });
    }
  }
  for (const r of world.roads) path(r.points, r.width / 2 + (r.id.startsWith("approach") ? 0.65 : SIDEWALK_WIDTH+0.4));
  for(const road of world.region?.roads ?? []) if(!road.motorway)path(road.points,road.width/2+1.75,road.tunnels);
  for(const corridor of railPlantingCorridors(world))path(corridor.points,corridor.width/2+1);
  for(const walk of world.region?.walks ?? []) path(walk,1.1);
  for(const trail of world.region?.trails ?? []) path(trail,1.25);
  for(const walk of centralPark?.walks??[])path(walk.points,walk.width/2+.7,undefined,true);
  for(const run of capeParkFence(centralPark,t))path(run.posts.map(post=>post.p),.28,undefined,true);
  if(world.region?.vipCoast)path(world.region.vipCoast.trail,1.4);
  const lookoutIndex=world.region?.lookoutTrailIndex;
  const lookout=lookoutIndex===undefined?undefined:world.region!.trails[lookoutIndex].at(-1);
  if(lookout)lanes.push({a:[lookout[0]-3,lookout[2]],b:[lookout[0]+3,lookout[2]],radius:7});
  for (const p of lots) {
    for (const a of [p.street.pedestrian, p.street.vehicle])
      if (a) path(a.points, a.width / 2 + 0.25);
    if (p.use === "green") {
      path(parkPath(p), 0.95);
      for (const z of [-5, 5])
        path(
          [-1, 1].map((x) =>
            transform([x, 0, z], p.coordinates.origin, p.coordinates.yaw),
          ),
          0.65,
        );
    }
  }
  for (const b of world.buildings)
    if (b.pedestrianRoute) path(b.pedestrianRoute, 0.8);
  for (const edge of [...world.fences, ...world.retainingWalls])
    lanes.push({ a: edge.start, b: edge.end, radius: 0.22 });

  const corridors = lanes.map(lane => ({
    ...lane,
    xmin: Math.min(lane.a[0],lane.b[0])-lane.radius,
    xmax: Math.max(lane.a[0],lane.b[0])+lane.radius,
    zmin: Math.min(lane.a[1],lane.b[1])-lane.radius,
    zmax: Math.max(lane.a[1],lane.b[1])+lane.radius,
  }));
  const laneCells=new Map<string,typeof corridors>();
  for(const lane of corridors){
    for(let j=Math.floor((lane.zmin-12)/32);j<=Math.floor((lane.zmax+12)/32);j++)
      for(let i=Math.floor((lane.xmin-12)/32);i<=Math.floor((lane.xmax+12)/32);i++){
        const key=i+","+j, cell=laneCells.get(key) ?? []; cell.push(lane);laneCells.set(key,cell);
      }
  }
  function plant(
    kind: PlantKind,
    x: number,
    z: number,
    scale: number,
    yaw: number,
    crownSpacing = 1,
    siteType: "natural"|"street"|"park" = "natural",
  ) {
    const tree = isTree(kind),streetTree=siteType==="street";
    const radius = plantRadius(kind,scale);
    if (x - radius < WEST || x + radius > EAST || z-radius < NORTH || z+radius > SOUTH) return;
    const trim=tree?.7:.18;
    if(courtSurfaces.some(({polygon,west,east,north,south})=>x+trim>west&&x-trim<east&&z+trim>north&&z-trim<south&&
      (inside([x,z],polygon)||polygon.some((a,i)=>fenceDistance(x,z,a,polygon[(i+1)%polygon.length])<trim))))return;
    if(sports&&Math.abs(x-sports.focus[0])<480&&Math.abs(z-sports.focus[2])<480&&
      sportsFootprints.some(p=>inside([x,z],p)||p.some((a,i)=>fenceDistance(x,z,a,p[(i+1)%p.length])<radius)))return;
    if(centralPark&&(tree||isShrub(kind))&&Math.abs(x-centralPark.focus[0])<585&&Math.abs(z-centralPark.focus[2])<585){
      if(inCapeParkMeadow(centralPark,capeCoreLocal([x,z]),radius))return;
    }
    // Use the finished hardscape for planted and generated vegetation alike.
    if(parking&&x+radius>=parkingMinX&&x-radius<=parkingMaxX&&z+radius>=parkingMinZ&&z-radius<=parkingMaxZ&&
      parkingPavement.some(p=>inside([x,z],p)||p.some((a,i)=>fenceDistance(x,z,a,p[(i+1)%p.length])<radius)))return;

    if(t.landscape.inFord(x,z) || tree && meadowOpening(world.region?.meadow,x,z)>.2)return;
    if(region?.airports && airportClearance(region.airports.airports,x,z,radius))return;
    const vip=region?.vipCoast;
    if(vip){
      if(Math.hypot(x-vip.outlook[0],z-vip.outlook[2])<14+radius||
        Math.hypot(x-vip.sign[0],z-vip.sign[2])<25+radius)return;
      if(vip.hardscape.some(({site,halfWidth,back,front})=>{
        if(Math.abs(x-site.origin[0])+Math.abs(z-site.origin[2])>38+2*radius)return false;
        const [u,v]=localPoint(site,x,z);
        return Math.abs(u)<halfWidth+radius&&v>-back-radius&&v<front+radius;
      }))return;
    }
    if(siteType==="natural"&&region?.settlements?.some(p=>inDistrict(p,x,z,radius+4)))return;
    // The district reservation also covers the park. Check the actual buildings
    // and plazas there while keeping the road and rail clearances below.
    if(region&&(siteType==="park"||Math.abs(x-region.center[0])<185&&Math.abs(z-region.center[2])<155)){
      if(!streetTree && region.plazas.some(p=>inside([x,z],p)))return;
      if((siteType==="park"?parkSites:region.sites).some(site=>{
        const [u,v]=localPoint(site,x,z),m=region.models[site.model];
        return Math.abs(u)<m.width/2+radius+1 && Math.abs(v)<m.depth/2+radius+1;
      }))return;
    }
    const y = t.surface(x, z);
    if(!clearMotorway(x,z,y,scale*1.35,radius*1.35+.65))return;
    if (stoneAt(x,z)>y || y <= t.waterLevel(x,z) + 0.06) return;
    if (kind === "reeds") {
      if (beachSand(t,x,z,y) > beachPlantCutoff) return;
    } else {
      const biome = t.biome(x,z,y);
      if (biome === "rock") return;
      if (biome === "sand" && !(Math.abs(x)<160 && Math.abs(z)<160 &&
          lots.some(lot=>inside([x,z],lot.boundary)))) return;
    }
    if (
      world.buildings.some(
        ({ bounds: { min, max } }) =>
          x >= min[0] - radius &&
          x <= max[0] + radius &&
          z >= min[2] - radius &&
          z <= max[2] + radius,
      )
    )
      return;
    if (!streetTree && laneCells.get(Math.floor(x/32)+","+Math.floor(z/32))?.some(l => x+radius >= l.xmin && x-radius <= l.xmax &&
        z+radius >= l.zmin && z-radius <= l.zmax && fenceDistance(x,z,l.a,l.b) < l.radius+
          (l.beneathCanopy&&tree?Math.min(radius,scale*.14):radius)))
      return;
    const cellX=Math.floor(x/20), cellZ=Math.floor(z/20);
    if (tree) {
      for (let j=cellZ-1;j<=cellZ+1;j++) for (let i=cellX-1;i<=cellX+1;i++)
        if (treeCells.get(i+","+j)?.some(p => Math.hypot(x-p.origin[0],z-p.origin[2]) <
            crownSpacing*(radius+p.scale*spread[p.kind]))) return;
    }
    const p: Plant = { kind, origin: [x, y, z], scale, yaw };
    if(kind==="scrub")p.dryness=islandClimate(x,z,y,t.landscape.wetAt(x,z),t.seed).dry;
    plants.push(p);
    if (tree) {
      const key=cellX+","+cellZ, cell=treeCells.get(key) ?? [];
      cell.push(p); treeCells.set(key,cell);
    }
    return p;
  }

  function capeWoodland(outline:XZ[],name:string,opening:(u:number,v:number)=>boolean,lake?:XZ){
    const seed=seedOf(world.settings.seed,name),rng=random(seed);
    const us=outline.map(p=>p[0]),vs=outline.map(p=>p[1]);
    for(let row=Math.min(...vs)+4;row<Math.max(...vs);row+=7.5){
      for(let column=Math.min(...us)+4;column<Math.max(...us);column+=7.5){
        const u=column+(rng()-.5)*8,v=row+(rng()-.5)*8;
        if(!inside([u,v],outline)||opening(u,v))continue;
        // Interlocking crowns along the whole park. Small variations in density
        // and height keep the edge irregular and let the lake and meadows read.
        const cluster=.5+.5*fieldNoise(u/49,v/49,seed),detail=fieldNoise(u/18,v/18,seed+1);
        if(cluster<.36&&detail<-.14&&rng()<.34)continue;
        const [x,,z]=capeCorePoint(u,v,0),y=t.surface(x,z);
        const shore=y-t.waterLevel(x,z),species=rng();
        if(shore<1.25)continue;
        const waterside=!!lake&&shore<5&&Math.hypot((u-lake[0])/88,(v-lake[1])/117)<1.3;
        const kind=waterside&&species<.53?"willow":species<.10?"cherry":species<.28?"alderA":species<.50?"alderB":"hornbeam";
        const size=11+4*cluster+6*rng()-(waterside?1.4:0);
        if(plant(kind,x,z,size,rng()*Math.PI*2,.58,"park")&&rng()<.25){
          if(inside(capeCoreLocal([x+2,z+1.5]),outline))plant("fern",x+2,z+1.5,.95+rng()*.8,rng()*Math.PI*2,1,"park");
        }
      }
    }
  }
  if(centralPark)capeWoodland(centralPark.boundary.map(capeCoreLocal),"cape-central-park",
    (u,v)=>inCapeParkMeadow(centralPark,[u,v]),capeCoreLocal([centralPark.lake[0],centralPark.lake[2]]));
  if(sports?.stadium){
    const copses:XZ[][]=[
      [[408,-1042],[481,-1042],[480,-904],[478,-656],[481,-467],[480,-280],[444,-259],[426,-449],[414,-672],[405,-867]],
      [[519,-1029],[585,-1031],[620,-959],[638,-873],[642,-780],[652,-670],[679,-605],[688,-425],[702,-258],[607,-253],
        [622,-349],[665,-445],[664,-605],[624,-671],[604,-752],[562,-757],[532,-711],[519,-618],[524,-458],[520,-296],
        [508,-296],[507,-680],[509,-816],[510,-949]],
    ];
    const sightline=(u:number,v:number)=>v<-955&&Math.abs(u-467)<29;
    for(const [i,outline] of copses.entries())capeWoodland(outline,"cape-sports-woodland-"+i,sightline);
  }

  // A common planting scheme ties neighbouring yards together. Flower borders
  // follow the actual fence rather than the building's coordinate axes.
  for (const lot of lots) {
    const rng = random(seedOf(lot.seed, "garden"));
    const [a, b, c, d] = lot.boundary;
    const point = (u: number, v: number): XZ =>
      [0, 1].map(
        (i) =>
          (1 - v) * (a[i] * (1 - u) + b[i] * u) +
          v * (d[i] * (1 - u) + c[i] * u),
      ) as XZ;
    const park = lot.use === "green";
    for (let i = 0, n = 0; i < 64 && n < (park ? 6 : 2); i++) {
      const pos = point(0.12 + 0.76 * rng(), 0.16 + 0.7 * rng());
      if (
        plant(
          i % 3 === 0 ? "hornbeam" : rng() < 0.22 ? "cherry" : rng() < 0.58 ? "alderA" : "alderB",
          ...pos,
          (park ? 8 : 5.2) + rng() * 3.5,
          rng() * 6.28,
        )
      )
        n++;
    }
    const lawn = random(seedOf(lot.seed,"lawn"));
    for (let drift = 0; drift < (park ? 54 : 18); drift++) {
      const along = lawn(), margin = 0.04 + lawn() * 0.10;
      const edge = drift % 4;
      const center = point(edge === 0 ? margin : edge === 1 ? 1 - margin : along,
        edge === 2 ? margin : edge === 3 ? 1 - margin : along);
      for (let tuft = 0; tuft < 10; tuft++) {
        const x = center[0] + (lawn() - 0.5) * 2.5;
        const z = center[1] + (lawn() - 0.5) * 2;
        if (inside([x,z], lot.boundary))
          plant("grass", x, z, (park ? 0.95 : 0.72) * (0.65 + lawn() * 0.55), lawn() * 6.283);
      }
    }
    if (park) {
      const walk = parkPath(lot);
      for (let i = 1; i < walk.length; i++) {
        const a = walk[i-1], b = walk[i];
        const dx = b[0]-a[0], dz = b[2]-a[2], len = Math.hypot(dx,dz);
        if (len < 0.1) continue;
        for (let j = 0; j < len * 7; j++) {
          const along = lawn(), offset = (1.4 + lawn()*0.95) * (j%2 ? 1 : -1);
          const x = a[0] + along*dx - offset*dz/len, z = a[2] + along*dz + offset*dx/len;
          if (inside([x,z],lot.boundary)) plant("grass",x,z,0.58+lawn()*0.55,lawn()*6.283);
        }
      }
      // Plant two drifts on the flanks of the entrance. Leave the path and benches open.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 42; i++) {
          const along = rng() * 6;
          const v = transform(
            [
              2.4 + along,
              0,
              side * (2.0 + rng() * 1.3) + 0.3 * Math.sin(along),
            ],
            lot.coordinates.origin,
            lot.coordinates.yaw,
          );
          if (inside([v[0], v[2]], lot.boundary))
            plant(i % 3 === 0 ? "gardenBed" : "daisies", v[0], v[2], 0.9 + rng() * 0.55, rng() * 6.28);
        }
      }
    }
    const side = rng() < 0.5 ? 0.1 : 0.9;
    for (let i = 0; i < 24; i++) {
      const pos = point(
        side + (rng() - 0.5) * 0.055,
        0.12 + (0.66 * (i + rng())) / 24,
      );
      const hedge = i % 5 === 0;
      const bed = !hedge && i % 3 === 0;
      plant(
        hedge ? "boxwood" : bed ? "gardenBed" : "daisies",
        ...pos,
        hedge ? 1 + rng() * 0.45 : 0.78 + rng() * 0.32,
        rng() * 6.28,
      );
    }
  }
  for(const [x,z] of medianPlanting){
    const shrubKind=fieldNoise(x*.17,z*.17,t.seed+9)>.28?"oleander":"boxwood";
    const shrub=plant(shrubKind,x,z,(shrubKind==="oleander"?1.05:.75)+.20*fieldNoise(x*.1,z*.1,t.seed),x*.74,1,"street");
    if(shrub){shrub.origin[1]+=.17;shrub.plantedMedian=true;}
  }
  for(const [x,z] of world.region?.capeVillaGardens?.shrubs??[]){
    const shrubKind=fieldNoise(x*.19,z*.19,t.seed+13)>.08?"oleander":"boxwood";
    const height=(shrubKind==="oleander"?1.28:.90)+.22*fieldNoise(x*.23,z*.23,t.seed);
    plant(shrubKind,x,z,height,x*.31,.75,"street");
  }
  const plantedIslands=medianTrees??cityPavement({roads:world.region?.roads.filter(road=>road.surveyedSidewalk)??[],
    sites:[],models:[]}).medianTrees;
  for(const [x,z] of plantedIslands){
    const tree=plant("palm",x,z,6.3+.9*fieldNoise(x*.075,z*.075,t.seed),x*.23,.85,"street");
    if(tree){tree.origin[1]=t.surface(x,z)+.17;tree.plantedMedian=true;}
  }
  for(const [x,y,z] of world.region?.capeWaterfront?.palms??[]){
    const tree=plant("palm",x,z,8.3+1.5*fieldNoise(x*.075,z*.075,t.seed),x*.23,.85,"street");
    if(tree){tree.origin[1]=y;tree.plantedMedian=true;}
  }
  for(const {point:[x,z],kind,size} of world.region?.capeVillaGardens?.trees??[]){
    plant(kind,x,z,size,x*.23,1,"street");
  }
  for(const {point:[x,z],kind,size} of gardenRealm?.planting??[]){
    plant(kind,x,z,size,.22+x*.13,.84,"street");
  }
  for(const {point:[x,z],kind,size} of world.region?.capeGardenHeights?.trees??[]){
    plant(kind,x,z,size,x*.37,1,"street");
  }
  const curbTrees=curbPlan??(world.region?planCurbTrees(world.region,world.region.blockAlleys):undefined);
  for(const original of world.region?.trees ?? []){
    const trunk=curbTrees?.placements.get(original);
    if(trunk===null)continue;
    const [x,z]=trunk??original;
    const climate=islandClimate(x,z,t.base(x,z),t.landscape.wetAt(x,z),t.seed);
    const size=(trunk?5.7:6.4)+1.8*fieldNoise(x*.075,z*.075,t.seed);
    const specimen=plant(climate.tropical>.65?"palm":"hornbeam",x,z,size,x*.23,0.75,"street");
    if(specimen&&trunk){
      const soil=curbTrees?.soilHeights?.get(trunk);
      specimen.origin[1]=soil===undefined?specimen.origin[1]+.132:soil-.025;
    }
  }
  const seed = seedOf(world.settings.seed, "meadow"),
    rng = random(seed);
  const woodland = random(seedOf(world.settings.seed, "woodland"));
  const grove=random(seedOf(world.settings.seed,"tropical-groves"));
  const regeneration=random(seedOf(world.settings.seed,"woodland-regeneration"));
  const stands: XZ[] = [];
  // Fill the dry inland strip in every sector, including both ends of the ridge.

  const phase = woodland() * Math.PI * 2;
  // Keep the dense near edge; mature stands further inland have more space
  // between their trunks, with clearings following the same world-space field.
  function seedWoodland(left:number,top:number,right:number,bottom:number,spacing:number,woodland:()=>number) {
    for (let row = top; row < bottom;) {
      const depthStep=Math.abs(row)<430?spacing/2:spacing;
      const rowStart=row; row+=depthStep;
      for (let col = left; col < right;) {
        const widthStep=Math.abs(rowStart)<430 && col<950?spacing/2:spacing;
        const x=col+widthStep*woodland(), z=rowStart+depthStep*woodland(); col+=widthStep;
        const outer = x > 126 || Math.abs(z) > 126;
        const remoteness = smooth(Math.max((x-1600)/640,(Math.abs(z)-760)/528));
        if (remoteness > 0 && woodland() < .55 * remoteness) continue;
        const patches=fieldNoise((x+0.45*z)/118,(z-0.45*x)/118,seed+7)
          + 0.37*fieldNoise(x/38,z/38,seed+8);
        const canopy=smooth((patches+.32)/.84);
        if (outer && woodland() > canopy*(.08+.27*canopy)) continue;
        const innerEdge = 74 + 6 * Math.sin(z / 41 + phase) + 3 * Math.sin(z / 17);
        const edge=innerEdge-140*smooth((Math.abs(z)-108)/105);
        if (x < edge || lots.some(lot => inside([x,z],lot.boundary))) continue;
        const depth = Math.min(1, (x - edge) / 12);
        // Adjacent trees share a seed source, with occasional immigrants from other stands.
        const species = woodland()<.56 ? .5+.49*fieldNoise(x/83,z/83,seed+102) : woodland();
        const h=t.base(x,z);
        if(h<=t.settings.water)continue;
        const n=t.gridNormal(x,z),wet=t.landscape.wetAt(x,z);
        const open=exposure(h,n[0],n[2],patches,wet);
        const clearing=meadow(h,Math.hypot(n[0],n[2])/n[1],open,patches,wet);
        if(outer && woodland()<Math.max(clearing*.88,open*smooth((h-440)/175)*.94))continue;
        if(lookout && Math.hypot(x-lookout[0],z-lookout[2])<22+8*patches)continue;
        const climate=islandClimate(x,z,h,wet,t.seed);
        if(climate.dry>.05 && woodland()<climate.dry*.86){
          const colony=smooth((fieldNoise(x/48,z/48,seed+43)+.32)/.78);
          if(woodland()<.08+.42*colony)plant("scrub",x,z,.75+woodland()*.85,woodland()*6.28);
          continue;
        }
        const upland=smooth((h-92)/185);
        const pine=upland*(.20+.71*open);
        const fir=(1-pine)*upland*(1-open*.76)*.74;
        const kind:PlantKind=climate.tropical>.18 && woodland()<climate.tropical*.60?"palm":species<pine?"pine":species<pine+fir?"fir":
          wet>.59 && h<150 && species>.69?"willow":h<195 && wet>.37 && species>.76?"poplar":
          species<pine+fir+(1-pine-fir)*(.67-.52*wet)?"hornbeam":
          woodland()<.65?"alderB":"alderA";
        const size=(5.2+depth*3.8+woodland()*4+(outer?2:0))*(1-.36*open);
        if(!plant(kind, x, z, size, woodland() * 2 * Math.PI, 0.47))continue;
        // Broken canopy admits juveniles. Damp shade supports fern colonies below mature trees.
        if(outer && kind!=="palm" && climate.dry<.36 && regeneration()<.17+.12*wet){
          const angle=regeneration()*Math.PI*2, radius=size*(.39+.31*regeneration());
          const cx=x+Math.cos(angle)*radius,cz=z+Math.sin(angle)*radius;
          if(!lots.some(lot=>inside([cx,cz],lot.boundary))){
            if(wet>.37 && open<.55){
              for(let j=0;j<3;j++){
                const a=regeneration()*Math.PI*2,r=regeneration()*1.65;
                plant("fern",cx+r*Math.cos(a),cz+r*Math.sin(a),.75+.65*regeneration(),a);
              }
            }else if(canopy>.21 && canopy<.87 && open<.7){
              plant(kind,cx,cz,size*(.29+.23*regeneration()),regeneration()*Math.PI*2,.61);
            }
          }
        }
        if(kind==="palm" && grove()<.58){
          const direction=grove()*2*Math.PI;
          for(let i=0;i<3;i++){
            const a=direction+i*2.4+grove()*.6,r=7+grove()*11;
            plant("palm",x+Math.cos(a)*r,z+Math.sin(a)*r,size*(.64+.45*grove()),grove()*2*Math.PI,.60);
          }
        }
        if ((kind==="fir" || kind==="palm" || kind==="pine") && grove()<.19)
          plant("scrub",x+size*.48,z+size*.36,1.2+grove()*1.5,grove()*2*Math.PI);
        if (depth < 0.6 && woodland() < 0.35)
          plant("scrub", x+1.7, z+0.8, 0.9+woodland(), woodland()*2*Math.PI);
      }
    }
  }
  seedWoodland(WEST,CORE_NORTH,WEST+CORE_SIZE,SOUTH,7.6,woodland);
  const distant=random(seedOf(world.settings.seed,"northern-woodland"));
  seedWoodland(WEST,NORTH,EAST,CORE_NORTH,19,distant);
  seedWoodland(WEST+CORE_SIZE,CORE_NORTH,EAST,SOUTH,19,distant);
  // Irregular saplings along the trail edge blend into the existing mature stand.
  const edgeRng=random(seedOf(world.settings.seed,"trail-edge"));
  for(const trail of world.region?.trails ?? [])for(let i=1;i<trail.length;i++){
    const a=trail[i-1],b=trail[i],dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    if(run<2 || edgeRng()>.68)continue;
    const side=edgeRng()<.5?-1:1, setback=(4+edgeRng()*6)*side, at=edgeRng();
    const tx=a[0]+at*dx-dz/run*setback,tz=a[2]+at*dz+dx/run*setback;
    const n=t.gridNormal(tx,tz),wet=t.landscape.wetAt(tx,tz);
    const open=exposure(t.base(tx,tz),n[0],n[2],fieldNoise(tx/38,tz/38,seed),wet);
    for(let j=0;j<4;j++)plant(open>.55?(j===0?"daisies":"grass"):(j===0?"scrub":"fern"),
      tx+(edgeRng()-.5)*4,tz+(edgeRng()-.5)*4,.68+.65*edgeRng(),edgeRng()*6.28);
    if(open>.55 || lookout && Math.hypot(tx-lookout[0],tz-lookout[2])<24)continue;
    plant(edgeRng()<.62?"hornbeam":"alderA",a[0]+at*dx-dz/run*setback,
      a[2]+at*dz+dx/run*setback,5.2+edgeRng()*4,edgeRng()*2*Math.PI,.52);
  }
  // Densify the forested mountain slopes & trail flanks with the same lush park canopy trees
  // (hornbeam/oak/beech/birch, alderB, alderA, cherry) so wildlife has a rich, shaded woodland.
  const denseRng=random(seedOf(world.settings.seed,"mountain-park-reforest"));
  for(const trail of world.region?.trails ?? [])for(let i=1;i<trail.length;i+=2){
    const a=trail[i-1],b=trail[i],mx=(a[0]+b[0])*0.5,mz=(a[2]+b[2])*0.5;
    for(let k=0;k<5;k++){
      const ang=denseRng()*Math.PI*2, rad=7+denseRng()*28;
      const x=mx+Math.cos(ang)*rad, z=mz+Math.sin(ang)*rad;
      if(lots.some(lot=>inside([x,z],lot.boundary)))continue;
      if(lookout && Math.hypot(x-lookout[0],z-lookout[2])<26)continue;
      const h=t.surface(x,z);
      if(h<=t.waterLevel(x,z)+2.5 || h>340)continue;
      const sp=denseRng();
      const kind:PlantKind=sp<.08?"cherry":sp<.28?"alderA":sp<.52?"alderB":"hornbeam";
      const size=11+denseRng()*7.5;
      if(plant(kind,x,z,size,denseRng()*Math.PI*2,0.54,"park") && denseRng()<.28){
        plant("fern",x+1.8,z+1.4,0.85+denseRng()*0.7,denseRng()*Math.PI*2,1,"park");
      }
    }
  }
  for (let attempt = 0; attempt < 180 && stands.length < 5; attempt++) {
    const cx = WEST+19+woodland()*(CORE_SIZE-38), cz = CORE_NORTH+19+woodland()*(CORE_SIZE-38);
    if (Math.max(Math.abs(cx), Math.abs(cz)) < 73 || t.biome(cx,cz) !== "grass" ||
        t.surface(cx,cz) < world.settings.water + 1.4 ||
        stands.some(([x,z]) => Math.hypot(x-cx,z-cz) < 37) ||
        lots.some(lot => inside([cx,cz], lot.boundary))) continue;
    let planted = 0;
    const yaw = woodland() * Math.PI;
    for (let i = 0; i < 135 && planted < 24; i++) {
      const r = Math.sqrt(woodland()), angle = woodland() * 2 * Math.PI;
      const u = 26 * r * Math.cos(angle), v = 15 * r * Math.sin(angle);
      const x = cx + u * Math.cos(yaw) - v * Math.sin(yaw);
      const z = cz + u * Math.sin(yaw) + v * Math.cos(yaw);
      if (lots.some(lot => inside([x,z], lot.boundary))) continue;
      const size = 5 + 6 * (1 - r) + 4.5 * woodland();
      const species = woodland();
      if (plant(species < 0.6 ? "hornbeam" : species < 0.87 ? "alderB" : "alderA",
        x, z, size, woodland() * 2 * Math.PI, 0.70)) planted++;
    }
    if (planted) stands.push([cx,cz]);
  }
  const glade=world.region?.meadow;
  if(glade)for(let i=0;i<175;i++){
    const x=glade[0]+(woodland()-.5)*55,z=glade[2]+(woodland()-.5)*44;
    if(meadowOpening(glade,x,z)<.45)continue;
    for(let j=0;j<3;j++)plant(i%7===0?"daisies":"grass",x+woodland(),z+woodland(),.74+woodland()*.46,woodland()*6.28);
  }
  for(const reach of t.landscape.channels)for(let i=2;i<reach.length-1;i+=3){
    const p=reach[i],q=reach[i+1],run=Math.hypot(q.x-p.x,q.z-p.z);
    if(p.level<t.settings.water+1)continue;
    for(let j=0;j<12;j++){
      const side=(j%2?1:-1)*(p.width+woodland()*12);
      const along=(woodland()-.5)*12;
      const x=p.x+((q.x-p.x)*along-(q.z-p.z)*side)/run,z=p.z+((q.z-p.z)*along+(q.x-p.x)*side)/run;
      const h=t.surface(x,z);
      if(h>p.level+.12 && h<p.level+1.45 && t.landscape.wetAt(x,z)>.78 && t.landscape.barAt(x,z)<.52)
        plant("reeds",x,z,.76+woodland()*.55,woodland()*6.28);
      else if(j===1 && h>p.level+.6 && h<p.level+5)
        plant(i%2?"willow":"poplar",x,z,8+woodland()*5,woodland()*6.28,.62);
      else if(h>p.level+1 && h<p.level+4 && j%3===0)plant("fern",x,z,.76+woodland()*.48,woodland()*6.28);
    }
  }
  for (let i = 0; i < 1000; i++) {
    const x = WEST+5+rng()*(CORE_SIZE-10),
      z = CORE_NORTH+5+rng()*(CORE_SIZE-10);
    if (lots.some((p) => inside([x, z], p.boundary))) continue;
    const aboveWater = t.surface(x, z) - world.settings.water;
    const climate=islandClimate(x,z,aboveWater+world.settings.water,t.landscape.wetAt(x,z),t.seed);
    if(climate.dry>.32 && rng()<climate.dry*.9)continue;
    const damp = aboveWater > 0.06 && aboveWater < 1.45;
    const patch = fieldNoise(x / 23, z / 23, seed);
    if (!damp && patch < -0.14) continue;
    for (let j = 0; j < (damp ? 10 : 23); j++) {
      const px = x + (rng() - 0.5) * 6.8,
        pz = z + (rng() - 0.5) * 6.8;
      if (lots.some((p) => inside([px, pz], p.boundary))) continue;
      if (damp && t.surface(px, pz) - world.settings.water > 1.5) continue;
      plant(
        damp ? "reeds" : i % 16 === 0 && j % 3 === 0 ? "daisies" : "grass",
        px,
        pz,
        0.75 + 0.5 * rng(),
        rng() * 6.28,
      );
    }
  }
  return plants;
}
