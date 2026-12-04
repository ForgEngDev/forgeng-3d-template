import {isSignPanel} from "./motorwaySign.ts";
import {lakeWaterTag} from "./lakeBasin.ts";
import {signPages} from "./motorwaySignAtlas.ts";
import {streamWork} from "./workSlices.ts";
import {surfaceGeometry} from "./renderGeometry.ts";
import {metroTrain} from "./metroTrain.ts";
import {motorwayFenceMaterial} from "./motorwayFenceMaterial.ts";
import {regionalTrackbedMaterial} from "./regionalTrackbedMaterial.ts";
import type {motorwayAsphalt} from "./motorwayAsphalt.ts";
import {ferryPose} from "./bayFerry.ts";
import {cityBusLines,harborBusService} from "./harborBus.ts";
import {capeTrafficService} from "./capeTraffic.ts";
import {crossingWalkerMesh,drawCrossingWalker} from "./crossingWalkerModel.ts";
import {walkFromGrid,type CityWalkGrid} from "./cityWalkGrid.ts";
import {createVehicleMaterials,vehicleFinishUv} from "./vehicleMaterials.ts";
import type {RoadLightSolids} from "./headlampOcclusion.ts";
import {
  createObalaVehicleAdapter,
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
import {airportAircraftMatrix,airportFlightPose} from "./islandAirService.ts";
import {cityReflection,facadeRoughness,uploadCityReflection} from "./cityReflection.ts";
import {tryBakedReflection} from "./reflectionPacket.ts";
import {TownGlass} from "./townGlass.ts";
import {windowAtlas} from "./windowAtlas.ts";
import {buildCityFixtureRenderer} from "./cityFixtureRenderer.ts";
import {signalColor} from "./cityStreetFixtures.ts";
import {riverStones} from "./riverStones.ts";
import waterShader from "./islandWater.wgsl?raw";
import {createIslandWater,type WaterMesh} from "./islandWater.ts";
import {curtainAtlas,curtainFinish,landmarkFinish} from "./curtainAtlas.ts";
import {acquireFacadeMaterial,facadeWeathering,proceduralFacadeFinish,sidewalkConcreteColor} from "./proceduralFacade.ts";
import {sidewalkGuardColor} from "./sidewalkGuards.ts";
import {palmFacadeParcel,palmFacadePoint} from "./palmFacadeSite.ts";
import {terrainContact} from "./terrainContact.ts";
import { groundFlora, floraHeightRange, floraCapacity, farFloraCapacity, farMeadowRadius, type FloraSink, type GroundSpecies } from "./groundFlora.ts";
import {groundSiteIndex,soilWeights} from "./groundSites.ts";
import {islandClimate} from "./habitat.ts";
import { meadowBlades } from "./meadowModel.ts";
import {groundPlantCells} from "./groundPlantCells.ts";
import {exteriorVisibleFrom,pavementDetailWidth,subpixelPavement,type PackedSurfaces} from "./surfacePatches.ts";
import {rockShapes,rockMatrix,rockfallBounds,type Outcrop} from "./outcrops.ts";
import { ForestLod, treeLodViewportScale } from "./forestLod.ts";
import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import { townRenderer } from "./townRenderer.ts";
import type { Scene, SceneCamera, InstancedMesh, GeometryData, StandardMesh, SpotLight } from "forgeng";
import type { World, EntryHinge, WorldBuildingPart, V3, XZ } from "./contracts.ts";
import {drapeGeometry} from "./windowDrapes.ts";
import {entryPose,entryOpenFraction} from "./entryDoors.ts";
import { EAST, NORTH, SOUTH, Terrain, WEST } from "./terrain.ts";
import { GroundDetail } from "./groundDetail.ts";
import {planBlockGround} from "./blockGround.ts";
import {daylight,terrainInShadowWindow} from "./sunlight.ts";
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
import { seedOf, segment, transform } from "./math.ts";
import { neighborhoodMaterials } from "./neighborhoodMaterials.ts";
import {civicPavers,facadeColor} from "./exteriorMaterials.ts";
import type { NeighborhoodFinishes } from "./buildingFinishes.ts";
import { meadowFlowers, plantModels } from "./plantModels.ts";
import {hasDetailedTreeCrown,loadTreesBinding,prepareTreesSurfaces} from "./treesAdapter.ts";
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
}
const IDENTITY = new Float32Array([
  1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
]);
const SLOPES = ["#60996c", "#d3be67", "#d98b4e", "#b9514c"];
export class WorldRenderer {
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
  private streetLights?:StreetLightPool;
  private tunnelIllumination?:TunnelIllumination;
  private boreMaterials?:ReturnType<typeof tunnelMaterials>;
  private updateCityFixtures?: (eye:ArrayLike<number>,seconds:number)=>void;
  private updateTrain?: (seconds:number)=>void;
  railPassenger?:RailPassenger;
  private updateFerry?: (seconds:number)=>void;
  updateCivicLifts?: (travel:CivicLiftTravel)=>void;
  private updateBus?: (seconds:number)=>void;
  private updateCapeTraffic?: (seconds:number,eye:ArrayLike<number>,target:ArrayLike<number>,onFoot:boolean,outside:OutsideSphere)=>void;
  private capeTraffic?:ReturnType<typeof capeTrafficService>;
  motorwayTraffic?:MotorwayTraffic;
  private updateMotorwayTraffic?: (eye:ArrayLike<number>,outside:OutsideSphere,rider?:MotorwayVehicle,showRider?:boolean)=>void;
  private updateAircraft?: (seconds:number)=>void;
  private facadeProbe?:GPUTexture;
  private facadeMaterial?:ReturnType<typeof acquireFacadeMaterial>;
  private sidewalkMaterial?:ReturnType<typeof acquireFacadeMaterial>;
  private vehicleMaterials?:ReturnType<typeof createVehicleMaterials>;
  private vehicles?:ObalaVehicleAdapter;
  private headlampSources:((eye:ArrayLike<number>,outside:OutsideSphere,out:HeadlampCandidate[],rider?:MotorwayVehicle)=>void)[]=[];
  private palmLamp?:{update(eye:ArrayLike<number>,enabled:boolean):void;destroy():void};
  private curtainAtlases=new Map<string,ReturnType<typeof curtainAtlas>>();
  private signTextures:GPUTexture[]=[];
  private spillMaps:GPUTexture[]=[];
  constructor(private readonly waterfrontFinish=true,private season:Season="summer"){}
  private staging=true;
  activate(){this.staging=false;}
  setRoadLightSolids(query:RoadLightSolids){this.vehicles?.setRoadLightSolids(query);}
  setSunDirection(direction:readonly number[]) {
    this.sunDirection=[direction[0],direction[1],direction[2]];
  }
  setTime(time:TimeOfDay) {
    if(this.time===time && this.lastTime===time) return;
    this.time=time;
    this.water?.setTime(time);
    this.lampLens?.setEmissive(time==="day"?0:4);
    for(const lens of this.transitLenses)lens.setEmissive(time==="day"?0:2.8);
    this.porchLens?.setEmissive(time==="day"?0:2.8);
    this.roomLight?.setEmissive(time==="night"?0.85:0.6);
    this.distantRoomLight?.setEmissive(time==="night"?.85:time==="dusk"?.6:0);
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
  private updateTown?: (eye:ArrayLike<number>,outside:(x:number,y:number,z:number,r:number)=>boolean,shadowReach:number)=>void;
  private entranceLeaves=new Map<EntryHinge,{fraction:number;pieces:{part:WorldBuildingPart;mesh:InstancedMesh;index:number}[]}>();
  private quarterCenter=[0,0];
  private quarterNear=true;
  private seaLevel=0;
  private water?:Awaited<ReturnType<typeof createIslandWater>>;
  private aboveSea=true;
  private rockViews:{batch:Batch;stones:Outcrop[];falls:ReturnType<typeof rockfallBounds>;matrices:Float32Array[];ids:Int32Array}[]=[];
  private pavementBounds:{batch:Batch;x:number;y:number;z:number;radius:number;hx:number;hy:number;hz:number;detailWidth:number;shadow:boolean;front?:(eye:ArrayLike<number>)=>boolean}[]=[];
  private groundBounds:{batch:Batch;distant?:Batch;error:number;x:number;y:number;z:number;radius:number;halfSpan:number;top:number}[]=[];
  private forests=new Map<Plant["kind"],ForestLod>();
  private motorwayFence?:ReturnType<typeof motorwayFenceMaterial>;
  private trackbed?:ReturnType<typeof regionalTrackbedMaterial>;
  private motorwaySurface?:ReturnType<typeof motorwayAsphalt>;
  private lastHeight=0;
  private lastTreeViewportHeight=0;
  private lastTime?:TimeOfDay;
  private lastWalking=false;
  private lastViewProjection=new Float32Array(16);
  private lastEye = [Infinity, Infinity, Infinity];
  updateVegetation(camera:SceneCamera, walking:boolean, viewportHeight:number,shadowExtent=144,rider?:MotorwayVehicle,showRider=false,drivingPosition?:XZ,treeViewportHeight=viewportHeight) {
    const {position:eye,target,viewProjectionMatrix,projectionMatrix}=camera;
    const {outsideSphere}=createCameraFrustum(viewProjectionMatrix);
    for (const [hinge,leaf] of this.entranceLeaves) {
      const fraction=entryOpenFraction(hinge,eye,walking);
      if(fraction===leaf.fraction)continue;
      leaf.fraction=fraction;
      for(const {part,mesh,index} of leaf.pieces)setInstanceMatrix(mesh,index,entryPose(part,fraction));
    }
    const aboveSea=eye[1]>this.seaLevel+.3;
    if(this.aboveSea!==aboveSea){this.aboveSea=aboveSea;this.show();}
    this.streetLights?.update(eye,this.time!=="day" && this.layers.roads);
    this.palmLamp?.update(eye,this.time!=="day"&&this.layers.buildings);
    this.tunnelIllumination?.update(eye,this.layers.roads);
    const tunnelLights=this.tunnelIllumination?.activeLights??0;
    const covered=tunnelLights>0 && !!this.terrain && this.terrain.surface(eye[0],eye[2])>eye[1]+2;
    this.vehicleMaterials?.setCovered(covered);
    if(this.layers.roads)this.updateTrain?.(performance.now()/1000);
    if(this.layers.roads)this.updateFerry?.(performance.now()/1000);
    if(this.layers.roads)this.updateBus?.(performance.now()/1000);
    const trafficTime=performance.now()/1000;
    if(this.layers.roads)this.updateCapeTraffic?.(trafficTime,eye,target,walking&&!drivingPosition,outsideSphere);
    if(this.layers.roads)this.updateMotorwayTraffic?.(eye,outsideSphere,rider,showRider);
    if(this.vehicles){
      const beamsActive=this.time!=="day"&&this.layers.roads;
      if(beamsActive){
        const candidates:HeadlampCandidate[]=[];
        for(const collect of this.headlampSources)collect(eye,outsideSphere,candidates,rider);
        this.vehicles.updateHeadlamps(candidates,true,this.time==="night"?1:.6);
      }else{
        this.vehicles.updateHeadlamps([],false);
      }
    }
    if(this.layers.roads)this.updateAircraft?.(performance.now()/1000);
    if(this.layers.roads)this.updateCityFixtures?.(eye,trafficTime);
    const dx=target[0]-eye[0],dy=target[1]-eye[1],dz=target[2]-eye[2],len=Math.hypot(dx,dy,dz)||1;
    const groundVisible=this.layers.terrain&&!this.layers.slope;
    this.groundDetail?.update(walking?eye:target,groundVisible&&(walking||len<100),
      groundVisible&&!walking&&len<1250?Math.min(195,Math.max(40,len*.42)):0,drivingPosition);
    const moved=Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])>=0.5;
    if(moved || viewportHeight!==this.lastHeight || treeViewportHeight!==this.lastTreeViewportHeight || this.lastTime!==this.time || walking!==this.lastWalking ||
      viewProjectionMatrix.some((value,i)=>value!==this.lastViewProjection[i])) {
      this.lastViewProjection.set(viewProjectionMatrix);this.lastWalking=walking;
      this.lastHeight=viewportHeight;this.lastTreeViewportHeight=treeViewportHeight;this.lastTime=this.time;
      const fx=viewProjectionMatrix[3],fy=viewProjectionMatrix[7],fz=viewProjectionMatrix[11];
      const v=1/Math.abs(projectionMatrix[5]),u=1/Math.abs(projectionMatrix[0]),focal=viewportHeight/(2*v);
      this.updateUnderstorey?.(eye,focal,outsideSphere);
      const shadowReach=this.time==="dusk"?5:2.5;
      for(const forest of this.forests.values())
        forest.update(eye,fx,fy,fz,treeLodViewportScale*treeViewportHeight/(2*v),outsideSphere,shadowReach);
      this.updateTown?.(eye,outsideSphere,shadowReach);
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
        const hidden=tiny||(outside&&!caster)||p.front?.(eye)===false;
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
        const far=!!tile.distant && depth>400 && pixels<(tile.distant.culled?1:1.4);
        const setVisible=(b:Batch,cull:boolean)=>{
          (b.mesh as InstancedMesh & {castShadows:boolean}).castShadows=caster&&!cull;
          if(cull!==b.culled){b.culled=cull;b.mesh.setInstanceCount(this.visibleCount(b));}
        };
        setVisible(tile.batch,hidden || far);
        if(tile.distant)setVisible(tile.distant,hidden || !far);
      }
    }
    if (!moved) return;
    this.lastEye = [eye[0],eye[1],eye[2]];

    const near=Math.hypot(eye[0]-this.quarterCenter[0],eye[1],eye[2]-this.quarterCenter[1])<(this.quarterNear?360:315);
    if(near!==this.quarterNear){this.quarterNear=near;this.show();}
    for (const view of this.vegetationViews) {
      let count = 0;
      for (const i of view.cells.near(eye[0],eye[2])) {
        const {origin,scale} = view.plants[i];
        const dx = eye[0]-origin[0], dy = eye[1]-origin[1], dz = eye[2]-origin[2];
        const plantedGrass=view.plants[i].kind==="grass";
        const range=(plantedGrass?55:42)*(0.8+Math.min(1.4,scale)*0.25);
        const distanceSquared = dx*dx + dy*dy + dz*dz;
        if (distanceSquared >= range*range) continue;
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
    for(const tile of this.groundBounds)for(const batch of [tile.batch,tile.distant]){
      if(batch)(batch.mesh.getMaterial() as {setWindSwayMaxRadians(n:number):void}).setWindSwayMaxRadians(value);
    }
  }
  setWind(strength:number) {
    this.windStrength=strength;this.updateFieldWind();
    this.water?.setWind(strength);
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
    waterMesh:WaterMesh,initialView?:string,reflectionUrl?:URL,walkGrid?:CityWalkGrid,
  ): Promise<boolean> {
    let lastYield = performance.now();
    const scheduler=(globalThis as typeof globalThis & {scheduler?:{yield():Promise<void>}}).scheduler;
    const yieldFrame = async () => {
      if (performance.now() - lastYield > 4) {
        if(scheduler?.yield)await scheduler.yield();
        else await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    };
    this.terrain = await new Terrain(world.settings, world.earthworks).prepareCache(yieldFrame);
    const t = this.terrain;
    this.quarterCenter=world.centre;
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
          if((i & 255)===255)await yieldFrame();
        }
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
    const vehicles=this.vehicles=await createObalaVehicleAdapter(
      scene,
      async(geometry,matrices,colors,castShadows=true,deferred=false,capacity)=>{
        const mesh=await batch(geometry,"roads","#ffffff",matrices,colors,castShadows,deferred,capacity);
        return mesh?this.batches.at(-1):undefined;
      },
    );
    if(!current()){this.destroy();return false;}
    vehicles.setLightsOn(this.time!=="day");
    const resizeSlot=(b:{mesh:InstancedMesh;count:number}|undefined,count:number)=>{
      if(!b||b.count===count)return;
      b.count=count;b.mesh.setInstanceCount(this.visibleCount(b as Batch));
    };
    const resizeVehicleBatch=(group:VehicleModelBatch,count:number)=>{
      resizeSlot(group.details,count);
      resizeSlot(group.paint,count);
      resizeSlot(group.glass,count);
      for(const wheel of group.wheels){
        resizeSlot(wheel.rotating,count*wheel.mounts.length);
        resizeSlot(wheel.caliper,count*wheel.steered.length);
      }
    };
    const brakeWhite=[1,1,1,1] as const;
    const region=world.region;
    const airports=region?.airports;
    const routeFlight=airports?.routes[0]?.flight;
    const initialFlight=airportFlightPose(airports,0);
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
          // Line up 2 airliners + 2 island planes nose-out on the regional apron.
          parkedAirliners.push(makeStand(-18,d.apronStart+18,.78),makeStand(10,d.apronStart+18,.78));
          airlinerPaints.push("#1e4f82","#a54c3e");
          parkedIslandPlanes.push(makeStand(34,d.apronStart+15,1),makeStand(50,d.apronStart+15,1));
          islandPlanePaints.push("#347880","#c69957");
        }else{
          // Line up 2 island planes waiting on the sport airfield apron.
          parkedIslandPlanes.push(makeStand(-4,d.apronStart+12,.87),makeStand(14,d.apronStart+12,.87));
          islandPlanePaints.push("#347880","#445f74");
        }
      }
      // Two staggered island planes on the inter-airport shuttle route so at least one is always airborne.
      const islandFlightOffsets=initialFlight&&routeFlight
        ?[routeFlight.duration*.22,routeFlight.duration+16+routeFlight.duration*.22]
        :initialFlight?[0]:[];
      const islandFlightStart=parkedIslandPlanes.length;
      for(const offset of islandFlightOffsets){
        const pose=airportFlightPose(airports,offset);
        if(pose){
          parkedIslandPlanes.push(airportAircraftMatrix(IDENTITY,pose));
          islandPlanePaints.push(parkedIslandPlanes.length%2===0?"#347880":"#a54c3e");
        }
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
      const orbitPose=(o:typeof cruiseOrbits[number],seconds:number)=>{
        const a=o.phase+o.dir*o.omega*seconds;
        const ca=Math.cos(a),sa=Math.sin(a);
        const x=o.cx+o.rx*ca,z=o.cz+o.rz*sa;
        const vx=-o.rx*sa*o.dir*o.omega,vz=o.rz*ca*o.dir*o.omega;
        const yaw=Math.atan2(vz,vx);
        const bank=o.dir*.14;
        return airportAircraftMatrix(IDENTITY,{position:[x,o.alt+8*Math.sin(a*2),z],yaw,pitch:0,bank});
      };
      const [rx,rz]=[490,390];
      const [cx,,cz]=majorAirport.center;
      let rescueAltitude=majorAirport.center[1]+105;
      for(let i=0;i<32;i++){
        const angle=i*Math.PI/16;
        const surface=t.surface(cx+rx*Math.cos(angle),cz+rz*Math.sin(angle));
        rescueAltitude=Math.max(rescueAltitude,surface+85);
      }
      const rescueOrbit={cx,cz,rx,rz,alt:rescueAltitude,omega:.042,phase:2.4,dir:1,paint:"#bd482f"};
      const rescueBatch=await vehicles.createModelBatch("helicopter",VEHICLE_SEEDS.helicopter[0],{
        matrices:[
          airportAircraftMatrix(IDENTITY,{position:rescueStand,yaw:rescueYaw,pitch:0,bank:0}),
          orbitPose(rescueOrbit,0),
        ],
      });
      const airlinerFlightStart=parkedAirliners.length;
      for(const orbit of cruiseOrbits){
        parkedAirliners.push(orbitPose(orbit,0));
        airlinerPaints.push(orbit.paint);
      }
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
      if(rescueBatch||(islandBatch&&islandFlightOffsets.length)||(airlinerBatch&&cruiseOrbits.length)){
        const epoch=performance.now()/1000;
        this.updateAircraft=now=>{
          const elapsed=now-epoch;
          if(rescueBatch)vehicles.setInstancePose(rescueBatch,1,orbitPose(rescueOrbit,elapsed));
          if(islandBatch){
            for(let i=0;i<islandFlightOffsets.length;i++){
              const pose=airportFlightPose(airports,elapsed+islandFlightOffsets[i]);
              if(pose)vehicles.setInstancePose(islandBatch,islandFlightStart+i,airportAircraftMatrix(IDENTITY,pose));
            }
          }
          if(airlinerBatch){
            for(let i=0;i<cruiseOrbits.length;i++){
              vehicles.setInstancePose(airlinerBatch,airlinerFlightStart+i,orbitPose(cruiseOrbits[i],elapsed));
            }
          }
        };
      }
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
        this.railPassenger=rail?.lines.some(l=>l.singleTrack)?new RailPassenger(rail.stations,
          services.flatMap(({line,train},i)=>line.kind==="regional"?[
            {train,code:line.name.split(" · ")[0],singleTrack:!!line.singleTrack,offset:offsets[i],
              calls:line.stations.filter(id=>rail.stations.some(s=>s.id===id&&(s.transfer||s.approach||s.parentStation)))},
          ]:[])):undefined;
        const cabs=new Map<number,{slot:number;matrices:(seconds:number)=>Float32Array[]}>();
        services.forEach(({line,train},i)=>{
          if(line.kind==="regional")cabs.set(i,{slot:cabs.size*2,matrices:train.cabMatrices});
        });
        const cabMesh=cabs.size?await batch(regionalTrainCab(),"roads","#ffffff",Array.from(cabs).flatMap(([i,c])=>c.matrices(offsets[i])),undefined,true):undefined;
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
    }
    if(region){
      const motorway=motorwayTrafficService(region.roads,(x,z)=>t.surface(x,z),world.settings.seed,region.streetFixtures?.signals,
        junction=>this.capeTraffic?.junctionOccupied(junction)??false,
        (road,forward,lane)=>this.capeTraffic?.vehiclesOnLane(road,forward,lane)??[],
        (head,seconds,turn)=>(this.capeTraffic?.signals?.vehicleColor??signalColor)(head,seconds,turn));
      if(motorway){
        this.motorwayTraffic=motorway;
        const capacity=48;
        const colors=TRAFFIC_PAINT_PALETTE.map(color=>vehicles.paintRgba(color));
        const trailerColors=["#e3e1d9","#d5d8dc","#c7d1d6","#d9cfc2","#cbd4cf","#e0ded5","#b8c0c4","#d4c8b4"].map(color=>vehicles.paintRgba(color));
        const motorwaySpecs:{kind:VehicleKind;seed:number;part:"body"|"tractor"|"trailer"}[]=[];
        const passengerKinds:VehicleKind[]=["sedan","coupe","luxury","hatchback","wagon","suv"];
        for(const kind of passengerKinds)for(const seed of VEHICLE_SEEDS[kind].slice(0,2))
          motorwaySpecs.push({kind,seed,part:"body"});
        for(const seed of VEHICLE_SEEDS.tractor)motorwaySpecs.push({kind:"tractor",seed,part:"tractor"});
        for(const seed of VEHICLE_SEEDS.trailer)motorwaySpecs.push({kind:"trailer",seed,part:"trailer"});
        type MotorwayBatch={batch:VehicleModelBatch;part:"body"|"tractor"|"trailer";slot:number;brakeSlot:number};
        const streams=new Map<string,MotorwayBatch>();
        for(const spec of motorwaySpecs){
          const group=await vehicles.createModelBatch(spec.kind,spec.seed,{capacity,brakeLights:true,animateWheels:true});
          if(group)streams.set(`${spec.kind}:${spec.seed}`,{batch:group,part:spec.part,slot:0,brakeSlot:0});
        }
        const assignments=new WeakMap<MotorwayVehicle,{bodyKey?:string;tractorKey?:string;trailerKey?:string}>();
        let nextVariant=0;
        const assignMotorway=(car:MotorwayVehicle)=>{
          let assigned=assignments.get(car);
          if(!assigned){
            const idx=nextVariant++;
            if(car.kind==="truck"){
              assigned={
                tractorKey:`tractor:${pickVehicleSeed("tractor",idx)}`,
                trailerKey:`trailer:${pickVehicleSeed("trailer",idx)}`,
              };
            }else{
              const resolved=resolvePassengerKind(car.kind,idx);
              const seeds=VEHICLE_SEEDS[resolved].slice(0,2);
              const seed=seeds[idx%seeds.length];
              assigned={bodyKey:`${resolved}:${seed}`};
            }
            assignments.set(car,assigned);
          }
          return assigned;
        };
        for(const car of motorway.cars)assignMotorway(car);
        this.updateMotorwayTraffic=(eye,outside,rider,showRider)=>{
          const visible:{car:MotorwayVehicle;distance:number}[]=[];
          for(const car of motorway.cars){
            if(car===rider?!showRider:!car.active)continue;
            const [x,y,z]=motorway.point(car),distance=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
            // Leave room for near vehicle shadows at the edge of frame.
            if(distance<=1800**2&&(distance<=120**2||!outside(x,y+1,z,24)))visible.push({car,distance});
          }
          visible.sort((a,b)=>Number(b.car===rider)-Number(a.car===rider)||a.distance-b.distance);
          for(const s of streams.values())s.slot=s.brakeSlot=0;
          const place=(s:MotorwayBatch,car:MotorwayVehicle,paint:readonly number[])=>{
            if(s.slot>=capacity)return;
            const pose=motorway.matrix(car,s.part);
            vehicles.writeDynamicSlot(s.batch,s.slot++,pose,paint,motorway.wheelMotion(car,s.part));
            if(car.braking&&s.batch.brake)setInstance(s.batch.brake.mesh,s.brakeSlot++,pose,brakeWhite);
          };
          for(const {car} of visible){
            const assigned=assignMotorway(car);
            const paint=colors[car.tint%colors.length];
            if(assigned.bodyKey){
              const s=streams.get(assigned.bodyKey);
              if(s)place(s,car,paint);
            }else{
              const tractor=assigned.tractorKey?streams.get(assigned.tractorKey):undefined;
              if(tractor)place(tractor,car,paint);
              const trailer=assigned.trailerKey?streams.get(assigned.trailerKey):undefined;
              if(trailer)place(trailer,car,trailerColors[car.tint%trailerColors.length]);
            }
          }
          for(const s of streams.values()){
            resizeVehicleBatch(s.batch,s.slot);
            resizeSlot(s.batch.brake,s.brakeSlot);
          }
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
      }
      const traffic=capeTrafficService(region,(x,z)=>t.surface(x,z),motorway?.junctionOccupied,motorway?.vehiclesOnLane,
        motorway?.signalRequests);
      if(traffic){
        this.capeTraffic=traffic;
        const grouped=new Map<string,{kind:VehicleKind;seed:number;paintable:boolean;cars:typeof traffic.cars}>();
        traffic.cars.forEach((car,index)=>{
          const resolved:VehicleKind=
            car.kind==="sedan"||car.kind==="wagon"?resolvePassengerKind(car.kind,index):car.kind;
          const seed=pickVehicleSeed(resolved,index);
          const paintable=car.kind==="sedan"||car.kind==="wagon"||car.kind==="van"||car.kind==="boxTruck"||car.kind==="scooter";
          const key=`${resolved}:${seed}`;
          let bucket=grouped.get(key);
          if(!bucket){
            bucket={kind:resolved,seed,paintable,cars:[]};
            grouped.set(key,bucket);
          }
          bucket.cars.push(car);
        });
        const streams:{kind:VehicleKind;batch:VehicleModelBatch;cars:typeof traffic.cars;
          poses:Float32Array[];changed:{edge:number;d:number;turning:boolean}[]}[]=[];
        for(const {kind,seed,paintable,cars} of grouped.values()){
          const poses=cars.map(traffic.matrix);
          const group=await vehicles.createModelBatch(kind,seed,{
            matrices:poses,
            paints:paintable?cars.map(c=>c.paint):undefined,
            brakeLights:true,
            animateWheels:true,
          });
          if(group)streams.push({kind,batch:group,cars,poses,changed:cars.map(()=>({edge:-1,d:-Infinity,turning:false}))});
        }
        const walkers=traffic.pedestrians;
        type WalkerPart=Parameters<typeof crossingWalkerMesh>[0];
        const figures=new Map<WalkerPart,{batch:Batch;count:number}>();
        const sidewalkFloor=walkers&&walkGrid?.surveyed?walkFromGrid(walkGrid.surveyed,true):undefined;
        if(walkers)for(const part of ["head","coat","arm","leg"] as const){
          const capacity=walkers.capacity*(part==="arm"||part==="leg"?2:1);
          const mesh=await batch(crossingWalkerMesh(part),"roads","#ffffff",[],undefined,true,true,capacity);
          if(mesh)figures.set(part,{batch:this.batches.at(-1)!,count:0});
        }
        this.updateCapeTraffic=(now,eye,target,onFoot,outside)=>{
          traffic.tick(now,onFoot?eye:undefined,onFoot?target:undefined);
          for(const figure of figures.values())figure.count=0;
          for(const person of walkers?.walkers??[]){
            const [x,y,z]=person.position;
            if((x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2>240**2||outside(x,y+.9,z,2))continue;
            const floor=sidewalkFloor?.(x,z,y)||t.surface(x,z)+.035;
            drawCrossingWalker(person,floor,(part,m,tint)=>{
              const figure=figures.get(part);
              if(figure)setInstance(figure.batch.mesh,figure.count++,m,tint);
            });
          }
          for(const figure of figures.values())resizeSlot(figure.batch,figure.count);
          for(const {batch:group,cars,poses,changed} of streams){
            const brake=group.brake;
            let brakeSlot=0;
            cars.forEach((car,i)=>{
              const old=changed[i];
              if(old.edge!==car.edge||old.turning!==car.turning||Math.abs(old.d-car.d)>=.018){
                old.edge=car.edge;old.turning=car.turning;old.d=car.d;
                poses[i]=traffic.matrix(car);
                vehicles.setInstancePose(group,i,poses[i],undefined,traffic.wheelMotion(car));
              }
              if(car.braking&&brake)setInstance(brake.mesh,brakeSlot++,poses[i],brakeWhite);
            });
            resizeSlot(brake,brakeSlot);
          }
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
      }
      this.vehicleMaterials?.setLights(this.time!=="day");
      vehicles.setLightsOn(this.time!=="day");
      const lines=cityBusLines(region);
      if(lines.length){
        const services=lines.flatMap(line=>{
          const bus=harborBusService(line,(x,z)=>t.surface(x,z));
          return [0,bus.period/2].map(delay=>({bus,delay,last:bus.position(delay),distance:0}));
        });
        const epoch=performance.now()/1000;
        const busPoses=services.map(({bus,delay})=>bus.matrix(bus.position(delay)));
        const fleet=await vehicles.createModelBatch("bus",VEHICLE_SEEDS.bus[0],{
          matrices:busPoses,
          brakeLights:true,
          animateWheels:true,
        });
        if(fleet){
          this.updateBus=now=>{
            const brake=fleet.brake;
            let brakeSlot=0;
            services.forEach((service,i)=>{
              const {bus,delay}=service,time=now-epoch+delay,d=bus.position(time);
              if(Math.abs(d-service.last)>=.04){
                service.distance+=(d-service.last+bus.length)%bus.length;
                service.last=d;
                busPoses[i]=bus.matrix(d);
                vehicles.setInstancePose(fleet,i,busPoses[i],undefined,{distance:service.distance,curvature:bus.curvature(d)});
              }
              if(brake){
                const previous=bus.position(time-.1);
                const recent=(d-previous+bus.length)%bus.length;
                const earlier=(previous-bus.position(time-.2)+bus.length)%bus.length;
                if(recent<.012||earlier-recent>.0065){
                  setInstance(brake.mesh,brakeSlot++,busPoses[i],brakeWhite);
                }
              }
            });
            resizeSlot(brake,brakeSlot);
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
      }
    }
    const ferry=world.region?.ferry;
    if(ferry){
      const ferryBatch=await vehicles.createModelBatch("touristShip",VEHICLE_SEEDS.touristShip[0],{
        matrices:[IDENTITY],
      });
      // Collect all road & rail bridge spans over water with actual underside air-draft clearance.
      type BridgeSpan={a:V3;b:V3;halfWidth:number;clearance:number};
      const bridgeSpans:BridgeSpan[]=[];
      for(const road of world.region?.roads??[]){
        for(const [start,end] of road.bridges??[]){
          for(let i=Math.max(1,start);i<=Math.min(road.points.length-1,end);i++){
            const a=road.points[i-1],b=road.points[i];
            bridgeSpans.push({a,b,halfWidth:road.width/2,clearance:Math.min(a[1],b[1])-ferry.water-1.4});
          }
        }
      }
      for(const line of world.region?.islandRail?.lines??[]){
        for(let i=1;i<line.points.length;i++){
          const a=line.points[i-1],b=line.points[i];
          const mx=(a[0]+b[0])*.5,mz=(a[2]+b[2])*.5;
          if(t.surface(mx,mz)<ferry.water-.5){
            bridgeSpans.push({a,b,halfWidth:6,clearance:Math.min(a[1],b[1])-ferry.water-1.4});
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
        if(t.surface(x,z)>ferry.water-minDepth||t.landscape.waterAt(x,z)>ferry.water+.2)return false;
        return !bridgeBlocks(x,z,beam,airDraft);
      };
      // Verify unobstructed open-sea exit to map boundary so large cargo vessels never spawn in enclosed bays.
      const reachesOpenSea=(x:number,z:number,minDepth:number,beam:number,airDraft:number)=>{
        const dirs:[number,number][]=[[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]];
        for(const [dx,dz] of dirs){
          let clear=true;
          for(let d=120;;d+=140){
            const px=x+dx*d,pz=z+dz*d;
            if(px<=WEST+90||px>=EAST-90||pz<=NORTH+90||pz>=SOUTH-90)break;
            if(t.surface(px,pz)>ferry.water-minDepth||t.landscape.waterAt(px,pz)>ferry.water+.2||
               bridgeBlocks(px,pz,beam,airDraft)){clear=false;break;}
          }
          if(clear)return true;
        }
        return false;
      };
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
      // Cargo ships (14 m air-draft, 38 m length) cruise ONLY along one-way open-ocean shipping lanes
      // outside enclosed bays and well clear of all bridges, never reversing or flipping 180°.
      type ShippingLane={a:[number,number];b:[number,number];speed:number;phase:number};
      const cargoShipLanes:ShippingLane[]=[];
      const laneCandidates:{a:[number,number];b:[number,number]}[]=[];
      for(const inset of [520,860,1240,1650]){
        laneCandidates.push(
          {a:[WEST+600,SOUTH-inset],b:[EAST-600,SOUTH-inset]},
          {a:[EAST-600,SOUTH-inset-220],b:[WEST+600,SOUTH-inset-220]},
          {a:[WEST+inset,SOUTH-600],b:[WEST+inset,NORTH+600]},
          {a:[EAST-inset,NORTH+600],b:[EAST-inset,SOUTH-600]},
          {a:[EAST-600,NORTH+inset],b:[WEST+600,NORTH+inset]},
        );
      }
      const validOpenSeaLane=(a:[number,number],b:[number,number])=>{
        const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len<2400)return false;
        const steps=Math.ceil(len/90);
        const lnx=-(b[1]-a[1])/len,lnz=(b[0]-a[0])/len;
        for(let i=0;i<=steps;i++){
          const f=i/steps,cx=a[0]+(b[0]-a[0])*f,cz=a[1]+(b[1]-a[1])*f;
          for(const s of [-36,0,36]){
            if(!openWaterAt(cx+lnx*s,cz+lnz*s,5.0,42,18))return false;
          }
        }
        const mid:[number,number]=[(a[0]+b[0])*.5,(a[1]+b[1])*.5];
        return reachesOpenSea(a[0],a[1],5.0,42,18)&&reachesOpenSea(mid[0],mid[1],5.0,42,18)&&reachesOpenSea(b[0],b[1],5.0,42,18);
      };
      for(const cand of laneCandidates){
        if(cargoShipLanes.length>=2)break;
        if(validOpenSeaLane(cand.a,cand.b)){
          cargoShipLanes.push({a:cand.a,b:cand.b,speed:3.8+cargoShipLanes.length*.45,phase:.28+cargoShipLanes.length*.42});
        }
      }
      let cargoLoop:BoatLoop|undefined;
      if(!cargoShipLanes.length){
        // Some coastlines have clear offshore water without a map-wide straight lane.
        cargoLoopSearch: for(const lateral of [440,-440,620,-620,820,-820,1120,-1120,1460,-1460]){
          for(const fraction of [1,.5,1.5,2,2.75,0,-.5]){
            const loop=boatLoop(lateral,fraction,420,140,4,36,16,5.3,1.3,1);
            if(loop&&reachesOpenSea(loop.cx,loop.cz,4,36,16)){
              cargoLoop=loop;
              break cargoLoopSearch;
            }
          }
        }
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
      const cargoCount=cargoShipLanes.length+Number(!!cargoLoop);
      const cargoBatch=cargoCount
        ?await vehicles.createModelBatch("cargoShip",VEHICLE_SEEDS.cargoShip[0],{
          matrices:Array.from({length:cargoCount},()=>IDENTITY),
          paints:["#243d54","#6e3028"].slice(0,cargoCount),
        })
        :undefined;
      const writeVessel=(group:VehicleModelBatch,slot:number,x:number,y:number,z:number,heading:number,mat:Float32Array)=>{
        const c=Math.cos(heading),s=Math.sin(heading);
        mat[0]=c;mat[1]=0;mat[2]=s;mat[3]=0;
        mat[4]=0;mat[5]=1;mat[6]=0;mat[7]=0;
        mat[8]=-s;mat[9]=0;mat[10]=c;mat[11]=0;
        mat[12]=x;mat[13]=y;mat[14]=z;mat[15]=1;
        vehicles.setInstancePose(group,slot,mat);
      };
      if(ferryBatch||bayBoatBatch||carFerryBatch||cargoBatch){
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
            const {point,yaw,period,half}=ferryPose(ferry,seconds);
            const clock=((seconds%period)+period)%period;
            const reverse=clock>=half,phase=clock-(reverse?half:0);
            // Smoothly swing heading during dock dwell rather than snapping 180° in a single frame.
            const swing=phase<10?phase/10:1;
            const smoothSwing=swing*swing*(3-2*swing);
            const heading=reverse?yaw+Math.PI*smoothSwing:yaw+Math.PI*(1-smoothSwing);
            writeVessel(ferryBatch,0,point[0],point[1],point[2],heading,vesselTransform);
          }
          if(bayBoatBatch){
            bayBoatLoops.forEach((loop,i)=>writeBoatLoop(bayBoatBatch,i,loop,seconds));
          }
          if(carFerryBatch&&carFerryLoop)writeBoatLoop(carFerryBatch,0,carFerryLoop,seconds);
          if(cargoBatch&&cargoLoop)writeBoatLoop(cargoBatch,0,cargoLoop,seconds);
          if(cargoBatch){
            for(let i=0;i<cargoShipLanes.length;i++){
              const l=cargoShipLanes[i],dx=l.b[0]-l.a[0],dz=l.b[1]-l.a[1],len=Math.hypot(dx,dz)||1;
              const duration=len/l.speed;
              const f=(((seconds/duration+l.phase)%1)+1)%1;
              const x=l.a[0]+dx*f,z=l.a[1]+dz*f;
              const y=ferry.water+.03+.05*Math.sin(seconds*.85+i*2.1);
              writeVessel(cargoBatch,i,x,y,z,Math.atan2(dz,dx),vesselTransform);
            }
          }
        };
        this.updateFerry(performance.now()/1000);
      }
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
    const lamps=streetLamps(world,t,sidewalk);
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
    if(fixtures)this.updateCityFixtures=await buildCityFixtureRenderer(scene,fixtures,async(data,capacity,casts)=>{
      const mesh=await batch(data,"roads","#ffffff",[],undefined,casts,true,capacity);
      if(mesh)return this.batches.at(-1);
    },b=>b.mesh.setInstanceCount(this.visibleCount(b)),
    junction=>Boolean(this.capeTraffic?.junctionOccupied(junction)||this.motorwayTraffic?.junctionOccupied(junction)),
    this.capeTraffic?.signals);
    const {bodies,lenses}=streetFixtures(lamps);
    if(lamps.length) {
      await batch("cube","roads","#58605e",bodies.map(p=>partMatrix(p,0)),bodies.map(p=>p.tint!),true);
      const lens=await batch("cube","roads","#f4e5c4",lenses.map(p=>partMatrix(p,0)));
      if(lens){
        this.lampLens=lens.getMaterial() as LampMaterial;
        prepareLampGlow(scene,this.lampLens,[1,0.77,0.48]);
      }
      const districts=new Map<string,StreetLamp[]>();
      for(const lamp of lamps){
        const key=lamp.district??"quarter",group=districts.get(key)??[];
        group.push(lamp);districts.set(key,group);
      }
      for(const district of districts.values()) {
        if(!district.length)continue;
        const spill=await cooperativeStreetSpill(scene,district,surfaces,yieldFrame,this.waterfrontFinish);
        this.spillMaps.push(spill.texture);
        if(spill.mesh.indices.length){
          const mesh=await batch(surfaceGeometry(spill.mesh,false),"roads","#ffffff");
          if(mesh){
            this.batches[this.batches.length-1].afterDark=true;
            // Blend the outer penumbra into the original road and its paint.
            // An alpha-tested overlay leaves a hard oval at the discard edge.
            const decal=mesh as InstancedMesh & {setTransparent(on:boolean):void;setAlphaCutoff(v:number):void;refreshMaterialBindings():void};
            decal.setTransparent(true);decal.setAlphaCutoff(0);
            const view=spill.texture.createView();
            const mat=mesh.getMaterial() as LampMaterial & {setAlbedo(r:number,g:number,b:number,a:number):void;setAlbedoTexture(v:GPUTextureView):void;setEmissiveTexture(v:GPUTextureView):void};
            mat.setAlbedo(1,1,1,.98);mat.setAlbedoTexture(view);mat.setEmissiveTexture(view);mat.setEmissive(0.7);mat.setRoughness(1);
            decal.refreshMaterialBindings();
          }
        }
      }
    }
    this.streetLights=new StreetLightPool(scene,[...lamps,...transport.platforms.map(p=>({head:p.center,base:p.center,yaw:p.yaw??0}))]);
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
      if(current()){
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
    const builtGround=terrainContact(world,t.landscape.channels);
    for (const {tile,span} of terrainBatches(tiles)) {
      const ground = await batch(tile,"terrain","#ffffff");
      if (ground) {
        materials.applyLandscape(ground,this.landscape);
        let min=Infinity,max=-Infinity;
        for(let i=1;i<tile.positions.length;i+=3){min=Math.min(min,tile.positions[i]);max=Math.max(max,tile.positions[i]);}
        const primary=this.batches.at(-1)!;
        primary.submerged=max<this.seaLevel-.15;
        const overview=terrainOverview(tile,span,builtGround);
        let distant:Batch|undefined;
        if(overview){
          const proxy=await batch(overview.mesh,"terrain","#ffffff");
          if(proxy){
            materials.applyLandscape(proxy,this.landscape);
            distant=this.batches.at(-1)!;distant.submerged=primary.submerged;distant.culled=true;proxy.setInstanceCount(0);
          }
        }
        this.groundDetail.add(ground,tile.positions[0],tile.positions[2],span,distant?.mesh);
        this.groundBounds.push({batch:primary,distant,error:overview?.error??0,x:tile.positions[0]+span/2,
          y:(min+max)/2,z:tile.positions[2]+span/2,radius:Math.hypot(span,span,max-min)/2+2,halfSpan:span/2,top:max});
      }
      if (!current()) {
        this.destroy();
        return false;
      }
    }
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
    const surfaceBatches=async(name:keyof PackedSurfaces,color:string,apply?:(mesh:InstancedMesh)=>void,layer:Layer="roads",shadow=false)=>{
      for(const patch of surfaces[name]){
        const mesh=await batch(patch,layer,color,undefined,undefined,shadow);
        if(!mesh)continue;
        const {x,y,z,radius}=patch;
        this.pavementBounds.push({batch:this.batches.at(-1)!,x,y,z,radius,shadow,detailWidth:pavementDetailWidth(name),
          front:name==="tunnelExterior"?exteriorVisibleFrom(patch):undefined,
          hx:(patch.maxX-patch.minX)/2,hy:(patch.maxY-patch.minY)/2,hz:(patch.maxZ-patch.minZ)/2});
        apply?.(mesh);
      }
    };
    const paving=(mesh:InstancedMesh)=>{
      materials.finishes.apply(mesh,"utilityFloor");
      (mesh.getMaterial() as {setParallaxSettings(mode:number,min:number,max:number,steps:number):void}).setParallaxSettings(0,12,40,4);
    };
    await surfaceBatches("streetBed","#ffffff",mesh=>{
      this.batches.at(-1)!.streetBed=true;
      materials.applyLandscape(mesh,landscape);
    },"terrain");
    await surfaceBatches("shoulders","#b6a995",mesh=>materials.applyGround(mesh,"sand",.75));
    await surfaceBatches("roads","#ffffff",mesh=>materials.applyGround(mesh,"asphalt",1/2.1));
    if(surfaces.motorwayAsphalt.length||surfaces.tunnelAsphalt.length||surfaces.waterfrontAsphalt.length){
      this.motorwaySurface=materials.makeMotorwayAsphalt();
      await surfaceBatches("motorwayAsphalt","#ffffff",mesh=>this.motorwaySurface!.apply(mesh));
      await surfaceBatches("waterfrontAsphalt","#ffffff",mesh=>this.motorwaySurface!.apply(mesh,false,this.waterfrontFinish));
    }
    await surfaceBatches("sidewalks",sidewalkConcreteColor,mesh=>{
      this.sidewalkMaterial??=acquireFacadeMaterial(scene.getEngine().getDevice(),"sidewalk");
      this.sidewalkMaterial.apply(mesh);
    });
    await surfaceBatches("waterfrontWalk",this.waterfrontFinish?"#ddd3c2":"#d8d5cd",mesh=>{
      paving(mesh);
      if(this.waterfrontFinish){
        const surface=mesh.getMaterial() as {setNormalStrength(v:number):void;setRoughness(v:number):void};
        surface.setNormalStrength(.68);surface.setRoughness(.89);
      }
    });
    await surfaceBatches("sidewalkJoints","#67727a");
    await surfaceBatches("curbs","#b6bfc3");
    await surfaceBatches("access","#c6bda7");
    await surfaceBatches("marks","#e9d9a0");
    await surfaceBatches("cityCrossings","#e5e4db");
    await surfaceBatches("waterfrontConcrete",this.waterfrontFinish?"#b7b3a6":"#b4b2a9",
      this.waterfrontFinish?mineral:undefined);
    await surfaceBatches("structures","#b6b4aa",mineral,"roads",true);
    await surfaceBatches("tunnelExterior","#a9a79c",mineral,"roads");
    await surfaceBatches("roadDividers","#b6b4aa",mineral,"roads",true);
    if(surfaces.tunnelLining.length){
      const finish=this.boreMaterials=tunnelMaterials(scene.getEngine().getDevice());
      this.tunnelIllumination=new TunnelIllumination(scene,fixtureHeads(surfaces.tunnelLights));
      await surfaceBatches("tunnelLining","#ffffff",mesh=>finish.apply(mesh,true),"roads",true);
      await surfaceBatches("tunnelDividers","#bab3a1",mesh=>{mineral(mesh);finish.apply(mesh,false);},"roads",true);
      await surfaceBatches("tunnelAsphalt","#ffffff",mesh=>{this.motorwaySurface!.apply(mesh,true);finish.apply(mesh,false);});
    }
    await surfaceBatches("safetyRail","#ffffff",mesh=>applySurface(mesh,{color:"#9ca5aa",metallic:.58,roughness:.38}),"roads",true);
    await surfaceBatches("sidewalkGuards","#ffffff",mesh=>applySurface(mesh,{color:sidewalkGuardColor,metallic:.38,roughness:.55}),"roads",true);
    if(surfaces.boundaryFence.length){
      this.motorwayFence=motorwayFenceMaterial(scene.getEngine().getDevice());
      await surfaceBatches("boundaryFence","#ffffff",mesh=>this.motorwayFence!.apply(mesh));
    }
    await surfaceBatches("railBallast","#807c70",mesh=>materials.applyGround(mesh,"sand",3));
    if(surfaces.railTrackbed.length){
      this.trackbed=regionalTrackbedMaterial(scene.getEngine().getDevice());
      await surfaceBatches("railTrackbed","#ffffff",mesh=>this.trackbed!.apply(mesh));
    }
    await surfaceBatches("railEarth","#ffffff",mesh=>materials.applyLandscape(mesh,landscape));
    await surfaceBatches("railOverhead","#ffffff",mesh=>applySurface(mesh,{color:"#626c6d",metallic:.47,roughness:.53}));
    await surfaceBatches("railSteel","#ffffff",mesh=>applySurface(mesh,{color:"#777e80",metallic:.48,roughness:.43}));
    await surfaceBatches("railConcrete","#c1b9aa",paving,"roads",true);
    await surfaceBatches("railCanopies","#719791",undefined,"roads",true);
    await surfaceBatches("tunnelLights","#fff0c6",mesh=>{
      const mat=mesh.getMaterial() as LampMaterial;
      prepareLampGlow(scene,mat,[1,.87,.69]);mat.setEmissive(2.1);
    });
    const streamRocks=riverStones(t);
    const allRocks=[...world.region?.rocks??[],...streamRocks.map(s=>s.rock)];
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
    await surfaceBatches("gardens","#bdc39c",mesh=>materials.applyGround(mesh,"grass",.4));
    const plazaStone=await materials.forExterior("floor",civicPavers);
    await surfaceBatches("plazas","#eee7d9",mesh=>plazaStone.apply(mesh,"floor"));
    await surfaceBatches("park","#e4d7bb",mesh=>materials.applyGround(mesh,"sand",.65));
    await surfaceBatches("sportsTrack","#ad6351");
    await surfaceBatches("sportsCourts","#61888d");
    await surfaceBatches("sportsField","#cfdfab",mesh=>materials.applyGround(mesh,"grass",1));
    await surfaceBatches("sportsPaint","#fff5de");
    await surfaceBatches("sportsStone","#a7aaa4");
    await surfaceBatches("villaPaving","#bcb8ab");
    try{
      this.water=await createIslandWater(scene,waterMesh,world.settings.water,waterShader);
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
    if(!current()){this.destroy();return false;}
    for (const status of ["parcels", "zones", "rejected"] as const) {
      await surfaceBatches(status,status==="rejected"?"#e9655b":status==="zones"?"#e5b95c":"#7cdbcb",undefined,status);
    }
    const separateLenses=new Set([...transport.runway,...lamps.flatMap(l=>l.fixture?[l.fixture]:[])]);
    const furniture=world.region?.furniture??[];
    for(const page of signPages(furniture.filter(isSignPanel),scene.getEngine().getDevice())){
      this.signTextures.push(page.texture);
      const mesh=await batch(surfaceGeometry(page.mesh,false),"roads","#ffffff",undefined,undefined,true);
      if(mesh)page.apply(mesh);
    }
    const decoration: BuildingPart[] = furniture.filter(p=>!isSignPanel(p)&&!separateLenses.has(p));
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

    if(world.region) {
      const device=scene.getEngine().getDevice();
      this.facadeProbe=reflectionUrl?await tryBakedReflection(reflectionUrl,
        packet=>uploadCityReflection(device,packet.field,packet.volumes)):undefined;
      if(!current()){this.destroy();return false;}
      this.facadeProbe??=await cityReflection(device,world.region,t);
      if(!current()){this.destroy();return false;}
      const probe=this.facadeProbe.createView();
      this.vehicleMaterials?.setReflection(probe);
      const windows=windowAtlas(scene.getEngine().getDevice());
      this.curtainAtlases.set("street-glazing",windows);
      const townGlass=this.townGlass=new TownGlass(scene,world.region,mesh=>{
        const material=mesh.getMaterial() as {setRoughness(v:number):void;setMetallic(v:number):void;setEmissiveTexture(v:GPUTextureView):void;
          setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void};
        material.setRoughness(facadeRoughness);material.setMetallic(.121);material.setEmissiveTexture(probe);
        material.setAlbedoTexture(windows.view);material.setTextureSampler(windows.sampler);
        (mesh as unknown as {refreshMaterialBindings():void}).refreshMaterialBindings();
      });
      this.updateTown=await townRenderer(world.region,async(shape,finish,capacity,geometry)=>{
        // Scanned masonry geometry already has an aperiodic color field and
        // balcony contact in its vertices. Apply the field to plain skins too.
        const finishedGeometry=geometry&&finish===proceduralFacadeFinish&&!("tangents" in geometry)?facadeWeathering(geometry):geometry;
        const mesh=await batch(finishedGeometry??(shape==="cube"?"cube":prismGeometry(shape as NonNullable<BuildingPart["shape"]>)),
          "buildings","#ffffff",[],undefined,true,true,capacity);
        if(!mesh)return;
        if(finish===curtainFinish || finish===landmarkFinish || finish==="street-glazing"){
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
          mineral(mesh,!!geometry);
        }else if(finish==="window-sashes" || finish==="entry-leaves" || finish==="interior-lining"){
          const matte=finish==="interior-lining";
          applySurface(mesh,{color:"#ffffff",metallic:finish==="window-sashes"?.28:0,roughness:matte?.87:.48});
        }else if(finish==="glass" || finish==="villa-glazing" || finish==="metal"){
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
      },b=>b.mesh.setInstanceCount(this.visibleCount(b)),ids=>townGlass.update(ids));
    }
    const species=new Map<Plant["kind"],Plant[]>(),plantCells=new Map<Plant["kind"],ReturnType<typeof groundPlantCells>>();
    const soilSites=await streamWork(groundSiteIndex(world,allRocks,landscape.fields.blocks),yieldFrame),soil=soilWeights(cover);
    for(const plant of plants){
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
    const bindWind=(mesh:InstancedMesh,amplitude:number,profile:number,wind=this.windMaterials)=>{
      const material=mesh.getMaterial() as {setGpuInstanceAnimation(mode:number,speed:number):void;setWindSwayMaxRadians(value:number):void};
      // All plants use one clock. The spare animation parameter identifies their response.
      material.setGpuInstanceAnimation(2,profile);
      material.setWindSwayMaxRadians(amplitude*this.windStrength);
      wind.push({amplitude,setWindSwayMaxRadians:value=>material.setWindSwayMaxRadians(value)});
    };
    const treesBinding=await loadTreesBinding(scene).catch(error=>{
      console.warn("Trees API materials unavailable, using local plant models",error);
      return undefined;
    });
    const plantedKinds=new Set(species.keys());
    const getModels=async(season:Season)=>{
      const models=await plantModels(treesBinding?.api,season,plantedKinds);
      if(!treesBinding)return models;
      try {await prepareTreesSurfaces(treesBinding.materials,models);return models;}
      catch(error){
        console.warn("Trees API textures unavailable, using native plants",error);
        return plantModels(undefined,season);
      }
    };
    const models=await getModels(this.season);
    const isWoody=(kind:Plant["kind"])=>isTree(kind)||isShrub(kind);
    const buildWoody=async(models:Awaited<ReturnType<typeof getModels>>,active:()=>boolean)=>{
      const batches:Batch[]=[],wind:typeof this.windMaterials=[];
      const forests=new Map<Plant["kind"],ForestLod>();
      let committed=false;
      try{
        for(const model of models){
          if(!active() || !current() || this.disposed)return false;
          if(!isWoody(model.kind))continue;
          const selected=species.get(model.kind);
          if(!selected?.length)continue;
          const far=model.far || model.texture==="crown";
          const mesh=await batch(model.mesh,"vegetation","#ffffff",[],undefined,!far && model.texture!=="trees-blossom",true,selected.length,batches);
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
    for (const model of models) {
      if(isWoody(model.kind))continue;
      if (!current()) { this.destroy(); return false; }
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
      const mesh = await batch(model.mesh,"vegetation",model.color,matrices,colors,false,variable,capacity);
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
    const fern=models.find(model=>model.kind==="fern");
    if(fern){
      const sinks:Partial<Record<GroundSpecies|"blades"|"far",FloraSink>>={};
      const shapes={grass:meadowBlades(192,1,"base"),blades:meadowBlades(192,1,"detail"),far:meadowBlades(192,1,"far"),fern:fern.mesh,flowers:meadowFlowers()};
      for(const kind of ["grass","fern","blades","flowers","far"] as const){
        const mesh=await batch(shapes[kind],"vegetation","#ffffff",[],undefined,false,true,kind==="far"?farFloraCapacity:floraCapacity);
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
    }
    if (fences.length)
      await batch(
        "cube",
        "fences",
        "#a68b64",
        fences.map((p) => partMatrix(p, 0)),
        fences.map((p) => p.tint!),
      );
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
          : prismGeometry(shape as NonNullable<BuildingPart["shape"]>),
        "buildings",
        "#ddd6bf",
        parts.map((p) => partMatrix(p, 0)),
        parts.map((p) => p.tint ?? surface(p.kind, "warm", p).color),
      );
    }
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
      if (!current()) {
        this.destroy();
        return false;
      }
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
        group.geometry,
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
      );
      if (mesh) {
        for (const [index,part] of parts.entries()) {
          if(!part.entryHinge)continue;
          const leaf=this.entranceLeaves.get(part.entryHinge)??{fraction:0,pieces:[]};
          leaf.pieces.push({part,mesh,index});
          this.entranceLeaves.set(part.entryHinge,leaf);
        }
        const distantEntry = sample.entryHinge && sample.id.endsWith(":panel");
        const nearOnly = group.textureId ? distantFinishes.has(group.textureId)
          : !distantEntry && !["timber","joinery","terrace"].includes(group.role ?? "");
        if(nearOnly)this.batches.at(-1)!.quarter="near";
        this.batches[this.batches.length - 1].sectionCount = retained.length;
        applySurface(
          mesh,
          group.role === "interior"
            ? { color: "#ffffff", roughness: 0.9, metallic: 0 }
            : appearance,
        );
        if(mineralWall)mineral(mesh,false);
        else finishes.apply(mesh, group.role, !joinery);
      }
    }
    // Sort transparent surfaces per wall plane, with a local origin for depth sorting.
    for (const p of prepared.glass) {
      if (!current()) {
        this.destroy();
        return false;
      }
      const builder = scene.add
        .meshFromGeometryData(surfaceGeometry(p.mesh,false))
        .setMaterialPreset("ClearGlass")
        .castShadows(false)
        .name(p.name);
      builder.skipCooperativeYield?.();
      const pane = await builder.build();
      const glass=pane.getMaterial() as {setAlbedo(r:number,g:number,b:number,a:number):void;setRoughness(n:number):void;setIOR(n:number):void;setTransmission(n:number):void};
      glass.setAlbedo(.77,.86,.9,.18);glass.setRoughness(.115);glass.setIOR(1.5);glass.setTransmission(.88);
      this.panes.push(pane);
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
    if (!current()) {
      this.destroy();
      return false;
    }
    return true;
  }
  show() {
    this.updateFieldWind();
    this.water?.show(this.layers.water);
    this.townGlass?.show(this.layers.buildings);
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
  private visibleCount(b: Batch) {
    if(this.staging || b.seasonHidden)return 0;
    if(b.streetBed && this.layers.roads)return 0;
    if(b.culled || (b.quarter && (b.quarter==="near")!==(this.quarterNear || this.layers.section))) return 0;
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
    const panes = showGlass ? this.panes.length - (this.layers.section ? this.hiddenSectionPanes.size : 0) : 0;
    return {
      staticWater: this.layers.water && !this.water,
      batches: visible.length + panes + townGlass.batches + (this.layers.water?this.water?.batches??0:0),
      triangles: townGlass.triangles+(this.layers.water?this.water?.triangles??0:0)+visible.reduce(
        (s, b) => s + b.triangles * this.visibleCount(b),
        showGlass ? (this.layers.section ? this.sectionGlassTriangles : this.glassTriangles) : 0,
      ),
      instances: townGlass.batches+visible.reduce((sum,b)=>sum+this.visibleCount(b),panes+Number(!!this.water && this.layers.water)),
    };
  }
  destroy() {
    this.disposed = true;
    this.townGlass?.destroy();
    this.water?.destroy();this.water=undefined;
    this.loadSlopes = undefined;
    this.groundDetail?.destroy();
    this.facadeProbe?.destroy();this.facadeProbe=undefined;
    this.facadeMaterial?.release();this.facadeMaterial=undefined;
    this.sidewalkMaterial?.release();this.sidewalkMaterial=undefined;
    this.vehicleMaterials?.destroy();this.vehicleMaterials=undefined;
    this.vehicles?.destroy();this.vehicles=undefined;
    this.headlampSources=[];
    this.palmLamp?.destroy();this.palmLamp=undefined;
    for(const atlas of this.curtainAtlases.values())atlas.texture.destroy();this.curtainAtlases.clear();
    this.updateCityFixtures=undefined;
    this.updateCapeTraffic=undefined;
    this.capeTraffic=undefined;
    this.updateMotorwayTraffic=undefined;
    this.motorwayTraffic=undefined;
    for(const texture of this.signTextures)texture.destroy();
    this.streetLights?.destroy();for(const texture of this.spillMaps) texture.destroy();
    this.tunnelIllumination?.destroy();this.boreMaterials?.destroy();
    this.motorwayFence?.destroy();
    this.trackbed?.destroy();
    this.motorwaySurface?.destroy();
    for (const b of this.batches) b.mesh.destroy();
    this.batches = [];
    for (const pane of this.panes) pane.destroy();
    this.panes = [];
    this.hiddenSectionPanes.clear();
    this.entranceLeaves.clear();
    this.landscape?.destroy();
    this.landscape=undefined;
    this.windMaterials=[];this.woodyBatches=[];this.woodyWind=[];this.buildSeason=undefined;this.groundSeason=[];this.updateUnderstorey=undefined;
    this.vegetationViews=[];this.rockViews=[];this.pavementBounds=[];this.groundBounds=[];this.forests.clear();
  }
}
