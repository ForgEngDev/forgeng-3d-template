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
import {ferryModel} from "./ferryModel.ts";
import {cityBusLines,harborBusModel,harborBusService} from "./harborBus.ts";
import {capeTrafficService,type TrafficVehicleKind} from "./capeTraffic.ts";
import {cityVehicleModel} from "./cityVehicleModel.ts";
import {createVehicleMaterials,vehicleFinishUv} from "./vehicleMaterials.ts";
import {cubeGeometry} from "../../src/scene/exporter.ts";
import {motorwayTrafficService,type MotorwayTraffic,type MotorwayVehicle} from "./motorwayTraffic.ts";
import {islandRailService} from "./islandRailService.ts";
import {RailPassenger} from "./railPassenger.ts";
import {regionalTrainCab} from "./regionalTrainCab.ts";
import {railLineView} from "./railLineView.ts";
import {airportAircraftMatrix,airportFlightPose,airportParkedAircraft,airportShuttleModel} from "./islandAirService.ts";
import {cityReflection,facadeRoughness} from "./cityReflection.ts";
import {TownGlass} from "./townGlass.ts";
import {windowAtlas} from "./windowAtlas.ts";
import {buildCityFixtureRenderer} from "./cityFixtureRenderer.ts";
import {riverStones} from "./riverStones.ts";
import waterShader from "./islandWater.wgsl?raw";
import {createIslandWater,type WaterMesh} from "./islandWater.ts";
import {curtainAtlas,curtainFinish,landmarkFinish} from "./curtainAtlas.ts";
import {acquireFacadeMaterial,facadeWeathering,proceduralFacadeFinish} from "./proceduralFacade.ts";
import {palmFacadeParcel,palmFacadePoint} from "./palmFacadeSite.ts";
import {terrainContact} from "./terrainContact.ts";
import { groundFlora, floraHeightRange, floraCapacity, farFloraCapacity, farMeadowRadius, type FloraSink, type GroundSpecies } from "./groundFlora.ts";
import {groundSiteIndex,soilWeights} from "./groundSites.ts";
import {islandClimate} from "./habitat.ts";
import { meadowBlades } from "./meadowModel.ts";
import {groundPlantCells} from "./groundPlantCells.ts";
import {exteriorVisibleFrom,pavementDetailWidth,subpixelPavement,type PackedSurfaces} from "./surfacePatches.ts";
import {rockShapes,rockMatrix,rockfallBounds,type Outcrop} from "./outcrops.ts";
import { ForestLod } from "./forestLod.ts";
import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import { townRenderer } from "./townRenderer.ts";
import type { Scene, SceneCamera, InstancedMesh, GeometryData, StandardMesh, SpotLight } from "forgeng";
import type { World, EntryHinge, WorldBuildingPart, V3 } from "./contracts.ts";
import {drapeGeometry} from "./windowDrapes.ts";
import {entryPose,entryOpenFraction} from "./entryDoors.ts";
import { Terrain } from "./terrain.ts";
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
import { seedOf, transform } from "./math.ts";
import { neighborhoodMaterials } from "./neighborhoodMaterials.ts";
import {civicPavers,facadeColor} from "./exteriorMaterials.ts";
import type { NeighborhoodFinishes } from "./buildingFinishes.ts";
import { meadowFlowers, plantModels } from "./plantModels.ts";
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
  private updateCapeTraffic?: (seconds:number)=>void;
  motorwayTraffic?:MotorwayTraffic;
  private updateMotorwayTraffic?: (eye:ArrayLike<number>,rider?:MotorwayVehicle,showRider?:boolean)=>void;
  private updateAircraft?: (seconds:number)=>void;
  private facadeProbe?:GPUTexture;
  private facadeMaterial?:ReturnType<typeof acquireFacadeMaterial>;
  private vehicleMaterials?:ReturnType<typeof createVehicleMaterials>;
  private palmLamp?:{update(eye:ArrayLike<number>,enabled:boolean):void;destroy():void};
  private curtainAtlases=new Map<string,ReturnType<typeof curtainAtlas>>();
  private signTextures:GPUTexture[]=[];
  private spillMaps:GPUTexture[]=[];
  constructor(private readonly waterfrontFinish=true){}
  setTime(time:TimeOfDay) {
    this.time=time;
    this.water?.setTime(time);
    this.lampLens?.setEmissive(time==="day"?0:4);
    for(const lens of this.transitLenses)lens.setEmissive(time==="day"?0:2.8);
    this.porchLens?.setEmissive(time==="day"?0:2.8);
    this.roomLight?.setEmissive(time==="night"?0.85:0.6);
    this.distantRoomLight?.setEmissive(time==="night"?.85:time==="dusk"?.6:0);
    this.vehicleMaterials?.setLights(time!=="day");
    this.show();
  }
  private landscape?: ReturnType<typeof import("./groundBake.ts").bakeGround>;
  private groundDetail?: GroundDetail;
  private windMaterials: {setWindSwayMaxRadians(value:number):void; amplitude:number}[] = [];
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
  private lastTime?:TimeOfDay;
  private lastWalking=false;
  private lastViewProjection=new Float32Array(16);
  private lastEye = [Infinity, Infinity, Infinity];
  updateVegetation(camera:SceneCamera, walking:boolean, viewportHeight:number,shadowExtent=144,rider?:MotorwayVehicle,showRider=false) {
    const {position:eye,target,viewProjectionMatrix,projectionMatrix}=camera;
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
    this.vehicleMaterials?.setCovered(tunnelLights>0 && !!this.terrain && this.terrain.surface(eye[0],eye[2])>eye[1]+2);
    if(this.layers.roads)this.updateTrain?.(performance.now()/1000);
    if(this.layers.roads)this.updateFerry?.(performance.now()/1000);
    if(this.layers.roads)this.updateBus?.(performance.now()/1000);
    if(this.layers.roads)this.updateCapeTraffic?.(performance.now()/1000);
    if(this.layers.roads)this.updateMotorwayTraffic?.(eye,rider,showRider);
    if(this.layers.roads)this.updateAircraft?.(performance.now()/1000);
    if(this.layers.roads)this.updateCityFixtures?.(eye,performance.now()/1000);
    const dx=target[0]-eye[0],dy=target[1]-eye[1],dz=target[2]-eye[2],len=Math.hypot(dx,dy,dz)||1;
    const groundVisible=this.layers.terrain&&!this.layers.slope;
    this.groundDetail?.update(walking?eye:target,groundVisible&&(walking||len<100),
      groundVisible&&!walking&&len<1250?Math.min(195,Math.max(40,len*.42)):0);
    const moved=Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])>=0.5;
    if(moved || viewportHeight!==this.lastHeight || this.lastTime!==this.time || walking!==this.lastWalking ||
      viewProjectionMatrix.some((value,i)=>value!==this.lastViewProjection[i])) {
      this.lastViewProjection.set(viewProjectionMatrix);this.lastWalking=walking;
      this.lastHeight=viewportHeight;this.lastTime=this.time;
      const {outsideSphere}=createCameraFrustum(viewProjectionMatrix);
      const fx=viewProjectionMatrix[3],fy=viewProjectionMatrix[7],fz=viewProjectionMatrix[11];
      const v=1/Math.abs(projectionMatrix[5]),u=1/Math.abs(projectionMatrix[0]),focal=viewportHeight/(2*v);
      this.updateUnderstorey?.(eye,focal,outsideSphere);
      const shadowReach=this.time==="dusk"?5:2.5;
      for(const forest of this.forests.values())
        forest.update(eye,fx,fy,fz,focal,outsideSphere,shadowReach);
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
          terrainInShadowWindow(p.x,p.y,p.z,p.radius,walking?eye:target,shadowExtent,daylight[this.time].direction);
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
    for (const wind of this.windMaterials) wind.setWindSwayMaxRadians(wind.amplitude * strength);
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
    waterMesh:WaterMesh,initialView?:string,
  ): Promise<boolean> {
    let lastYield = performance.now();
    const yieldFrame = async () => {
      if (performance.now() - lastYield > 4) {
        await new Promise((resolve) => setTimeout(resolve, 0));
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
      this.batches.push(b);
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
    const vehicleBatch=async (
      kind:Parameters<typeof cityVehicleModel>[0],
      finish:Parameters<typeof cityVehicleModel>[1],
      matrices?:Float32Array[],colors?:string[],capacity?:number,
    )=>{
      const mesh=await batch(cityVehicleModel(kind,finish),"roads","#ffffff",matrices,colors,true,capacity!==undefined,capacity);
      vehicleSurface(mesh,finish!=="paint",finish!=="paint"&&kind!=="trailer");
      return mesh;
    };
    const region=world.region;
    const airports=region?.airports;
    const initialFlight=airportFlightPose(airports,0);
    if(airports?.airports.length){
      const parked=airportParkedAircraft(airports.airports),slot=parked.length;
      if(initialFlight)parked.push(airportAircraftMatrix(IDENTITY,initialFlight));
      if(parked.length){
        const aircraft=await batch(airportShuttleModel(),"roads","#ffffff",parked,undefined,true);
        vehicleSurface(aircraft);
        if(aircraft && initialFlight){
          const epoch=performance.now()/1000;
          this.updateAircraft=now=>{
            const pose=airportFlightPose(airports,now-epoch);
            if(pose)setInstanceMatrix(aircraft,slot,airportAircraftMatrix(IDENTITY,pose));
          };
        }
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
      const motorway=motorwayTrafficService(region.roads,(x,z)=>t.surface(x,z),world.settings.seed,region.streetFixtures?.signals);
      if(motorway){
        this.motorwayTraffic=motorway;
        const kinds=["sedan","wagon","tractor","trailer"] as const;
        const capacity=96;
        const colors=["#e0ded5","#36465a","#445f74","#a54c3e","#aaaead","#4c6d61","#293035","#c69957"].map(color=>[...rgb(color),1]);
        const streams:{kind:typeof kinds[number];details:Batch;paint?:Batch}[]=[];
        for(const kind of kinds){
          if(!await vehicleBatch(kind,kind==="trailer"?"all":"details",undefined,undefined,capacity))continue;
          const details=this.batches.at(-1)!;
          const paint=kind!=="trailer"&&await vehicleBatch(kind,"paint",undefined,undefined,capacity)?this.batches.at(-1):undefined;
          streams.push({kind,details,paint});
        }
        const resize=(b:Batch,count:number)=>{
          if(b.count===count)return;
          b.count=count;b.mesh.setInstanceCount(this.visibleCount(b));
        };
        this.updateMotorwayTraffic=(eye,rider,showRider)=>{
          const visible:{car:MotorwayVehicle;distance:number}[]=[];
          for(const car of motorway.cars){
            if(car===rider?!showRider:!car.active)continue;
            const [x,y,z]=motorway.point(car),distance=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
            if(distance<=1800**2)visible.push({car,distance});
          }
          visible.sort((a,b)=>Number(b.car===rider)-Number(a.car===rider)||a.distance-b.distance);
          for(const {kind,details,paint} of streams){
            const part=kind==="tractor"||kind==="trailer"?kind:"body";
            let slot=0;
            for(const {car} of visible){
              if(car.kind!==(part==="body"?kind:"truck"))continue;
              const matrix=motorway.matrix(car,part);
              setInstanceMatrix(details.mesh,slot,matrix);
              if(paint)setInstance(paint.mesh,slot,matrix,colors[car.tint]);
              if(++slot===capacity)break;
            }
            resize(details,slot);
            if(paint)resize(paint,slot);
          }
        };
      }
      const traffic=capeTrafficService(region,(x,z)=>t.surface(x,z));
      if(traffic){
        const kinds:TrafficVehicleKind[]=["bus","taxi","police","sedan","wagon"];
        const streams:{meshes:InstancedMesh[];cars:typeof traffic.cars;
          changed:{edge:number;d:number;turning:boolean}[]}[]=[];
        for(const kind of kinds){
          const cars=traffic.cars.filter(c=>c.kind===kind);
          if(!cars.length)continue;
          const colored=kind==="sedan"||kind==="wagon",poses=cars.map(traffic.matrix);
          const shell=await vehicleBatch(kind,colored?"details":"all",poses);
          const paint=colored?await vehicleBatch(kind,"paint",poses,cars.map(c=>c.paint)):undefined;
          const meshes=[shell,paint].filter((m):m is InstancedMesh=>!!m);
          if(meshes.length)streams.push({meshes,cars,changed:cars.map(()=>({edge:-1,d:-Infinity,turning:false}))});
        }
        this.updateCapeTraffic=now=>{
          traffic.tick(now);
          for(const {meshes,cars,changed} of streams)cars.forEach((car,i)=>{
            const old=changed[i];
            if(old.edge===car.edge&&old.turning===car.turning&&Math.abs(old.d-car.d)<.018)return;
            old.edge=car.edge;old.turning=car.turning;old.d=car.d;
            const pose=traffic.matrix(car);
            for(const mesh of meshes)setInstanceMatrix(mesh,i,pose);
          });
        };
      }
      this.vehicleMaterials?.setLights(this.time!=="day");
      const lines=cityBusLines(region);
      if(lines.length){
        const services=lines.flatMap(line=>{
          const bus=harborBusService(line,(x,z)=>t.surface(x,z));
          return [0,bus.period/2].map(delay=>({bus,delay,last:-Infinity}));
        });
        const epoch=performance.now()/1000;
        const fleet=await batch(harborBusModel(),"roads","#ffffff",services.map(({bus,delay})=>bus.matrix(bus.position(delay))),undefined,true);
        vehicleSurface(fleet);
        if(fleet){
          this.updateBus=now=>{
            services.forEach((service,i)=>{
              const {bus,delay}=service,d=bus.position(now-epoch+delay);
              if(Math.abs(d-service.last)<.04)return;
              service.last=d;
              setInstanceMatrix(fleet,i,bus.matrix(d));
            });
          };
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
      const hull=await batch(ferryModel(),"roads","#ffffff",undefined,undefined,true);
      vehicleSurface(hull);
      if(hull){
        const transform=IDENTITY.slice();
        this.updateFerry=seconds=>{
          const {point,yaw}=ferryPose(ferry,seconds);
          transform[0]=transform[10]=Math.cos(yaw);
          transform[2]=Math.sin(yaw);transform[8]=-transform[2];
          transform[12]=point[0];transform[13]=point[1];transform[14]=point[2];
          setInstanceMatrix(hull,0,transform);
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
    const lamps=streetLamps(world,t);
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
    },b=>b.mesh.setInstanceCount(this.visibleCount(b)));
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
    await surfaceBatches("sidewalks","#d8d5cd",paving);
    await surfaceBatches("waterfrontWalk",this.waterfrontFinish?"#ddd3c2":"#d8d5cd",mesh=>{
      paving(mesh);
      if(this.waterfrontFinish){
        const surface=mesh.getMaterial() as {setNormalStrength(v:number):void;setRoughness(v:number):void};
        surface.setNormalStrength(.68);surface.setRoughness(.89);
      }
    });
    await surfaceBatches("sidewalkJoints","#736e64");
    await surfaceBatches("curbs","#b4b2a9");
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
      this.facadeProbe=await cityReflection(scene.getEngine().getDevice(),world.region,t);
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
    const bindWind=(mesh:InstancedMesh,amplitude:number,profile:number)=>{
      const material=mesh.getMaterial() as {setGpuInstanceAnimation(mode:number,speed:number):void;setWindSwayMaxRadians(value:number):void};
      // All plants use one clock. The spare animation parameter identifies their response.
      material.setGpuInstanceAnimation(2,profile);
      material.setWindSwayMaxRadians(amplitude*this.windStrength);
      this.windMaterials.push({amplitude,setWindSwayMaxRadians:value=>material.setWindSwayMaxRadians(value)});
    };
    const models=await plantModels();
    for (const model of models) {
      if (!current()) { this.destroy(); return false; }
      const selected = species.get(model.kind);
      if (!selected?.length) continue;
      const woody=isTree(model.kind) || isShrub(model.kind);
      const matrices = woody?[]:selected.map(({origin:[x,y,z],yaw,scale}) => {
        const c=Math.cos(yaw)*scale, s=Math.sin(yaw)*scale;
        return new Float32Array([c,0,-s,0, 0,scale,0,0, s,0,c,0, x,y,z,1]);
      });
      const colors = model.texture === "flower"
        ? selected.map(({origin:[x,,z]}) => ["#ffffff","#ffc7cf","#eacffa"][Math.abs(Math.floor(x/9)+Math.floor(z/9))%3])
        : model.kind === "grass" ? selected.map(({origin:[x,y,z]}) => {
          const dry=islandClimate(x,z,y,t.landscape.wetAt(x,z),t.seed).dry;
          return dry>.55?"#b59a59":dry>.28?"#9a985f":"#738050";
        }) : undefined;
      const far=model.far || model.texture==="crown";
      const variable = woody || model.kind === "fern" || model.kind === "grass" || model.kind === "daisies" || model.kind === "reeds";
      let cells=plantCells.get(model.kind);
      if(variable && !woody && !cells){cells=groundPlantCells(selected);plantCells.set(model.kind,cells);}
      const capacity=cells?.capacity??selected.length;
      const mesh = await batch(model.mesh,"vegetation",model.color,matrices,colors,woody,variable,capacity);
      if (mesh) {
        if (model.texture) materials.applyPlant(mesh,model.texture);
        if (woody) {
          let forest=this.forests.get(model.kind);
          if(!forest){forest=new ForestLod(selected,isShrub(model.kind));this.forests.set(model.kind,forest);}
          const batch=this.batches.at(-1)!;
          const instance=mesh as unknown as {setInstanceColor(i:number,r:number,g:number,b:number,a:number):void};
          const [red,green,blue]=rgb(model.color);
          const tones=forest.tones;
          forest.levels[far?"far":model.middle?"middle":"near"].sinks.push({
            write:(slot,matrix,alpha,id)=>setInstance(mesh,slot,matrix,[red*tones[3*id],green*tones[3*id+1],blue*tones[3*id+2],alpha]),
            tint:(slot,alpha,id)=>instance.setInstanceColor(slot,red*tones[3*id],green*tones[3*id+1],blue*tones[3*id+2],alpha),
            resize:count=>{batch.count=count;mesh.setInstanceCount(this.visibleCount(batch));}
          });
        } else if (cells) this.vegetationViews.push({
          batch:this.batches[this.batches.length-1], plants:selected, cells, matrices,
          tints:selected.map((_,i)=>rgb(colors?.[i] ?? model.color)),
          slots:new Int32Array(capacity).fill(-1), heights:new Float32Array(capacity),
        });
        const kind=model.kind;
        if(kind==="grass")bindWind(mesh,.35,1.25);
        else if(kind==="willow")bindWind(mesh,.19,1.5);
        else if(kind==="palm")bindWind(mesh,.18,1.625);
        else if(kind==="fir" || kind==="pine")bindWind(mesh,.084,.75);
        else if(kind==="poplar")bindWind(mesh,.14,1.75);
        else if(woody)bindWind(mesh,isShrub(kind)?.19:.135,1);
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
    this.vehicleMaterials?.destroy();this.vehicleMaterials=undefined;
    this.palmLamp?.destroy();this.palmLamp=undefined;
    for(const atlas of this.curtainAtlases.values())atlas.texture.destroy();this.curtainAtlases.clear();
    this.updateCityFixtures=undefined;
    this.updateCapeTraffic=undefined;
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
    this.windMaterials=[];this.updateUnderstorey=undefined;
    this.vegetationViews=[];this.rockViews=[];this.pavementBounds=[];this.groundBounds=[];this.forests.clear();
  }
}
