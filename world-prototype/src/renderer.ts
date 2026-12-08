import {StreetVisibility} from "./streetVisibility.ts";
import {UrbanOccluder} from "./urbanOcclusion.ts";
import {resolveQualityProfile,type QualityProfile} from "./qualityProfile.ts";
import {cascadeInstanceRanges} from "./cascadeInstances.ts";
import {TurnSignalBlink,type TurnSignal} from "./turnSignals.ts";
import {isSignPanel} from "./motorwaySign.ts";
import {furnishMotorway} from "./motorwayNetwork.ts";
import {citySignPanels} from "./cityFixtureMeshes.ts";
import {cityAdvertising} from "./cityAdvertising.ts";
import {cityStreetLife,glazeCapeStorefronts} from "./cityStreetLife.ts";
import {createCityVideoScreens,type CityVideoScreens} from "./cityVideoScreens.ts";
import {lakeWaterTag} from "./lakeBasin.ts";
import {signPages} from "./motorwaySignAtlas.ts";
import {streamWork} from "./workSlices.ts";
import {surfaceGeometry,terrainGeometry} from "./renderGeometry.ts";
import {metroTrain} from "./metroTrain.ts";
import {motorwayFenceMaterial} from "./motorwayFenceMaterial.ts";
import {regionalTrackbedMaterial} from "./regionalTrackbedMaterial.ts";
import type {motorwayAsphalt} from "./motorwayAsphalt.ts";
import {ferryPose} from "./bayFerry.ts";
import {ferryReflection,type ReflectedFerry} from "./ferryReflection.ts";
import {cityBusLines,harborBusService} from "./harborBus.ts";
import {capeTrafficService} from "./capeTraffic.ts";
import {humanCrowdBatches,HUMAN_DETAIL_DISTANCE} from "./humansDelivery.ts";
import {createHumansV3Renderer,type HumansV3Controller,type VehicleDriverSample} from "./humansV3Renderer.ts";
import {createForestWildlife,type WildlifeController} from "./animalsDelivery.ts";
import {walkFromGrid,type CityWalkGrid} from "./cityWalkGrid.ts";
import {createVehicleMaterials,vehicleFinishUv} from "./vehicleMaterials.ts";
import {helicopterRotorMatrix,splitHelicopterRotors} from "./helicopterRotors.ts";
import type {RoadLightSolids} from "./headlampOcclusion.ts";
import {
  createObalaVehicleAdapter,
  loadVehiclesApi,
  pickVehicleSeed,
  resolvePassengerKind,
  TRAFFIC_PAINT_PALETTE,
  VEHICLE_SEEDS,
  vehicleBeamVisibilityDistance,
  type HeadlampCandidate,
  type ObalaVehicleAdapter,
  type VehicleKind,
  type VehicleModelBatch,
} from "./vehicleAdapter.ts";
import {airportDimensions,airportPoint} from "./islandAir.ts";
import {cubeGeometry} from "../../src/scene/exporter.ts";
import {motorwayTrafficService,type MotorwayTraffic,type MotorwayVehicle} from "./motorwayTraffic.ts";
import {islandRailService} from "./islandRailService.ts";
import {RailPassenger} from "./railPassenger.ts";
import {regionalTrainCab} from "./regionalTrainCab.ts";
import {railLineView} from "./railLineView.ts";
import {airportAircraftMatrix,airportPassengerService,type AirPose,type PassengerFlightStatus} from "./islandAirService.ts";
import {coastalFleet,coastalVesselPose,planCoastalShipping,type CoastalVessel,type ShippingKind} from "./coastalShipping.ts";
import {cityReflection,facadeRoughness,prefetchSkyPanorama,uploadBakedCityReflection} from "./cityReflection.ts";
import {LocalReflections} from "./localReflections.ts";
import {ReflectionGround} from "./reflectionGround.ts";
import {loadReflectionGround,tryBakedReflection} from "./reflectionPacket.ts";
import {TownGlass} from "./townGlass.ts";
import {facadeGlassTrial} from "./facadeGlassTrial.ts";
import {pavementTrial} from "./pavementTrial.ts";
import {terrainDetailTrial} from "./terrainDetailTrial.ts";
import {windowAtlas} from "./windowAtlas.ts";
import {buildCityFixtureRenderer} from "./cityFixtureRenderer.ts";
import {signalColor} from "./cityStreetFixtures.ts";
import {riverStones} from "./riverStones.ts";
import waterShader from "./islandWater.wgsl?raw";
import {createIslandWater,type WaterMesh} from "./islandWater.ts";
import {quayElevations,quayMatrix} from "./quayVista.ts";
import {districtElevations} from "./quayDistrict.ts";
import {quayGardens,quayStreetCanopy} from "./quayGardens.ts";
import {fitAvenueCorners,avenueCanopy,avenueFronts,avenueRoadDetail} from "./avenueCorner.ts";
import {mareaBalconies} from "./mareaBalconies.ts";
import {bayCoverageAtlas} from "./bayCoverage.ts";
import {quayHotel,lobbySigns,lobbyLight,rollingCase,quayCab,quayContacts,quayPaving} from "./quayHotel.ts";
import {quayReflectionMesh} from "./quayReflectionMesh.ts";
import {curtainAtlas,curtainFinish,landmarkFinish} from "./curtainAtlas.ts";
import {acquireFacadeMaterial,cityCurbColor,facadeWeathering,proceduralFacadeFinish,sidewalkConcreteColor} from "./proceduralFacade.ts";
import {sidewalkGuardColor} from "./sidewalkGuards.ts";
import {palmFacadeParcel,palmFacadePoint} from "./palmFacadeSite.ts";
import {terrainContact} from "./terrainContact.ts";
import {restoreTerrainLod,type TerrainLodBatch} from "./terrainLod.ts";
import {refineQuarryTile} from "./quarryDetail.ts";
import { groundFlora, floraHeightRange, floraCapacity, farFloraCapacity, farMeadowRadius, type FloraSink, type GroundSpecies } from "./groundFlora.ts";
import {groundSiteIndex,soilWeights} from "./groundSites.ts";
import {islandClimate} from "./habitat.ts";
import { meadowBlades } from "./meadowModel.ts";
import {groundPlantCells} from "./groundPlantCells.ts";
import {exteriorVisibleFrom,pavementDetailWidth,subpixelPavement,type PackedSurfaces} from "./surfacePatches.ts";
import {setRoadPaintDepth,setStreetSpillDepth} from "./roadPaintDepth.ts";
import {rockShapes,rockMatrix,rockfallBounds,type Outcrop} from "./outcrops.ts";
import { ForestLod, treeLodViewportScale } from "./forestLod.ts";
import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import { townRenderer } from "./townRenderer.ts";
import type { Scene, SceneCamera, InstancedMesh, GeometryData, StandardMesh, SpotLight } from "forgeng";
import {isPublishedIsland, type World, type BuildingOutput, type EntryHinge, type WorldBuildingPart, type V3, type XZ} from "./contracts.ts";
import {drapeGeometry} from "./windowDrapes.ts";
import {entryPose,entryOpenFraction} from "./entryDoors.ts";
import { EAST, NORTH, SOUTH, Terrain, WEST } from "./terrain.ts";
import { GroundDetail } from "./groundDetail.ts";
import {planBlockGround} from "./blockGround.ts";
import {daylight,terrainInShadowWindow,type SolarState} from "./sunlight.ts";
import {fixtureHeads,TunnelIllumination,tunnelMaterials} from "./tunnelLighting.ts";
import { terrainOverview, terrainBatches, type RenderTile } from "./geometry.ts";
import { setInstance, setInstanceMatrix } from "../../src/scene/instances.ts";
import { partMatrix, type BuildingPart } from "../../src/scene/buildingData.ts";
import { prismGeometry } from "../../src/scene/shapes.ts";
import {
  rgb,
  surface,
  applySurface,
  joinerySurface,
} from "../../src/scene/materials.ts";
import { inside, seedOf, segment, transform } from "./math.ts";
import { neighborhoodMaterials } from "./neighborhoodMaterials.ts";
import {civicPavers,facadeColor} from "./exteriorMaterials.ts";
import type { NeighborhoodFinishes } from "./buildingFinishes.ts";
import { meadowFlowers, plantModels } from "./plantModels.ts";
import {hasDetailedTreeCrown,loadTreesBinding,prepareTreesSurfaces} from "./treesAdapter.ts";
import {retryAsset} from "./assetRetry.ts";
import {startupBreakdown,type StartupReporter} from "./startupProgress.ts";
import {groundSeasonTint,type Season} from "./vegetationSeason.ts";
import { isShrub, isTree, type Plant } from "./planting.ts";
import { streetFixtures,streetLamps,cooperativeStreetSpill,StreetLightPool,type StreetLamp,type TimeOfDay } from "./streetLighting.ts";
import {cabinParts,civicFacilities,type CivicLiftTravel} from "./civicFacilities.ts";
import {transitLighting} from "./transitLighting.ts";
import { prepareLampGlow,type LampMaterial } from "../../src/scene/lampGlow.ts";

type Layer =
  | "vegetation"
  | "terrain"
  | "slope"
  | "roads"
  | "parcels"
  | "zones"
  | "rejected"
  | "buildings"
  | "section"
  | "fences"
  | "water";
interface Batch {
  mesh: InstancedMesh;
  count: number;
  layer: Layer;
  triangles: number;
  sectionCount?: number;
  afterDark?: boolean;
  streetBed?: boolean;
  quarter?: "near" | "far";
  culled?: boolean;
  submerged?: boolean;
  seasonHidden?: boolean;
  indoor?: BuildingOutput;
}
const IDENTITY = new Float32Array([
  1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
]);
const SLOPES = ["#60996c", "#d3be67", "#d98b4e", "#b9514c"];
import {cityCanopy,cityFronts,cityPocketTrees} from "./cityStreets.ts";
import {avenueRows} from "./avenueRows.ts";
import {protectedStreets,WalkingTrees} from "./walkingTrees.ts";
export class WorldRenderer {
  walkingTrees?:WalkingTrees;
  batches: Batch[] = [];
  private disposed = false;
  private slopeReady = false;
  private loadSlopes?: () => Promise<void>;
  private time:TimeOfDay="day";
  private sunDirection:[number,number,number]=[...daylight.day.direction];
  private lampLens?:LampMaterial;
  private transitLenses:LampMaterial[]=[];
  private porchLens?:LampMaterial;
  private roomLight?:LampMaterial;
  private distantRoomLight?:LampMaterial;
  private shopInteriorLight?:LampMaterial;
  private urbanOccluder?:UrbanOccluder;
  private capeInteriorBatches:Batch[]=[];
  private capeInteriorCenter?:V3;
  private streetLights?:StreetLightPool;
  private tunnelIllumination?:TunnelIllumination;
  private boreMaterials?:ReturnType<typeof tunnelMaterials>;
  private updateCityFixtures?: (eye:ArrayLike<number>,seconds:number)=>void;
  private updateTrain?: (seconds:number)=>void;
  railPassenger?:RailPassenger;
  private updateFerry?: (seconds:number)=>void;
  private reflectedFerry?:ReflectedFerry;
  ferryReplay?:{seconds:number;enabled:boolean};
  get ferryReflectionDraws(){return this.reflectedFerry?.draws??0;}
  private updateShipping?: (seconds:number)=>void;
  trackTanker?: (seconds:number)=>V3;
  updateCivicLifts?: (travel:CivicLiftTravel)=>void;
  private updateBus?: (seconds:number)=>void;
  private updateCapeTraffic?: (seconds:number,eye:ArrayLike<number>,target:ArrayLike<number>,onFoot:boolean,outside:OutsideSphere,occluded?:(x:number,topY:number,z:number,radius:number)=>boolean)=>void;
  private updateHumansV3?: (seconds:number,eye:ArrayLike<number>,target:ArrayLike<number>,onFoot:boolean,outside:OutsideSphere,occluded?:(x:number,topY:number,z:number,radius:number)=>boolean)=>void;
  private humansV3Failed = false;
  private wildlife?: WildlifeController;
  private lastWildlifeTime = 0;
  private lastShippingTime = -Infinity;
  private eyeScratch:V3 = [0,0,0];
  private capeTraffic?:ReturnType<typeof capeTrafficService>;
  private humansV3?:HumansV3Controller;
  private driverSamples:VehicleDriverSample[]=[];
  private driverPool:VehicleDriverSample[]=[];
  private driverMatrixPool:Float32Array[]=[];
  private pushDriverSample(id:number,kind:VehicleKind,pose:Float32Array,curvature:number,distSq:number,dwell?:number){
    const idx=this.driverSamples.length;
    let mat=this.driverMatrixPool[idx];
    if(!mat){mat=new Float32Array(16);this.driverMatrixPool[idx]=mat;}
    mat.set(pose);
    let sample=this.driverPool[idx];
    if(!sample){sample={id,kind,matrix:mat,curvature,distSq,dwell};this.driverPool[idx]=sample;}
    else{sample.id=id;sample.kind=kind;sample.matrix=mat;sample.curvature=curvature;sample.distSq=distSq;sample.dwell=dwell;}
    this.driverSamples.push(sample);
  }
  lamps:StreetLamp[]=[];
  streetLifeColliders:BuildingPart[]=[];
  motorwayTraffic?:MotorwayTraffic;
  onMotorwayReady?:(motorway:MotorwayTraffic)=>void;
  private updateMotorwayTraffic?: (eye:ArrayLike<number>,outside:OutsideSphere,rider?:MotorwayVehicle,showRider?:boolean,occluded?:(x:number,topY:number,z:number,radius:number)=>boolean)=>void;
  private updateAircraft?: (seconds:number)=>void;
  passengerFlight?: (seconds:number)=>PassengerFlightStatus;
  trackHelicopter?: (seconds:number)=>AirPose;
  private facadeProbe?:GPUTexture;
  private reflectionDevice?:GPUDevice;
  private localReflections?:LocalReflections;
  private gatherReflections?:LocalReflections;
  private facadeMaterial?:ReturnType<typeof acquireFacadeMaterial>;
  private sidewalkMaterial?:ReturnType<typeof acquireFacadeMaterial>;
  private vehicleMaterials?:ReturnType<typeof createVehicleMaterials>;
  private vehicles?:ObalaVehicleAdapter;
  private headlampSources:((eye:ArrayLike<number>,outside:OutsideSphere,out:HeadlampCandidate[],rider?:MotorwayVehicle)=>void)[]=[];
  private headlampScratch:HeadlampCandidate[]=[];
  private palmLamp?:{update(eye:ArrayLike<number>,enabled:boolean):void;destroy():void};
  private curtainAtlases=new Map<string,ReturnType<typeof curtainAtlas>>();
  private signTextures:GPUTexture[]=[];
  private adSignMaterials:{setEmissive(n:number):void}[]=[];
  private videoScreens?:CityVideoScreens;
  private spillMaps:GPUTexture[]=[];
  readonly quality:QualityProfile;
  constructor(private readonly waterfrontFinish=true,private season:Season="summer",quality:QualityProfile=resolveQualityProfile()){
    this.quality=quality;
  }
  private staging=true;
  private deferredTasks:{priority:number;run:() => Promise<void>}[]=[];
  private deferredStarted=false;
  activate(){
    this.staging=false;
    if(!this.deferredStarted && this.deferredTasks.length){
      this.deferredStarted=true;
      void this.runDeferredTasks();
    }
  }
  private async runDeferredTasks(){
    const tasks=this.deferredTasks.sort((a,b)=>a.priority-b.priority);
    this.deferredTasks=[];
    for(const {run} of tasks){
      if(this.disposed)return;
      await new Promise(resolve=>setTimeout(resolve,0));
      if(this.disposed)return;
      try{await run();}catch(error){console.warn("Deferred world stage failed",error);}
    }
  }
  setRoadLightSolids(query:RoadLightSolids){this.vehicles?.setRoadLightSolids(query);}
  private waterSolar?:SolarState;
  setSunDirection(direction:readonly number[],solar?:SolarState) {
    this.sunDirection=[direction[0],direction[1],direction[2]];
    this.waterSolar=solar;this.water?.setSolar(solar);this.humansV3?.setSolar(solar);
  }
  setTime(time:TimeOfDay) {
    if(this.time===time && this.lastTime===time) return;
    this.time=time;
    if(time!=="day")this.loadStreetSpill?.();
    this.water?.setTime(time);
    this.humansV3?.setTime(time);
    this.lampLens?.setEmissive(time==="day"?0:4.8);
    for(const lens of this.transitLenses)lens.setEmissive(time==="day"?0:3.2);
    this.porchLens?.setEmissive(time==="day"?0:3.6);
    this.roomLight?.setEmissive(time==="night"?0.95:0.6);
    this.distantRoomLight?.setEmissive(time==="night"?.95:time==="dusk"?.6:0);
    this.shopInteriorLight?.setEmissive(time==="night"?3.4:time==="dusk"?1.9:.45);
    for(const mat of this.adSignMaterials)mat.setEmissive(time==="night"?1.35:time==="day"?.08:.65);
    this.videoScreens?.setTime(time);
    this.vehicleMaterials?.setLights(time!=="day");
    this.vehicles?.setLightsOn(time!=="day");
    this.show();
  }
  private landscape?: ReturnType<typeof import("./groundBake.ts").bakeGround>;
  private groundDetail?: GroundDetail;
  private windMaterials: {setWindSwayMaxRadians(value:number):void; amplitude:number}[] = [];
  private woodyBatches:Batch[]=[];
  private woodyWind:typeof this.windMaterials=[];
  private buildSeason?: (season:Season,active:()=>boolean)=>Promise<boolean>;
  private seasonRequest=0;
  private pendingSeason?:Season;
  private groundSeason:((season:Season)=>void)[]=[];
  async setSeason(season:Season){
    if(this.disposed || !this.buildSeason || season===this.pendingSeason || season===this.season && !this.pendingSeason)return;
    const revision=++this.seasonRequest;
    if(season===this.season){this.pendingSeason=undefined;return;}
    this.pendingSeason=season;
    try {
      const active=()=>!this.disposed && revision===this.seasonRequest;
      if(await this.buildSeason(season,active) && active()){
        this.season=season;
        for(const update of this.groundSeason)update(season);
        this.show();
      }
    }finally{
      if(revision===this.seasonRequest)this.pendingSeason=undefined;
    }
  }
  private updateUnderstorey?: (eye:ArrayLike<number>,focal:number,outside:OutsideSphere)=>void;
  private vegetationViews: {
    batch: Batch; plants: Plant[]; cells:ReturnType<typeof groundPlantCells>; matrices: Float32Array[]; tints: number[][];

    slots: Int32Array; heights: Float32Array;
  }[] = [];
  private townGlass?:TownGlass;
  hotelTourSeconds?:number;
  private hotelLamp?:ReturnType<typeof lobbyLight>;
  private hotelVisitor?:{id:number;position:V3};
  private hotelDoorMoved=false;
  private updateTown?: Awaited<ReturnType<typeof townRenderer<Batch>>>;
  private entranceLeaves=new Map<EntryHinge,{fraction:number;pieces:{part:WorldBuildingPart;mesh:InstancedMesh;index:number}[]}>();
  private houseInteriors=new Map<BuildingOutput,Batch[]>();
  private occupiedHouse?:BuildingOutput;
  private interiorMeshes:InstancedMesh[]=[];
  private loadInteriorMaterials?:()=>void;
  private loadStreetSpill?:()=>void;
  private quarterCenter=[0,0];
  private houseBounds:BuildingOutput["bounds"][]=[];
  private quarterNear=true;
  private seaLevel=0;
  private water?:Awaited<ReturnType<typeof createIslandWater>>;
  private aboveSea=true;
  private rockViews:{batch:Batch;stones:Outcrop[];falls:ReturnType<typeof rockfallBounds>;matrices:Float32Array[];ids:Int32Array}[]=[];
  private pavementBounds:{batch:Batch;x:number;y:number;z:number;radius:number;hx:number;hy:number;hz:number;detailWidth:number;shadow:boolean;front?:(eye:ArrayLike<number>)=>boolean}[]=[];
  private groundBounds:{batch:Batch;distant?:Batch;quarry?:Batch;error:number;x:number;y:number;z:number;radius:number;halfSpan:number;top:number}[]=[];
  private forests=new Map<Plant["kind"],ForestLod>();
  private motorwayFence?:ReturnType<typeof motorwayFenceMaterial>;
  private trackbed?:ReturnType<typeof regionalTrackbedMaterial>;
  private motorwaySurface?:ReturnType<typeof motorwayAsphalt>;
  private lastHeight=0;
  private lastTreeViewportHeight=0;
  private lastTime?:TimeOfDay;
  private lastWalking=false;
  private readonly quarryTrial=import.meta.env.DEV && new URLSearchParams(location.search).get("quarryDetail")==="1";
  private quarryDetailEnabled=true;
  private lastQuarryDetail=false;
  private lastViewProjection=new Float32Array(16);
  private lastEye = [Infinity, Infinity, Infinity];
  readonly streetVisibility=new StreetVisibility();
  private readonly trimShadowInstances=new URLSearchParams(location.search).get("shadowInstances")!=="0";
  updateVegetation(camera:SceneCamera, walking:boolean, viewportHeight:number,shadowExtent=144,rider?:MotorwayVehicle,showRider=false,drivingPosition?:XZ,treeViewportHeight=viewportHeight) {
    const {position:eye,target,viewProjectionMatrix,projectionMatrix}=camera;
    pavementTrial?.setEye(eye,this.terrain);
    terrainDetailTrial?.update(eye,this.layers.vegetation);
    this.streetVisibility.savedTriangles=0;this.streetVisibility.drawDelta=0;
    const {outsideSphere}=createCameraFrustum(viewProjectionMatrix);
    const now=performance.now();
    const reflections=this.localReflections;
    if(reflections?.begin(eye,now,this.layers.buildings,this.layers.roads,this.layers.vegetation))this.gatherReflections=reflections;
    for (const [hinge,leaf] of this.entranceLeaves) {
      const fraction=entryOpenFraction(hinge,eye,walking&&!drivingPosition);
      if(fraction===leaf.fraction)continue;
      leaf.fraction=fraction;
      for(const {part,mesh,index} of leaf.pieces)setInstanceMatrix(mesh,index,entryPose(part,fraction));
    }
    const aboveSea=eye[1]>this.seaLevel+.3;
    if(this.aboveSea!==aboveSea){this.aboveSea=aboveSea;this.show();}
    this.streetLights?.update(eye,this.time!=="day" && this.layers.roads,target);
    this.palmLamp?.update(eye,this.time!=="day"&&this.layers.buildings);
    this.tunnelIllumination?.update(eye,this.layers.roads);
    const tunnelLights=this.tunnelIllumination?.activeLights??0;
    const covered=tunnelLights>0 && !!this.terrain && this.terrain.surface(eye[0],eye[2])>eye[1]+2;
    this.vehicleMaterials?.setCovered(covered);
    if(this.layers.roads)this.updateTrain?.(performance.now()/1000);
    if(this.reflectedFerry)this.reflectedFerry.enabled=this.layers.roads&&(this.ferryReplay?.enabled??true);
    this.water?.setReplaySeconds(this.ferryReplay?.seconds);
    if(this.layers.roads){
      const seconds=now/1000;
      this.updateFerry?.(this.ferryReplay?.seconds??seconds);
      if(seconds-this.lastShippingTime>=.066){
        this.lastShippingTime=seconds;
        this.updateShipping?.(seconds);
      }
    }
    const trafficTime=now/1000;
    this.urbanOccluder?.update(eye);
    const occ=this.urbanOccluder?.active?this.urbanOccluder.isOccluded:undefined;
    this.hotelLamp?.update(eye,this.time==="day",this.layers.buildings);
    this.eyeScratch[0]=eye[0];this.eyeScratch[1]=eye[1];this.eyeScratch[2]=eye[2];
    if(this.layers.roads){
      this.driverSamples.length=0;
      this.updateBus?.(trafficTime);
      this.updateCapeTraffic?.(trafficTime,eye,target,walking&&!drivingPosition,outsideSphere,occ);
      this.updateMotorwayTraffic?.(eye,outsideSphere,rider,showRider,occ);
      this.updateHumansV3?.(trafficTime,eye,target,walking&&!drivingPosition,outsideSphere,occ);
    }
    if(this.wildlife&&this.layers.vegetation){
      const wDt=this.lastWildlifeTime>0?Math.min(.05,Math.max(0,trafficTime-this.lastWildlifeTime)):.016;
      this.lastWildlifeTime=trafficTime;
      this.wildlife.update(trafficTime,wDt,this.eyeScratch,outsideSphere);
    }
    if(this.gatherReflections && this.facadeProbe){
      if(this.layers.vegetation)this.gatherReflections.vegetation(this.season);
      if(this.layers.roads){
        this.gatherReflections.cityProps(this.time!=="day");
        this.videoScreens?.emitReflections((c,h,yaw,col,glow)=>this.gatherReflections?.glowBox(c,h,yaw,col,glow),trafficTime);
      }
      this.gatherReflections.upload(this.reflectionDevice!.queue,this.facadeProbe);
      this.gatherReflections=undefined;
    }
    if(this.vehicles){
      const beamsActive=this.time!=="day"&&this.layers.roads;
      const candidates=this.headlampScratch;
      candidates.length=0;
      if(beamsActive){
        for(const collect of this.headlampSources)collect(eye,outsideSphere,candidates,rider);
        this.vehicles.updateHeadlamps(candidates,true,this.time==="night"?1:.6);
      }else{
        this.vehicles.updateHeadlamps(candidates,false);
      }
    }
    if(this.layers.roads)this.updateAircraft?.(trafficTime);
    if(this.layers.roads)this.videoScreens?.update(trafficTime,eye);
    if(this.layers.roads)this.updateCityFixtures?.(eye,trafficTime);
    const dx=target[0]-eye[0],dy=target[1]-eye[1],dz=target[2]-eye[2],len=Math.hypot(dx,dy,dz)||1;
    const groundVisible=this.layers.terrain&&!this.layers.slope;
    this.groundDetail?.update(walking?eye:target,groundVisible&&(walking||len<100),
      groundVisible&&!walking&&len<1250?Math.min(this.quality.groundDetailMaxRadius,Math.max(40,len*.42)):0,drivingPosition);
    const moved=Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])>=0.5;
    const quarryDetail=this.quarryTrial && this.quarryDetailEnabled && !walking && len<180;
    let vpChanged=false;
    for(let i=0;i<16;i++)if(viewProjectionMatrix[i]!==this.lastViewProjection[i]){vpChanged=true;break;}
    if(moved || this.hotelDoorMoved || viewportHeight!==this.lastHeight || treeViewportHeight!==this.lastTreeViewportHeight || this.lastTime!==this.time || walking!==this.lastWalking ||
      quarryDetail!==this.lastQuarryDetail || vpChanged) {
      this.lastViewProjection.set(viewProjectionMatrix);this.lastWalking=walking;
      this.lastQuarryDetail=quarryDetail;
      this.lastHeight=viewportHeight;this.lastTreeViewportHeight=treeViewportHeight;this.lastTime=this.time;
      const fx=viewProjectionMatrix[3],fy=viewProjectionMatrix[7],fz=viewProjectionMatrix[11];
      const v=1/Math.abs(projectionMatrix[5]),u=1/Math.abs(projectionMatrix[0]),focal=viewportHeight/(2*v);
      this.updateUnderstorey?.(eye,focal,outsideSphere);
      const shadowReach=this.time==="dusk"?5:2.5;
      const effectiveShadowReach=this.time==="night"?0:shadowReach;
      for(const forest of this.forests.values())
        forest.update(eye,fx,fy,fz,treeLodViewportScale*treeViewportHeight/(2*v),outsideSphere,effectiveShadowReach,occ,this.quality.treeLodScale);
      this.updateTown?.(eye,outsideSphere,effectiveShadowReach,walking&&!drivingPosition,this.hotelVisitor,occ);
      if(this.capeInteriorBatches.length&&this.capeInteriorCenter){
        const ic=this.capeInteriorCenter;
        const hideInteriors=(eye[1]-ic[1])>this.quality.interiorHideHeight || (eye[0]-ic[0])**2+(eye[2]-ic[2])**2>this.quality.interiorHideDist**2;
        for(const b of this.capeInteriorBatches){
          if(b.culled!==hideInteriors){b.culled=hideInteriors;b.mesh.setInstanceCount(this.visibleCount(b));}
        }
      }
      this.hotelDoorMoved=false;
      this.updateHouseInteriors(eye,walking&&!drivingPosition);
      this.water?.updateView(eye,fx,fy,fz,focal,outsideSphere);
      for(const view of this.rockViews){
        let count=0;
        for(const fall of view.falls){
          const x=fall.center[0]-eye[0],y=fall.center[1]-eye[1],z=fall.center[2]-eye[2];
          const depth=x*fx+y*fy+z*fz;
          if(outsideSphere(...fall.center,fall.radius) || (walking && depth>500+fall.radius) ||
            fall.largest*viewportHeight<(depth-fall.radius)*v)continue;
          for(let i=fall.start;i<fall.end;i++){
            const stone=view.stones[i],p=stone.origin;
            // Include the protruding crest and its downhill shadow at low sun.
            const radius=stone.length+stone.width+stone.height*(this.time==="dusk"?6:3);
            const x=p[0]-eye[0],y=p[1]-eye[1],z=p[2]-eye[2];
            const depth=x*fx+y*fy+z*fz;
            if(stone.length*viewportHeight < depth*v || (walking && depth>500+radius) || outsideSphere(...p,radius))continue;
            if(view.ids[count]!==i){
              const tone=.78+.16*(stone.yaw/(2*Math.PI));
              setInstance(view.batch.mesh,count,view.matrices[i],[tone,tone*.98,tone*.95,1]);
              view.ids[count]=i;
            }
            count++;
          }
        }
        if(view.batch.count!==count){
          view.batch.count=count;
          view.batch.mesh.setInstanceCount(this.visibleCount(view.batch));
        }
      }
      const pavementScale=viewportHeight*Math.hypot(1,u,v)/(2*v);
      for(const p of this.pavementBounds){
        const x=p.x-eye[0],y=p.y-eye[1],z=p.z-eye[2];
        const nearest=x*fx+y*fy+z*fz-Math.abs(fx)*p.hx-Math.abs(fy)*p.hy-Math.abs(fz)*p.hz;
        const outside=outsideSphere(p.x,p.y,p.z,p.radius);
        const tiny=subpixelPavement(p.detailWidth,nearest,pavementScale,!!p.batch.culled);
        const caster=p.shadow&&!tiny&&(!outside||shadowExtent<=896)&&
          terrainInShadowWindow(p.x,p.y,p.z,p.radius,walking?eye:target,shadowExtent,this.sunDirection);
        if(p.shadow)(p.batch.mesh as InstancedMesh & {castShadows:boolean}).castShadows=caster;
        const behindBlocks=!caster&&!!occ&&occ(p.x,p.y+p.hy,p.z,p.radius);
        const hidden=tiny||behindBlocks||(outside&&!caster)||p.front?.(eye)===false;
        if(hidden!==p.batch.culled){p.batch.culled=hidden;p.batch.mesh.setInstanceCount(this.visibleCount(p.batch));}
      }
      for(const tile of this.groundBounds){
        const x=tile.x-eye[0],y=tile.y-eye[1],z=tile.z-eye[2],r=tile.radius;
        const outside=outsideSphere(tile.x,tile.y,tile.z,r);
        const caster=!tile.batch.submerged && (!outside||shadowExtent<=896) &&
          terrainInShadowWindow(tile.x,tile.y,tile.z,r,walking?eye:target,shadowExtent,daylight[this.time].direction);
        const hidden=outside&&!caster;
        const depth=x*fx+y*fy+z*fz-r;
        const pixels=tile.error*viewportHeight/(2*v*Math.max(1,depth));
        const far=!!tile.distant && depth>260 && pixels<(tile.distant.culled?1.8:2.4);
        const setVisible=(b:Batch,cull:boolean)=>{
          (b.mesh as InstancedMesh & {castShadows:boolean}).castShadows=caster&&!cull;
          if(cull!==b.culled){b.culled=cull;b.mesh.setInstanceCount(this.visibleCount(b));}
        };
        const quarry=!!tile.quarry && quarryDetail;
        setVisible(tile.batch,hidden || far || quarry);
        if(tile.distant)setVisible(tile.distant,hidden || !far);
        if(tile.quarry)setVisible(tile.quarry,hidden || !quarry);
      }
    }
    if (!moved) return;
    this.lastEye[0]=eye[0];this.lastEye[1]=eye[1];this.lastEye[2]=eye[2];

    const near=Math.hypot(eye[0]-this.quarterCenter[0],eye[1],eye[2]-this.quarterCenter[1])<(this.quarterNear?360:315)
      || this.houseBounds.some(({min,max})=>Math.hypot(Math.max(0,min[0]-eye[0],eye[0]-max[0]),
        Math.max(0,min[1]-eye[1],eye[1]-max[1]),Math.max(0,min[2]-eye[2],eye[2]-max[2]))<=(this.quarterNear?76:65));
    if(near!==this.quarterNear){this.quarterNear=near;this.show();}
    const vegScale=this.quality.vegetationRangeScale;
    for (const view of this.vegetationViews) {
      let count = 0;
      for (const i of view.cells.near(eye[0],eye[2])) {
        const {origin,scale} = view.plants[i];
        const dx = eye[0]-origin[0], dy = eye[1]-origin[1], dz = eye[2]-origin[2];
        const plantedGrass=view.plants[i].kind==="grass";
        const range=(plantedGrass?55:42)*vegScale*(0.8+Math.min(1.4,scale)*0.25);
        const distanceSquared = dx*dx + dy*dy + dz*dz;
        if (distanceSquared >= range*range) continue;
        if (distanceSquared > 36 && outsideSphere(origin[0], origin[1] + scale * 0.5, origin[2], Math.max(1.5, scale * 1.4))) continue;
        const fade=Math.min(1,(range-Math.sqrt(distanceSquared))/(plantedGrass?range*.55:12));
        const height=plantedGrass?fade*fade*(3-2*fade):fade;
        if (view.slots[count] !== i || view.heights[count] !== Math.fround(height)) {
          const matrix = view.matrices[i];
          matrix[5] = scale * height;
          setInstance(view.batch.mesh,count,matrix,view.tints[i]);
          view.slots[count] = i;
          view.heights[count] = height;
        }
        count++;
      }
      if (view.batch.count !== count) {
        view.batch.count = count;
        view.batch.mesh.setInstanceCount(this.visibleCount(view.batch));
      }
    }
  }
  private windStrength=.7;
  private terrainWind=NaN;
  private windTileCount=0;
  private updateFieldWind(){
    // Zero disables the canopy layer. The remaining range fits the engine's
    // 0.35 material limit, including a stationary canopy in calm weather.
    const value=this.layers.vegetation ? .02+.30*this.windStrength : 0;
    if(value===this.terrainWind && this.windTileCount===this.groundBounds.length)return;
    this.terrainWind=value;this.windTileCount=this.groundBounds.length;
    for(const tile of this.groundBounds)for(const batch of [tile.batch,tile.distant,tile.quarry]){
      if(batch)(batch.mesh.getMaterial() as {setWindSwayMaxRadians(n:number):void}).setWindSwayMaxRadians(value);
    }
  }
  setWind(strength:number) {
    this.windStrength=strength;this.updateFieldWind();
    this.water?.setWind(strength);
    this.humansV3?.setWind(strength);
    for (const group of [this.windMaterials,this.woodyWind])
      for (const wind of group) wind.setWindSwayMaxRadians(wind.amplitude * strength);
  }
  private panes: StandardMesh[] = [];
  private glassTriangles = 0;
  private sectionGlassTriangles = 0;
  private hiddenSectionPanes = new Set<StandardMesh>();
  terrain!: Terrain;
  layers: Record<Layer, boolean> = {
    vegetation: true,
    terrain: true,
    slope: false,
    roads: true,
    parcels: false,
    zones: false,
    rejected: false,
    buildings: true,
    section: false,
    fences: true,
    water: true,
  };
  async build(
    scene: Scene,
    world: World,
    tiles: RenderTile[],
    surfaces: PackedSurfaces,
    current: () => boolean,
    fences: BuildingPart[],
    prepared: NeighborhoodFinishes,
    plants: Plant[],
    cover: Uint8Array<ArrayBuffer>, geology: Uint8Array<ArrayBuffer>,
    waterMesh:WaterMesh,initialView?:string,reflectionUrl?:URL,walkGrid?:CityWalkGrid,report?:StartupReporter,
    terrainLod?:TerrainLodBatch[],preparedGround=false,
  ): Promise<boolean> {
    let lastYield = performance.now();
    let yieldBudget = 48;
    const scheduler=(globalThis as typeof globalThis & {scheduler?:{yield():Promise<void>}}).scheduler;
    const yieldFrame = async () => {
      if (performance.now() - lastYield > yieldBudget) {
        if(scheduler?.yield)await scheduler.yield();
        else await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    };
    const runOrDefer = async (immediate: boolean, task: () => Promise<void>, priority = 2) => {
      if (immediate) {
        await task();
        return;
      }
      this.deferredTasks.push({priority, run: async () => {
        if (!current() || this.disposed) return;
        yieldBudget = 12;
        lastYield = performance.now();
        await task();
        if (!current() || this.disposed) return;
        if (this.facadeProbe) this.vehicleMaterials?.setReflection(this.facadeProbe.createView());
        this.vehicleMaterials?.setLights(this.time !== "day");
        this.vehicles?.setLightsOn(this.time !== "day");
        this.porchLens?.setEmissive(this.time === "day" ? 0 : 3.6);
        this.lampLens?.setEmissive(this.time === "day" ? 0 : 4.8);
        this.roomLight?.setEmissive(this.time === "night" ? 0.95 : 0.6);
        this.distantRoomLight?.setEmissive(this.time === "night" ? .95 : this.time === "dusk" ? .6 : 0);
        this.shopInteriorLight?.setEmissive(this.time === "night" ? 3.4 : this.time === "dusk" ? 1.9 : .45);
        this.lastHeight = 0;
        this.show();
      }});
    };
    const v = initialView ?? "";
    const needMotorwayNow = v === "drive" || v.startsWith("drive-") || v === "ring" || v === "interchange" || v.startsWith("a4-") || v === "bridge" || v === "tunnel";
    const needFerryNow = v === "harbor" || v === "riva" || v.startsWith("riva-") || v === "quay" || v === "terrace-quay" || v === "ferry" || v === "cape-waterfront" || v === "palm-avenue";
    const needRailNow = v === "rail-line" || v === "transit" || v === "civic-station";
    const needAirNow = v === "helicopter-patrol" || v === "airport" || v === "airfield";
    const needShippingNow = v === "coastal-tanker" || v === "shore";
    const needSportsOrVillasNow = v === "cape-sports" || v === "cape-waterfront" || v === "cape-garden-heights" || v === "island" || v === "network";
    const needQuarterNow = v === "frontage" || v === "forest" || v === "meadow-grass" || v === "headwater" || v === "river" || v === "mountain" || v === "rock" || v === "palm-grove" || v === "willow-bank" || v === "island" || v === "network";
    void prefetchSkyPanorama().catch(() => {});
    void loadVehiclesApi().catch(() => {});
    const treesBindingPromise=loadTreesBinding(scene).catch(error=>{
      console.warn("Trees API materials unavailable, using local plant models",error);
      return undefined;
    });
    this.terrain = await new Terrain(world.settings, world.earthworks).prepareCache(yieldFrame);
    const t = this.terrain;
    const cityActive=new URLSearchParams(location.search).get("city")!=="before";
    const avenueActive=new URLSearchParams(location.search).get("corner")!=="before"&&fitAvenueCorners(world.region);
    const hotel=quayHotel(world,avenueActive);
    if(cityActive&&hotel)glazeCapeStorefronts(hotel.solidRegion,hotel.glassRegion);
    // Warm HTTP cache for baked city reflection without blocking main-thread CPU during water/pavement build.
    if(reflectionUrl)void fetch(reflectionUrl,{priority:"low"} as RequestInit).catch(()=>{});
    let cab:Awaited<ReturnType<typeof quayCab>>;
    this.quarterCenter=world.centre;
    this.houseBounds=world.buildings.map(building=>building.bounds);
    this.seaLevel=world.settings.water;
    const materials = await neighborhoodMaterials(scene);
    if (!current()) return false;
    const mineral=(mesh:InstancedMesh,metricUvs=true)=>{
      this.facadeMaterial??=acquireFacadeMaterial(scene.getEngine().getDevice());
      this.facadeMaterial.apply(mesh,metricUvs);
    };
    const batch = async (
      data: GeometryData | "cube",
      layer: Layer,
      color: string,
      matrices: Float32Array[] = [IDENTITY],
      colors?: string[],
      shadow = layer === "buildings" || layer === "fences",
      deferred = false,
      capacity = matrices.length,
      batches?:Batch[],
    ) => {
      if (!current() || (typeof data !== "string" && !data.positions.length))
        return;
      const builder = scene.add
        .instancedMesh(data==="cube"?data:surfaceGeometry(data), Math.max(1, capacity), 1)
        .name("world/" + layer)
        .castShadows(shadow);
      builder.skipCooperativeYield?.();
      const mesh = await builder.build();
      if (!current() || this.disposed) { mesh.destroy(); return; }
      this.streetVisibility.attach(mesh as unknown as Parameters<StreetVisibility["attach"]>[0],layer);
      if(this.trimShadowInstances&&(layer==="roads"||layer==="buildings"||layer==="vegetation")){
        Object.assign(mesh,{obalaCascadeRanges:cascadeInstanceRanges(mesh as unknown as Parameters<typeof cascadeInstanceRanges>[0])});
      }
      mesh.setInstanceCount(0);
      mesh.setColor(1, 1, 1, 1);
      applySurface(mesh, {
        color,
        roughness: layer === "water" ? 0.26 : 0.82,
        metallic: layer === "water" ? 0.12 : 0,
      });
      const b: Batch = {
        mesh,
        count: deferred ? 0 : matrices.length,
        layer,
        triangles:
          typeof data === "string"
            ? 12
            : (data.indices?.length ?? data.positions.length / 3) / 3,
      };
      (batches??this.batches).push(b);
      if (!deferred){
        const common=rgb(color);
        for(let i=0;i<matrices.length;i++){
          setInstance(mesh,i,matrices[i],[...(colors?rgb(colors[i]):common),1]);
          if((i & 1023)===1023)await yieldFrame();
        }
        if(!this.staging)mesh.setInstanceCount(this.visibleCount(b));
      }
      await yieldFrame();
      return mesh;
    };
    const vehicleSurface=(mesh:InstancedMesh|undefined,lamps=false,glass=true)=>{
      if(mesh){
        this.vehicleMaterials??=createVehicleMaterials(scene.getEngine().getDevice());
        this.vehicleMaterials.apply(mesh,lamps,glass);
      }
    };
    report?.({task:"traffic",detail:"Vozila, tramvaji, brodovi i ulična oprema"});
    const trafficStarted=performance.now();
    let vehicleGraphicsMs=0,vehicleMeshes=0,sharedVariants=0,sharedMeshes=0;
    const vehicles=this.vehicles=await createObalaVehicleAdapter(
      scene,
      async(geometry,matrices,colors,castShadows=true,deferred=false,capacity)=>{
        const started=performance.now();
        const mesh=await batch(geometry,"roads","#ffffff",matrices,colors,castShadows,deferred,capacity);
        vehicleGraphicsMs+=performance.now()-started;
        if(mesh)vehicleMeshes++;
        return mesh?this.batches.at(-1):undefined;
      },
    );
    if(!current()){this.destroy();return false;}
    vehicles.setLightsOn(this.time!=="day");
    const resizeSlot=(b:{mesh:InstancedMesh;count:number}|undefined,count:number)=>{
      if(!b||b.count===count)return;
      b.count=count;b.mesh.setInstanceCount(this.visibleCount(b as Batch));
    };
    const resizeVehicleBatch=(group:VehicleModelBatch,count:number,glassCount=count)=>{
      resizeSlot(group.details,count);
      resizeSlot(group.paint,count);
      resizeSlot(group.glass,glassCount);
      for(const wheel of group.wheels){
        resizeSlot(wheel.rotating,count*wheel.mounts.length);
        resizeSlot(wheel.caliper,count*wheel.steered.length);
      }
    };
    const signals=new TurnSignalBlink();
    const region=world.region;
    const airports=region?.airports;
    const passenger=airportPassengerService(airports);
    if(airports?.airports.length){
      const parkedIslandPlanes:Float32Array[]=[];
      const islandPlanePaints:string[]=[];
      const parkedAirliners:Float32Array[]=[];
      const airlinerPaints:string[]=[];
      const majorAirport=airports.airports.find(a=>a.id==="airport")??airports.airports[0];
      for(const a of airports.airports){
        const major=a.id==="airport",d=airportDimensions(major,a.length);
        const makeStand=(u:number,vStand:number,scale:number)=>{
          const p=airportPoint(a,u,vStand),front=airportPoint(a,u,d.apronStart+7);
          const local=Float32Array.from([scale,0,0,0,0,scale,0,0,0,0,scale,0,0,0,0,1]);
          const yaw=Math.atan2(front[2]-p[2],front[0]-p[0]);
          const pitch=Math.atan2(front[1]-p[1],Math.hypot(front[0]-p[0],front[2]-p[2]));
          p[1]+=.19;
          return airportAircraftMatrix(local,{position:p,yaw,pitch,bank:0});
        };
        if(major){
          parkedAirliners.push(makeStand(-6,d.apronStart+18,.78));
          airlinerPaints.push("#1e4f82");
          if(!passenger){
            parkedIslandPlanes.push(makeStand(d.apronHalf-11,d.apronStart+16,1));
            islandPlanePaints.push("#347880");
          }
        }else if(!passenger){
          parkedIslandPlanes.push(makeStand(-7,d.apronStart+16,.87));
          islandPlanePaints.push("#445f74");
        }
      }
      const islandFlightSlot=parkedIslandPlanes.length;
      if(passenger){
        parkedIslandPlanes.push(airportAircraftMatrix(IDENTITY,passenger.sample(5).pose));
        islandPlanePaints.push("#347880");
      }
      const helipad=airportDimensions(true,majorAirport.length);
      const rescueStand=airportPoint(majorAirport,-helipad.apronHalf+9,helipad.back-14);
      rescueStand[1]+=.19;
      const rescueHeading=airportPoint(majorAirport,-helipad.apronHalf+9,helipad.apronStart);
      const rescueYaw=Math.atan2(rescueHeading[2]-rescueStand[2],rescueHeading[0]-rescueStand[0]);
      // Two cruising airliners over the regional airport, bay, and island skyline.
      const bayCenter=world.region?.ferry
        ?[(world.region.ferry.terminals[0].berth[0]+world.region.ferry.terminals[1].berth[0])*.5,
          (world.region.ferry.terminals[0].berth[2]+world.region.ferry.terminals[1].berth[2])*.5] as const
        :[majorAirport.center[0],majorAirport.center[2]] as const;
      const cruiseOrbits=[
        {cx:(majorAirport.center[0]+bayCenter[0])*.5,cz:(majorAirport.center[2]+bayCenter[1])*.5,
          rx:1650,rz:1150,alt:Math.max(majorAirport.center[1]+240,t.settings.water+260),omega:.042,phase:.4,dir:1,paint:"#1e4f82"},
        {cx:bayCenter[0],cz:bayCenter[1],
          rx:2350,rz:1650,alt:Math.max(majorAirport.center[1]+330,t.settings.water+350),omega:.034,phase:3.5,dir:-1,paint:"#e0ded5"},
      ];
      const orbitPose=(o:typeof cruiseOrbits[number],seconds:number):AirPose=>{
        const a=o.phase+o.dir*o.omega*seconds;
        const ca=Math.cos(a),sa=Math.sin(a);
        const x=o.cx+o.rx*ca,z=o.cz+o.rz*sa;
        const vx=-o.rx*sa*o.dir*o.omega,vz=o.rz*ca*o.dir*o.omega;
        const yaw=Math.atan2(vz,vx);
        const bank=o.dir*.14;
        return {position:[x,o.alt+8*Math.sin(a*2),z],yaw,pitch:0,bank};
      };
      const ferryTerminals=region?.ferry?.terminals;
      const coastalCenters=ferryTerminals?ferryTerminals.map(({berth},i)=>({
        cx:berth[0]+(bayCenter[0]-berth[0])*.40,cz:berth[2]+(bayCenter[1]-berth[2])*.40,
        rx:i===0?430:390,rz:i===0?270:245,phase:i===0?2.45:.7,dir:i===0?1:-1,
        omega:i===0?.080:.077,paint:i===0?"#c65135":"#f2dfbe",
      })):[{cx:bayCenter[0],cz:bayCenter[1],rx:360,rz:250,phase:2.45,dir:1,omega:.080,paint:"#c65135"}];
      const patrols=[...coastalCenters,{
        cx:majorAirport.center[0],cz:majorAirport.center[2],rx:475,rz:365,phase:0,dir:1,omega:.069,paint:"#b8433d",
      }].map(patrol=>{
        let alt=Math.max(t.settings.water+72,majorAirport.center[1]+35);
        for(let i=0;i<36;i++){
          const a=i/36*Math.PI*2,x=patrol.cx+patrol.rx*Math.cos(a),z=patrol.cz+patrol.rz*Math.sin(a);
          alt=Math.max(alt,t.surface(x,z)+59);
          const roof=region?.sites.find(site=>Math.abs(site.origin[0]-x)<50&&Math.abs(site.origin[2]-z)<50);
          if(roof){
            const shape=region!.models[roof.model];
            alt=Math.max(alt,roof.origin[1]+(shape.floors??1)*3.65+36);
          }
        }
        return {...patrol,alt};
      });
      const airEpoch=performance.now()/1000;
      this.trackHelicopter=now=>orbitPose(patrols[0],now-airEpoch);
      if(passenger)this.passengerFlight=now=>passenger.sample(now-airEpoch+5).status;
      await runOrDefer(needAirNow, async()=>{
        const heliSplit=splitHelicopterRotors(vehicles.getAsset("helicopter",VEHICLE_SEEDS.helicopter[0]));
        const heliMatrices=[
          airportAircraftMatrix(IDENTITY,{position:rescueStand,yaw:rescueYaw,pitch:0,bank:0}),
          ...patrols.map(patrol=>airportAircraftMatrix(IDENTITY,orbitPose(patrol,0))),
        ];
        const airlinerFlightStart=parkedAirliners.length;
        for(const orbit of cruiseOrbits){
          parkedAirliners.push(airportAircraftMatrix(IDENTITY,orbitPose(orbit,0)));
          airlinerPaints.push(orbit.paint);
        }
        const rescueBatch=await vehicles.createModelBatch("helicopter",VEHICLE_SEEDS.helicopter[0],{
          asset:heliSplit.bodyAsset,
          matrices:heliMatrices,
          paints:["#b8433d",...patrols.map(patrol=>patrol.paint)],
        });
        const mainRotorMesh=rescueBatch&&heliSplit.mainRotor
          ?await batch(heliSplit.mainRotor.geometry,"roads","#ffffff",
            heliMatrices.map(m=>helicopterRotorMatrix(new Float32Array(16),m,heliSplit.mainRotor!.pivot,"y",0)),
            undefined,true)
          :undefined;
        if(mainRotorMesh)vehicleSurface(mainRotorMesh,false,false);
        const tailRotorMesh=rescueBatch&&heliSplit.tailRotor
          ?await batch(heliSplit.tailRotor.geometry,"roads","#ffffff",
            heliMatrices.map(m=>helicopterRotorMatrix(new Float32Array(16),m,heliSplit.tailRotor!.pivot,"z",0)),
            undefined,false)
          :undefined;
        if(tailRotorMesh)vehicleSurface(tailRotorMesh,false,false);
        const islandBatch=parkedIslandPlanes.length
          ?await vehicles.createModelBatch("islandPlane",VEHICLE_SEEDS.islandPlane[0],{
            matrices:parkedIslandPlanes,
            paints:islandPlanePaints,
          })
          :undefined;
        const airlinerBatch=parkedAirliners.length
          ?await vehicles.createModelBatch("airliner",VEHICLE_SEEDS.airliner[0],{
            matrices:parkedAirliners,
            paints:airlinerPaints,
          })
          :undefined;
        if(rescueBatch||(islandBatch&&passenger)||airlinerBatch){
          const scheduled=islandBatch&&passenger
            ?(now:number)=>passenger.sample(now-airEpoch+5):undefined;
          const rotorTmp=new Float32Array(16);
          this.updateAircraft=now=>{
            const elapsed=now-airEpoch;
            if(rescueBatch)patrols.forEach((patrol,i)=>{
              const poseMatrix=airportAircraftMatrix(IDENTITY,orbitPose(patrol,elapsed));
              vehicles.setInstancePose(rescueBatch,i+1,poseMatrix);
              if(mainRotorMesh&&heliSplit.mainRotor)
                setInstanceMatrix(mainRotorMesh,i+1,helicopterRotorMatrix(rotorTmp,poseMatrix,heliSplit.mainRotor.pivot,"y",elapsed*22+i*1.7));
              if(tailRotorMesh&&heliSplit.tailRotor)
                setInstanceMatrix(tailRotorMesh,i+1,helicopterRotorMatrix(rotorTmp,poseMatrix,heliSplit.tailRotor.pivot,"z",elapsed*52+i*2.3));
            });
            if(islandBatch&&scheduled){
              vehicles.setInstancePose(islandBatch,islandFlightSlot,airportAircraftMatrix(IDENTITY,scheduled(now).pose));
            }
            if(airlinerBatch)cruiseOrbits.forEach((orbit,i)=>
              vehicles.setInstancePose(airlinerBatch,airlinerFlightStart+i,airportAircraftMatrix(IDENTITY,orbitPose(orbit,elapsed))));
          };
        }
      });
    }
    const rail=region?.islandRail;
    const services=rail?.lines.filter(line=>line.points.length>1).map(line=>({line,train:islandRailService(line)}))??[];
    const trains:{position:(seconds:number)=>number;matrices:(seconds:number)=>Float32Array[];colors:string[];glass:boolean[]}[]=services.map(s=>s.train);
    if(region?.transit)trains.push(metroTrain(region.transit.reaches));
    if(trains.length){
      const offsets=services.map(({line,train})=>{
        const view=initialView==="rail-line"&&line.id==="regional"?railLineView(line):undefined;
        return view?train.passingTime(view.chain)-1.8:0;
      });
      this.railPassenger=rail?.lines.some(l=>l.singleTrack)?new RailPassenger(rail.stations,
        services.flatMap(({line,train},i)=>line.kind==="regional"?[
          {train,code:line.name.split(" · ")[0],singleTrack:!!line.singleTrack,offset:offsets[i],
            calls:line.stations.filter(id=>rail.stations.some(s=>s.id===id&&(s.transfer||s.approach||s.parentStation)))},
        ]:[])):undefined;
      await runOrDefer(needRailNow, async()=>{
        const groups=Array.from({length:2},()=>({matrices:[] as Float32Array[],colors:[] as string[]}));
        const slots=trains.map((train,i)=>train.matrices(offsets[i]??0).map((matrix,j)=>{
          const group=train.glass[j]?1:0,slot=groups[group].matrices.length;
          groups[group].matrices.push(matrix);groups[group].colors.push(train.colors[j]);
          return {group,slot};
        }));
        const fleet=await batch("cube","roads","#ffffff",groups[0].matrices,groups[0].colors,true);
        const cube=cubeGeometry();
        const railPanes=groups[1].matrices.length?await batch({...cube,
          uvs:Array.from({length:cube.positions.length/3},()=>[vehicleFinishUv("glass"),.5]).flat(),
          skipTangentGeneration:true} as GeometryData,"roads","#ffffff",groups[1].matrices,groups[1].colors,false):undefined;
        vehicleSurface(railPanes);
        const meshes=[fleet,railPanes];
        if(fleet){
          const cabs=new Map<number,{slot:number;matrices:(seconds:number)=>Float32Array[]}>();
          services.forEach(({line,train},i)=>{
            if(line.kind==="regional")cabs.set(i,{slot:cabs.size*2,matrices:train.cabMatrices});
          });
          const cabMesh=cabs.size?await batch(surfaceGeometry(regionalTrainCab(),false),"roads","#ffffff",Array.from(cabs).flatMap(([i,c])=>c.matrices(offsets[i])),undefined,true):undefined;
          vehicleSurface(cabMesh);
          const last=trains.map(()=>-Infinity);
          let start:number|undefined;
          this.updateTrain=now=>{
            start??=now;
            const elapsed=this.railPassenger?.elapsed(now)??Math.max(0,now-start);
            trains.forEach((train,i)=>{
              const time=elapsed+(offsets[i]??0)+(this.railPassenger?.shift(train)??0),metres=train.position(time);
              if(Math.abs(metres-last[i])>=.025){
                last[i]=metres;
                train.matrices(time).forEach((m,j)=>{
                  const {group,slot}=slots[i][j],mesh=meshes[group];
                  if(mesh)setInstanceMatrix(mesh,slot,m);
                });
                const cab=cabs.get(i);
                if(cabMesh&&cab)cab.matrices(time).forEach((m,j)=>setInstanceMatrix(cabMesh,cab.slot+j,m));
              }
            });
          };
        }
      });
    }
    if(region){
      const traffic=capeTrafficService(
        region,
        (x,z)=>t.surface(x,z),
        junction=>this.motorwayTraffic?.junctionOccupied(junction)??false,
        (road,forward,lane)=>this.motorwayTraffic?.vehiclesOnLane(road,forward,lane)??[],
        request=>this.motorwayTraffic?.signalRequests(request),
        world.settings.seed,
      );
      type CityCars=NonNullable<typeof traffic>["cars"];
      const grouped=new Map<string,{kind:VehicleKind;seed:number;paintable:boolean;cars:CityCars}>();
      traffic?.cars.forEach((car,index)=>{
        const kind=car.kind==="sedan"||car.kind==="wagon"?resolvePassengerKind(car.kind,index):car.kind;
        const seed=VEHICLE_SEEDS[kind][0],key=`${kind}:${seed}`;
        let bucket=grouped.get(key);
        if(!bucket){
          const paintable=car.kind==="sedan"||car.kind==="wagon"||car.kind==="van"||car.kind==="boxTruck"||car.kind==="scooter";
          bucket={kind,seed,paintable,cars:[]};grouped.set(key,bucket);
        }
        bucket.cars.push(car);
      });
      await runOrDefer(needMotorwayNow, async()=>{
        const motorway=motorwayTrafficService(region.roads,(x,z)=>t.surface(x,z),world.settings.seed,region.streetFixtures?.signals,
          junction=>this.capeTraffic?.junctionOccupied(junction)??false,
          (road,forward,lane)=>this.capeTraffic?.vehiclesOnLane(road,forward,lane)??[],
          (head,seconds,turn)=>(this.capeTraffic?.signals?.vehicleColor??signalColor)(head,seconds,turn));
        if(!motorway||!current()||this.disposed)return;
        this.motorwayTraffic=motorway;
        this.onMotorwayReady?.(motorway);
        const nearCapacity=16;
        const farCapacity=48;
        const nearDistSq=75**2;
        const colors=TRAFFIC_PAINT_PALETTE.map(color=>vehicles.paintRgba(color));
        const trailerColors=["#e3e1d9","#d5d8dc","#c7d1d6","#d9cfc2","#cbd4cf","#e0ded5","#b8c0c4","#d4c8b4"].map(color=>vehicles.paintRgba(color));
        const motorwaySpecs:{kind:VehicleKind;seed:number;part:"body"|"tractor"|"trailer"}[]=[];
        const passengerKinds:VehicleKind[]=["sedan","coupe","luxury","hatchback","wagon","suv"];
        for(const kind of passengerKinds)motorwaySpecs.push({kind,seed:VEHICLE_SEEDS[kind][0],part:"body"});
        motorwaySpecs.push({kind:"tractor",seed:VEHICLE_SEEDS.tractor[0],part:"tractor"});
        motorwaySpecs.push({kind:"trailer",seed:VEHICLE_SEEDS.trailer[0],part:"trailer"});
        type MotorwayFarBatch={
          batch:VehicleModelBatch;
          slot:number;
          owners:MotorwayVehicle[];
        };
        type MotorwayBatch={
          batch:VehicleModelBatch;
          far:MotorwayFarBatch|undefined;
          part:"body"|"tractor"|"trailer";
          slot:number;
          owners:MotorwayVehicle[];
        };
        const streams=new Map<string,MotorwayBatch>();
        const farByKind=new Map<VehicleKind,MotorwayFarBatch>();
        for(const spec of motorwaySpecs){
          const key=`${spec.kind}:${spec.seed}`;
          const group=await vehicles.createModelBatch(spec.kind,spec.seed,{
            capacity:nearCapacity,glassCapacity:nearCapacity,trafficLights:true,animateWheels:true,lod:"near",
          });
          if(!group)continue;
          let far=farByKind.get(spec.kind);
          if(!far){
            const farGroup=await vehicles.createModelBatch(spec.kind,VEHICLE_SEEDS[spec.kind][0],{
              capacity:farCapacity*2,castShadows:false,trafficLights:true,animateWheels:false,lod:"far",
            });
            if(farGroup){
              far={batch:farGroup,slot:0,owners:[]};
              farByKind.set(spec.kind,far);
            }
          }
          streams.set(key,{batch:group,far,part:spec.part,slot:0,owners:[]});
        }
        const assignments=new WeakMap<MotorwayVehicle,{bodyKey?:string;tractorKey?:string;trailerKey?:string}>();
        let nextVariant=0;
        const assignMotorway=(car:MotorwayVehicle)=>{
          let assigned=assignments.get(car);
          if(!assigned){
            const idx=nextVariant++;
            if(car.kind==="truck"){
              assigned={
                tractorKey:`tractor:${VEHICLE_SEEDS.tractor[0]}`,
                trailerKey:`trailer:${VEHICLE_SEEDS.trailer[0]}`,
              };
            }else{
              const resolved=resolvePassengerKind(car.kind,idx);
              assigned={bodyKey:`${resolved}:${VEHICLE_SEEDS[resolved][0]}`};
            }
            assignments.set(car,assigned);
          }
          return assigned;
        };
        for(const car of motorway.cars)assignMotorway(car);
        const retained=new Set<MotorwayVehicle>();
        const visible:{car:MotorwayVehicle;distance:number}[]=[];
        const visiblePool:{car:MotorwayVehicle;distance:number}[]=[];
        const motorwayPoseScratch=new Float32Array(16);
        const motorwayRangeBase=this.quality.motorwayTrafficMax;
        const motorwayRangeRetained=motorwayRangeBase+100;
        const motorwayIdMap=new WeakMap<MotorwayVehicle,number>();
        let nextMotorwayDriverId=50000;
        this.updateMotorwayTraffic=(eye,outside,rider,showRider,occ)=>{
          visible.length=0;
          let visCount=0;
          for(const car of motorway.cars){
            if(car===rider?!showRider:!car.active)continue;
            const [x,y,z]=motorway.point(car),distance=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
            const renderRange=retained.has(car)?motorwayRangeRetained:motorwayRangeBase;
            if(distance<=renderRange**2&&(distance<=90**2||!outside(x,y+1,z,24))){
              if(car!==rider&&distance>65**2&&occ&&occ(x,y+3.2,z,6))continue;
              let entry=visiblePool[visCount];
              if(!entry){entry={car,distance};visiblePool[visCount]=entry;}
              else{entry.car=car;entry.distance=distance;}
              visible[visCount++]=entry;
            }
          }
          retained.clear();
          for(let i=0;i<visCount;i++)retained.add(visible[i].car);
          visible.sort((a,b)=>Number(b.car===rider)-Number(a.car===rider)||a.distance-b.distance);
          const now=performance.now()/1000;
          for(const s of streams.values())s.slot=0;
          for(const f of farByKind.values())f.slot=0;
          const motorwayDriverRangeSq=110**2;
          const place=(s:MotorwayBatch,car:MotorwayVehicle,distance:number,paint:readonly number[],direction:TurnSignal|undefined)=>{
            const pose=motorway.matrix(car,s.part,motorwayPoseScratch);
            const motion=distance<=motorwayDriverRangeSq?motorway.wheelMotion(car,s.part):undefined;
            if(distance<=nearDistSq&&s.slot<nearCapacity){
              const slot=s.slot++;
              this.gatherReflections?.vehicle(pose,s.batch.asset,paint);
              if(s.owners[slot]===car){
                vehicles.setInstancePose(s.batch,slot,pose,undefined,motion,slot);
                vehicles.setTrafficLamps(s.batch,slot,car.braking,direction);
              }else{
                vehicles.writeDynamicSlot(s.batch,slot,pose,paint,motion,car.braking,direction,slot);
                s.owners[slot]=car;
              }
            }else if(s.far&&s.far.slot<farCapacity*2){
              const slot=s.far.slot++;
              if(s.far.owners[slot]===car){
                vehicles.setInstancePose(s.far.batch,slot,pose);
                vehicles.setTrafficLamps(s.far.batch,slot,car.braking,direction);
              }else{
                vehicles.writeDynamicSlot(s.far.batch,slot,pose,paint,undefined,car.braking,direction);
                s.far.owners[slot]=car;
              }
            }
            // Give EVERY motorway / ring-road / outside-city vehicle (except trailers!) a live Humans v3.0 driver!
            if(this.humansV3?.ready && s.part!=="trailer" && distance<=motorwayDriverRangeSq){
              let mid=motorwayIdMap.get(car);
              if(mid===undefined){mid=nextMotorwayDriverId++;motorwayIdMap.set(car,mid);}
              const kind=s.batch.asset.kind;
              this.pushDriverSample(mid,kind,pose,motion?.curvature??0,distance);
            }
          };
          for(const {car,distance} of visible){
            const direction=distance<=230**2?signals.visible(car,motorway.turnSignal(car),now):undefined;
            const assigned=assignMotorway(car);
            const paint=colors[car.tint%colors.length];
            if(assigned.bodyKey){
              const s=streams.get(assigned.bodyKey);
              if(s)place(s,car,distance,paint,direction);
            }else{
              const tractor=assigned.tractorKey?streams.get(assigned.tractorKey):undefined;
              if(tractor)place(tractor,car,distance,paint,direction);
              const trailer=assigned.trailerKey?streams.get(assigned.trailerKey):undefined;
              if(trailer)place(trailer,car,distance,trailerColors[car.tint%trailerColors.length],direction);
            }
          }
          for(const s of streams.values())resizeVehicleBatch(s.batch,s.slot,s.slot);
          for(const f of farByKind.values())resizeVehicleBatch(f.batch,f.slot);
        };
        this.headlampSources.push((eye,outside,out,rider)=>{
          const maxDistSq=vehicleBeamVisibilityDistance**2;
          for(const car of motorway.cars){
            if(!car.active&&car!==rider)continue;
            const [x,y,z]=motorway.point(car);
            const distSq=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
            if(car!==rider&&(distSq>maxDistSq||outside(x,y+1,z,58)))continue;
            const assigned=assignMotorway(car);
            const kind:VehicleKind=assigned.bodyKey
              ?(assigned.bodyKey.split(":")[0] as VehicleKind)
              :"tractor";
            const part=car.kind==="truck"?"tractor":"body";
            out.push({kind,matrix:motorway.matrix(car,part),distanceSq:distSq,priority:car===rider});
          }
        });
      }, 2);
      if(traffic){
        this.capeTraffic=traffic;
        const needCityTrafficNow = v === "boulevard" || v === "riva-tour" || v === "riva-hotel" || v === "cape-core-courtyard" || v === "cape-core-rear";
        if(!needCityTrafficNow && traffic.pedestrians){
          report?.({task:"pedestrians",done:true,detail:"Pešaci i gradska vozila se učitavaju odmah po otvaranju"});
        }
        const sidewalkFloorShared=walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true,96):undefined;
        const v3WalkersShared:NonNullable<typeof traffic.pedestrians>["walkers"][number][]=[];
        this.updateHumansV3=(now,eye,target,onFoot,outside,occ)=>{
          if(!this.humansV3?.ready)return;
          if(!this.updateCapeTraffic){
            traffic.tick(now,onFoot?eye:undefined,onFoot?target:undefined);
          }
          v3WalkersShared.length=0;
          const atHotel=!!hotel&&Math.hypot(eye[0]-hotel.site.origin[0],eye[2]-hotel.site.origin[2])<415;
          if(atHotel&&hotel){
            if(!this.updateCapeTraffic)hotel.step(this.hotelTourSeconds??now);
            for(let i=0;i<hotel.actors.length;i++){
              if(i===0&&!hotel.motion.visible)continue;
              v3WalkersShared.push(hotel.actors[i]);
            }
          }
          const walkersNow=traffic.pedestrians;
          if(walkersNow){
            for(let i=0;i<walkersNow.walkers.length;i++)v3WalkersShared.push(walkersNow.walkers[i]);
          }
          this.humansV3.update(
            now,eye,outside,occ,v3WalkersShared,
            (x,z,hintY)=>sidewalkFloorShared?.(x,z,hintY)||t.surface(x,z)+.035,
            this.driverSamples,
          );
        };
        await runOrDefer(needCityTrafficNow, async()=>{
          const cityNearDistSq=this.quality.cityTrafficNear**2;
          const cityMaxDistSq=this.quality.cityTrafficMax**2;
          const pedMaxDistSq=this.quality.pedestrianMaxDist**2;
          type CityFarBatch={
            batch:VehicleModelBatch;
            slot:number;
            owners:(typeof traffic.cars[number]|undefined)[];
          };
          const cityFarByKind=new Map<VehicleKind,CityFarBatch>();
          const cityTotalByKind=new Map<VehicleKind,number>();
          for(const [, {kind,cars}] of grouped){
            cityTotalByKind.set(kind,(cityTotalByKind.get(kind)??0)+cars.length);
          }
          const streams:{
            kind:VehicleKind;
            batch:VehicleModelBatch;
            far:CityFarBatch|undefined;
            cars:typeof traffic.cars;
            poses:Float32Array[];
            paints:[number,number,number,number][];
            changed:{edge:number;d:number;turning:boolean}[];
            nearOwners:(typeof traffic.cars[number]|undefined)[];
          }[]=[];
          for(const [, {kind,seed,paintable,cars}] of grouped){
            if(!current()||this.disposed)return;
            const poses=cars.map(car=>traffic.matrix(car));
            const group=await vehicles.createModelBatch(kind,seed,{
              capacity:cars.length,
              trafficLights:true,
              animateWheels:true,
              lod:"near",
            });
            if(!group)continue;
            let far=cityFarByKind.get(kind);
            if(!far){
              const farGroup=await vehicles.createModelBatch(kind,VEHICLE_SEEDS[kind][0],{
                capacity:cityTotalByKind.get(kind)??cars.length,
                castShadows:false,
                trafficLights:true,
                animateWheels:false,
                lod:"far",
              });
              if(farGroup){
                far={batch:farGroup,slot:0,owners:[]};
                cityFarByKind.set(kind,far);
              }
            }
            const defaultRgba=vehicles.paintRgba(group.asset.defaultPaint);
            streams.push({
              kind,
              batch:group,
              far,
              cars,
              poses,
              paints:cars.map(car=>paintable?vehicles.paintRgba(car.paint):defaultRgba),
              changed:cars.map(()=>({edge:-1,d:-Infinity,turning:false})),
              nearOwners:[],
            });
          }
          const walkers=traffic.pedestrians;
          const taxi=cab=hotel&&walkers?await quayCab(vehicles,hotel.taxiPose):undefined;
          if(this.facadeProbe)cab?.coat(this.facadeProbe.createView());
          const contacts=hotel&&walkers?await quayContacts(hotel,scene,batch):undefined;
          if(contacts)this.signTextures.push(contacts.tex);
          const updateCase=hotel&&walkers?await rollingCase(hotel,batch):undefined;
          type HumanMap={view:GPUTextureView};
          const humanMaps=new Map<string,Promise<HumanMap>>();
          let humanSampler:GPUSampler|undefined;
          const textureManager=(scene.getEngine() as unknown as {textureManager:{
            load(url:string,options:{srgb:boolean;generateMipmaps:boolean}):Promise<HumanMap>;
          }}).textureManager;
          function loadHumanMap(url:string|undefined,srgb:boolean){
            if(!url)return;
            let pending=humanMaps.get(url);
            if(!pending){
              pending=retryAsset(()=>textureManager.load(url,{srgb,generateMipmaps:true}));
              humanMaps.set(url,pending);
            }
            return pending;
          }
          const population=walkers&&hotel?{capacity:walkers.capacity+hotel.actors.length,walkers:[...walkers.walkers,...hotel.actors]}:walkers;
          // Legacy v2.7 crowd batches are only loaded as offline fallback if Humans API v3.0 failed.
          const figures=population&&this.humansV3Failed?await humanCrowdBatches(population,async(geometry,capacity,surface)=>{
            const [colorMap,finishMap]=await Promise.all([
              loadHumanMap(surface.texture,true),loadHumanMap(surface.finishTexture,false),
            ]);
            const created:Batch[]=[];
            const mesh=await batch(geometry,"roads","#ffffff",[],undefined,!surface.cutout,true,capacity,created);
            if(!mesh)return;
            if(!current()||this.disposed){mesh.destroy();return;}
            this.batches.push(created[0]);
            const material=mesh.getMaterial() as {
              setRoughness(value:number):void;setAlbedoTexture(view:GPUTextureView):void;
              setNormalTexture(view:GPUTextureView):void;setHeightTexture(view:GPUTextureView):void;
              setTextureSampler(sampler:GPUSampler):void;
            };
            material.setRoughness(surface.roughness);
            let bindingsChanged=false;
            if(surface.vat){
              const vat=surface.vat.createTexture(scene.getEngine().getDevice(),surface.vat.poses,surface.vat.walkCount,surface.vat.idleCount);
              this.signTextures.push(vat.texture);
              material.setHeightTexture(vat.view);
              const target=mesh as InstancedMesh&{setSurfaceMode?(mode:number):void;obalaSurfaceMode?:number};
              target.obalaSurfaceMode=7;
              target.setSurfaceMode?.(7);
              bindingsChanged=true;
            }
            if(colorMap||finishMap){
              if(colorMap)material.setAlbedoTexture(colorMap.view);
              if(finishMap)material.setNormalTexture(finishMap.view);
              humanSampler??=scene.getEngine().getDevice().createSampler({
                addressModeU:"repeat",addressModeV:"repeat",magFilter:"linear",minFilter:"linear",mipmapFilter:"linear",
              });
              material.setTextureSampler(humanSampler);
              const textured=mesh as InstancedMesh&{setAlphaCutoff(value:number):void};
              if(surface.cutout)textured.setAlphaCutoff(.35);
              bindingsChanged=true;
            }
            if(bindingsChanged)(mesh as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
            return created[0];
          },(figure,slot,matrix,color)=>setInstance(figure.mesh,slot,matrix,color),resizeSlot,needCityTrafficNow?report:undefined,()=>current()&&!this.disposed).catch(error=>{
            console.warn("Obala Humans API:",error);
            traffic.disablePedestrians();
            if(needCityTrafficNow)report?.({task:"pedestrians",done:true,detail:"Model pešaka nije učitan"});
          }):undefined;
          if(!current()||this.disposed)return;
          const sidewalkFloor=walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true,96):undefined;
          const nearby:{person:NonNullable<typeof walkers>["walkers"][number];floor:number;distance:number}[]=[];
          const nearbyPool:{person:NonNullable<typeof walkers>["walkers"][number];floor:number;distance:number}[]=[];
          let legacyClearedForV3=false;
          this.updateCapeTraffic=(now,eye,target,onFoot,outside,occ)=>{
            traffic.tick(now,onFoot?eye:undefined,onFoot?target:undefined);
            const atHotel=!!hotel&&Math.hypot(eye[0]-hotel.site.origin[0],eye[2]-hotel.site.origin[2])<415;
            if(atHotel&&hotel){
              hotel.step(this.hotelTourSeconds??now);taxi?.update(hotel.taxiPose,hotel.motion);
              const door=hotel.point(0,0,0),p=hotel.guest.position;
              if(Math.hypot(p[0]-door[0],p[2]-door[2])<5){
                const last=this.hotelVisitor?.position;
                if(!last||Math.hypot(p[0]-last[0],p[2]-last[2])>.12){
                  this.hotelVisitor={id:hotel.id,position:p};this.hotelDoorMoved=true;
                }
              }else if(this.hotelVisitor){this.hotelVisitor=undefined;this.hotelDoorMoved=true;}
              if(taxi)this.gatherReflections?.vehicle(hotel.taxiPose,taxi.asset,[.87,.65,.27]);
              updateCase?.();contacts?.update();
            }else if(this.hotelVisitor){this.hotelVisitor=undefined;this.hotelDoorMoved=true;}
            const useV3=!!this.humansV3?.ready;
            if(figures&&walkers&&!useV3){
              figures.begin();
              nearby.length=0;
              let nearbyCount=0;
              for(let i=atHotel?-hotel!.actors.length:0;i<walkers.walkers.length;i++){
                const person=i<0?hotel!.actors[-i-1]:walkers.walkers[i];
                if(i===-1&&!hotel!.motion.visible)continue;
                const [x,y,z]=person.position;
                const distanceSquared=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
                const visible=distanceSquared<=pedMaxDistSq&&!outside(x,y+.9,z,2)&&
                  !(distanceSquared>35**2&&occ&&occ(x,y+1.9,z,1.5));
                const reflection=this.gatherReflections?.within(x,y,z);
                if(!visible&&!reflection)continue;
                const floor=i<0?y:(sidewalkFloor?.(x,z,y)||t.surface(x,z)+.035);
                if(reflection)this.gatherReflections?.person(x,floor,z,-person.heading,figures.appearance(person.variant));
                if(!visible)continue;
                if(distanceSquared<=HUMAN_DETAIL_DISTANCE**2){
                  let slot=nearbyPool[nearbyCount];
                  if(!slot){slot={person,floor,distance:distanceSquared};nearbyPool[nearbyCount]=slot;}
                  else{slot.person=person;slot.floor=floor;slot.distance=distanceSquared;}
                  nearby[nearbyCount++]=slot;
                }else figures.draw(person,floor,distanceSquared,now);
              }
              nearby.sort((a,b)=>a.distance-b.distance);
              for(const {person,floor,distance} of nearby)figures.draw(person,floor,distance,now);
              figures.end();
            }else if(useV3&&figures&&!legacyClearedForV3){
              figures.begin();figures.end();
              legacyClearedForV3=true;
            }
            for(const f of cityFarByKind.values())f.slot=0;
            for(let sIdx=0;sIdx<streams.length;sIdx++){
              const s=streams[sIdx];
              const {batch:group,far,cars,poses,paints,changed,nearOwners}=s;
              let nearSlot=0;
              for(let i=0;i<cars.length;i++){
                const car=cars[i];
                const old=changed[i];
                const pose=poses[i];
                const pdx=pose[12]-eye[0],pdy=pose[13]-eye[1],pdz=pose[14]-eye[2];
                const prevDistSq=pdx*pdx+pdy*pdy+pdz*pdz;
                const prevHidden=prevDistSq>cityMaxDistSq||
                  (prevDistSq>45**2&&(outside(pose[12],pose[13]+1,pose[14],18)||(!!occ&&occ(pose[12],pose[13]+3.2,pose[14],6))));
                const stepThresh=prevHidden?1.8:prevDistSq>160**2?.14:.018;
                if(old.edge!==car.edge||old.turning!==car.turning||Math.abs(old.d-car.d)>=stepThresh){
                  old.edge=car.edge;old.turning=car.turning;old.d=car.d;
                  traffic.matrix(car,pose);
                }
                const dx=pose[12]-eye[0],dy=pose[13]-eye[1],dz=pose[14]-eye[2];
                const distSq=dx*dx+dy*dy+dz*dz;
                if(distSq>cityMaxDistSq)continue;
                if(distSq>45**2&&(outside(pose[12],pose[13]+1,pose[14],18)||(!!occ&&occ(pose[12],pose[13]+3.2,pose[14],6))))continue;
                const direction=distSq<=230**2?signals.visible(car,traffic.turnSignal(car),now):undefined;
                if(distSq<=cityNearDistSq||!far){
                  const slot=nearSlot++;
                  const motion=traffic.wheelMotion(car);
                  this.gatherReflections?.vehicle(pose,group.asset,paints[i]);
                  if(nearOwners[slot]===car){
                    vehicles.setInstancePose(group,slot,pose,undefined,motion,slot);
                    vehicles.setTrafficLamps(group,slot,car.braking,direction);
                  }else{
                    vehicles.writeDynamicSlot(group,slot,pose,paints[i],motion,car.braking,direction,slot);
                    nearOwners[slot]=car;
                  }
                  if(useV3&&distSq<=110**2){
                    this.pushDriverSample(sIdx*1000+i,s.kind,pose,motion.curvature,distSq,car.dwell);
                  }
                }else{
                  const slot=far.slot++;
                  if(far.owners[slot]===car){
                    vehicles.setInstancePose(far.batch,slot,pose);
                    vehicles.setTrafficLamps(far.batch,slot,car.braking,direction);
                  }else{
                    vehicles.writeDynamicSlot(far.batch,slot,pose,paints[i],undefined,car.braking,direction);
                    far.owners[slot]=car;
                  }
                  if(useV3&&distSq<=110**2){
                    this.pushDriverSample(sIdx*1000+i,s.kind,pose,0,distSq,car.dwell);
                  }
                }
              }
              resizeVehicleBatch(group,nearSlot,nearSlot);
            }
            for(const f of cityFarByKind.values())resizeVehicleBatch(f.batch,f.slot);
          };
          this.headlampSources.push((eye,outside,out)=>{
            const maxDistSq=vehicleBeamVisibilityDistance**2;
            for(const {kind,poses} of streams){
              for(const m of poses){
                const distSq=(m[12]-eye[0])**2+(m[13]-eye[1])**2+(m[14]-eye[2])**2;
                if(distSq<=maxDistSq&&!outside(m[12],m[13]+1,m[14],52))out.push({kind,matrix:m,distanceSq:distSq});
              }
            }
          });
        }, 0);
      }
      this.vehicleMaterials?.setLights(this.time!=="day");
      vehicles.setLightsOn(this.time!=="day");
      void createForestWildlife(scene,world,t,()=>current()&&!this.disposed)
        .then(ctrl=>{if(ctrl&&current()&&!this.disposed)this.wildlife=ctrl;else ctrl?.destroy();})
        .catch(error=>console.warn("Obala Animals API:",error));
      const lines=cityBusLines(region);
      if(lines.length){
        await runOrDefer(needFerryNow, async()=>{
          const services=lines.flatMap(line=>{
            const bus=harborBusService(line,(x,z)=>t.surface(x,z));
            return [0,bus.period/2].map(delay=>({bus,delay,last:bus.position(delay),distance:0}));
          });
          const epoch=performance.now()/1000;
          const busPoses=services.map(({bus,delay})=>bus.matrix(bus.position(delay)));
          const fleet=await vehicles.createModelBatch("bus",VEHICLE_SEEDS.bus[0],{
            matrices:busPoses,
            trafficLights:true,
            animateWheels:true,
          });
          if(fleet){
            const paint=rgb(fleet.asset.defaultPaint);
            this.updateBus=now=>{
              services.forEach((service,i)=>{
                const {bus,delay}=service,time=now-epoch+delay,d=bus.position(time);
                if(Math.abs(d-service.last)>=.04){
                  service.distance+=(d-service.last+bus.length)%bus.length;
                  service.last=d;
                  busPoses[i]=bus.matrix(d);
                  vehicles.setInstancePose(fleet,i,busPoses[i],undefined,{distance:service.distance,curvature:bus.curvature(d)});
                }
                this.gatherReflections?.vehicle(busPoses[i],fleet.asset,paint);
                const previous=bus.position(time-.1);
                const recent=(d-previous+bus.length)%bus.length;
                const earlier=(previous-bus.position(time-.2)+bus.length)%bus.length;
                const braking=recent<.012||earlier-recent>.0065;
                vehicles.setTrafficLamps(fleet,i,braking,signals.visible(service,bus.turnSignal(d),now));
                if(this.humansV3?.ready){
                  const m=busPoses[i];
                  const dx=m[12]-this.eyeScratch[0],dy=m[13]-this.eyeScratch[1],dz=m[14]-this.eyeScratch[2];
                  const d2=dx*dx+dy*dy+dz*dz;
                  if(d2<=110**2){
                    this.pushDriverSample(80000+i,"bus",m,bus.curvature(d),d2,recent<.005?5.0:0);
                  }
                }
              });
            };
            this.headlampSources.push((eye,outside,out)=>{
              const maxDistSq=vehicleBeamVisibilityDistance**2;
              for(const m of busPoses){
                const distSq=(m[12]-eye[0])**2+(m[13]-eye[1])**2+(m[14]-eye[2])**2;
                if(distSq<=maxDistSq&&!outside(m[12],m[13]+1,m[14],60))out.push({kind:"bus",matrix:m,distanceSq:distSq});
              }
            });
          }
          const signs:BuildingPart[]=[];
          for(const {curb:[x,,z]} of lines.flatMap(line=>line.stops)){
            if(region.streetFixtures?.stops.some(s=>Math.hypot(s.origin[0]-x,s.origin[2]-z)<7))continue;
            const y=t.surface(x,z);
            signs.push({id:"stop-post",kind:"frame",variant:0,center:[x,y+1.35,z],size:[.11,2.7,.11],tint:"#4a5557"},
              {id:"stop-flag",kind:"frame",variant:0,center:[x,y+2.54,z],size:[.58,.59,.13],tint:"#258480"});
          }
          if(signs.length)await batch("cube","roads","#ffffff",signs.map(p=>partMatrix(p,0)),signs.map(p=>p.tint!));
        });
      }
    }
    const ferry=world.region?.ferry;
    const seaLevel=ferry?.water??t.settings.water;
    // Collect all road & rail bridge spans over water with actual underside air-draft clearance.
    type BridgeSpan={a:V3;b:V3;halfWidth:number;clearance:number};
    const bridgeSpans:BridgeSpan[]=[];
    for(const road of world.region?.roads??[]){
      for(const [start,end] of road.bridges??[]){
        for(let i=Math.max(1,start);i<=Math.min(road.points.length-1,end);i++){
          const a=road.points[i-1],b=road.points[i];
          bridgeSpans.push({a,b,halfWidth:road.width/2,clearance:Math.min(a[1],b[1])-seaLevel-1.4});
        }
      }
    }
    for(const line of world.region?.islandRail?.lines??[]){
      for(let i=1;i<line.points.length;i++){
        const a=line.points[i-1],b=line.points[i];
        const mx=(a[0]+b[0])*.5,mz=(a[2]+b[2])*.5;
        if(t.surface(mx,mz)<seaLevel-.5){
          bridgeSpans.push({a,b,halfWidth:6,clearance:Math.min(a[1],b[1])-seaLevel-1.4});
        }
      }
    }
    const bridgeBlocks=(x:number,z:number,beam:number,airDraft:number)=>{
      for(const s of bridgeSpans){
        if(s.clearance>=airDraft)continue;
        if(segment(x,z,s.a,s.b).distance<s.halfWidth+beam)return true;
      }
      return false;
    };
    const openWaterAt=(x:number,z:number,minDepth:number,beam:number,airDraft:number)=>{
      if(x<WEST+80||x>EAST-80||z<NORTH+80||z>SOUTH-80)return false;
      if(t.surface(x,z)>seaLevel-minDepth||t.landscape.waterAt(x,z)>seaLevel+.2)return false;
      return !bridgeBlocks(x,z,beam,airDraft);
    };
    const writeVessel=(group:VehicleModelBatch,slot:number,x:number,y:number,z:number,heading:number,mat:Float32Array)=>{
      const c=Math.cos(heading),s=Math.sin(heading);
      mat[0]=c;mat[2]=s;mat[8]=-s;mat[10]=c;
      mat[12]=x;mat[13]=y;mat[14]=z;
      vehicles.setInstancePose(group,slot,mat);
    };
    if(ferry){
      const ferryAsset=vehicles.getAsset("touristShip",VEHICLE_SEEDS.touristShip[0]);
      this.reflectedFerry=ferryReflection(ferryAsset,vehicles.paintRgba(ferryAsset.defaultPaint));
      await runOrDefer(needFerryNow, async()=>{
        const ferryBatch=await vehicles.createModelBatch("touristShip",VEHICLE_SEEDS.touristShip[0],{
          asset:ferryAsset,
          matrices:[IDENTITY],
        });
        const [fa,fb]=ferry.terminals.map(term=>term.berth);
        const fairwayLen=Math.hypot(fb[0]-fa[0],fb[2]-fa[2])||1;
        const fdx=(fb[0]-fa[0])/fairwayLen,fdz=(fb[2]-fa[2])/fairwayLen;
        const fnx=-fdz,fnz=fdx;
        // Bay boats cruise on smooth closed elliptical loops in deep bay water, clearing all bridges and never snapping 180°.
        type BoatLoop={cx:number;cz:number;rx:number;rz:number;ux:number;uz:number;vx:number;vz:number;omega:number;phase:number;dir:1|-1};
        const boatLoop=(lateral:number,frac:number,rx:number,rz:number,depth:number,beam:number,draft:number,
          speed:number,phase:number,dir:1|-1):BoatLoop|undefined=>{
          const cx=fa[0]+fdx*fairwayLen*frac+fnx*lateral;
          const cz=fa[2]+fdz*fairwayLen*frac+fnz*lateral;
          if(!openWaterAt(cx,cz,depth,beam,draft))return;
          for(let k=0;k<32;k++){
            const ang=k*Math.PI*2/32,ca=Math.cos(ang),sa=Math.sin(ang);
            for(const along of [-beam,0,beam]){
              const px=cx+fdx*(rx+along)*ca+fnx*(rz+along)*sa;
              const pz=cz+fdz*(rx+along)*ca+fnz*(rz+along)*sa;
              if(!openWaterAt(px,pz,depth,beam,draft))return;
            }
          }
          return {cx,cz,rx,rz,ux:fdx,uz:fdz,vx:fnx,vz:fnz,omega:speed/Math.max(rx,rz),phase,dir};
        };
        const bayBoatLoops:BoatLoop[]=[];
        for(const [lateral,frac,rx,rz] of [
          [85,.46,85,32],[-85,.54,85,32],[150,.50,105,38],[-150,.50,105,38],[220,.48,110,42],[-220,.52,110,42],
        ] as const){
          const i=bayBoatLoops.length;
          if(i>=3)break;
          const loop=boatLoop(lateral,frac,rx,rz,2.2,11,5.5,3.6+i*.45,i*2.1,i%2===0?1:-1);
          if(loop)bayBoatLoops.push(loop);
        }
        let carFerryLoop:BoatLoop|undefined;
        for(const lateral of [265,-265,345,-345,430,-430,510,-510]){
          carFerryLoop=boatLoop(lateral,.53,90,35,3.1,14,8,4.8,1.3,1);
          if(carFerryLoop)break;
        }
        const bayBoatBatch=bayBoatLoops.length
          ?await vehicles.createModelBatch("bayBoat",VEHICLE_SEEDS.bayBoat[0],{
            matrices:bayBoatLoops.map(()=>IDENTITY),
            paints:["#205d78","#a54c3e","#4c6d61"].slice(0,bayBoatLoops.length),
          })
          :undefined;
        const carFerryBatch=carFerryLoop
          ?await vehicles.createModelBatch("carFerry",VEHICLE_SEEDS.carFerry[0],{matrices:[IDENTITY]})
          :undefined;
        if(ferryBatch||bayBoatBatch||carFerryBatch){
          const vesselTransform=IDENTITY.slice();
          const writeBoatLoop=(batch:VehicleModelBatch,slot:number,b:BoatLoop,seconds:number)=>{
            const ang=b.phase+b.dir*b.omega*seconds,ca=Math.cos(ang),sa=Math.sin(ang);
            const x=b.cx+b.ux*b.rx*ca+b.vx*b.rz*sa;
            const z=b.cz+b.uz*b.rx*ca+b.vz*b.rz*sa;
            const vx=(-b.ux*b.rx*sa+b.vx*b.rz*ca)*b.dir;
            const vz=(-b.uz*b.rx*sa+b.vz*b.rz*ca)*b.dir;
            const y=ferry.water+.04+.075*Math.sin(seconds*2.1+b.phase);
            writeVessel(batch,slot,x,y,z,Math.atan2(vz,vx),vesselTransform);
          };
          this.updateFerry=seconds=>{
            if(ferryBatch){
              const {point,yaw,period,half}=ferryPose(ferry,seconds,this.windStrength);
              const clock=((seconds%period)+period)%period;
              const reverse=clock>=half,phase=clock-(reverse?half:0);
              // Smoothly swing heading during dock dwell rather than snapping 180° in a single frame.
              const swing=phase<10?phase/10:1;
              const smoothSwing=swing*swing*(3-2*swing);
              const heading=reverse?yaw+Math.PI*smoothSwing:yaw+Math.PI*(1-smoothSwing);
              writeVessel(ferryBatch,0,point[0],point[1],point[2],heading,vesselTransform);
              this.reflectedFerry?.matrix.set(vesselTransform);
            }
            if(bayBoatBatch){
              bayBoatLoops.forEach((loop,i)=>writeBoatLoop(bayBoatBatch,i,loop,seconds));
            }
            if(carFerryBatch&&carFerryLoop)writeBoatLoop(carFerryBatch,0,carFerryLoop,seconds);
          };
          this.updateFerry(performance.now()/1000);
        }
      });
    }
    if(region){
      await runOrDefer(needShippingNow, async()=>{
        const seaRoutes=planCoastalShipping({west:WEST,east:EAST,north:NORTH,south:SOUTH},
          (x,z)=>openWaterAt(x,z,5.2,46,19));
        const fleet=coastalFleet(seaRoutes);
        const paints={tanker:["#713d36","#344d56","#774237"],cargoShip:["#243d54","#354e45"],touristShip:["#1e4f73","#247f7e"]};
        const draft={tanker:2.7,cargoShip:1.35,touristShip:.65};
        const batches:{kind:ShippingKind;ships:CoastalVessel[];batch:VehicleModelBatch}[]=[];
        for(const kind of ["tanker","cargoShip","touristShip"] as const){
          const ships=fleet.filter(ship=>ship.kind===kind);
          if(!ships.length)continue;
          const batch=await vehicles.createModelBatch(kind,VEHICLE_SEEDS[kind][0],{
            matrices:ships.map(()=>IDENTITY),
            paints:ships.map((_,i)=>paints[kind][i%paints[kind].length]),
          });
          if(batch)batches.push({kind,ships,batch});
        }
        if(batches.length){
          const epoch=performance.now()/1000;
          const vesselTransform=IDENTITY.slice();
          const tanker=batches.find(group=>group.kind==="tanker")?.ships[0];
          if(tanker)this.trackTanker=now=>{
            const p=coastalVesselPose(tanker,now-epoch);
            return [p.x,seaLevel+4,p.z];
          };
          this.updateShipping=now=>{
            for(const {kind,ships,batch} of batches)ships.forEach((ship,i)=>{
              const {x,z,yaw}=coastalVesselPose(ship,now-epoch);
              writeVessel(batch,i,x,seaLevel-draft[kind]+.06*Math.sin((now-epoch)*.8+i),z,yaw,vesselTransform);
            });
          };
          this.updateShipping(epoch);
        }
      });
    }
    const facility=civicFacilities(world);
    if(facility){
      const cars=facility.lifts.flatMap(lift=>cabinParts(lift,lift.stops[0].point[1]));
      const mesh=await batch("cube","roads","#ffffff",cars.map(p=>partMatrix(p,0)),cars.map(p=>p.tint!));
      if(mesh){
        const previous=new Map<string,number>();
        this.updateCivicLifts=travel=>{
          let first=0;
          for(const lift of facility.lifts){
            const y=travel.height(lift.id),pieces=cabinParts(lift,y);
            if(previous.get(lift.id)!==y){
              previous.set(lift.id,y);
              pieces.forEach((part,i)=>setInstanceMatrix(mesh,first+i,partMatrix(part,0)));
            }
            first+=pieces.length;
          }
        };
      }
    }
    const trails=world.region?.trails ?? [];
    const landscape = this.landscape = materials.bakeLandscape(cover,geology,trails,undefined,undefined,undefined,
      world.region?planBlockGround(world.region):undefined);
    this.groundDetail = new GroundDetail(materials,cover,geology,trails,this.landscape,scene.getEngine().getDevice());
    const sidewalk=walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true):undefined;
    const lamps=this.lamps=streetLamps(world,t,sidewalk);
    const transport=region?transitLighting(region):{runway:[],platforms:[]};
    for(const parts of [transport.runway,transport.platforms]){
      if(!parts.length)continue;
      const mesh=await batch("cube","roads","#eee9d8",parts.map(p=>partMatrix(p,0)),undefined,false);
      if(mesh){
        const lens=mesh.getMaterial() as LampMaterial;
        prepareLampGlow(scene,lens,[1,.89,.73]);
        this.transitLenses.push(lens);
      }
    }
    const fixtures=world.region?.streetFixtures;
    const needFixturesNow=this.time!=="day"||v==="boulevard"||v==="riva-tour"||v==="riva-hotel"||v==="cape-core-courtyard"||v==="cape-core-rear";
    if(fixtures){
      await runOrDefer(needFixturesNow, async()=>{
        if(!current()||this.disposed)return;
        this.updateCityFixtures=await buildCityFixtureRenderer(scene,fixtures,async(data,capacity,casts)=>{
          const mesh=await batch(surfaceGeometry(data,false),"roads","#ffffff",[],undefined,casts,true,capacity);
          if(mesh)return this.batches.at(-1);
        },b=>b.mesh.setInstanceCount(this.visibleCount(b)),
        junction=>Boolean(this.capeTraffic?.junctionOccupied(junction)||this.motorwayTraffic?.junctionOccupied(junction)),
        this.capeTraffic?.signals,region?.roads);
      }, 0);
    }
    const {bodies,lenses}=streetFixtures(lamps);
    if(lamps.length) {
      await runOrDefer(needFixturesNow, async()=>{
        if(!current()||this.disposed)return;
        await batch("cube","roads","#58605e",bodies.map(p=>partMatrix(p,0)),bodies.map(p=>p.tint!),true);
        const lens=await batch("cube","roads","#f4e5c4",lenses.map(p=>partMatrix(p,0)));
        if(lens){
          this.lampLens=lens.getMaterial() as LampMaterial;
          prepareLampGlow(scene,this.lampLens,[1,0.77,0.48]);
          this.lampLens.setEmissive(this.time==="day"?0:4.8);
        }
      }, 0);
      const districts=new Map<string,StreetLamp[]>();
      for(const lamp of lamps){
        const key=lamp.district??"quarter",group=districts.get(key)??[];
        group.push(lamp);districts.set(key,group);
      }
      // Build Cape Core first so downtown night pools appear immediately before outer districts.
      const orderedDistricts=[...districts.entries()]
        .sort(([a],[b])=>(a==="cape-core"?-1:b==="cape-core"?1:0))
        .map(([,group])=>group);
      let spillLoaded=false;
      this.loadStreetSpill=()=>{
        if(spillLoaded||this.disposed)return;
        spillLoaded=true;
        void (async()=>{
          for(const district of orderedDistricts){
            if(!district.length||!current()||this.disposed)continue;
            const spill=await cooperativeStreetSpill(scene,district,surfaces,yieldFrame,this.waterfrontFinish);
            if(!current()||this.disposed){spill.texture.destroy();return;}
            this.spillMaps.push(spill.texture);
            if(spill.mesh.indices.length){
              const mesh=await batch(surfaceGeometry(spill.mesh,false),"roads","#ffffff");
              if(mesh){
                const entry=this.batches[this.batches.length-1];
                entry.afterDark=true;
                // Blend the outer penumbra into the original road and its paint.
                // An alpha-tested overlay leaves a hard oval at the discard edge.
                // Clip-space depth bias keeps spill strictly ahead of asphalt/sidewalks
                // and strictly behind white/yellow road paint at all camera distances.
                setStreetSpillDepth(mesh);
                const decal=mesh as InstancedMesh & {receiveShadows?:boolean;setTransparent(on:boolean):void;setAlphaCutoff(v:number):void;refreshMaterialBindings():void};
                decal.receiveShadows=false;
                decal.setTransparent(true);decal.setAlphaCutoff(0);
                const view=spill.texture.createView();
                const mat=mesh.getMaterial() as LampMaterial & {setAlbedo(r:number,g:number,b:number,a:number):void;setAlbedoTexture(v:GPUTextureView):void;setEmissiveTexture(v:GPUTextureView):void};
                // Keep decal albedo low so dynamic foreground spotlights enrich the dark asphalt
                // underneath rather than double-lighting the overlay into pale beige, while emissive
                // carries the continuous warm sodium/LED glow seamlessly to the horizon.
                // Alpha MUST stay < 0.999 (.98) so ForgeNG never enables textureMaskCutoff (0.5 discard).
                mat.setAlbedo(0.14,0.10,0.07,.98);mat.setAlbedoTexture(view);mat.setEmissiveTexture(view);mat.setEmissive(0.62);mat.setRoughness(1);
                decal.refreshMaterialBindings();
                const pos=spill.mesh.positions;
                let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
                for(let i=0;i<pos.length;i+=3){
                  const px=pos[i],py=pos[i+1],pz=pos[i+2];
                  if(px<minX)minX=px;if(px>maxX)maxX=px;
                  if(py<minY)minY=py;if(py>maxY)maxY=py;
                  if(pz<minZ)minZ=pz;if(pz>maxZ)maxZ=pz;
                }
                if(minX<=maxX){
                  this.pavementBounds.push({batch:entry,x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2,
                    radius:Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)/2+2,shadow:false,detailWidth:0,
                    hx:(maxX-minX)/2,hy:(maxY-minY)/2,hz:(maxZ-minZ)/2});
                  this.lastHeight=0;
                }
                mesh.setInstanceCount(this.visibleCount(entry));
              }
            }
          }
        })();
      };
      if(this.time!=="day")this.loadStreetSpill();
      else void runOrDefer(false, async()=>{this.loadStreetSpill?.();}, 4);
    }
    await runOrDefer(needFixturesNow, async()=>{
      if(!current()||this.disposed)return;
      this.streetLights=new StreetLightPool(scene,[...lamps,...transport.platforms.map(p=>({head:p.center,base:p.center,yaw:p.yaw??0}))],{
        maxSpots:this.quality.maxStreetSpots,
        maxCanopy:this.quality.maxCanopyLights,
        maxDist:this.quality.streetLightRange,
      });
    }, 0);
    await runOrDefer(needQuarterNow || needFerryNow, async()=>{
      const porchLights=world.buildings.filter(b=>b.family==="house" && seedOf(b.seed,"porch")%3===0)
        .map(b=>({id:"porch-light",kind:"frame" as const,variant:0,size:[0.14,0.23,0.14] as [number,number,number],
          center:transform([0.22,1.90,0.80],b.entrance,b.yaw), yaw:-b.yaw}));
      const palm=region?.sites.find(site=>site.civicParcel===palmFacadeParcel);
      if(palm){
        const position=palmFacadePoint(palm,3.20,2.73,2.94);
        const housing:BuildingPart={id:"palm-porch-housing",kind:"frame",variant:0,
          center:palmFacadePoint(palm,3.20,2.84,2.72),size:[.28,.20,.42],yaw:palm.yaw};
        await batch("cube","buildings","#3c3a35",[partMatrix(housing,0)],undefined,false);
        porchLights.push({id:"palm-porch-lens",kind:"frame",variant:0,center:position,size:[.24,.045,.19],yaw:palm.yaw});
        if(current()&&!this.disposed){
          const target=palmFacadePoint(palm,4.10,1.98,2.37);
          const direction=target.map((value,i)=>value-position[i]) as V3;
          const light=scene.add.spotLight({position,direction,color:[1,.74,.49],intensity:4.8,
            innerAngle:36,outerAngle:68,range:8}) as SpotLight&{setEnabled(on:boolean):void;setShadowParticipation(on:boolean):void};
          light.setAttenuation(1,.18,.18);light.setShadowParticipation(false);light.setEnabled(false);
          let enabled=false;
          this.palmLamp={update(eye,afterDark){
            const near=afterDark&&Math.hypot(eye[0]-position[0],eye[1]-position[1],eye[2]-position[2])<33;
            if(near!==enabled){light.setEnabled(near);enabled=near;}
          },destroy(){light.setEnabled(false);scene.getRenderApi().unregisterLight(light);}};
        }
      }
      if(porchLights.length){
        const lens=await batch("cube","buildings","#ece1c8",porchLights.map(p=>partMatrix(p,0)),undefined,false);
        if(lens){
          this.porchLens=lens.getMaterial() as LampMaterial;
          prepareLampGlow(scene,this.porchLens,[1,0.72,0.43]);
        }
      }
      if(prepared.drapes.length){
        const kept=prepared.drapes.filter(p=>!p.hideInBasementSection);
        const instances=[...kept,...prepared.drapes.filter(p=>p.hideInBasementSection)];
        const cloth=await batch(drapeGeometry(),"buildings","#ffffff",instances.map(p=>partMatrix(p,0)),instances.map(p=>p.tint!),false);
        if(cloth){
          const group=this.batches.at(-1)!;
          group.quarter="near";group.sectionCount=kept.length;
        }
      }
      if(prepared.litRooms.length){
        const rooms=await batch("cube","buildings","#d4ba93",prepared.litRooms.map(p=>partMatrix(p,0)),undefined,false);
        if(rooms){
          const group=this.batches[this.batches.length-1];
          group.afterDark=true;
          group.quarter="near";
          // The section cut removes above-ground room backs with their glazing.
          group.sectionCount=prepared.litRooms.filter(p=>!p.hideInBasementSection).length;
          this.roomLight=rooms.getMaterial() as LampMaterial;
          prepareLampGlow(scene,this.roomLight,[1,0.64,0.31]);
        }
      }
    }, 3);
    const vehicleModelsMs=vehicles.modelPreparationMs;
    const otherTrafficMs=performance.now()-trafficStarted-vehicleGraphicsMs-vehicleModelsMs;
    performance.mark("obala-traffic-prepare",{detail:{vehicleModelsMs,vehicleGraphicsMs,otherTrafficMs,
      vehicleMeshes,sharedVariants,sharedMeshes}});
    if(!this.capeTraffic?.pedestrians)report?.({task:"pedestrians",done:true,detail:"Ova mapa nema modele pešaka"});
    report?.({task:"traffic",done:true,detail:startupBreakdown({
      "Modeli vozila":vehicleModelsMs,"Grafičke grupe vozila":vehicleGraphicsMs,"Oprema i ostalo":otherTrafficMs,
    })+` · Dijeljene varijante ${sharedVariants}`});
    report?.({task:"pavement",loaded:0,total:3,detail:terrainLod?"Detaljni i daleki teren iz paketa":"Priprema terenskih mreža"});
    const terrainStarted=performance.now();
    const builtGround=terrainLod?undefined:terrainContact(world,t.landscape.channels);
    const quarryTrial=import.meta.env.DEV && this.quarryTrial && !!terrainLod && isPublishedIsland(world.settings);
    let terrainBatchIndex=0,terrainLodMs=0,terrainMergeMs=0;
    const deferredOverviews:{index:number;ground:InstancedMesh;tile:RenderTile;span:number;entry:WorldRenderer["groundBounds"][number]}[]=[];
    const deferredDetailTiles:{tile:RenderTile;span:number;proxy:Batch;error:number;entry:WorldRenderer["groundBounds"][number]}[]=[];
    // For city/coastal views with baked terrainLod, upload lightweight overview proxies first
    // for distant tiles (> 2.2 km away) and upgrade them to full detail right after frame 1.
    const capeCenter=region?.settlements?.find(s=>s.id==="cape")?.center;
    const proxyFirstFocus=terrainLod&&!needQuarterNow&&!needMotorwayNow&&!needRailNow&&!needAirNow&&
      v!=="island"&&v!=="network"&&capeCenter?[capeCenter[0],capeCenter[2]] as const:undefined;
    const groundBatches=terrainBatches(tiles);
    for(;;){
      const mergeStarted=performance.now();
      const next=groundBatches.next();
      terrainMergeMs+=performance.now()-mergeStarted;
      if(next.done)break;
      const {tile,span}=next.value;
      const batchIdx=terrainBatchIndex++;
      const cx=tile.positions[0]+span/2,cz=tile.positions[2]+span/2;
      const bakedOverview=terrainLod?.[batchIdx]?.overview;
      const isDistantForFocus=!!proxyFirstFocus&&!!bakedOverview&&!quarryTrial&&
        Math.hypot(cx-proxyFirstFocus[0],cz-proxyFirstFocus[1])>2200;
      if(isDistantForFocus){
        const lodStarted=performance.now();
        const overview=restoreTerrainLod(terrainLod![batchIdx],tile,span);
        terrainLodMs+=performance.now()-lodStarted;
        if(overview){
          const proxy=await batch(terrainGeometry(overview.mesh),"terrain","#ffffff");
          if(proxy){
            materials.applyLandscape(proxy,this.landscape);
            let min=Infinity,max=-Infinity;
            for(let i=1;i<overview.mesh.positions.length;i+=3){
              const py=overview.mesh.positions[i];
              if(py<min)min=py;if(py>max)max=py;
            }
            const proxyBatch=this.batches.at(-1)!;
            proxyBatch.submerged=max<this.seaLevel-.15;
            const boundEntry={batch:proxyBatch,distant:undefined as Batch|undefined,quarry:undefined as Batch|undefined,
              error:overview.error,x:cx,y:(min+max)/2,z:cz,radius:Math.hypot(span,span,max-min)/2+2,halfSpan:span/2,top:max};
            this.groundBounds.push(boundEntry);
            deferredDetailTiles.push({tile,span,proxy:proxyBatch,error:overview.error,entry:boundEntry});
          }
          if(!current()){this.destroy();return false;}
          continue;
        }
      }
      const ground = await batch(terrainGeometry(tile),"terrain","#ffffff");
      if (ground) {
        materials.applyLandscape(ground,this.landscape);
        let min=Infinity,max=-Infinity;
        for(let i=1;i<tile.positions.length;i+=3){min=Math.min(min,tile.positions[i]);max=Math.max(max,tile.positions[i]);}
        const primary=this.batches.at(-1)!;
        primary.submerged=max<this.seaLevel-.15;
        let quarry:Batch|undefined;
        const hasBakedOverview=terrainLod?!!bakedOverview:true;
        if(quarryTrial && !hasBakedOverview){
          const started=performance.now();
          const refined=refineQuarryTile(tile,span,t);
          if(refined){
            const mesh=await batch(refined,"terrain","#ffffff");
            if(mesh){
              materials.applyLandscape(mesh,this.landscape);
              quarry=this.batches.at(-1)!;
              quarry.submerged=primary.submerged;
              quarry.culled=true;
              for(let i=1;i<refined.positions.length;i+=3){
                min=Math.min(min,refined.positions[i]);max=Math.max(max,refined.positions[i]);
              }
              performance.mark("obala-quarry-detail",{detail:{
                baseTriangles:primary.triangles,trialTriangles:quarry.triangles,preparationMs:performance.now()-started,
              }});
            }
          }
        }
        this.groundDetail.add(ground,tile.positions[0],tile.positions[2],span,quarry?.mesh);
        terrainDetailTrial?.track(ground);
        if(quarry)terrainDetailTrial?.track(quarry.mesh);
        const boundEntry={batch:primary,distant:undefined as Batch|undefined,quarry,error:0,x:cx,
          y:(min+max)/2,z:cz,radius:Math.hypot(span,span,max-min)/2+2,halfSpan:span/2,top:max};
        this.groundBounds.push(boundEntry);
        if(hasBakedOverview)deferredOverviews.push({index:batchIdx,ground,tile,span,entry:boundEntry});
      }
      if (!current()) {
        this.destroy();
        return false;
      }
    }
    if(terrainLod && terrainLod.length!==terrainBatchIndex)throw Error("Incomplete island terrain LOD catalog");
    if(deferredDetailTiles.length){
      await runOrDefer(false, async()=>{
        for(const item of deferredDetailTiles){
          if(!current()||this.disposed)return;
          const ground=await batch(terrainGeometry(item.tile),"terrain","#ffffff");
          if(ground){
            materials.applyLandscape(ground,landscape);
            const primary=this.batches.at(-1)!;
            primary.submerged=item.proxy.submerged;
            primary.culled=true;
            ground.setInstanceCount(0);
            item.entry.batch=primary;
            item.entry.distant=item.proxy;
            item.entry.error=item.error;
            this.groundDetail?.add(ground,item.tile.positions[0],item.tile.positions[2],item.span);
            this.groundDetail?.setProxy(ground,item.proxy.mesh);
            terrainDetailTrial?.track(ground);
            terrainDetailTrial?.track(item.proxy.mesh);
          }
        }
        deferredDetailTiles.length=0;
        this.windTileCount=0;
        this.updateFieldWind();
        this.lastHeight=0;
      }, 1);
    }
    if(deferredOverviews.length){
      await runOrDefer(false, async()=>{
        for(const item of deferredOverviews){
          if(!current()||this.disposed)return;
          const overview=terrainLod?restoreTerrainLod(terrainLod[item.index],item.tile,item.span):terrainOverview(item.tile,item.span,builtGround);
          if(!overview)continue;
          const proxy=await batch(terrainGeometry(overview.mesh),"terrain","#ffffff");
          if(proxy){
            materials.applyLandscape(proxy,landscape);
            const distant=this.batches.at(-1)!;
            distant.submerged=item.entry.batch.submerged;
            distant.culled=true;
            proxy.setInstanceCount(0);
            item.entry.distant=distant;
            item.entry.error=overview.error;
            if(!item.entry.quarry)this.groundDetail?.setProxy(item.ground,proxy);
            terrainDetailTrial?.track(proxy);
          }
        }
        deferredOverviews.length=0;
        this.windTileCount=0;
        this.updateFieldWind();
      }, 1);
    }
    performance.mark("obala-terrain-lod",{detail:{source:terrainLod?"baked":"generated",batches:terrainBatchIndex,ms:terrainLodMs}});
    const terrainGraphicsMs=performance.now()-terrainStarted-terrainMergeMs-terrainLodMs;
    this.loadSlopes = async () => {
      for (const tile of [...tiles,...surfaces.streetBed]) {
        if (!current() || this.disposed) return;
        const groups: number[][] = [[], [], [], []];
        for (let i = 0; i < tile.indices.length; i += 3) {
          const a = tile.indices[i], b = tile.indices[i+1], c = tile.indices[i+2];
          const ny = (tile.normals[a*3+1] + tile.normals[b*3+1] + tile.normals[c*3+1]) / 3;
          const slope = Math.sqrt(Math.max(0,1-ny*ny)) / ny;
          groups[slope < 0.08 ? 0 : slope < 0.16 ? 1 : slope < 0.24 ? 2 : 3].push(a,b,c);
        }
        for (const [i,indices] of groups.entries())
          if (indices.length) {
            const mesh=await batch({...tile,indices},"slope",SLOPES[i]);
            if(mesh && "radius" in tile)this.batches.at(-1)!.streetBed=true;
          }
      }
      this.slopeReady = true;
      this.show();
    };
    report?.({task:"pavement",loaded:1,total:3,detail:"Površine ulica, mostova i pruga"});
    const streetsStarted=performance.now();
    const surfaceBatches=async(name:keyof PackedSurfaces,color:string,apply?:(mesh:InstancedMesh)=>void,layer:Layer="roads",shadow=false,normalMapped=Boolean(apply),planarTerrain=false)=>{
      const buildPatch=async(patch:PackedSurfaces[typeof name][number])=>{
        if(!current()||this.disposed)return;
        const mesh=await batch(planarTerrain?terrainGeometry(patch):surfaceGeometry(patch,normalMapped),layer,color,undefined,undefined,shadow);
        if(!mesh)return;
        setRoadPaintDepth(mesh,name);
        pavementTrial?.attach(mesh,name,patch,scene.getEngine().getDevice());
        const {x,y,z,radius}=patch;
        this.pavementBounds.push({batch:this.batches.at(-1)!,x,y,z,radius,shadow,detailWidth:pavementDetailWidth(name),
          front:name==="tunnelExterior"?exteriorVisibleFrom(patch):undefined,
          hx:(patch.maxX-patch.minX)/2,hy:(patch.maxY-patch.minY)/2,hz:(patch.maxZ-patch.minZ)/2});
        apply?.(mesh);
      };
      const all=surfaces[name];
      if(!proxyFirstFocus || !all.length){
        for(const patch of all)await buildPatch(patch);
        return;
      }
      const near:typeof all=[],far:typeof all=[];
      for(const patch of all){
        if(Math.hypot(patch.x-proxyFirstFocus[0],patch.z-proxyFirstFocus[1])-patch.radius>2200)far.push(patch);
        else near.push(patch);
      }
      for(const patch of near)await buildPatch(patch);
      if(far.length){
        await runOrDefer(false, async()=>{
          for(const patch of far)await buildPatch(patch);
          this.lastHeight=0;
        }, 1);
      }
    };
    const paving=(mesh:InstancedMesh)=>{
      materials.finishes.apply(mesh,"utilityFloor");
      (mesh.getMaterial() as {setParallaxSettings(mode:number,min:number,max:number,steps:number):void}).setParallaxSettings(0,12,40,4);
    };
    await runOrDefer(false, async()=>{
      await surfaceBatches("streetBed","#ffffff",mesh=>{
        this.batches.at(-1)!.streetBed=true;
        materials.applyLandscape(mesh,landscape);
      },"terrain",false,true,true);
    }, 3);
    await surfaceBatches("shoulders","#b6a995",mesh=>materials.applyGround(mesh,"sand",.75));
    await surfaceBatches("roads","#ffffff",mesh=>materials.applyGround(mesh,"asphalt",1/2.1));
    if(surfaces.motorwayAsphalt.length||surfaces.tunnelAsphalt.length||surfaces.waterfrontAsphalt.length){
      this.motorwaySurface=materials.makeMotorwayAsphalt();
      await runOrDefer(needMotorwayNow, async()=>{
        await surfaceBatches("motorwayAsphalt","#ffffff",mesh=>this.motorwaySurface!.apply(mesh));
      }, 1);
      await runOrDefer(needFerryNow, async()=>{
        await surfaceBatches("waterfrontAsphalt","#ffffff",mesh=>this.motorwaySurface!.apply(mesh,false,this.waterfrontFinish));
      }, 1);
    }
    await surfaceBatches("sidewalks",sidewalkConcreteColor,mesh=>{
      this.sidewalkMaterial??=acquireFacadeMaterial(scene.getEngine().getDevice(),"sidewalk");
      this.sidewalkMaterial.apply(mesh);
    });
    await runOrDefer(needFerryNow, async()=>{
      await surfaceBatches("waterfrontWalk",this.waterfrontFinish?"#ddd3c2":"#d8d5cd",mesh=>{
        paving(mesh);
        if(this.waterfrontFinish){
          const surface=mesh.getMaterial() as {setNormalStrength(v:number):void;setRoughness(v:number):void};
          surface.setNormalStrength(.68);surface.setRoughness(.89);
        }
      });
      await surfaceBatches("waterfrontConcrete",this.waterfrontFinish?"#b7b3a6":"#b4b2a9",
        this.waterfrontFinish?mineral:undefined);
    }, 1);
    await runOrDefer(false, async()=>{
      await surfaceBatches("sidewalkJoints","#67727a");
    }, 1);
    await surfaceBatches("curbs",cityCurbColor);
    await surfaceBatches("access","#c6bda7");
    await surfaceBatches("marks","#e9d9a0");
    await surfaceBatches("cityCrossings","#e5e4db");
    await surfaceBatches("structures","#b6b4aa",mineral,"roads",true);
    await runOrDefer(needMotorwayNow, async()=>{
      await surfaceBatches("tunnelExterior","#a9a79c",mineral,"roads");
      await surfaceBatches("roadDividers","#b6b4aa",mineral,"roads",true);
      await surfaceBatches("safetyRail","#ffffff",mesh=>applySurface(mesh,{color:"#9ca5aa",metallic:.58,roughness:.38}),"roads",false,false);
    }, 2);
    if(surfaces.tunnelLining.length){
      await runOrDefer(needMotorwayNow, async()=>{
        const finish=this.boreMaterials=tunnelMaterials(scene.getEngine().getDevice());
        this.tunnelIllumination=new TunnelIllumination(scene,fixtureHeads(surfaces.tunnelLights));
        await surfaceBatches("tunnelLining","#ffffff",mesh=>finish.apply(mesh,true),"roads",true);
        await surfaceBatches("tunnelDividers","#bab3a1",mesh=>{mineral(mesh);finish.apply(mesh,false);},"roads",true);
        await surfaceBatches("tunnelAsphalt","#ffffff",mesh=>{this.motorwaySurface!.apply(mesh,true);finish.apply(mesh,false);});
        await surfaceBatches("tunnelLights","#fff0c6",mesh=>{
          const mat=mesh.getMaterial() as LampMaterial;
          prepareLampGlow(scene,mat,[1,.87,.69]);mat.setEmissive(2.1);
        },"roads",false,false);
      }, 2);
    }
    await surfaceBatches("sidewalkGuards","#ffffff",mesh=>applySurface(mesh,{color:sidewalkGuardColor,metallic:.38,roughness:.55}),"roads",false,false);
    if(surfaces.boundaryFence.length){
      await runOrDefer(needMotorwayNow, async()=>{
        this.motorwayFence=motorwayFenceMaterial(scene.getEngine().getDevice());
        await surfaceBatches("boundaryFence","#ffffff",mesh=>this.motorwayFence!.apply(mesh));
      }, 2);
    }
    await runOrDefer(needRailNow, async()=>{
      await surfaceBatches("railBallast","#807c70",mesh=>materials.applyGround(mesh,"sand",3));
      if(surfaces.railTrackbed.length){
        this.trackbed=regionalTrackbedMaterial(scene.getEngine().getDevice());
        await surfaceBatches("railTrackbed","#ffffff",mesh=>this.trackbed!.apply(mesh));
      }
      await surfaceBatches("railEarth","#ffffff",mesh=>materials.applyLandscape(mesh,landscape),"roads",false,true,true);
      await surfaceBatches("railOverhead","#ffffff",mesh=>applySurface(mesh,{color:"#626c6d",metallic:.47,roughness:.53}),"roads",false,false);
      await surfaceBatches("railSteel","#ffffff",mesh=>applySurface(mesh,{color:"#777e80",metallic:.48,roughness:.43}),"roads",false,false);
      await surfaceBatches("railConcrete","#c1b9aa",paving,"roads",true);
      await surfaceBatches("railCanopies","#719791",undefined,"roads",true);
    }, 1);
    const streamRocks=riverStones(t);
    const allRocks=[...world.region?.rocks??[],...streamRocks.map(s=>s.rock)];
    await runOrDefer(needQuarterNow, async()=>{
      for(const [variant,shape] of rockShapes.entries()) {
        const rocks=allRocks.filter(rock=>rock.variant===variant);
        if(!rocks.length)continue;
        const stone=await batch(shape,"terrain","#ffffff",[],undefined,true,true,rocks.length);
        if(stone){
          materials.applyRock(stone);
          this.rockViews.push({batch:this.batches.at(-1)!,stones:rocks,falls:rockfallBounds(rocks),matrices:rocks.map(rockMatrix),
            ids:new Int32Array(rocks.length).fill(-1)});
        }
      }
    }, 2);
    await surfaceBatches("gardens","#bdc39c",mesh=>materials.applyGround(mesh,"grass",.4));
    const plazaStone=await materials.forExterior("floor",civicPavers);
    await surfaceBatches("plazas","#eee7d9",mesh=>plazaStone.apply(mesh,"floor"));
    await surfaceBatches("park","#e4d7bb",mesh=>materials.applyGround(mesh,"sand",.65));
    await runOrDefer(needSportsOrVillasNow, async()=>{
      await surfaceBatches("sportsTrack","#ad6351");
      await surfaceBatches("sportsCourts","#61888d");
      await surfaceBatches("sportsField","#cfdfab",mesh=>materials.applyGround(mesh,"grass",1));
      await surfaceBatches("sportsPaint","#fff5de");
      await surfaceBatches("sportsStone","#a7aaa4");
      await surfaceBatches("villaPaving","#bcb8ab");
    }, 2);
    const streetsMs=performance.now()-streetsStarted;
    report?.({task:"pavement",loaded:2,total:3,detail:"Voda i završni slojevi terena"});
    const waterStarted=performance.now();
    const elevations=world.region?quayElevations(world.region,new URLSearchParams(location.search).get("block")!=="before"):[];
    const gardens=quayGardens(world.region,walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true,96):undefined);
    if(world.region){
      const groups=districtElevations(world.region);
      groups.forEach((group,i)=>group.push(...gardens.beds[i]));
      elevations.push(...groups);
      if(cityActive){
        const fronts=cityFronts(world.region);
        elevations.push(...fronts.groups);gardens.plants.push(...fronts.plants,...cityPocketTrees(world.region,(x,z)=>t.surface(x,z)));
      }
      if(avenueActive){
        const corners=avenueFronts(world.region);
        elevations.push(...corners.groups);
        gardens.plants.push(...corners.plants);
        hotel?.street.signs.push(...corners.signs);
        avenueRoadDetail(world.region,gardens.ground);
      }
    }
    if(hotel&&elevations[0]){
      elevations[0].push(...hotel.boxes);
      await quayPaving(hotel,batch,walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true,96):undefined,gardens.ground);
      const sign=await lobbySigns(hotel,scene,batch);
      if(sign)this.signTextures.push(sign);
      if(!current()||this.disposed)return false;
      this.hotelLamp=lobbyLight(hotel,scene);
    }
    const balcony=hotel&&world.region&&new URLSearchParams(location.search).get("balcony")!=="before"
      ?await mareaBalconies(world.region,elevations,scene.getEngine().getDevice(),batch):undefined;
    if(balcony)this.signTextures.push(balcony);
    const mergedElevations=elevations.flatMap(g=>balcony?g.filter(b=>!b.balcony):g);
    if(hotel?.street.boxes.length)mergedElevations.push(...hotel.street.boxes);
    if(mergedElevations.length)
      await batch("cube","buildings","#ffffff",mergedElevations.map(quayMatrix),mergedElevations.map(box=>box.tint),true);
    try{
      const coast=world.region?quayReflectionMesh(world.region,t,surfaces,elevations):undefined;
      this.water=await createIslandWater(scene,waterMesh,world.settings.water,waterShader,coast&&{...coast,ferry:this.reflectedFerry});
      this.water.setSolar(this.waterSolar);
      this.lastHeight=0;
    }catch(error){
      // Devices without the optional water pipeline still render the full island.
      console.warn("Animated water unavailable",error);
      for(let i=0;i<waterMesh.colors.length;i+=4){
        const tag=waterMesh.colors[i+1],lake=tag===lakeWaterTag,river=tag>.5?1:-tag,sea=1-river;
        const shoal=(1-Math.min(1,Math.max(0,waterMesh.colors[i])/18))**2;
        const bank=1-Math.min(1,Math.max(0,waterMesh.colors[i])/3);
        waterMesh.colors[i]=lake?.044+.08*bank:river*.075+sea*(.035+.23*shoal);
        waterMesh.colors[i+1]=lake?.13+.06*bank:river*.21+sea*(.22+.39*shoal);
        waterMesh.colors[i+2]=lake?.092+.014*bank:river*.225+sea*(.32+.24*shoal);waterMesh.colors[i+3]=1;
        const j=i/4*3;waterMesh.normals[j]=0;waterMesh.normals[j+1]=1;waterMesh.normals[j+2]=0;
      }
      await batch(waterMesh,"water","#ffffff");
    }
    const waterMs=performance.now()-waterStarted;
    const roadFurnitureStarted=performance.now();
    if(!current()){this.destroy();return false;}
    await runOrDefer(false, async()=>{
      for (const status of ["parcels", "zones", "rejected"] as const) {
        await surfaceBatches(status,status==="rejected"?"#e9655b":status==="zones"?"#e5b95c":"#7cdbcb",undefined,status);
      }
    }, 3);
    const separateLenses=new Set([...transport.runway,...lamps.flatMap(l=>l.fixture?[l.fixture]:[])]);
    let furniture=region?.furniture??[];
    // Published maps retain their original survey and may still carry the retired roadside signs.
    if(region?.settlements&&!furniture.some(part=>isSignPanel(part)&&part.signFace.kind==="ledSpeed")){
      const legacy=new Set(furniture.filter(isSignPanel)
        .filter(part=>part.signFace.kind!=="station"&&part.id.endsWith("-face")).map(part=>part.id.slice(0,-5)));
      furniture=[
        ...furniture.filter(part=>!legacy.has(part.id.replace(/-(face|postd*|bracket|arm)$/,""))),
        ...furnishMotorway(region.roads,region.settlements,t,region.regionalRoutes),
      ];
    }
    const walkQuery=walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true,96):undefined;
    const ads=cityAdvertising(world,walkQuery,t);
    const streetLife=cityActive
      ?cityStreetLife(
        world,
        walkQuery,
        t,
        lamps,
        ads.panels.filter(p=>p.id.startsWith("citylight-")).map(p=>[p.center[0],p.center[2]] as XZ),
      )
      :undefined;
    const pedObstacles:{x:number;z:number;r:number}[]=[];
    if(streetLife){
      this.streetLifeColliders=streetLife.colliders;
      const benchesForHumans=streetLife.benches;
      // Collect street furniture, full bus-shelter footprints, citylight ad boards, benches, lamps & signals
      for(const c of streetLife.colliders){
        pedObstacles.push({x:c.center[0],z:c.center[2],r:Math.max(0.50,Math.hypot(c.size[0],c.size[2])*0.50)});
      }
      for(const b of streetLife.benches){
        // Cover the entire 1.82 m bench + seated NPC with 2 overlapping circles along the bench
        const bc=Math.cos(b.yaw),bs=Math.sin(b.yaw);
        for(const du of [-0.55,0.55]){
          pedObstacles.push({x:b.position[0]+bc*du,z:b.position[2]-bs*du,r:0.75});
        }
      }
      for(const p of ads.panels){
        if(!p.id.startsWith("citylight-"))continue;
        // Ground-level sidewalk citylight advertising boards (e.g. ART GALLERY)
        pedObstacles.push({x:p.center[0],z:p.center[2],r:Math.max(0.85,Math.hypot(p.size[0],p.size[2])*0.58)});
      }
      for(const l of lamps){
        if(!l.spillOnly)pedObstacles.push({x:l.base[0],z:l.base[2],r:0.22});
      }
      for(const stop of region?.streetFixtures?.stops??[]){
        // Exact 5.42 m x 1.78 m bus shelter footprint (radius 0.80 m leaves wide open sidewalk promenade behind shelter!)
        const sc=Math.cos(stop.yaw),ss=Math.sin(stop.yaw);
        for(const du of [-2.05,-0.70,0.70,2.05]){
          pedObstacles.push({x:stop.origin[0]+sc*du,z:stop.origin[2]+ss*du,r:0.80});
        }
      }
      for(const sig of region?.streetFixtures?.signals??[]){
        pedObstacles.push({x:sig.origin[0],z:sig.origin[2],r:0.24});
      }
      for(const crossing of region?.streetFixtures?.pedestrianCrossings??[]){
        for(const end of crossing.ends)pedObstacles.push({x:end.origin[0],z:end.origin[2],r:0.20});
      }
      for(const sign of region?.streetFixtures?.signs??[]){
        pedObstacles.push({x:sign.origin[0],z:sign.origin[2],r:0.18});
      }
      for(const [tx,tz] of region?.trees??[]){
        pedObstacles.push({x:tx,z:tz,r:0.42});
      }
      this.capeTraffic?.setPedestrianObstacles(pedObstacles);
      // Start Humans API v3.0 immediately in parallel (non-blocking, same pattern as wildlife)
      const stopsForHumans=region?.streetFixtures?.stops??[];
      void createHumansV3Renderer(scene,benchesForHumans,stopsForHumans,this.quality.tier,()=>current()&&!this.disposed)
        .then(ctrl=>{
          if(ctrl&&current()&&!this.disposed){
            this.humansV3=ctrl;
            ctrl.setTime(this.time);
            ctrl.setSolar(this.waterSolar);
            ctrl.setWind(this.windStrength);
            ctrl.setVisible(this.layers.roads);
            // Register conversing social pairs & standing bus commuters as sidewalk obstacles so walkers go around them!
            const socialObs=ctrl.socialObstacles();
            if(socialObs.length&&this.capeTraffic){
              for(const o of socialObs)pedObstacles.push(o);
              this.capeTraffic.setPedestrianObstacles(pedObstacles);
            }
          }else{
            this.humansV3Failed=true;
            ctrl?.destroy();
          }
        })
        .catch(error=>{
          this.humansV3Failed=true;
          console.warn("Humans API v3.0 unavailable:",error);
        });
      if(streetLife.streetBoxes.length){
        await batch("cube","buildings","#ffffff",streetLife.streetBoxes.map(quayMatrix),streetLife.streetBoxes.map(b=>b.tint),true);
      }
      if(streetLife.interiorBoxes.length){
        const intMesh=await batch("cube","buildings","#ffffff",streetLife.interiorBoxes.map(quayMatrix),streetLife.interiorBoxes.map(b=>b.tint),false);
        if(intMesh)this.capeInteriorBatches.push(this.batches.at(-1)!);
      }
      if(streetLife.interiorGlow.length){
        const glowMesh=await batch("cube","buildings","#ffe5b0",streetLife.interiorGlow.map(quayMatrix),undefined,false);
        if(glowMesh){
          this.capeInteriorBatches.push(this.batches.at(-1)!);
          this.shopInteriorLight=glowMesh.getMaterial() as LampMaterial;
          prepareLampGlow(scene,this.shopInteriorLight,[1,.84,.56]);
          this.shopInteriorLight.setEmissive(this.time==="night"?3.4:this.time==="dusk"?1.9:.45);
        }
      }
      if(this.capeInteriorBatches.length){
        this.capeInteriorCenter=region?.settlements?.find(s=>s.id==="cape")?.center;
      }
      if(streetLife.parkedCars.length){
        const byKind=new Map<VehicleKind,{matrices:Float32Array[];paints:string[]}>();
        for(const car of streetLife.parkedCars){
          let group=byKind.get(car.kind);
          if(!group){group={matrices:[],paints:[]};byKind.set(car.kind,group);}
          group.matrices.push(car.matrix);
          group.paints.push(car.paint);
        }
        await runOrDefer(false, async()=>{
          for(const [kind,group] of byKind){
            if(!current()||this.disposed)return;
            await vehicles.createModelBatch(kind,VEHICLE_SEEDS[kind][0],{
              matrices:group.matrices,
              paints:group.paints,
              castShadows:true,
              animateWheels:false,
              lights:false,
              lod:"mid",
            });
          }
        }, 1);
      }
    }
    const videoScreens=createCityVideoScreens(world,scene.getEngine().getDevice(),scene);
    this.videoScreens=videoScreens;
    if(videoScreens){
      this.signTextures.push(videoScreens.texture);
      const vsMesh=await batch(surfaceGeometry(videoScreens.mesh,false),"roads","#ffffff",undefined,undefined,true);
      if(vsMesh){videoScreens.apply(vsMesh);videoScreens.setTime(this.time);}
    }
    const panels=[...furniture.filter(isSignPanel),...citySignPanels(fixtures),...ads.panels];
    for(const page of signPages(panels,scene.getEngine().getDevice())){
      this.signTextures.push(page.texture);
      if(page.emission)this.signTextures.push(page.emission);
      const mesh=await batch(surfaceGeometry(page.mesh,false),"roads","#ffffff",undefined,undefined,true);
      if(mesh){
        page.apply(mesh);
        if(page.adBacklit){
          const mat=mesh.getMaterial() as {setEmissive?(n:number):void};
          if(mat.setEmissive){
            mat.setEmissive(this.time==="night"?.95:this.time==="day"?.08:.55);
            this.adSignMaterials.push(mat as {setEmissive(n:number):void});
          }
        }
      }
    }
    const decoration: BuildingPart[] = [...furniture.filter(p=>!isSignPanel(p)&&!separateLenses.has(p)),...ads.frames,...(videoScreens?.frames??[])];
    for (const wall of world.retainingWalls) {
      const dx = wall.end[0] - wall.start[0],
        dz = wall.end[1] - wall.start[1];
      decoration.push({
        id: wall.id,
        kind: "foundation",
        variant: 0,
        size: [Math.hypot(dx, dz), wall.top - wall.bottom, wall.thickness],
        center: [
          (wall.start[0] + wall.end[0]) / 2,
          (wall.top + wall.bottom) / 2,
          (wall.start[1] + wall.end[1]) / 2,
        ],
        yaw: Math.atan2(dz, dx),
        tint: "#9c9c8c",
      });
    }
    for (const p of world.parcels.filter(
      (p) => p.validation.accepted && p.use === "green",
    )) {
      const o = p.coordinates.origin;
      for (const z of [-5, 5]) {
        const c = transform([0, 0, z], o, p.coordinates.yaw);
        c[1] = t.surface(c[0], c[2]) + 0.48;
        const top = c[1], direction = Math.sign(z);
        function timber(id:string, dx:number, dy:number, dz:number, size:[number,number,number], tint:string) {
          const centre=transform([dx,0,z+dz*direction],o,p.coordinates.yaw);
          centre[1]=top+dy;
          decoration.push({id,kind:"paving",center:centre,size,yaw:-p.coordinates.yaw,variant:0,tint});
        }
        for (const dz of [-0.18,0,0.18]) timber("seat",0,0,dz,[2,0.055,0.155],"#99724f");
        for (const dy of [0.27,0.44]) timber("backrest",0,dy,0.24,[2,0.12,0.055],"#956c49");
        for (const x of [-0.78,0.78]) {
          for (const dz of [-0.19,0.22]) {
            const foot=transform([x,0,z+dz*direction],o,p.coordinates.yaw);
            const bottom=t.surface(foot[0],foot[2])-0.035;
            const high=top+(dz>0?0.49:0);
            timber("support",x,(bottom+high)/2-top,dz,[0.075,high-bottom,0.075],"#49544a");
          }
        }
      }

    }

    const roadFurnitureMs=performance.now()-roadFurnitureStarted;
    performance.mark("obala-pavement-prepare",{detail:{terrainMergeMs,terrainLodMs,terrainGraphicsMs,streetsMs,waterMs,roadFurnitureMs}});
    report?.({task:"pavement",done:true,detail:startupBreakdown({
      "Spajanje terena":terrainMergeMs,"Daleki teren":terrainLodMs,"Mreže i materijali terena":terrainGraphicsMs,
      "Ulice i pruge":streetsMs,"Voda":waterMs,"Oprema":roadFurnitureMs,
    })});
    report?.({task:"city",detail:"Geometrija fasada, materijali i staklo"});
    if(world.region) {
      this.urbanOccluder=new UrbanOccluder(world.region);
      const device=this.reflectionDevice=scene.getEngine().getDevice();
      const ground=new ReflectionGround(t,surfaces);
      this.facadeProbe=reflectionUrl?await tryBakedReflection(reflectionUrl,
        packet=>{
          if(preparedGround)void loadReflectionGround(reflectionUrl,packet.groundUrl,ground);
          return uploadBakedCityReflection(device,world.region!,packet.field,packet.volumes,avenueActive);
        }):undefined;
      if(!current()){this.destroy();return false;}
      this.facadeProbe??=await cityReflection(device,world.region,t);
      if(!current()){this.destroy();return false;}
      const probe=this.facadeProbe.createView();cab?.coat(probe);
      this.localReflections=new LocalReflections(ground);
      // Feed street billboards, Citylight totems, and lamp heads into local glass reflections.
      const adPalette:readonly [number,number,number][]=[
        [.22,.74,.96],[.98,.58,.24],[.34,.88,.54],[.92,.36,.68],[.96,.82,.34],[.48,.62,.98],
      ];
      const propVolumes:{center:V3;half:V3;yaw:number;color:readonly number[];glow?:number}[]=[];
      for(const [idx,panel] of ads.panels.entries()){
        if(panel.signFace.kind==="billboard"||panel.signFace.kind==="citylight"){
          propVolumes.push({
            center:panel.center,
            half:[panel.size[0]*.5,panel.size[1]*.5,Math.max(.18,panel.size[2]*.5)],
            yaw:panel.yaw??0,
            color:adPalette[idx%adPalette.length],
            glow:.82,
          });
        }
      }
      for(const lamp of lamps){
        propVolumes.push({
          center:lamp.head,
          half:[.36,.12,.36],
          yaw:lamp.yaw,
          color:[1.0,.86,.56],
          glow:1.0,
        });
      }
      this.localReflections.setCityProps(propVolumes);
      this.vehicleMaterials?.setReflection(probe);
      const windows=windowAtlas(scene.getEngine().getDevice());
      this.curtainAtlases.set("street-glazing",windows);
      const townGlass=this.townGlass=new TownGlass(scene,hotel?.glassRegion??world.region,(mesh,insideWindow)=>{
        facadeGlassTrial?.track(mesh,"entry-glazing");
        const material=mesh.getMaterial() as {setRoughness(v:number):void;setMetallic(v:number):void;setEmissiveTexture(v:GPUTextureView):void;
          setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void};
        material.setRoughness(facadeRoughness);material.setMetallic(insideWindow?.1215:.121);material.setEmissiveTexture(probe);
        material.setAlbedoTexture(windows.view);material.setTextureSampler(windows.sampler);
        (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
      },hotel?.solidRegion??world.region);
      this.updateTown=await townRenderer(hotel?.solidRegion??world.region,async(shape,finish,capacity,geometry)=>{
        // Scanned masonry geometry already has an aperiodic color field and
        // balcony contact in its vertices. Apply the field to plain skins too.
        const bakedSurface=geometry&&!shape.startsWith("contact-box-");
        const finishedGeometry=bakedSurface&&finish===proceduralFacadeFinish&&!("tangents" in geometry)?facadeWeathering(geometry):geometry;
        const castsShadow=finish!=="door-glazing"&&finish!=="window-sashes"&&finish!=="interior-lining"&&finish!=="entry-leaves";
        const needsNormalMap=finish===proceduralFacadeFinish||finish==="roof"||finish.startsWith("roof:");
        const rawGeom=finishedGeometry??(shape==="cube"?"cube":prismGeometry(shape as NonNullable<BuildingPart["shape"]>));
        const mesh=await batch(rawGeom==="cube"?"cube":surfaceGeometry(rawGeom,needsNormalMap),
          "buildings","#ffffff",[],undefined,castsShadow,true,capacity);
        if(!mesh)return;
        facadeGlassTrial?.track(mesh,finish);
        if(finish==="skyline-bays"){
          applySurface(mesh,{color:"#ffffff",metallic:.129,roughness:facadeRoughness});
          let atlas=this.curtainAtlases.get(finish);
          if(!atlas){atlas=bayCoverageAtlas(device);this.curtainAtlases.set(finish,atlas);}
          const mat=mesh.getMaterial() as {setAOTexture(v:GPUTextureView):void;setEmissiveTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void};
          mat.setAOTexture(atlas.view);mat.setTextureSampler(atlas.sampler);mat.setEmissiveTexture(probe);
          (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
        }else if(finish===curtainFinish || finish===landmarkFinish || finish==="street-glazing"){
          let atlas=this.curtainAtlases.get(finish);
          if(!atlas){
            atlas=curtainAtlas(scene.getEngine().getDevice(),finish===landmarkFinish);
            this.curtainAtlases.set(finish,atlas);
          }
          applySurface(mesh,{color:"#ffffff",metallic:finish===curtainFinish?.126:finish===landmarkFinish?.127:.122,roughness:facadeRoughness});
          const mat=mesh.getMaterial() as {setEmissiveTexture(v:GPUTextureView):void;setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void};
          mat.setEmissiveTexture(probe);mat.setAlbedoTexture(atlas.view);mat.setTextureSampler(atlas.sampler);
          (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
        }else if(finish===proceduralFacadeFinish){
          mineral(mesh,!!bakedSurface);
        }else if(finish==="window-sashes" || finish==="entry-leaves" || finish==="interior-lining"){
          const matte=finish==="interior-lining";
          applySurface(mesh,{color:"#ffffff",metallic:finish==="window-sashes"?.28:0,roughness:matte?.87:.48});
        }else if(finish==="glass" || finish==="door-glazing" || finish==="villa-glazing" || finish==="metal"){
          const metallic=finish==="metal"?.48:finish==="villa-glazing"?.124:geometry?.indices?.length ? .12:.123;
          applySurface(mesh,{color:"#ffffff",metallic,roughness:finish==="metal"?.34:facadeRoughness});
          if(finish!=="metal"){
            (mesh.getMaterial() as {setEmissiveTexture(v:GPUTextureView):void}).setEmissiveTexture(probe);
            (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
          }
        }else if(finish==="roof"){
          materials.finishes.apply(mesh,"utilityFloor");
        }else if(finish.startsWith("roof:")){
          const exterior=await materials.forExterior("roof",finish.slice(5));
          exterior.apply(mesh,"roof",true);
        }
        return this.batches.at(-1);
      },b=>b.mesh.setInstanceCount(this.visibleCount(b)),(ids,enclosed)=>townGlass.update(ids,enclosed),
      task=>{void runOrDefer(false, task, 0);},{
        nearFadeStart:this.quality.townNearFadeStart,
        nearFadeEnd:this.quality.townNearFadeEnd,
        middleFadeStart:this.quality.townMiddleFadeStart,
        middleFadeEnd:this.quality.townMiddleFadeEnd,
        shadowFar:this.quality.shadowFar,
      });
    }
    report?.({task:"city",done:true});
    report?.({task:"plants",detail:"LOD stabala i pokrivač tla"});
    const species=new Map<Plant["kind"],Plant[]>(),plantCells=new Map<Plant["kind"],ReturnType<typeof groundPlantCells>>();
    const soilSites=await streamWork(groundSiteIndex(world,allRocks,landscape.fields.blocks),yieldFrame),soil=soilWeights(cover);
    const streetPlants=quayStreetCanopy(world.region,plants);
    const avenuePlants=avenueActive?avenueCanopy(world.region,streetPlants):streetPlants;
    const cityPlants=cityActive?avenueRows(world.region,cityCanopy(world.region,avenuePlants),surfaces.gardens):avenuePlants;
    if(this.capeTraffic && pedObstacles.length){
      // Also include all planted boulevard/sidewalk trees (real trunk radius ~0.44 m)
      for(const plant of cityPlants){
        if(isTree(plant.kind))pedObstacles.push({x:plant.origin[0],z:plant.origin[2],r:0.44});
      }
      this.capeTraffic.setPedestrianObstacles(pedObstacles);
    }
    for(const plant of cityPlants){
      if(!isTree(plant.kind) && !plant.plantedMedian){
        const [x,y,z]=plant.origin,kind=plant.kind;
        const radius=plant.scale*(kind==="grass"?.9:isShrub(kind)?.86:.59);
        const bed=soilSites.bed(x,z,radius);
        if(!soilSites.clear(x,z,y,radius,plant.scale,bed))continue;
        const weights=soil(x,z);
        if(!bed && (weights.rock>.32 || weights.sand>.41))continue;
      }
      const group=species.get(plant.kind);
      if(group)group.push(plant);else species.set(plant.kind,[plant]);
    }
    for(const plant of gardens.plants){
      const group=species.get(plant.kind);
      if(group)group.push(plant);else species.set(plant.kind,[plant]);
    }
    if(this.localReflections)this.localReflections.setTrees([...species.values()].flatMap(group=>isTree(group[0].kind)?group:[]));
    const bindWind=(mesh:InstancedMesh,amplitude:number,profile:number,wind=this.windMaterials)=>{
      const material=mesh.getMaterial() as {setGpuInstanceAnimation(mode:number,speed:number):void;setWindSwayMaxRadians(value:number):void};
      // All plants use one clock. The spare animation parameter identifies their response.
      material.setGpuInstanceAnimation(2,profile);
      material.setWindSwayMaxRadians(amplitude*this.windStrength);
      wind.push({amplitude,setWindSwayMaxRadians:value=>material.setWindSwayMaxRadians(value)});
    };
    const treesBinding=await treesBindingPromise;
    const plantedKinds=new Set(species.keys());
    const getModels=async(season:Season)=>{
      const models=await plantModels(treesBinding?.api,season,plantedKinds);
      if(!treesBinding)return models;
      try {await retryAsset(()=>prepareTreesSurfaces(treesBinding.materials,models));return models;}
      catch(error){
        console.warn("Trees API textures unavailable, using native plants",error);
        return plantModels(undefined,season);
      }
    };
    const models=await getModels(this.season);
    const passages=cityActive?protectedStreets(world.region,this.capeTraffic?.pedestrians?.routes,hotel):undefined;
    const isWoody=(kind:Plant["kind"])=>isTree(kind)||isShrub(kind);
    const buildWoody=async(models:Awaited<ReturnType<typeof getModels>>,active:()=>boolean)=>{
      const walking=passages?new WalkingTrees():undefined;
      const planting=walking?walking.select(species,models,passages!,isTree):species;
      const batches:Batch[]=[],wind:typeof this.windMaterials=[];
      const forests=new Map<Plant["kind"],ForestLod>();
      let committed=false;
      try{
        for(const model of models){
          if(!active() || !current() || this.disposed)return false;
          if(!isWoody(model.kind))continue;
          const selected=planting.get(model.kind);
          if(!selected?.length)continue;
          const far=model.far || model.texture==="crown";
          const castsShadow=!far && model.texture!=="trees-blossom" && !(model.middle && isShrub(model.kind));
          const mesh=await batch(far?surfaceGeometry(model.mesh,false):model.mesh,"vegetation","#ffffff",[],undefined,castsShadow,true,selected.length,batches);
          if(!mesh || !active() || !current() || this.disposed)return false;
          if(model.texture)materials.applyPlant(mesh,model.texture,treesBinding?.materials,model.treesFinish);
          let forest=forests.get(model.kind);
          if(!forest){forest=new ForestLod(selected,isShrub(model.kind),hasDetailedTreeCrown(model.kind));forests.set(model.kind,forest);}
          const group=batches.at(-1)!;
          const instance=mesh as unknown as {setInstanceColor(i:number,r:number,g:number,b:number,a:number):void};
          const [red,green,blue]=rgb(model.color);
          const tones=forest.tones;
          forest.levels[far?"far":model.middle?"middle":"near"].sinks.push({
            write:(slot,matrix,alpha,id)=>setInstance(mesh,slot,matrix,[red*tones[3*id],green*tones[3*id+1],blue*tones[3*id+2],alpha]),
            tint:(slot,alpha,id)=>instance.setInstanceColor(slot,red*tones[3*id],green*tones[3*id+1],blue*tones[3*id+2],alpha),
            resize:count=>{group.count=count;mesh.setInstanceCount(this.visibleCount(group));}
          });
          if(far)continue;
          const {kind}=model;
          if(kind==="willow")bindWind(mesh,.19,1.5,wind);
          else if(kind==="palm")bindWind(mesh,.18,1.625,wind);
          else if(kind==="fir" || kind==="pine")bindWind(mesh,.084,.75,wind);
          else if(kind==="poplar")bindWind(mesh,.14,1.75,wind);
          else bindWind(mesh,isShrub(kind)?.19:.135,1,wind);
        }
        if(!active() || !current() || this.disposed)return false;
        this.walkingTrees=walking;
        if(walking)this.localReflections?.setTrees(walking.trees);
        this.localReflections?.shapes.setTrees(models);
        const old=new Set(this.woodyBatches);
        this.batches=this.batches.filter(group=>!old.has(group));
        this.batches.push(...batches);
        for(const group of old)group.mesh.destroy();
        this.woodyBatches=batches;this.woodyWind=wind;this.forests=forests;
        for(const item of wind)item.setWindSwayMaxRadians(item.amplitude*this.windStrength);
        this.lastTreeViewportHeight=-1;
        committed=true;
        return true;
      }finally{
        if(!committed)for(const group of batches)group.mesh.destroy();
      }
    };
    if(!await buildWoody(models,current)){this.destroy();return false;}
    this.buildSeason=async(season,active)=>buildWoody(await getModels(season),active);
    const seasonGround=(group:Batch,flowers:boolean)=>{
      const material=group.mesh.getMaterial() as {setAlbedo(r:number,g:number,b:number,a:number):void};
      const update=(season:Season)=>{
        group.seasonHidden=flowers && season==="winter";
        material.setAlbedo(...groundSeasonTint(season,flowers),1);
      };
      this.groundSeason.push(update);update(this.season);
    };
    await runOrDefer(needQuarterNow, async()=>{
      for (const model of models) {
        if(isWoody(model.kind))continue;
        if (!current() || this.disposed) return;
        const selected = species.get(model.kind);
        if (!selected?.length) continue;
        const matrices = selected.map(({origin:[x,y,z],yaw,scale}) => {
          const c=Math.cos(yaw)*scale, s=Math.sin(yaw)*scale;
          return new Float32Array([c,0,-s,0, 0,scale,0,0, s,0,c,0, x,y,z,1]);
        });
        const colors = model.texture === "flower"
          ? selected.map(({origin:[x,,z]}) => ["#ffffff","#ffc7cf","#eacffa"][Math.abs(Math.floor(x/9)+Math.floor(z/9))%3])
          : model.kind === "grass" ? selected.map(({origin:[x,y,z]}) => {
            const dry=islandClimate(x,z,y,t.landscape.wetAt(x,z),t.seed).dry;
            if (model.texture === "trees-foliage") return dry>.55?"#d8c48a":dry>.28?"#e8e4be":"#ffffff";
            return dry>.55?"#b59a59":dry>.28?"#9a985f":"#738050";
          }) : undefined;
        const variable = model.kind === "fern" || model.kind === "grass" || model.kind === "daisies" || model.kind === "gardenBed" || model.kind === "reeds";
        let cells=plantCells.get(model.kind);
        if(variable && !cells){cells=groundPlantCells(selected);plantCells.set(model.kind,cells);}
        const capacity=cells?.capacity??selected.length;
        const mesh = await batch(surfaceGeometry(model.mesh,false),"vegetation",model.color,matrices,colors,false,variable,capacity);
        if (mesh) {
          if (model.texture) materials.applyPlant(mesh,model.texture,treesBinding?.materials,model.treesFinish);
          const group=this.batches.at(-1)!;
          seasonGround(group,model.texture==="flower");
          if (cells) this.vegetationViews.push({
            batch:this.batches[this.batches.length-1], plants:selected, cells, matrices,
            tints:selected.map((_,i)=>rgb(colors?.[i] ?? model.color)),
            slots:new Int32Array(capacity).fill(-1), heights:new Float32Array(capacity),
          });
          if(model.kind==="grass")bindWind(mesh,.35,1.25);
          else bindWind(mesh,.32,2);
        }
      }
    }, 2);
    const fern=models.find(model=>model.kind==="fern");
    if(fern){
      await runOrDefer(needQuarterNow, async()=>{
        const sinks:Partial<Record<GroundSpecies|"blades"|"far",FloraSink>>={};
        const shapes={grass:meadowBlades(192,1,"base"),blades:meadowBlades(192,1,"detail"),far:meadowBlades(192,1,"far"),fern:fern.mesh,flowers:meadowFlowers()};
        for(const kind of ["grass","fern","blades","flowers","far"] as const){
          const mesh=await batch(surfaceGeometry(shapes[kind],false),"vegetation","#ffffff",[],undefined,false,true,kind==="far"?farFloraCapacity:floraCapacity);
          if(!mesh)continue;
          const group=this.batches.at(-1)!;
          if(kind==="flowers")materials.applyPlant(mesh,"flower");
          seasonGround(group,kind==="flowers");
          sinks[kind]={
            write:(index,matrix,color)=>setInstance(mesh,index,matrix,color),
            resize:count=>{group.count=count;mesh.setInstanceCount(this.visibleCount(group));}
          };
          const grass=kind==="grass" || kind==="blades" || kind==="far";
          bindWind(mesh,grass?.35:.32,grass?1.25:2);
        }
        if(sinks.grass && sinks.fern && sinks.flowers){
          const field=groundFlora(world,t,cover,soilSites,floraHeightRange(tiles)),targets={grass:sinks.grass,fern:sinks.fern,flowers:sinks.flowers};
          this.updateUnderstorey=(eye,focal,outside)=>{
            // An aerial camera over a valley can still see nearby hillside grass.
            // Use the actual highest terrain vertex in each reachable sector.
            const aerial=eye[1]>this.seaLevel+farMeadowRadius && !this.groundBounds.some(tile=>
              eye[1]-tile.top<=farMeadowRadius+2 && Math.abs(eye[0]-tile.x)<=tile.halfSpan+farMeadowRadius &&
              Math.abs(eye[2]-tile.z)<=tile.halfSpan+farMeadowRadius);
            field(eye,targets,sinks.blades,focal,outside,sinks.far,aerial);
          };
        }
      });
    }
    const groups = new Map<string, BuildingPart[]>();
    for (const p of decoration) {
      const key = p.shape ?? "cube";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    for (const [shape, parts] of groups) {
      await batch(
        shape === "cube"
          ? "cube"
          : surfaceGeometry(prismGeometry(shape as NonNullable<BuildingPart["shape"]>), false),
        "buildings",
        "#ddd6bf",
        parts.map((p) => partMatrix(p, 0)),
        parts.map((p) => p.tint ?? surface(p.kind, "warm", p).color),
      );
    }
    await runOrDefer(needQuarterNow, async()=>{
      if (fences.length)
        await batch(
          "cube",
          "fences",
          "#a68b64",
          fences.map((p) => partMatrix(p, 0)),
          fences.map((p) => p.tint!),
        );
      // Exterior faces retain their original UVs and material bindings at every distance.
      // Only the transparent windows need an inexpensive opaque substitute in the overview.
      const distantFinishes=new Set<string>();
      for(const shell of prepared.shells) {
        if(!shell.geometry.indices.length)continue; // Keep the original batch if the compiler hit its memory budget.
        const mineralWall=shell.role==="facade";
        const mesh=await batch(shell.geometry,"buildings",
          mineralWall?facadeColor(shell.textureId):"#ffffff");
        if(!mesh)continue;
        if(mineralWall)mineral(mesh,false);
        else (await materials.forExterior("roof",shell.textureId)).apply(mesh,"roof");
        this.batches.at(-1)!.quarter="far";
        distantFinishes.add(shell.textureId);
      }
      if(prepared.panes.length) {
        const lit=new Set(prepared.litRooms.map(p=>p.id));
        for(const occupied of [false,true]){
          const panes=prepared.panes.filter(p=>lit.has(p.id)===occupied);
          if(!panes.length)continue;
          const windows=await batch("cube","buildings","#68818b",panes.map(p=>partMatrix(p,0)),undefined,false);
          if(!windows)continue;
          this.batches.at(-1)!.quarter="far";
          if(occupied){
            this.distantRoomLight=windows.getMaterial() as LampMaterial;
            prepareLampGlow(scene,this.distantRoomLight,[1,.64,.31]);
          }
        }
      }
      for (const group of prepared.groups) {
        if (!current() || this.disposed) return;
        const sample = group.parts[0],
          joinery =
            group.role === "joinery" ||
            sample.joineryKind === "door" ||
            sample.joineryKind === "sash";
        const appearance = sample.joineryKind === "door" ? joinerySurface("wood") : joinery
          ? joinerySurface("plastic")
          : surface(sample.joineryKind ?? sample.kind, "warm");
        const mineralWall=group.role==="facade"&&group.textureId!==undefined;
        const finishes = group.textureId && group.role === "roof"
          ? await materials.forExterior("roof", group.textureId)
          : materials.finishes;
        const neutral =
          group.role === "interior" ||
          (!joinery && finishes.active(group.role));
        // A section uses a shorter instance range in the same material batch.
        const retained = group.parts.filter(p => !p.hideInBasementSection);
        const parts = [...retained, ...group.parts.filter(p => p.hideInBasementSection)];
        const mesh = await batch(
          group.geometry === "cube" ? "cube" : surfaceGeometry(group.geometry, !joinery),
          "buildings",
          "#ffffff",
          parts.map(p => entryPose(p,0)),
          parts.map((p) =>
            mineralWall ? facadeColor(group.textureId!) : neutral
              ? "#ffffff"
              : p.joineryKind ? (p.tint ?? appearance.color) : joinery
                ? appearance.color
                : surface(
                    p.joineryKind ?? p.kind,
                    "warm",
                    p.joineryKind ? undefined : p,
                  ).color,
          ),
          group.role !== "interior",
        );
        if (mesh) {
          const buildingBatch=this.batches.at(-1)!;
          for (const [index,part] of parts.entries()) {
            if(!part.entryHinge)continue;
            const leaf=this.entranceLeaves.get(part.entryHinge)??{fraction:0,pieces:[]};
            leaf.pieces.push({part,mesh,index});
            this.entranceLeaves.set(part.entryHinge,leaf);
          }
          const distantEntry = sample.entryHinge && sample.id.endsWith(":panel");
          const nearOnly = group.textureId ? distantFinishes.has(group.textureId)
            : !distantEntry && !["timber","joinery","terrace"].includes(group.role ?? "");
          if(nearOnly)buildingBatch.quarter="near";
          buildingBatch.sectionCount=retained.length;
          if(group.indoorBuilding!==undefined){
            const owner=world.buildings[group.indoorBuilding];
            buildingBatch.indoor=owner;
            const batches=this.houseInteriors.get(owner);
            if(batches)batches.push(buildingBatch);else this.houseInteriors.set(owner,[buildingBatch]);
          }
          applySurface(
            mesh,
            group.role === "interior"
              ? { color: "#ffffff", roughness: 0.9, metallic: 0 }
              : appearance,
          );
          if(mineralWall)mineral(mesh,false);
          else if(group.role==="interior")this.interiorMeshes.push(mesh);
          else finishes.apply(mesh, group.role, !joinery);
        }
      }
      let interiorLoaded=false;
      this.loadInteriorMaterials=()=>{
        if(interiorLoaded||!this.interiorMeshes.length)return;
        interiorLoaded=true;
        void materials.ensureInterior().then(()=>{
          if(!current()||this.disposed)return;
          for(const mesh of this.interiorMeshes)materials.finishes.apply(mesh,"interior",true);
        }).catch(()=>{interiorLoaded=false;});
      };
      // Sort transparent surfaces per wall plane, with a local origin for depth sorting.
      for (const p of prepared.glass) {
        if (!current() || this.disposed) return;
        const builder = scene.add
          .meshFromGeometryData(surfaceGeometry(p.mesh,false))
          .setMaterialPreset("ClearGlass")
          .castShadows(false)
          .name(p.name);
        builder.skipCooperativeYield?.();
        const pane = await builder.build();
        if (!current() || this.disposed) { pane.destroy(); return; }
        const glass=pane.getMaterial() as {setAlbedo(r:number,g:number,b:number,a:number):void;setRoughness(n:number):void;setIOR(n:number):void;setTransmission(n:number):void};
        glass.setAlbedo(.77,.86,.9,.18);glass.setRoughness(.115);glass.setIOR(1.5);glass.setTransmission(.88);
        this.panes.push(pane);
        facadeGlassTrial?.track(pane,"glass");
        if (p.hidden) this.hiddenSectionPanes.add(pane);
        this.glassTriangles += p.mesh.indices.length/3;
        if (!p.hidden) this.sectionGlassTriangles += p.mesh.indices.length/3;
        (pane as unknown as { renderInMainPass: boolean }).renderInMainPass =
          false;
        const pose = pane.transform as unknown as {
          setPosition(x: number, y: number, z: number): void;
        };
        pose.setPosition(...p.center);

        await yieldFrame();
      }
    });
    if (!current()) {
      this.destroy();
      return false;
    }
    return true;
  }
  show() {
    this.updateFieldWind();
    this.water?.show(this.layers.water);
    this.humansV3?.setVisible(this.layers.roads);
    this.townGlass?.show(this.layers.buildings);
    if (this.layers.section) this.loadInteriorMaterials?.();
    if (this.layers.slope && this.loadSlopes) {
      const load = this.loadSlopes;
      this.loadSlopes = undefined;
      void load().catch(error => console.warn("Slope overlay unavailable",error));
    }
    for (const pane of this.panes)
      (pane as unknown as { renderInMainPass: boolean }).renderInMainPass =
        this.layers.buildings && (this.quarterNear || this.layers.section) && !(this.layers.section && this.hiddenSectionPanes.has(pane));
    for (const b of this.batches) b.mesh.setInstanceCount(this.visibleCount(b));
  }
  private updateHouseInteriors(eye:ArrayLike<number>,walking:boolean){
    let occupied:BuildingOutput|undefined;
    if(walking){
      for(const house of this.houseInteriors.keys()){
        const {min,max}=house.bounds,[x,y,z]=[eye[0],eye[1],eye[2]];
        if(x<min[0]||x>max[0]||y<min[1]||y>max[1]||z<min[2]||z>max[2])continue;
        if(inside([x,z],house.footprint)||house.wings.some(wing=>inside([x,z],wing))){occupied=house;break;}
      }
    }
    if(occupied===this.occupiedHouse)return;
    const previous=this.occupiedHouse;
    this.occupiedHouse=occupied;
    if(occupied)this.loadInteriorMaterials?.();
    for(const house of [previous,occupied]){
      if(house)for(const batch of this.houseInteriors.get(house)!)batch.mesh.setInstanceCount(this.visibleCount(batch));
    }
  }
  private visibleCount(b: Batch) {
    if(this.staging || b.seasonHidden)return 0;
    if(b.streetBed && this.layers.roads)return 0;
    if(b.culled || (b.quarter && (b.quarter==="near")!==(this.quarterNear || this.layers.section))) return 0;
    if(b.indoor && b.indoor!==this.occupiedHouse && !this.layers.section)return 0;
    if(b.afterDark && this.time==="day") return 0;
    if(b.submerged && this.aboveSea && this.layers.water)return 0;
    if (b.layer === "slope" && !this.slopeReady) return 0;
    if (!this.layers[b.layer] || (b.layer === "terrain" && this.layers.slope && this.slopeReady)) return 0;
    return this.layers.section ? (b.sectionCount ?? b.count) : b.count;
  }
  stats() {
    const visible = this.batches.filter(b => this.visibleCount(b) > 0);
    const showGlass=this.layers.buildings && (this.quarterNear || this.layers.section);
    const townGlass=this.townGlass?.stats()??{batches:0,triangles:0};
    const humansV3=this.humansV3?.stats()??{characters:0,draws:0,triangles:0};
    const panes = showGlass ? this.panes.length - (this.layers.section ? this.hiddenSectionPanes.size : 0) : 0;
    return {
      staticWater: this.layers.water && !this.water,
      batches: visible.length + panes + townGlass.batches + (this.layers.water?this.water?.batches??0:0) + (humansV3.draws?1:0),
      triangles: townGlass.triangles+humansV3.triangles+(this.layers.water?this.water?.triangles??0:0)+visible.reduce(
        (s, b) => s + b.triangles * this.visibleCount(b),
        showGlass ? (this.layers.section ? this.sectionGlassTriangles : this.glassTriangles) : 0,
      ),
      instances: townGlass.batches+humansV3.characters+visible.reduce((sum,b)=>sum+this.visibleCount(b),panes+Number(!!this.water && this.layers.water)),
    };
  }
  destroy() {
    this.disposed = true;
    this.deferredTasks = [];
    this.townGlass?.destroy();
    this.water?.destroy();this.water=undefined;
    this.loadSlopes = undefined;
    this.groundDetail?.destroy();
    this.facadeProbe?.destroy();this.facadeProbe=undefined;
    this.localReflections=undefined;this.gatherReflections=undefined;this.reflectionDevice=undefined;
    this.facadeMaterial?.release();this.facadeMaterial=undefined;
    this.sidewalkMaterial?.release();this.sidewalkMaterial=undefined;
    this.vehicleMaterials?.destroy();this.vehicleMaterials=undefined;
    this.vehicles?.destroy();this.vehicles=undefined;
    this.headlampSources=[];
    this.headlampScratch.length=0;
    this.lamps=[];
    this.palmLamp?.destroy();this.palmLamp=undefined;
    for(const atlas of this.curtainAtlases.values())atlas.texture.destroy();this.curtainAtlases.clear();
    this.updateCityFixtures=undefined;
    this.hotelLamp?.destroy();this.hotelLamp=undefined;
    this.updateCapeTraffic=undefined;
    this.updateHumansV3=undefined;
    this.humansV3Failed=false;
    this.wildlife?.destroy();this.wildlife=undefined;this.lastWildlifeTime=0;
    this.capeTraffic=undefined;
    this.humansV3?.destroy();this.humansV3=undefined;
    this.driverSamples.length=0;this.driverPool.length=0;this.driverMatrixPool.length=0;
    this.updateMotorwayTraffic=undefined;
    this.motorwayTraffic=undefined;
    this.onMotorwayReady=undefined;
    for(const texture of this.signTextures)texture.destroy();
    this.signTextures=[];
    this.adSignMaterials=[];
    this.transitLenses=[];
    this.shopInteriorLight=undefined;
    this.urbanOccluder=undefined;
    this.capeInteriorBatches=[];
    this.capeInteriorCenter=undefined;
    this.streetLifeColliders=[];
    this.videoScreens?.destroy();
    this.videoScreens=undefined;
    this.streetLights?.destroy();for(const texture of this.spillMaps) texture.destroy();
    this.spillMaps=[];
    this.tunnelIllumination?.destroy();this.boreMaterials?.destroy();
    this.motorwayFence?.destroy();
    this.trackbed?.destroy();
    this.motorwaySurface?.destroy();
    for (const b of this.batches) {
      (b.mesh as InstancedMesh & {obalaReleasePavement?:()=>void}).obalaReleasePavement?.();
      terrainDetailTrial?.release(b.mesh);
      b.mesh.destroy();
    }
    this.batches = [];
    for (const pane of this.panes) pane.destroy();
    this.panes = [];
    this.hiddenSectionPanes.clear();
    this.entranceLeaves.clear();
    this.houseInteriors.clear();this.occupiedHouse=undefined;
    this.interiorMeshes=[];this.loadInteriorMaterials=undefined;this.loadStreetSpill=undefined;
    this.landscape?.destroy();
    this.landscape=undefined;
    this.windMaterials=[];this.woodyBatches=[];this.woodyWind=[];this.buildSeason=undefined;this.groundSeason=[];this.updateUnderstorey=undefined;
    this.vegetationViews=[];this.rockViews=[];this.pavementBounds=[];this.groundBounds=[];this.forests.clear();
  }
}
