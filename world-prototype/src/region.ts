import {planCityStreetFixtures,type CityStreetFixtures} from "./cityStreetFixtures.ts";
import {finishPublicCrossings} from "./publicGardens.ts";
import {buildTransit} from "./urbanTransit.ts";
import {connectStormDrainage} from "./canalDrainage.ts";
import {cityWalkWidth,isCityStreet,sidewalkCornerBeds} from "./cityPavement.ts";
import {planBayFerry,furnishTerminals,type BayFerry} from "./bayFerry.ts";
import {addIslandRing,split} from "./islandRing.ts";
import {addRegionalMotorway,retireRuralLinks} from "./regionalMotorway.ts";
import {addNorthernMotorway} from "./northernMotorway.ts";
import {addPeninsulaInterchange} from "./peninsulaInterchange.ts";
import {pavementClearances} from "./motorwayFormation.ts";
import {furnishMotorway} from "./motorwayNetwork.ts";
import {refineMotorwayCurves} from "./motorwayCurves.ts";
import {refineLocalRoads} from "./localRoadCurves.ts";
import {addIslandAirports,airportClearance,finishAirportFlight,type IslandAirNetwork} from "./islandAir.ts";
import {planIslandRail,type IslandRail} from "./islandRail.ts";
import {applyCapeStationProfile} from "./capeStationProfile.ts";
import {planRegionalRoutes,type RegionalRoute} from "./regionalRoutes.ts";
import {addValleyRoads} from "./valleyRoads.ts";
import {addSouthernRegionalRoad} from "./southernRegionalRoad.ts";
import {extendCityStreets} from "./cityExtensions.ts";
import {addPeninsulaQuarter} from "./peninsulaQuarter.ts";
import {addPeninsulaDistricts} from "./peninsulaDistricts.ts";
import {addEstuaryFrontage} from "./estuaryFrontage.ts";
import {finishPeninsulaEntrances} from "./peninsulaEntrances.ts";
import {surveyPeninsulaLake,type LakeReserve} from "./peninsulaLake.ts";
import {planPeninsulaGrowth,type GrowthPlan} from "./peninsulaGrowth.ts";
import {addWestInletRail} from "./westInletRail.ts";
import {addLowerTerraceRail} from "./lowerTerraceRail.ts";
import {addWorksRail} from "./worksRail.ts";
import {populateIsland,type Settlement} from "./islandSettlements.ts";
import {trailMeadow,climateViews} from "./habitat.ts";
import {corridorDistance,forestTrails} from "./woodland.ts";
import {lookoutTrail,trailBlazes} from "./lookoutTrail.ts";
import {planOutcrops,type Outcrop} from "./outcrops.ts";
import {townModels,type TownModel} from "./townArchitecture.ts";
import {townPlan,sitePoint,type TownSite} from "./townPlan.ts";
import type { BuildingPart } from "../../src/scene/buildingData.ts";
import type { Road, V3, World, XZ } from "./contracts.ts";
import { inside, seedOf } from "./math.ts";
import { Terrain } from "./terrain.ts";
import { surfaceGrade } from "./validation.ts";
import { ruralAlignment } from "./ruralAlignment.ts";
import { roadEarthworks } from "./roads.ts";
import {surveyBlockGround,type BlockAlley,type BlockCourt} from "./blockGround.ts";
import {addCoastalHeights,type CoastalHeights} from "./coastalHeights.ts";

export interface Region {
  civicInfrastructurePrepared?:boolean;
  civicBuildingsPrepared?:boolean;
  capeCorePreview?:boolean;
  capeCentralPark?:import("./capeCentralPark.ts").CapeCentralPark;
  capeSportsDistrict?:import("./capeSportsDistrict.ts").CapeSportsDistrict;
  capeWaterfront?:import("./capeWaterfront.ts").CapeWaterfront;
  capeVillaGardens?:import("./capeWaterfrontHomes.ts").CapeVillaGardens;
  capeGardenHeights?:import("./capeGardenHeights.ts").CapeGardenHeights;
  capeTraffic?:import("./capeTraffic.ts").CapeTrafficPlan;
  capeCoreAprons?:V3[][];
  capeCourtDrives?:V3[][];
  capeCourtDriveEdges?:import("./capeGardenCourts.ts").CapeCourtDriveEdge[];
  capeCourtMarkings?:XZ[][];
  /** Level frontage platforms that extend onto the outer part of a public sidewalk. */
  capeCoreBeds?:XZ[][];
  vipCoast?:CoastalHeights;
  blockAlleys?:BlockAlley[];
  blockCourts?:BlockCourt[];
  peninsulaGrowth?:GrowthPlan;
  peninsulaLake?:LakeReserve;
  peninsulaBlocks?:import("./peninsulaPlan.ts").PeninsulaBlock[];
  /** Surveyed urban blocks outside the peninsula land-use map. */
  gradingBlocks?:XZ[][];
  airports?:IslandAirNetwork;
  islandRail?:IslandRail;
  regionalRoutes?:RegionalRoute[];
  ferry?:BayFerry;
  transit?:import("./urbanTransit.ts").Transit;
  streetFixtures?:CityStreetFixtures;
  civicBlocks?:import("./cityPavement.ts").CivicBlock[];
  settlements?:Settlement[];
  climates?:ReturnType<typeof climateViews>;
  lookoutTrailIndex?:number;
  meadow?:V3;
  center:V3; roads:Road[]; walks:V3[][]; trails:V3[][]; rocks:Outcrop[]; models:TownModel[]; sites:TownSite[];
  plazas:XZ[][]; markings:XZ[][]; gardens:XZ[][]; trees:XZ[]; furniture:BuildingPart[];
}
const halfX=177,halfZ=144;
function townConnection(world:World,center:V3,plan:ReturnType<typeof townPlan>){
  const [, ,cz]=center;
  const entrance=plan.node(0,1);
  const terrace={id:"town-terrace",kind:"pad" as const,points:[center],halfWidth:halfX+5,halfDepth:halfZ+5,blend:46,operation:"cut-fill" as const};
  const graded=new Terrain(world.settings,[terrace]).enableCache();
  const boulevard=plan.node(1,1), dx=boulevard[0]-entrance[0],dz=boulevard[2]-entrance[2],run=Math.hypot(dx,dz);
  const routes:{road:Road;crossing:V3[];cost:number}[]=[];
  for(const road of world.roads.filter(r=>r.id.startsWith("approach") || r.id.startsWith("cross-"))){
    const cross=road.id.startsWith("cross-");
    let lastTried:V3|undefined;
    for(let i=1;i<road.points.length;i++){
      const p=road.points[i];
      if(cross ? i!==road.points.length-1 : (p[2]*Math.sign(cz)<125 || Math.abs(p[2])>960))continue;
      if(lastTried && Math.hypot(p[0]-lastTried[0],p[2]-lastTried[2])<40)continue;
      lastTried=p;
      const previous=road.points[i-1],tx=p[0]-previous[0],tz=p[2]-previous[2],len=Math.hypot(tx,tz);
      const sign=Math.sign(tz);
      const route=ruralAlignment({
        start:{point:p,direction:cross?[tx/len,tz/len]:[Math.abs(tz)/len,-sign*tx/len]},
        end:{point:entrance,direction:[dx/run,dz/run]},
        ground:(x,z)=>graded.height(x,z),water:world.settings.water,limit:world.settings.maxRoadGrade,
        // Enter along the west side. The town blocks and the coastal quarter remain clear.
        allowed:(x,z)=>x<=entrance[0]+.01 && (Math.abs(z)>120 || x>125 || cross && x>=p[0]-.01 && Math.abs(z-p[2])<30),
      });
      if(!route)continue;
      // Check both verges where the connector passes occupied frontage.
      const lots=world.parcels.filter(lot=>lot.validation.accepted);
      const intrudes=route.points.some(([x,,z],index)=>{
        if(Math.abs(z)>150 || x>160)return false;
        const adjacent=route.points[index+1]??route.points[index-1];
        const dx=adjacent[0]-x,dz=adjacent[2]-z,length=Math.hypot(dx,dz);
        return [-5,0,5].some(v=>lots.some(lot=>inside([x-dz*v/length,z+dx*v/length],lot.boundary)));
      });
      if(intrudes)continue;
      routes.push({
        road:{id:"regional-link",from:road.id,to:plan.junction(0,1),width:7.2,points:route.points,maxGrade:route.maxGrade},
        crossing:road.points.slice(Math.max(0,i-8),i+9),
        cost:route.cost+.55*Math.abs(p[2]-world.centre[1]),
      });
    }
  }
  for(const candidate of routes.sort((a,b)=>a.cost-b.cost)){
    const link=candidate.road, works=roadEarthworks([link]);
    const surface=new Terrain(world.settings,[...world.earthworks,terrace,...works]).enableCache();
    link.maxGrade=surfaceGrade(link.points,surface);
    if(link.maxGrade>Math.min(.08,world.settings.maxRoadGrade) ||
        surfaceGrade(candidate.crossing,surface)>world.settings.maxRoadGrade)continue;
    return {link,works:[terrace,...works]};
  }

}
export function addRegion(world:World) {
  const terrain=new Terrain(world.settings,world.earthworks,true).enableCache();

  const locations:{center:V3;score:number}[]=[];
  for(const x of [300,400,500,600]) for(const z of [-780,-620,580,740]) {
    const heights:number[]=[];
    for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) heights.push(terrain.base(x+i*halfX/2,z+j*halfZ/2));
    const h=heights.reduce((a,b)=>a+b)/heights.length;
    const score=Math.max(...heights)-Math.min(...heights)+Math.max(0,world.settings.water+2-Math.min(...heights))*1000;
    locations.push({score,center:[x,Math.max(h,world.settings.water+2),z]});
  }
  const models=townModels(seedOf(world.settings.seed,"city")>>>0);
  let selected:{center:V3;plan:ReturnType<typeof townPlan>;connection:NonNullable<ReturnType<typeof townConnection>>}|undefined;
  for(const {center} of locations.sort((a,b)=>a.score-b.score)){
    const plan=townPlan(center,models),connection=townConnection(world,center,plan);
    if(connection){selected={center,plan,connection};break;}
  }
  if(!selected)throw Error("Nema suve regionalne trase koja ispunjava zadati nagib.");
  const {center,plan,connection}=selected;
  const {roads,sites,walks,plazas,markings,gardens,trees,furniture,node}=plan;
  roads.push(connection.link);
  world.earthworks.push(...connection.works);
  const graded=new Terrain(world.settings,world.earthworks,true).enableCache();
  // The link can cut into the town terrace beside an entrance. Bridge the
  // remaining rise with rendered treads that also participate in collision.
  for(const [index,site] of sites.entries()){
    const model=models[site.model],entry=sitePoint(site,...model.entry);
    const lead=sitePoint(site,model.entry[0]+model.exit[0],model.entry[1]+model.exit[1]);
    const dx=lead[0]-entry[0],dz=lead[1]-entry[1];
    const base=graded.surface(...lead)+.052,rise=site.origin[1]+model.entryHeight-base;
    if(rise<=.21)continue;
    const risers=Math.ceil(rise/.17);
    for(let step=1;step<risers;step++){
      const offset=.12+(risers-1-step)*.42,depth=.42,top=base+rise*step/risers;
      const x=entry[0]+dx*offset,z=entry[1]+dz*offset,bottom=graded.surface(x,z)-.06;
      furniture.push({id:"entry-tread-"+index+"-"+step,kind:"stairs",variant:0,tint:"#adaba1",
        center:[x,(top+bottom)/2,z],size:[1.75,Math.max(.03,top-bottom),depth],yaw:Math.atan2(dx,dz)});
    }
  }
  const allRoads=[...world.roads,...roads];
  const trails=forestTrails(graded,allRoads,[0,1,2,3].map(j=>node(3,j)),connection.link);
  const junction=trails[0]?.at(-1);
  const ascent=junction?lookoutTrail(junction,graded,corridorDistance(allRoads,20)):[];
  const lookoutTrailIndex=ascent.length?trails.push(ascent)-1:undefined;
  furniture.push(...trailBlazes(ascent,graded));
  const rocks=planOutcrops(world,graded,allRoads,trails,center);
  world.region={meadow:trailMeadow(ascent,graded),center,sites,models,roads,walks,trails,lookoutTrailIndex,rocks,plazas,markings,gardens,trees,furniture};
  world.region.peninsulaLake=surveyPeninsulaLake(terrain);
  const localCount=sites.length;
  const {settlements,transitBlocks,waterfrontReserves}=populateIsland(world);
  world.region.settlements=settlements;
  addIslandRing(world);
  const oppositeCoast=populateIsland(world,true);
  addNorthernMotorway(world);
  extendCityStreets(world,localCount);
  world.earthworks.push(...sidewalkCornerBeds(world.region.roads));
  const finished=new Terrain(world.settings,world.earthworks).enableCache();
  if(transitBlocks.length)world.region.transit=buildTransit(transitBlocks,furniture,(x,z)=>finished.surface(x,z));
  let offset=localCount;
  for(const city of settlements){
    const end=offset+city.count;
    for(let i=end-1;i>=offset;i--){
      const site=sites[i],model=models[site.model],[x,z]=sitePoint(site,...model.entry);
      const ground=finished.surface(x,z);
      // Keep the doorway, landing and first steps clear after the highway cuts.
      // A lot at a steep tie-in becomes a planted pocket beside the pavement.
      let previous=ground,buildable=true;
      for(let d=.5;d<=3;d+=.5){
        const p=sitePoint(site,model.entry[0]+model.exit[0]*d,model.entry[1]+model.exit[1]*d);
        const y=finished.surface(...p);
        if(Math.abs(y-previous)>.16 || y<=finished.waterLevel(...p)+.25)buildable=false;
        previous=y;
      }
      if(buildable)site.origin[1]=ground+.07-model.entryHeight;
      else{
        gardens.push([[-4,-3],[4,-3],[4,3],[-4,3]].map(([u,v])=>sitePoint(site,u,v)));
        trees.push([site.origin[0],site.origin[2]]);sites.splice(i,1);walks.splice(i,1);city.count--;
      }
    }
    offset+=city.count;
  }
  finishPublicCrossings(world.region.civicBlocks??[],furniture,(x,z)=>finished.surface(x,z),trees);
  const ferry=planBayFerry(world,finished);
  if(ferry){
    world.region.ferry=ferry;
    for(const terminal of ferry.terminals)walks.push(terminal.access);
    furnishTerminals(ferry,furniture,finished);
  }
  for(const path of trails)for(const p of path)p[1]=finished.surface(p[0],p[2]);
  world.region.climates=climateViews(graded,(x,z)=>settlements.some(s=>
    Math.hypot(x-s.center[0],z-s.center[2])<Math.hypot(s.halfWidth,s.halfDepth)+75));
  refineMotorwayCurves(world.region.roads);
  world.region.airports=addIslandAirports(world,finished);
  const transportGround=new Terrain(world.settings,world.earthworks).enableCache();
  const airports=world.region.airports.airports;
  world.region.islandRail=planIslandRail(world,transportGround,(x,z)=>airportClearance(airports,x,z,5));
  addSouthernRegionalRoad(world);
  addValleyRoads(world);
  extendCityStreets(world,localCount,"peninsula");
  addPeninsulaQuarter(world);
  addPeninsulaDistricts(world);
  const infill=addEstuaryFrontage(world,[...waterfrontReserves,...oppositeCoast.waterfrontReserves]);
  refineLocalRoads(world,transportGround);
  const cityGround=new Terrain(world.settings,world.earthworks).enableCache();
  finishPeninsulaEntrances(world.region,cityGround,infill);
  surveyBlockGround(world.region,cityGround);
  finishAirportFlight(world,cityGround);
  connectStormDrainage(world.region,cityGround);
  world.region.streetFixtures=planCityStreetFixtures(world.region,cityGround);
  world.region.peninsulaGrowth=planPeninsulaGrowth(world);
  addRegionalMotorway(world);
  addCoastalHeights(world);
  const peninsulaInterchange=addPeninsulaInterchange(world);
  retireRuralLinks(world);
  applyCapeStationProfile(world,cityGround);
  world.region.regionalRoutes=planRegionalRoutes(world.region);
  const bayApproach=world.region.regionalRoutes.find(r=>r.id==="bay-approach");
  if(peninsulaInterchange&&bayApproach){
    // Give the signed collector two 3.7 m lanes within the established
    // right of way. The building lines along the street stay fixed.
    const collector=new Set(bayApproach.roadIds);
    for(const road of world.region.roads){
      if(!collector.has(road.id)||!isCityStreet(road.id)||road.width>=7.4)continue;
      road.sidewalkWidth=cityWalkWidth(road)-(7.4-road.width)/2;
      road.width=7.4;
    }
  }
  world.earthworks.push(...pavementClearances(world.region.roads));
  const roadGround=new Terrain(world.settings,world.earthworks).enableCache();
  addWestInletRail(world);
  addLowerTerraceRail(world);
  addWorksRail(world);
  if(peninsulaInterchange){
    surveyBlockGround(world.region,roadGround);
    world.region.streetFixtures=planCityStreetFixtures(world.region,roadGround);
    world.region.peninsulaGrowth=planPeninsulaGrowth(world);
  }
  furniture.push(...furnishMotorway(world.region.roads,settlements,roadGround,world.region.regionalRoutes));
  // Outcrops are sampled before transport planning. Remove loose blocks
  // within the working verge of the final paved alignments.
  const roadClearance=corridorDistance([...world.roads,...world.region.roads],20);
  // The woodland spur started on the old rural road. Retire its trailhead
  // with the road unless a retained street still serves it.
  world.region.trails=trails.filter(path=>path===ascent||roadClearance(path[0][0],path[0][2])<5);
  if(ascent.length)world.region.lookoutTrailIndex=world.region.trails.indexOf(ascent);
  world.region.rocks=world.region.rocks.filter(rock=>roadClearance(rock.origin[0],rock.origin[2])>rock.length+1);
  // The original town survey records its attachment by host road ID. Give
  // the actual junction a node so the local network can route to the A1.
  const attachment=world.region.roads.find(r=>r.id==="regional-link");
  const host=attachment&&world.roads.find(r=>r.id===attachment.from);
  if(attachment&&host){
    const knot=host.points.findIndex(p=>p.every((v,i)=>v===attachment.points[0][i]));
    if(knot===0)attachment.from=host.from;
    else if(knot===host.points.length-1)attachment.from=host.to;
    else if(knot>0){
      const pieces=split(host,new Map([[knot,attachment.from]]));
      world.roads.splice(world.roads.indexOf(host),1,...pieces);
    }
  }
}
