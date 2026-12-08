import {harborFrame,type HarborFrame} from "./harborFrame.ts";
import {quayView} from "./quayVista.ts";
import {boulevardView,headwaterView,houseFrontageView,type WalkView} from "./walkViews.ts";
import {fixtureCollision} from "./cityFixtureMeshes.ts";
import {riverStones} from "./riverStones.ts";
import {beachView} from "./shoreline.ts";
import {ferryFloor,ferryPose,type FerryTerminal} from "./bayFerry.ts";
import {orbitDepth} from "./orbitDepth.ts";
import type {RenderTile} from "./geometry.ts";
import {roadViews,type RoadViews} from "./roadViews.ts";
import {drivePose,motorwayRoute,scenicDrive,type MotorwayRoute} from "./motorwayNetwork.ts";
import {highwayCollision} from "./highwayStructures.ts";
import {worldProtection} from "./motorwayProtection.ts";
import {motorwayDriveStops} from "./motorwayDriveStops.ts";
import type {MotorwayTraffic,MotorwayVehicle} from "./motorwayTraffic.ts";
import {kmh,wrap} from "./motorwayTrafficRoads.ts";
import {regionalRoadPlaces} from "./regionalRoadViews.ts";
import {islandRailFloor,railGuardBlocks} from "./islandRailMesh.ts";
import {railWalkingGround} from "./railWalkingGround.ts";
import {railLineView} from "./railLineView.ts";
import type {RailPassenger} from "./railPassenger.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import {rockSurface} from "./outcrops.ts";
import {corridorDistance} from "./woodland.ts";
import {localPoint,sitePart} from "./townPlan.ts";
import type { SceneCamera } from "forgeng";
import type { World, XZ, V3, WorldBuildingPart, BuildingOutput } from "./contracts.ts";
import { isTree, type Plant } from "./planting.ts";
import {inDistrict} from "./districtFootprint.ts";
import {cityPavement,cityWalkingSurface,publicSpaceId} from "./cityPavement.ts";
import {packCityWalk,walkFromGrid,type CityWalkGrid} from "./cityWalkGrid.ts";
import {urbanFrontageFloor} from "./urbanFrontageFinish.ts";
import {capeCoreOverview,capeCoreWalkView,civicFloor,civicStart,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {civicBuildingView} from "./civicBuildings.ts";
import {capeCoreBlocks,capeCoreOverviewTarget,capeCoreOverviewYaw,capeCorePoint,capeCrownOutline,capeCrownOverview,capeQuarterViews,capeSideDistricts,capeWestBuildingPlots,capeWestOutline,capeWestOverview} from "./capeCoreStreets.ts";
import {capeCrownIds} from "./capeCrown.ts";
import {capeCentralLakeId,capeCentralParkId} from "./capeCentralPark.ts";
import {capeWaterfrontId} from "./capeWaterfront.ts";
import {capeSportsId} from "./capeSportsDistrict.ts";
import {gardenHeightsId} from "./capeGardenHeights.ts";
import {capeWaterfrontWalking,capeWaterfrontWalkView} from "./capeWaterfrontSurface.ts";
import {palmFacadeParcel,palmFacadePoint,palmFacadeView} from "./palmFacadeSite.ts";
import {capeGardenCourtsView,capeGardenCourtSite} from "./capeGardenCourts.ts";
import {capeOverviewFrame} from "./capeOverviewFrame.ts";
import {capeStationDistrictIds,capeStationDistrictOutline,capeStationDistrictOverview} from "./capeStationDistrict.ts";
import {CivicLiftTravel,civicFacilities,civicFacilityFloor,civicFacilityView} from "./civicFacilities.ts";
import { planSidewalks, sidewalkLift, type Sidewalk } from "./sidewalks.ts";
import { WEST, EAST, NORTH, SOUTH, MAP_SIZE, CORE_WEST, CORE_NORTH, CORE_SIZE, Terrain } from "./terrain.ts";
import {peninsulaShore} from "./coastline.ts";
import {planBlockGround} from "./blockGround.ts";
import {urbanPlanPlaces,urbanPlaceNames} from "./urbanPlanPlaces.ts";
import {coastalViews} from "./coastalHeights.ts";
import { clamp, inside } from "./math.ts";
import { fenceDistance } from "./fences.ts";
import {streetLamps,type StreetLamp} from "./streetLighting.ts";
import { CollisionWorld, Walker, partSolids, heightAt, circleContact, type Solid } from "../../src/scene/physics.ts";
import type {WalkingTrees} from "./walkingTrees.ts";
export class WorldCamera {
  walkingTrees?:()=>WalkingTrees|undefined;
  ferryWind=.7;
  camera: SceneCamera;
  target: [number, number, number] = [0, 6, 0];
  yaw = 0.8;
  pitch = 0.78;
  distance = 235;
  walking = false;
  ridingFerry=false;
  railPassenger?:RailPassenger;
  get ridingTrain(){return this.railPassenger?.riding??false;}
  private railHeading=0;
  civicLift?:CivicLiftTravel;
  private civicFacility?:ReturnType<typeof civicFacilities>;
  get drivingMotorway(){return this.drive!==undefined;}
  motorwayTraffic?:MotorwayTraffic;
  get motorwayRider(){return this.drive?.rider;}
  get motorwayChase(){return this.drive?.chase??false;}
  toggleMotorwayCamera(){
    if(this.drive?.rider)this.drive.chase=!this.drive.chase;
  }
  get motorwaySpeed(){return Math.round((this.drive?.rider?.speed??this.drive?.speed??0)*3.6);}
  get motorwayRideLabel(){
    const rider=this.motorwayRider;
    if(!rider)return "A1";
    if("code" in rider.path)return rider.path.code;
    if("entry" in rider.path)return rider.active?"White City":"Crown Landmark · dolazak";
    if(rider.ride==="city")return "A1 · izlaz kod stadiona";
    if(!rider.active&&rider.ride==="exit")return "Bulevar zaliva";
    return rider.path.road.motorwayRamp?.entering?"Izlaz sa A1":"Uključivanje na A1";
  }
  private motorway?:MotorwayRoute;
  private departure?:ReturnType<typeof scenicDrive>;
  private drive?:{station:number;direction:number;heading:number;speed:number;rider?:MotorwayVehicle;chase?:boolean};
  keys = new Set<string>();
  position: XZ = [0, 0];
  world?: World;
  terrain?: Terrain;
  get grounded(){return this.walker.grounded;}
  private structures?:ReturnType<typeof highwayCollision>;
  roadLightSolids=(x:number,z:number,radius:number)=>this.structures?.lightSolids(x,z,radius)??[];
  private railGround?:ReturnType<typeof railWalkingGround>;
  private stoneAt=rockSurface([]);
  private capeWalk=cityWalkingSurface([]);
  private surveyedWalk?:ReturnType<typeof walkFromGrid>;
  private waterfrontFloor?:ReturnType<typeof walkFromGrid>;
  private waterfrontWalls:Solid[]=[];
  private frontageFloor:ReturnType<typeof urbanFrontageFloor>=()=>undefined;
  private townWalkDistance=corridorDistance([],0);
  private sidewalks: Sidewalk[] = [];
  private trees = new Map<string,Plant[]>();
  private townColliders=new Map<number,XZ>();
  private townCells=new Map<string,number[]>();
  private poles:StreetLamp[]=[];
  private poleCells=new Map<number,StreetLamp[]>();
  private yardSurfaces: WorldBuildingPart[] = [];
  private depthRange?:ReturnType<typeof orbitDepth>;
  private orbitNear=0;
  private flightEye?: V3;
  private tourCue?: string;
  /** A bookmarked view is applied once. Live tours yield as soon as the player flies. */
  get followingTour() { return this.tourCue === "" && !this.flightEye && !this.walking; }
  acceptTourPose(cue: string, finished: boolean) {
    if (this.walking) return false;
    if (cue === this.tourCue) return this.followingTour && !finished;
    this.tourCue = cue;
    this.flightEye = undefined;
    return true;
  }
  private walker = new Walker(new CollisionWorld());
  private streetCollisionParts:WorldBuildingPart[]=[];
  private loadedBuildings = new Map<BuildingOutput,{id:string;cx:number;cz:number}>();
  private loadedBuildingSeq = 0;
  private canvas?: HTMLCanvasElement;
  beach?:ReturnType<typeof beachView>;
  roadDestinations:RoadViews={};
  private selectedParcel?: string;
  get destination(){return this.selectedParcel;}
  private eyeLevelView?: WalkView;
  private jumpRequested = false;
  private dragging = false;
  private px = 0;
  private py = 0;
  private abort = new AbortController();
  constructor(camera: SceneCamera) {
    this.camera = camera;
    camera.setFOV(48);
    camera.setClipping(0.8, MAP_SIZE * 4);
  }
  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const signal = this.abort.signal;
    const touches = new Map<number, XZ>();
    canvas.ownerDocument?.addEventListener("pointerlockchange", () => {
      this.dragging = false;
      this.keys.clear();
      this.jumpRequested = false;
    }, {signal});
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if(this.motorwayChase)return;
        canvas.focus({preventScroll:true});
        if (canvas.ownerDocument.pointerLockElement === canvas) return;
        if (e.pointerType === "touch") touches.set(e.pointerId, [e.clientX, e.clientY]);
        else if (this.walking && e.button === 0) this.captureMouse();
        this.dragging = true;
        this.px = e.clientX;
        this.py = e.clientY;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      },
      { signal },
    );
    const releasePointer = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      const remaining = touches.values().next().value;
      this.dragging = !!remaining;
      if (remaining) [this.px, this.py] = remaining;
    };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      canvas.addEventListener(name, releasePointer, {signal});
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if(this.motorwayChase)return;
        if (this.walking && canvas.ownerDocument.pointerLockElement === canvas) {
          this.yaw -= e.movementX * 0.0026;
          this.pitch = clamp(this.pitch + e.movementY * 0.0026, -1.53, 1.53);
          return;
        }
        if (!this.dragging) return;
        const previous = touches.get(e.pointerId);
        if (previous) {
          touches.set(e.pointerId, [e.clientX, e.clientY]);
          if (touches.size > 1) {
            const other = [...touches].find(([id]) => id !== e.pointerId)![1];
            const before = Math.hypot(previous[0] - other[0], previous[1] - other[1]);
            const after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
            if (!this.walking && touches.size === 2 && before > 1 && after > 1)
              this.zoom(before / after);
            return;
          }
        }
        const dx = e.clientX - this.px,
          dy = e.clientY - this.py;
        this.px = e.clientX;
        this.py = e.clientY;
        if (dx || dy) {
          if (!this.walking) this.startFlight();
          this.yaw -= dx * 0.006;
          this.pitch = clamp(this.pitch + dy * 0.005, -1.53, 1.53);
        }
      },
      { signal },
    );
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.walking)
          this.zoom(Math.exp(clamp(e.deltaY * 0.001, -2, 2)));
      },
      { passive: false, signal },
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey || this.drive || this.ridingFerry) return;
        if ((e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog[open],[aria-modal=true]")) return;
        if (this.walking && (e.code === "Space" || e.key === " ")) {
          e.preventDefault();
          if (!e.repeat) this.jumpRequested = true;
          return;
        }
        if (
          [
            "w",
            "a",
            "s",
            "d",
            ...(this.walking ? ["c"] : ["q", "e"]),
            "arrowup",
            "arrowdown",
            "arrowleft",
            "arrowright",
            "shift",
          ].includes(e.key.toLowerCase())
        ) {
          this.keys.add(e.key.toLowerCase());
          e.preventDefault();
        }
      },
      { signal },
    );
    window.addEventListener(
      "keyup",
      (e) => this.keys.delete(e.key.toLowerCase()),
      { signal },
    );
    const releaseInput = () => { touches.clear(); this.keys.clear(); this.jumpRequested = false; this.dragging = false; };
    window.addEventListener("blur", releaseInput, { signal });
    canvas.ownerDocument?.addEventListener("visibilitychange", () => {
      if (canvas.ownerDocument.hidden) releaseInput();
    }, {signal});
  }
  private presetEye(): V3 {
    const r = this.distance * Math.cos(this.pitch);
    return [this.target[0] + r * Math.sin(this.yaw), this.target[1] + this.distance * Math.sin(this.pitch),
      this.target[2] + r * Math.cos(this.yaw)];
  }
  private startFlight() {
    return this.flightEye ??= this.presetEye();
  }
  private zoom(factor: number) {
    const eye = this.startFlight();
    const step = this.distance * (1 - factor);
    const horizontal = step * Math.cos(this.pitch);
    eye[0] -= horizontal * Math.sin(this.yaw);
    eye[1] -= step * Math.sin(this.pitch);
    eye[2] -= horizontal * Math.cos(this.yaw);
  }
  private updateFlight(dt: number) {
    const eye = this.startFlight();
    const [x,y,z] = eye;
    const surface = this.terrain && x >= WEST && x <= EAST && z >= NORTH && z <= SOUTH
      ? this.terrain.surface(x,z) : this.world?.settings.water ?? 0;
    const clearance = Math.max(0, y - surface);
    const forward = Number(this.keys.has("w") || this.keys.has("arrowup")) - Number(this.keys.has("s") || this.keys.has("arrowdown"));
    const right = Number(this.keys.has("d") || this.keys.has("arrowright")) - Number(this.keys.has("a") || this.keys.has("arrowleft"));
    const up = Number(this.keys.has("e")) - Number(this.keys.has("q"));
    const speed = clamp(12 + clearance * .8, 12, 1800) * (this.keys.has("shift") ? 3 : 1);
    const step = speed * clamp(dt,0,.1) / Math.max(1,Math.hypot(forward,right,up));
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    eye[0] += (right * cy - forward * sy) * step;
    eye[1] += up * step;
    eye[2] -= (right * sy + forward * cy) * step;
    // Streaming and shadows still need a representative point along the line of sight.
    this.distance = clamp((clearance + up * step) / Math.max(.5,Math.sin(this.pitch)), 8, MAP_SIZE * 3);
    const reach = this.distance * Math.cos(this.pitch);
    this.target = [eye[0] - reach * sy, eye[1] - this.distance * Math.sin(this.pitch), eye[2] - reach * cy];
  }
  private captureMouse() {
    const canvas = this.canvas;
    if (canvas?.requestPointerLock && canvas.ownerDocument.pointerLockElement !== canvas) {
      // Embedded browsers may disable pointer lock. Drag-look remains available.
      canvas.requestPointerLock()?.catch(() => {});
    }
  }
  private leaveWalk() {
    if (this.canvas?.ownerDocument?.pointerLockElement === this.canvas && this.canvas)
      this.canvas.ownerDocument.exitPointerLock();
    this.walking = false;
    this.flightEye = undefined;
    this.ridingFerry=false;
    this.railPassenger?.leave();
    this.civicLift?.cancelRider();
    if(this.drive?.rider)this.motorwayTraffic?.release(this.drive.rider);
    this.drive=undefined;
    this.keys.clear();
    this.walker.height = 1.78;
    this.jumpRequested = false;
    this.dragging = false;
  }
  // Preserve a free flight already in progress when the full colliders arrive.
  retainFlight(){
    if(!this.flightEye)return;
    const eye=[...this.flightEye] as V3,target=[...this.target] as V3;
    const {yaw,pitch,distance,dragging,tourCue}=this,keys=[...this.keys];
    return ()=>{
      this.leaveWalk();
      this.flightEye=eye;this.tourCue=tourCue;this.target=target;this.yaw=yaw;this.pitch=pitch;this.distance=distance;
      this.dragging=dragging;
      for(const key of keys)this.keys.add(key);
      this.camera.setFOV(48);
    };
  }
  fit(world: World, terrain: Terrain, plants: Plant[] = [], tiles?:RenderTile[],surfaces?:PackedSurfaces,walkGrid?:CityWalkGrid,protection?:Parameters<typeof highwayCollision>[2],lamps?:StreetLamp[],extraColliders?:WorldBuildingPart[]) {
    this.depthRange=tiles?orbitDepth(world,tiles):undefined;
    this.trees.clear(); this.townColliders.clear(); this.poleCells.clear();
    for(const p of plants.filter(p=>isTree(p.kind))){
      const key=Math.floor(p.origin[0]/16)+","+Math.floor(p.origin[2]/16);
      const cell=this.trees.get(key) ?? []; cell.push(p);this.trees.set(key,cell);
    }
    this.world = world;
    this.civicFacility=civicFacilities(world);
    this.civicLift=this.civicFacility?new CivicLiftTravel(this.civicFacility.lifts):undefined;
    this.townCells.clear();
    const region=world.region;
    region?.sites.forEach((site,id)=>{
      const m=region.models[site.model],w=m.width/2+5,d=m.depth/2+5;
      const c=Math.abs(Math.cos(site.yaw)),s=Math.abs(Math.sin(site.yaw));
      const hx=c*w+s*d,hz=s*w+c*d,[x,,z]=site.origin;
      for(let j=Math.floor((z-hz)/32);j<=Math.floor((z+hz)/32);j++)
        for(let i=Math.floor((x-hx)/32);i<=Math.floor((x+hx)/32);i++){
          const key=i+","+j,ids=this.townCells.get(key);
          if(ids)ids.push(id);else this.townCells.set(key,[id]);
        }
    });
    this.streetCollisionParts=[...world.region?.furniture??[],...fixtureCollision(world.region?.streetFixtures),...walkGrid?.guards??[],...extraColliders??[]];
    const waterfront=capeWaterfrontWalking(world.region?.roads??[]);
    this.waterfrontFloor=waterfront.patches.length?walkFromGrid(packCityWalk(waterfront.patches),true):undefined;
    this.waterfrontWalls=waterfront.walls;
    this.walker.world.reset(this.streetCollisionParts);
    for(const wall of this.waterfrontWalls)this.walker.world.add(wall);
    this.loadedBuildings.clear();
    this.loadedBuildingSeq=0;
    this.sidewalks = planSidewalks(world);
    this.frontageFloor=urbanFrontageFloor(world.region?.sites??[]);
    const walks=!walkGrid&&world.region?.civicBlocks?
      cityPavement(world.region,planBlockGround(world.region).alleys,(x,z)=>terrain.surface(x,z)).surfaces:[];
    this.capeWalk=walkGrid?walkFromGrid(walkGrid):cityWalkingSurface(walks);
    const surveyed=walkGrid?.surveyed??(!walkGrid?packCityWalk(walks.filter(p=>p.surveyed)):undefined);
    this.surveyedWalk=surveyed?walkFromGrid(surveyed,true):undefined;
    this.poles=lamps??streetLamps(world,terrain,this.surveyedWalk);
    for(const pole of this.poles){
      const key=(Math.floor(pole.base[0]/16)+32768)*65536+(Math.floor(pole.base[2]/16)+32768);
      let list=this.poleCells.get(key);
      if(!list){list=[];this.poleCells.set(key,list);}
      list.push(pole);
    }
    this.terrain = terrain;
    this.beach=beachView(terrain);
    this.roadDestinations=roadViews(world.region?.roads??[],terrain);
    this.motorway=motorwayRoute(world.region?.roads??[],terrain);
    this.departure=undefined;
    if(this.motorway){
      const cities=(world.region?.settlements??[]).filter(c=>c.id==="cape"||c.id==="terraces");
      this.departure=scenicDrive(this.motorway,terrain,cities);
      const pose=drivePose(this.motorway,terrain,this.departure.start,this.departure.direction);
      this.roadDestinations.drive={...pose,distance:1,raised:true};
      // Approach the first mainline bore long enough for a signed tunnel visit.
      // Chainage follows the driving direction even when region.roads is reordered.
      const route=this.motorway;
      for(const [road,offset] of route.offsets){
        if(!road.tunnels?.length)continue;
        const first=route.stations.indexOf(offset);
        const bore=road.tunnels?.find(([a,b])=>{
          const start=route.stations[first+a],end=route.stations[first+b];
          return end-start>=250 && !route.frame(start-38).elevated;
        });
        if(!bore)continue;
        const station=route.stations[first+bore[0]];
        const {point,ahead}=drivePose(route,terrain,station,1);
        this.roadDestinations.tunnel={point,ahead,distance:38,raised:true};
        break;
      }
      const bridge=this.departure.bridge;
      if(bridge){
        const mid=(this.motorway.stations[bridge.first]+this.motorway.stations[bridge.last])/2;
        const {point,ahead}=drivePose(this.motorway,terrain,mid,this.departure.direction);
        this.roadDestinations.bridge={point:[point[0],point[1]-1.42,point[2]],ahead,distance:210,raised:true};
      }
    }
    this.structures=highwayCollision(world.region?.roads??[],terrain,protection??worldProtection(world,terrain));
    this.railGround=railWalkingGround(world.region?.islandRail,surfaces);
    this.stoneAt=rockSurface([...(world.region?.rocks??[]),...riverStones(terrain).map(s=>s.rock)]);
    this.townWalkDistance=corridorDistance((world.region?.walks??[]).map(points=>({points,width:2})),0);
    this.yardSurfaces = world.buildings.flatMap(b => b.parts.filter(p =>
      p.group === "yard" && (p.kind === "stairs" || p.kind === "paving")));
    this.yardSurfaces.push(...(world.region?.furniture??[]).filter(p=>p.kind==="stairs"));
    this.home();
  }
  home(all = false) {
    this.leaveWalk();
    this.selectedParcel = undefined;
    this.eyeLevelView = undefined;
    this.camera.setFOV(48);
    this.orbitNear=0;this.camera.setClipping(0.8, MAP_SIZE * 4);
    if (!this.world || !this.terrain) return;
    const corners: XZ[] = all
      ? [
          [WEST, NORTH],
          [WEST, SOUTH],
          [EAST, SOUTH],
          [EAST, NORTH],
        ]
      : this.world.parcels
          .filter((p) => p.validation.accepted)
          .flatMap((p) => p.boundary);
    if (!corners.length) corners.push(this.world.centre);
    const xs = corners.map((p) => p[0]),
      zs = corners.map((p) => p[1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2,
      z = (Math.min(...zs) + Math.max(...zs)) / 2;
    this.target = [x, this.terrain.surface(x, z), z];
    this.pitch = all ? 1.08 : 0.82;
    this.yaw = all ? .19 : 0.82;
    this.frameOverview(corners.map(([px,pz])=>[px,this.terrain!.surface(px,pz),pz]));
  }
  openIsland(){
    this.focus((WEST+EAST)/2,(NORTH+SOUTH)/2,"island");
    this.pitch=1.08;this.yaw=.19;
    this.frameOverview([[WEST,0,NORTH],[WEST,0,SOUTH],[EAST,0,SOUTH],[EAST,0,NORTH]]);
  }
  private viewportAspect(){
    const canvas=this.canvas;
    return canvas?.clientWidth&&canvas.clientHeight?canvas.clientWidth/canvas.clientHeight:this.camera.aspect||1;
  }
  private frameOverview(points:V3[],aspect=this.camera.aspect||1){
    const vertical=Math.tan(24*Math.PI/180),horizontal=vertical*aspect;
    const sy=Math.sin(this.yaw),cy=Math.cos(this.yaw),sp=Math.sin(this.pitch),cp=Math.cos(this.pitch);
    this.distance=Math.max(...points.map(([px,py,pz])=>{
      const dx=px-this.target[0],dy=py-this.target[1],dz=pz-this.target[2];
      const along=dx*sy+dz*cy,across=dx*cy-dz*sy;
      return along*cp+dy*sp+Math.max(Math.abs(across)/(horizontal*.9),Math.abs(dy*cp-along*sp)/(vertical*.7));
    }));
  }
  private findWalkableNear(x:number,z:number):XZ|undefined{
    if(!this.terrain||!this.world)return undefined;
    if(x<WEST||x>EAST||z<NORTH||z>SOUTH)return undefined;
    if(this.canWalk(x,z))return [x,z];
    for(const r of [1.5,3,5,8,11,14]){
      for(let i=0;i<12;i++){
        const ang=i*Math.PI/6;
        const cx=x+Math.cos(ang)*r,cz=z+Math.sin(ang)*r;
        if(this.canWalk(cx,cz))return [cx,cz];
      }
    }
    return undefined;
  }
  walk(lockMouse = true) {
    if (!this.world || !this.terrain) return;
    if (this.walking) {
      // Exit walk mode smoothly into free flight right above the player's current location.
      const [wx, wy, wz] = this.walker.position;
      const walkYaw = this.yaw;
      this.leaveWalk();
      this.eyeLevelView = undefined;
      this.camera.setFOV(48);
      this.orbitNear = 0;
      this.camera.setClipping(0.8, MAP_SIZE * 4);
      this.yaw = walkYaw + Math.PI;
      this.pitch = 0.22;
      this.distance = 18;
      this.flightEye = [wx, wy + 4.5, wz];
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), reach = this.distance * Math.cos(this.pitch);
      this.target = [
        this.flightEye[0] - reach * sy,
        this.flightEye[1] - this.distance * Math.sin(this.pitch),
        this.flightEye[2] - reach * cy,
      ];
      return;
    }
    const prevFlightEye = this.flightEye ? [...this.flightEye] as V3 : undefined;
    const prevTarget: V3 = [...this.target];
    const prevYaw = this.yaw;
    this.walking = true;
    this.flightEye = undefined;
    this.keys.clear();
    this.canvas?.focus?.({preventScroll:true});
    if (lockMouse) this.captureMouse();
    this.camera.setFOV(69);
    this.camera.setClipping(0.08, MAP_SIZE*1.5);

    const transport=this.roadDestinations[this.selectedParcel as keyof RoadViews];
    const hasExplicitBookmark=Boolean(this.eyeLevelView || transport?.raised);
    // Drop right onto the sidewalk/ground where the user is currently flying or looking
    // instead of teleporting back to the suburban park ring.
    if (!hasExplicitBookmark || prevFlightEye) {
      const anchorX = prevFlightEye ? prevFlightEye[0] : prevTarget[0];
      const anchorZ = prevFlightEye ? prevFlightEye[2] : prevTarget[2];
      const drop = this.findWalkableNear(anchorX, anchorZ)
        ?? (prevFlightEye ? this.findWalkableNear(prevTarget[0], prevTarget[2]) : undefined);
      if (drop) {
        this.position = drop;
        this.yaw = prevYaw + Math.PI;
        this.pitch = -0.055;
        this.walker.spawn([drop[0], this.walkingHeight(drop[0], drop[1]), drop[1]]);
        return;
      }
    }

    const park = this.world.parcels.find(p => p.use === "green" && p.validation.accepted);
    const places=this.world.region?.settlements??[];
    const settlement=places.find(s=>s.id===this.selectedParcel)??places.flatMap(s=>s.neighborhoods??[]).find(n=>n.id===this.selectedParcel);
    const boulevard=settlement?this.world.region!.roads.filter(r=>r.id.startsWith(settlement.id+"-")&&r.id.endsWith("-avenue"))
      .sort((a,b)=>Math.hypot(a.points[0][0]-settlement.focus[0],a.points[0][2]-settlement.focus[2])-Math.hypot(b.points[0][0]-settlement.focus[0],b.points[0][2]-settlement.focus[2]))[0]:undefined;
    const cityRoad=boulevard??(this.selectedParcel==="city" ? this.world.region?.roads.find(r=>r.from==="town-1-1" && r.id.endsWith("east")) : undefined);
    const regional=this.selectedParcel==="regional-link" ? this.world.region?.roads.find(r=>r.id==="regional-link") : undefined;
    const road = regional ?? cityRoad ?? this.world.roads.find(r => r.id === park?.street.roadId) ?? this.world.roads[0];
    const trail=this.eyeLevelView ?? transport ?? (this.selectedParcel==="shore"?this.beach:this.selectedParcel==="dry"||this.selectedParcel==="tropical"?this.climateView(this.selectedParcel):this.selectedParcel==="river" ? this.fordView() : this.selectedParcel==="rock-face" ? this.rockView() : this.selectedParcel==="mountain" ? this.ascentView() :
      this.selectedParcel==="forest-trail" ? this.trailView() : undefined);
    const station=regional?Math.floor(regional.points.length*.48):0;
    const p=trail?.point ?? road.points[station];
    const end=trail?.ahead ?? (regional?regional.points[station+1]:road.points.at(-1)!);
    const dx=end[0]-p[0], dz=end[2]-p[2], length=Math.hypot(dx,dz);
    const offset=length && !this.eyeLevelView && this.selectedParcel!=="shore"?Math.min(11,length*0.18)/length:0;
    const house = this.world.buildings.find(b => b.parcelId === this.selectedParcel && b.family === "house");
    const target = trail || cityRoad || regional ? end : house?.entrance ?? park?.coordinates.origin ?? end;
    const start:XZ = house ? [house.approach[0],house.approach[2]] : [p[0]+dx*offset,p[2]+dz*offset];
    this.position = transport?.raised?[p[0],p[2]]:this.canWalk(...start)?start:[p[0],p[2]];
    this.yaw = Math.atan2(target[0]-this.position[0],target[2]-this.position[1]);
    this.pitch = this.eyeLevelView
      ? Math.atan2(p[1]+1.70-end[1], Math.hypot(end[0]-p[0], end[2]-p[2]))
      : -0.055;
    const civicView=this.selectedParcel==="civic-garden"||this.selectedParcel==="civic-station";
    this.walker.spawn([this.position[0],civicView?p[1]:transport?.raised?p[1]+.045:this.walkingHeight(...this.position),this.position[1]]);
  }
  private rockAnchor?:XZ;
  private rockView() {
    const region=this.world?.region;
    if(!region)return;
    const road=region.roads.find(r=>r.id==="regional-link");
    const seen=new Set<V3>();
    let best=-Infinity, view:{point:V3;ahead:V3;yaw:number;distance:number}|undefined;
    for(const r of region.rocks){
      if(!r.source || seen.has(r.source))continue;
      seen.add(r.source);
      const run=Math.hypot(r.source[0]-r.origin[0],r.source[2]-r.origin[2]);
      const drop=r.source[1]-r.origin[1];
      const distance=road?Math.min(...road.points.map(p=>Math.hypot(p[0]-r.origin[0],p[2]-r.origin[2]))):0;
      const anchorDistance=this.rockAnchor?Math.hypot((r.origin[0]+r.source[0])/2-this.rockAnchor[0],
        (r.origin[2]+r.source[2])/2-this.rockAnchor[1]):0;
      const baseScore=Math.min(22,drop)+Math.min(1,drop/Math.max(run,1))*8-distance*.035-anchorDistance;
      if(baseScore<=best)continue;
      const orbit=Math.max(32,Math.min(72,run*1.65));
      const cx=(r.origin[0]+r.source[0])/2,cz=(r.origin[2]+r.source[2])/2;
      const cy=(r.origin[1]+r.source[1])/2;
      for(const offset of [.42,-.48,.80,-.88]){
        const yaw=Math.atan2(r.origin[0]-r.source[0],r.origin[2]-r.source[2])+offset;
        const ex=cx+Math.sin(yaw)*orbit*Math.cos(.38),ez=cz+Math.cos(yaw)*orbit*Math.cos(.38);
        const ey=cy+orbit*Math.sin(.38);
        let score=baseScore;
        // Check both the face and its foot so nearby foliage cannot fill the preview.
        for(const aim of [[cx,cy,cz],r.origin]){
          for(let u=.12;u<=1;u+=.08){
            const x=aim[0]+(ex-aim[0])*u,z=aim[2]+(ez-aim[2])*u,y=aim[1]+(ey-aim[1])*u;
            for(let j=Math.floor((z-9)/16);j<=Math.floor((z+9)/16);j++)
            for(let i=Math.floor((x-9)/16);i<=Math.floor((x+9)/16);i++){
              if(this.trees.get(i+","+j)?.some(p=>y<p.origin[1]+p.scale*1.1 && y>p.origin[1] && Math.hypot(x-p.origin[0],z-p.origin[2])<p.scale*.53+1))
                score-=3;
            }
          }
        }
        if(score>best){best=score;view={point:r.origin,ahead:r.source,yaw,distance:orbit};}
      }
    }
    return view;
  }
  focusRock(anchor?:XZ,yaw?:number,distance?:number){
    this.rockAnchor=anchor;
    if(anchor && yaw!==undefined && distance!==undefined && Number.isFinite(yaw) && Number.isFinite(distance)){
      this.focus(...anchor,"rock-face");
      this.pitch=.38;
      this.yaw=yaw;
      this.distance=Math.max(12,Math.min(120,distance));
      return;
    }
    const view=this.rockView();
    if(!view)return;
    const {point,ahead}=view;
    this.focus((point[0]+ahead[0])/2,(point[2]+ahead[2])/2,"rock-face");
    this.target[1]=(point[1]+ahead[1])/2;
    this.pitch=.38;
    this.yaw=view.yaw;
    this.distance=view.distance;
  }
  private trailView() {
    const region=this.world?.region;
    const path=region?.trails.at(region.lookoutTrailIndex===undefined?-1:region.lookoutTrailIndex-1);
    if(!path || path.length<3)return;
    const station=Math.floor(path.length*.30);
    return {point:path[station],ahead:path[Math.min(station+3,path.length-1)]};
  }
  private ascentView() {
    const region=this.world?.region,index=region?.lookoutTrailIndex;
    if(!region || index===undefined)return;
    const path=region.trails[index];
    return {point:path[0],ahead:path[1]};
  }
  focusMountain() {
    this.focus(3252,-1208,"mountain");
    this.yaw=.65;this.pitch=.44;this.distance=2940;
  }
  focusTrail(){
    const trail=this.trailView();
    if(!trail)return;
    const {point,ahead}=trail;
    this.focus(point[0],point[2],"forest-trail");
    this.yaw=Math.atan2(point[0]-ahead[0],point[2]-ahead[2])+.20;
    this.pitch=.77;
    this.distance=58;
  }
  private fordView(){
    if(!this.terrain)return;
    const f=this.terrain.landscape.ford;
    const bank=(s:number):V3=>{
      const x=f.x+s*f.dz*(f.width+15),z=f.z-s*f.dx*(f.width+15);
      return [x,this.terrain!.surface(x,z),z];
    };
    return {point:bank(-1),ahead:bank(1)};
  }
  private climateView(id:"dry"|"tropical"){
    const p=this.world?.region?.climates?.[id];if(!p||!this.terrain)return;
    for(let i=0;i<32;i++){
      const x=p[0]+Math.cos(2.4*i)*i,z=p[2]+Math.sin(2.4*i)*i;
      if(!this.canWalk(x,z))continue;
      return {point:[x,this.terrain.surface(x,z),z] as V3,ahead:[x+3,p[1],z+8] as V3};
    }
  }
  focusClimate(id:"dry"|"tropical"){
    const p=this.world?.region?.climates?.[id];if(!p)return;
    this.focus(p[0],p[2],id);this.distance=165;this.pitch=.46;
  }
  focusFoliage(id:string){
    const region=this.world?.region,t=this.terrain;
    if(!region || !t || !["palm-grove","willow-bank","meadow-grass"].includes(id))return false;
    let center=region.meadow,height=.55,run=8;
    if(id!=="meadow-grass"){
      const palm=id==="palm-grove",ford=t.landscape.ford;
      const anchor=palm?region.climates?.tropical:[ford.x,0,ford.z];
      if(!anchor)return false;
      let best:Plant|undefined,score=Infinity;
      for(const cell of this.trees.values())for(const p of cell){
        if(p.kind!==(palm?"palm":"willow"))continue;
        const d=Math.hypot(p.origin[0]-anchor[0],p.origin[2]-anchor[2]);
        if(d>=score)continue;
        if(palm && region.settlements?.some(s=>inDistrict(s,p.origin[0],p.origin[2],30)))continue;
        best=p;score=d;
      }
      if(!best)return false;
      center=best.origin;height=best.scale*.51;run=best.scale*1.75;
    }
    if(!center)return false;
    const [x,y,z]=center,ahead:V3=[x,y+height,z];
    for(let i=0;i<16;i++){
      const a=.8+i*2.4,dx=Math.cos(a)*run,dz=Math.sin(a)*run;
      const px=x+dx,pz=z+dz,h=t.surface(px,pz);
      if(!this.canWalk(px,pz) || h<t.waterLevel(px,pz)+.2)continue;
      if([.25,.5,.75].some(f=>t.surface(px-dx*f,pz-dz*f)>(h+1.9)*(1-f)+ahead[1]*f-.25))continue;
      this.focus(x,z,id);this.target[1]=ahead[1];this.eyeLevelView={point:[px,h,pz],ahead};
      const rise=h+1.9-ahead[1];this.camera.setFOV(62);
      this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(rise,run);this.distance=Math.hypot(run,rise);
      return true;
    }
    return false;
  }
  focusRoadView(id:string,kilometre?:number){
    const driveMode=id==="drive-white-city"?"city":id==="drive-entry"?"entry":id==="drive-exit"?"exit":id==="drive"?"scenic":undefined;
    if(driveMode&&this.departure&&this.motorway&&this.terrain){
      const atKilometre=kilometre!==undefined&&Number.isFinite(kilometre)&&kilometre>=0&&kilometre*1000<this.motorway.length;
      const station=atKilometre?kilometre*1000:this.departure.start;
      const direction=atKilometre?1:this.departure.direction;
      const rider=this.motorwayTraffic?.ride(driveMode,station,direction);
      if(!rider&&driveMode!=="scenic")return false;
      const {point,ahead}=rider?this.riderView(rider):drivePose(this.motorway,this.terrain,station,direction);
      this.focus(point[0],point[2],id);
      this.yaw=Math.atan2(ahead[0]-point[0],ahead[2]-point[2]);this.pitch=0;
      this.drive={station,direction,heading:this.yaw,speed:rider?.speed??kmh(120),rider,chase:driveMode==="city"};
      this.walking=true;this.position=[point[0],point[2]];this.camera.setFOV(65);
      this.camera.setClipping(.16,MAP_SIZE*1.5);
      return true;
    }
    const view=this.roadDestinations[id as keyof RoadViews];if(!view)return false;
    const {point,ahead}=view;
    this.focus(point[0],point[2],id);this.target[1]=point[1]+3;
    this.yaw=Math.atan2(point[0]-ahead[0],point[2]-ahead[2])+(id==="tunnel"?.16:.78);
    this.pitch=id==="tunnel"?.23:.61;this.distance=view.distance;
    return true;
  }
  private riderView(rider:MotorwayVehicle){
    const {point,yaw,pitch}=this.motorwayTraffic!.pose(rider);
    point[1]+=1.32;
    const ahead:V3=[point[0]+Math.cos(yaw)*12,point[1]+Math.tan(pitch)*12,point[2]+Math.sin(yaw)*12];
    return {point,ahead};
  }
  focusPublicSpace(id:string){
    if(id===capeGardenCourtsView&&this.world?.region?.sites.some(capeGardenCourtSite)){
      const target=capeCorePoint(-595,-547,26),eye=capeCorePoint(-764,-533,92);
      const dx=eye[0]-target[0],dy=eye[1]-target[1],dz=eye[2]-target[2];
      this.focus(target[0],target[2],id);
      this.target[1]=target[1];
      this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(dy,Math.hypot(dx,dz));
      this.distance=Math.hypot(dx,dy,dz);this.camera.setFOV(59);
      return true;
    }
    if(id==="cape-core-passage"||id==="cape-core-rear"||id==="cape-core-courtyard"||id==="palm-avenue"||id===palmFacadeView)return this.focusAtEyeLevel(id);
    if(id==="cape-civic-centre"&&this.terrain&&this.world?.region){
      const {sites,models}=this.world.region;
      const institutions=sites.filter(site=>capeStationDistrictIds.has(site.civicParcel??""));
      if(!institutions.length)return false;
      const [x,y,z]=capeStationDistrictOverview;
      this.focus(x,z,id);this.target[1]=y;this.yaw=.44;this.pitch=.79;
      const frame=capeStationDistrictOutline.map(([x,z]):V3=>[x,this.terrain!.surface(x,z),z]);
      for(const site of institutions){
        const top=models[site.model].far.reduce((y,part)=>Math.max(y,part.center[1]+part.size[1]/2),0);
        frame.push([site.origin[0],site.origin[1]+top,site.origin[2]]);
      }
      this.frameOverview(frame,this.viewportAspect());
      return true;
    }
    const side=capeSideDistricts.find(district=>district.id===id);
    const avenues=id==="cape-crown-avenues";
    if((id==="cape-crown"||id==="cape-west-quarter"||side||avenues)&&this.terrain&&this.world?.region){
      const {sites,models}=this.world.region;
      const west=id==="cape-west-quarter";
      const addresses=west?capeWestBuildingPlots:capeCrownIds;
      const towers=sites.filter(({civicParcel=""})=>side?civicParcel.startsWith(side.label+" "):addresses.has(civicParcel));
      if(!towers.length)return false;
      const [x,y,z]=side?.overview??(west?capeWestOverview:capeCrownOverview);
      this.focus(x,z,id);
      this.target[1]=avenues?65:y;
      this.yaw=avenues?capeCoreOverviewYaw:side?.yaw??(west?-2.15:-1.17);
      this.pitch=avenues ? 1.47 : side ? .9 : west ? .86 : .99;
      const outline=side?.outline??(west?capeWestOutline:capeCrownOutline);
      const frame=outline.map(([x,z]):V3=>[x,this.terrain!.surface(x,z),z]);
      for(const site of towers){
        const model=models[site.model];
        const y=site.origin[1]+model.far.reduce((top,part)=>Math.max(top,part.center[1]+part.size[1]/2),0);
        frame.push([site.origin[0],y,site.origin[2]]);
      }
      this.frameOverview(frame,this.viewportAspect());
      return true;
    }
    const quarter=capeQuarterViews.get(id as "cape-core-north"|"cape-core-east"|"cape-core-south");
    if((id==="cape-core"||quarter)&&this.terrain&&this.world?.region?.civicInfrastructurePrepared){
      const blocks=quarter?capeCoreBlocks.filter(block=>block.district===quarter):capeCoreBlocks;
      const average=(axis:"u"|"v")=>blocks.reduce((sum,block)=>sum+block[axis]/blocks.length,0);
      const [cx,cy,cz]=quarter?capeCorePoint(average("u"),average("v"),
        blocks.reduce((sum,block)=>sum+block.level/blocks.length,0)+18):capeCoreOverviewTarget;
      this.focus(cx,cz,id);
      this.target[1]=cy;
      this.yaw=quarter?-.52:capeCoreOverviewYaw;this.pitch=.96;
      const outline=quarter?blocks.flatMap(({west,east,north,south})=>
        [[west,north],[east,north],[east,south],[west,south]].map(([u,v])=>{
          const [x,,z]=capeCorePoint(u,v);
          return [x,z];
        })):capeCoreOverview;
      const frame=capeOverviewFrame(this.world.region,(x,z)=>this.terrain!.surface(x,z),outline as XZ[],quarter);
      this.frameOverview(frame,this.viewportAspect());
      return true;
    }
    const block=this.world?.region?.civicBlocks?.find(b=>b.publicView && publicSpaceId(b.publicView)===id);
    const view=block?.publicView;
    if(!view||!this.terrain)return false;
    const {kind}=view;
    let {point,ahead}=view;
    if(kind==="passage" && block?.crossing){
      const [a,b]=block.crossing.paths.map(p=>p.landing);
      const cx=(a[0]+b[0])/2,cz=(a[1]+b[1])/2;
      const length=Math.hypot(ahead[0]-point[0],ahead[2]-point[2])||1;
      const ux=(ahead[0]-point[0])/length,uz=(ahead[2]-point[2])/length;
      const side=(point[2]-cz)*ux-(point[0]-cx)*uz;
      const trees=(this.world?.region?.trees??[]).filter(([x,z])=>Math.hypot(x-cx,z-cz)<58);
      let best=-Infinity;
      for(const along of [-34,34,-27,27,-40,40])for(const across of [side,-side]){
        const x=cx+along*ux-across*uz,z=cz+along*uz+across*ux;
        // Keep the sightline on a sidewalk and outside the crowns over it.
        if(this.capeWalk(x,z)<.1)continue;
        const dx=cx-x,dz=cz-z,ll=dx*dx+dz*dz;
        let clearance=6;
        for(const [tx,tz] of trees){
          const f=clamp(((tx-x)*dx+(tz-z)*dz)/ll,0,1);
          clearance=Math.min(clearance,Math.hypot(tx-x-f*dx,tz-z-f*dz));
        }
        const score=clearance-.035*Math.abs(Math.abs(along)-34);
        if(score>best){best=score;point=[x,this.terrain.surface(x,z)+.15,z];}
      }
      ahead=[cx,this.terrain.surface(cx,cz)+3.2,cz];
    }
    const dx=point[0]-ahead[0],dz=point[2]-ahead[2],length=Math.hypot(dx,dz)||1;
    this.focus(ahead[0],ahead[2],id);
    const ground=this.terrain.surface(point[0],point[2]),eye=ground+1.88;
    const at=kind==="greenway"?ahead[1]+1.4:kind==="passage"?ahead[1]:this.terrain.surface(ahead[0],ahead[2])+2.1;
    this.eyeLevelView={point:[point[0],ground+.15,point[2]],ahead:[ahead[0],at,ahead[2]]};
    if(kind==="square"){
      // An oblique arrival from a sidewalk shows both edges of the civic space.
      this.target=[point[0],ground+1.1,point[2]];
      this.yaw=Math.atan2(-dx,-dz);this.pitch=.28;this.distance=Math.max(26,length*1.55);
    }else{
      this.target=[ahead[0],at,ahead[2]];this.camera.setFOV(67);
      this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(eye-at,length);this.distance=Math.hypot(length,eye-at);
    }
    return true;
  }
  private quayWalk(terminal:FerryTerminal):WalkView{
    const [x,y,z]=terminal.quay,b=terminal.berth;
    const range=Math.hypot(b[0]-x,b[2]-z)||1;
    return {point:[x-2.2*(b[0]-x)/range,y,z-2.2*(b[2]-z)/range],ahead:[b[0],y+1.6,b[2]]};
  }
  focusHarbor(id:string){
    const region=this.world?.region,ferry=region?.ferry;
    if(!ferry)return false;
    if(id==="riva"||id.startsWith("riva-")){
      const view=quayView(region!,id);if(!view)return false;
      const {point,ahead}=view;
      this.focus(ahead[0],ahead[2],id);this.target=[...ahead];this.eyeLevelView=view;
      const dx=point[0]-ahead[0],dz=point[2]-ahead[2],dy=point[1]+1.7-ahead[1];
      this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(dy,Math.hypot(dx,dz));
      this.distance=Math.hypot(dx,dy,dz);this.camera.setFOV(38);return true;
    }
    if(id==="ferry"){this.boardFerry(performance.now()/1000);return true;}
    if(id==="quay" || id==="terrace-quay"){
      const terminal=ferry.terminals[id==="quay"?0:1],{point,ahead}=this.quayWalk(terminal);
      this.focus(point[0],point[2],id);
      this.eyeLevelView={point,ahead};
      this.target[1]=point[1]+1.3;
      this.yaw=Math.atan2(point[0]-ahead[0],point[2]-ahead[2])+.65;
      this.pitch=.34;this.distance=65;
      return true;
    }
    if(id!=="harbor")return false;
    this.openHarbor(harborFrame(region!,this.terrain));
    return true;
  }
  openAvenue(p:import("./openingDistricts.ts").ArrivalPose){
    this.focus(p.target[0],p.target[2],"cape");
    this.target=[...p.target];this.yaw=p.yaw;this.pitch=p.pitch;
    this.distance=Math.max(p.distance,(p.portraitDistance??0)*.48/this.viewportAspect());
    if(p.frame?.length)this.frameOverview(p.frame,this.viewportAspect());
  }
  openHarbor({a,b,centers,x,z,y,yaw}:HarborFrame){
    this.focus(x,z,"harbor");this.target[1]=y;this.yaw=yaw;
    const span=Math.hypot(b[0]-a[0],b[2]-a[2]);
    this.pitch=.49;
    const aspect=this.camera.aspect||1;
    if(aspect<.9){
      // Compose the shores in depth so both waterfronts fill a tall screen.
      const cape=centers.find(s=>s.id==="cape")?.center??a;
      const north=centers.find(s=>s.id==="terraces")?.center??b;
      const endOn=Math.atan2(cape[0]-north[0],cape[2]-north[2]);
      const angle=endOn-this.yaw;
      this.yaw+=.85*Math.atan2(Math.sin(angle),Math.cos(angle));
      this.pitch=.71;
      const frame:V3[]=[a,b];
      for(const s of centers){
        const [cx,cy,cz]=s.center;
        const margin=Math.min(230,Math.max(s.halfWidth,s.halfDepth)*.45);
        for(const ex of [-margin,margin])for(const ez of [-margin,margin])frame.push([cx+ex,cy+25,cz+ez]);
        frame.push([s.focus[0],s.focus[1]+(s.id==="cape"?180:45),s.focus[2]]);
      }
      this.frameOverview(frame);
      return true;
    }
    const radius=Math.max(span*.6,...centers.map(s=>Math.hypot(s.center[0]-x,s.center[2]-z)+Math.min(660,Math.max(s.halfWidth,s.halfDepth)*.65)));
    this.distance=radius/Math.min(.70,.42*aspect);
    return true;
  }
  private nearQuay():0|1|undefined{
    const ferry=this.world?.region?.ferry;if(!ferry)return;
    if(!this.walking)return this.selectedParcel==="quay"?0:this.selectedParcel==="terrace-quay"?1:undefined;
    for(const i of [0,1] as const){
      const q=ferry.terminals[i].quay;
      if(Math.hypot(this.position[0]-q[0],this.position[1]-q[2])<=12)return i;
    }
  }
  get visitingFerry(){return this.ridingFerry || this.nearQuay()!==undefined;}
  ferryAction(seconds:number){
    const f=this.world?.region?.ferry;
    if(!f||!this.visitingFerry)return "";
    const {dockedAt}=ferryPose(f,seconds);
    if(this.ridingFerry)return dockedAt===undefined?"Plovidba":"Iskrcaj se";
    return dockedAt===this.nearQuay()?"Ukrcaj se":"Čekanje broda";
  }
  private boardFerry(seconds:number){
    const f=this.world!.region!.ferry!;
    this.focus(f.terminals[0].berth[0],f.terminals[0].berth[2],"ferry");
    this.ridingFerry=this.walking=true;
    const p=ferryPose(f,seconds);
    const target=f.terminals[seconds%p.period>=p.half?0:1].quay;
    this.yaw=Math.atan2(target[0]-p.point[0],target[2]-p.point[2]);
    this.pitch=.04;this.camera.setFOV(69);this.camera.setClipping(.08,MAP_SIZE*1.5);
  }
  useFerry(seconds:number){
    const f=this.world?.region?.ferry;if(!f)return;
    const {dockedAt}=ferryPose(f,seconds);if(dockedAt===undefined)return;
    if(this.ridingFerry){
      this.focusHarbor(dockedAt===0?"quay":"terrace-quay");
      this.walk(false);
      const approach=f.terminals[dockedAt].access.at(-1)!;
      this.yaw=Math.atan2(approach[0]-this.position[0],approach[2]-this.position[1]);
      this.pitch=.03;
    }else if(dockedAt===this.nearQuay())this.boardFerry(seconds);
  }
  liftAction(){
    return this.walking&&!this.ridingFerry&&!this.ridingTrain?this.civicLift?.action(this.walker.position)??"":"";
  }
  useCivicLift(){
    if(!this.walking||this.ridingFerry||this.ridingTrain||!this.civicLift?.activate(this.walker.position))return false;
    this.jumpRequested=false;
    this.keys.clear();
    const heading=this.civicLift.rideHeading;
    if(heading!==undefined){this.yaw=heading;this.pitch=0;}
    return true;
  }
  trainAction(now:number){
    return this.walking&&!this.ridingFerry?this.railPassenger?.action(this.walker.position,now)??"":"";
  }
  useTrain(now:number){
    if(!this.walking||this.ridingFerry)return false;
    const ride=this.railPassenger?.use(this.walker.position,now);
    if(!ride)return this.ridingTrain;
    if(ride.waiting)return true;
    this.jumpRequested=false;this.keys.clear();
    if(ride.exit){
      this.walker.spawn(ride.exit);this.position=[ride.exit[0],ride.exit[2]];
      this.selectedParcel="rail-"+(ride.station.parentStation??ride.station.id);
      this.eyeLevelView={point:ride.exit,ahead:ride.station.point};
      this.pitch=.04;
    }else{
      this.yaw=this.railHeading=this.railPassenger!.view(now)!.yaw;
      this.pitch=.015;
    }
    return true;
  }
  focusTransportPlace(id:string){
    if(id.startsWith("road-")){
      const view=regionalRoadPlaces(this.world?.region).find(r=>r.id===id);
      if(!view)return false;
      const {point:[x,y,z],ahead}=view;
      this.focus(x,z,id);this.target[1]=y+1.4;this.eyeLevelView=view;
      const reach=Math.max(150,105/(this.camera.aspect||1));
      const heading=Math.atan2(x-ahead[0],z-ahead[2]);
      let rise=Infinity;
      for(const offset of [-.40,.40]){
        const yaw=heading+offset;
        let clearance=reach*.42;
        for(let i=1;i<=8;i++){
          const f=i/8;
          const h=this.terrain?.surface(x+f*reach*Math.sin(yaw),z+f*reach*Math.cos(yaw))??y;
          clearance=Math.max(clearance,(h+.8-this.target[1])/f);
        }
        if(clearance<rise){rise=clearance;this.yaw=yaw;}
      }
      this.pitch=Math.atan2(rise,reach);this.distance=Math.hypot(reach,rise);
      return true;
    }
    if(id==="rail-line"){
      const view=railLineView(this.world?.region?.islandRail?.lines.find(l=>l.kind==="regional"));
      if(!view)return false;
      const {point:[x,y,z],ahead}=view;
      this.focus(x,z,id);this.target[1]=y+1.3;
      const aspect=this.camera.aspect||1;
      this.yaw=Math.atan2(x-ahead[0],z-ahead[2])+(aspect<.8?.20:.36);
      this.pitch=.23;this.distance=Math.max(108,64/aspect);
      return true;
    }
    if(id.startsWith("drive-")&&this.world?.region){
      const stop=motorwayDriveStops(this.world.region.roads).find(s=>s.id===id);
      if(stop)return this.focusRoadView("drive",stop.km);
    }
    const region=this.world?.region;
    const airport=region?.airports?.airports.find(a=>a.id===id);
    if(airport){
      const [x,y,z]=airport.center;
      this.focus(x,z,id);this.target[1]=y+3;
      this.eyeLevelView={point:region!.roads.find(r=>r.id===airport.accessRoadId)?.points.at(-1)??airport.terminal,ahead:airport.center};
      this.yaw=Math.PI*.5+airport.yaw+.83;this.pitch=.51;
      this.distance=airport.length*Math.max(1.03,.87/(this.camera.aspect||1));
      return true;
    }
    const station=region?.islandRail?.stations.find(s=>"rail-"+s.id===id);
    if(!station)return false;
    const [x,y,z]=station.point;
    this.focus(x,z,id);this.target[1]=y+1.8;
    if(station.approach){
      const [start,next]=station.approach,dx=next[0]-start[0],dz=next[2]-start[2];
      const scale=12/(Math.hypot(dx,dz)||1);
      this.eyeLevelView={point:start,ahead:[start[0]+dx*scale,start[1]+.55,start[2]+dz*scale]};
    }else this.eyeLevelView={point:station.access,ahead:station.platform};
    this.yaw=Math.atan2(station.access[0]-x,station.access[2]-z)-.55;
    this.pitch=.39;this.distance=Math.max(112,100/(this.camera.aspect||1));
    return true;
  }
  focusPlanBlock(id:string,polygon:XZ[]){
    if(!polygon.length)return;
    const x=polygon.reduce((s,p)=>s+p[0],0)/polygon.length,z=polygon.reduce((s,p)=>s+p[1],0)/polygon.length;
    this.focus(x,z,id);this.target[1]+=9;this.pitch=.72;
    const radius=Math.max(...polygon.map(p=>Math.hypot(p[0]-x,p[1]-z)));
    this.distance=Math.max(120,2.8*radius/Math.min(1,this.camera.aspect||1));
  }
  focusStreetAddress({id,entrance,streetPoint}:import("./whiteCityAddresses.ts").WhiteCityAddress){
    const [x,y,z]=entrance;
    this.focus(x,z,id);
    this.target[1]=y+5;
    this.yaw=Math.atan2(streetPoint[0]-x,streetPoint[2]-z);
    this.pitch=.26;
    this.distance=Math.max(23,Math.hypot(streetPoint[0]-x,streetPoint[2]-z)+10);
  }
  get hasUrbanCourts(){
    const r=this.world?.region;
    return !!r?.peninsulaBlocks?.length && planBlockGround(r).alleys.length>0;
  }
  private focusUrbanCourt(){
    const region=this.world?.region,terrain=this.terrain;
    if(!region||!terrain)return;
    const score=(a:ReturnType<typeof planBlockGround>["alleys"][number])=>
      (a.district==="bay-south-shore"?8:0)+(a.through?5:0)+Math.min(12,a.buildings)
      +(a.use==="high-street"?4:0)+Math.min(3,Math.hypot(a.to[0]-a.from[0],a.to[1]-a.from[1])/20);
    const alleys=planBlockGround(region).alleys;
    if(!alleys.length)return;
    const a=alleys.reduce((best,alley)=>score(alley)>score(best)?alley:best);
    const [x,z]=a.from,dx=a.to[0]-x,dz=a.to[1]-z;
    const h=(u:number)=>terrain.surface(x+dx*u,z+dz*u);
    this.focus(x+dx*.53,z+dz*.53,"urban-court");
    this.target[1]=h(.53)+3;
    this.yaw=Math.atan2(-dx,-dz)+.30;this.pitch=.80;
    this.distance=Math.max(80,1.4*Math.hypot(dx,dz))/Math.min(1,this.camera.aspect||1);
    this.eyeLevelView={point:[x+dx*.04,h(.04),z+dz*.04],ahead:[x+dx*.72,h(.72)+1.6,z+dz*.72]};
  }
  focusSettlement(id:string){
    if(id==="urban-court"){this.focusUrbanCourt();return;}
    const region=this.world?.region,terrain=this.terrain;
    const heights=region?.vipCoast;
    if(heights&&region&&terrain&&Object.hasOwn(coastalViews,id)){
      const [east,south]=heights.downhill,{outlook,sign,terraces}=heights;
      const angle=Math.atan2(east,south);
      if(id==="coastal-lookout"){
        this.focus(sign[0]+6*east,sign[2]+6*south,id);this.target[1]=sign[1]+3.5;
        this.yaw=-heights.signYaw;this.pitch=.16;this.distance=92/Math.min(1,this.camera.aspect||1);
        this.eyeLevelView={point:outlook,ahead:[outlook[0]+east*130,outlook[1]-14,outlook[2]+south*130]};
      }else if(id==="coastal-villa"){
        const site=terraces[1].lots[0]??terraces[0].lots[0],p=site.origin;
        this.focus(p[0]+3*east,p[2]+3*south,id);this.target[1]=p[1]+1.8;
        this.yaw=angle+.34;this.pitch=.43;this.distance=55/Math.min(1,this.camera.aspect||1);
        const walk=heights.hardscape.find(l=>l.site===site)?.access;
        if(walk)this.eyeLevelView={point:walk.at(-1)!,ahead:[walk[0][0],walk[0][1]+1.7,walk[0][2]]};
      }else{
        const mid=terraces[0].street;
        this.focus(mid[0]-64,mid[2]+39,id);this.target[1]=mid[1]+39;
        this.yaw=Math.PI/2+.08;this.pitch=.24;this.distance=1170/(this.camera.aspect<.9?this.camera.aspect+.32:1);
        const road=region.roads.find(r=>r.id===heights.roadId);
        if(road){
          const station=road.points.findIndex(p=>Math.hypot(p[0]-mid[0],p[2]-mid[2])<8);
          if(station>=0)this.eyeLevelView={point:road.points[station],ahead:road.points[Math.min(station+12,road.points.length-1)]};
        }
      }
      return;
    }
    if(region?.peninsulaBlocks?.length&&Object.hasOwn(urbanPlaceNames,id)){
      const place=urbanPlanPlaces(region).find(p=>p.id===id);
      if(place){
        this.focusPlanBlock(id,place.block.polygon);
        const families:Record<string,string[]>={"civic-centre":["assembly","university"],"apartment-quarter":["residential"],
          "outer-houses":["house"],"industrial-quarter":["industrial","warehouse","workshop"]};
        const entrance=families[id].map(f=>place.block.buildings.find(b=>b.family===f)).find(Boolean)??place.block.buildings[0];
        if(entrance&&terrain){
          const walk=region.walks[region.sites.indexOf(entrance.site)];
          if(walk?.length>1){
            const p=walk.at(-1)!,q=walk[0];
            this.eyeLevelView={point:p,ahead:[q[0],q[1]+1.65,q[2]]};
            // From the sidewalk, look along the occupied frontage so successive buildings are visible.
            const road=region.roads.find(r=>r.id===entrance.site.frontStreet);
            if(id!=="civic-centre"&&road&&road.points.length>=2){
              const a=road.points[0],b=road.points.at(-1)!;
              const end=Math.hypot(a[0]-p[0],a[2]-p[2])>Math.hypot(b[0]-p[0],b[2]-p[2])?a:b;
              const span=Math.hypot(end[0]-p[0],end[2]-p[2])||1;
              const x=p[0]+22*(end[0]-p[0])/span+.5*(q[0]-p[0]);
              const z=p[2]+22*(end[2]-p[2])/span+.5*(q[2]-p[2]);
              this.eyeLevelView.ahead=[x,terrain.surface(x,z)+2.7,z];
            }
            this.yaw=Math.atan2(p[0]-q[0],p[2]-q[2])+.42;
          }
        }
        return;
      }
    }
    const drainage=region?.transit?.drainage;
    if(drainage?.branches.length&&terrain){
      const outlet=id.match(/^canal-outlet-(\d+)$/);
      const branch=drainage.branches[outlet?Number(outlet[1])-1:0];
      if(branch&&(id==="canal"||outlet)){
        if(outlet){
          const p=branch.outlet,q=branch.conduit.at(-2)??branch.open.at(-1)??branch.source;
          this.focus(p[0],p[2],id);this.target[1]=Math.max(terrain.waterLevel(p[0],p[2]),p[1])+1.1;
          this.pitch=.37;this.distance=43/Math.min(1,this.camera.aspect||1);
          this.yaw=Math.atan2(p[0]-q[0],p[2]-q[2])+.42;
          const face=branch.conduit.at(-1);
          if(face){
            const dx=p[0]-face[0],dz=p[2]-face[2],length=Math.hypot(dx,dz)||1;
            const offsets=[7,-7,12,-12,18,-18];
            for(const offset of offsets){
              const x=face[0]+(.25*dx-dz*offset/length),z=face[2]+(.25*dz+dx*offset/length);
              if(!this.canWalk(x,z))continue;
              this.eyeLevelView={point:[x,terrain.surface(x,z),z],ahead:[face[0],face[1]+.8,face[2]]};
              break;
            }
          }
        }else{
          const source=branch.source,nearest=drainage.inlets.reduce<typeof drainage.inlets[number]|undefined>((best,i)=>
            !best||Math.hypot(i.mouth[0]-source[0],i.mouth[2]-source[2])<Math.hypot(best.mouth[0]-source[0],best.mouth[2]-source[2])?i:best,undefined);
          const p=nearest?.mouth??source,q=nearest?.grate??branch.open[1]??source;
          this.focus(p[0],p[2],id);this.target[1]=p[1]+1;
          this.pitch=.78;this.distance=104/Math.min(1,this.camera.aspect||1);
          this.yaw=Math.atan2(q[0]-p[0],q[2]-p[2])+.55;
          if(nearest){
            const ahead=branch.open.find(v=>Math.hypot(v[0]-q[0],v[2]-q[2])>16)??p;
            this.eyeLevelView={point:q,ahead};
          }
        }
        return;
      }
    }
    if(id==="peninsula" && this.world?.region?.peninsulaBlocks?.length && this.terrain){
      const edge:V3[]=peninsulaShore.map(([u,v])=>{
        const x=CORE_WEST+u*CORE_SIZE,z=CORE_NORTH+v*CORE_SIZE;
        return [x,this.terrain!.surface(x,z),z];
      });
      const xs=edge.map(p=>p[0]),zs=edge.map(p=>p[2]),portrait=this.camera.aspect<.9;
      const w=Math.min(...xs),n=Math.min(...zs);
      // The southern beaches are closer to the eye. Aim into the near half so
      // they and the far cape occupy comparable margins in the oblique view.
      this.focus(w+(Math.max(...xs)-w)*(portrait?.48:.51),n+(Math.max(...zs)-n)*(portrait?.58:.72),id);
      this.yaw=portrait?-.5:.03;this.pitch=portrait?1.04:.55;this.frameOverview(edge);
      return;
    }
    const park=this.world?.region?.capeCentralPark;
    const sports=this.world?.region?.capeSportsDistrict;
    const waterfront=this.world?.region?.capeWaterfront;
    const gardenHeights=this.world?.region?.capeGardenHeights;
    if(id===gardenHeightsId&&gardenHeights){
      const [x,y,z]=gardenHeights.focus;
      this.focus(x,z,id);this.target[1]=y;
      this.yaw=.98;this.pitch=.73;
      this.distance=980/Math.min(1,this.viewportAspect());
      return;
    }
    if(id===capeWaterfrontId&&waterfront){
      this.focus(waterfront.focus[0],waterfront.focus[2],id);
      this.yaw=capeCoreOverviewYaw+Math.PI/2+.2;
      this.pitch=.76;
      this.frameOverview(waterfront.bounds);
      return;
    }
    if(id===capeSportsId&&sports&&this.terrain){
      this.focus(sports.focus[0],sports.focus[2],id);
      this.yaw=capeCoreOverviewYaw+Math.PI/2-.25;this.pitch=.68;
      this.frameOverview(sports.bounds.map(([x,z])=>[x,this.terrain!.surface(x,z),z]));
      return;
    }
    if(id===capeCentralLakeId&&park){
      const [x,y,z]=park.lake;
      this.focus(x,z,id);this.target[1]=y+1.2;
      this.yaw=capeCoreOverviewYaw+Math.PI/2;this.pitch=.37;
      this.distance=178/Math.min(1,this.viewportAspect());
      return;
    }
    if(id===capeCentralParkId&&park&&this.terrain){
      this.focus(park.focus[0],park.focus[2],id);
      this.yaw=capeCoreOverviewYaw+Math.PI/2;this.pitch=.77;
      this.frameOverview(park.boundary.map(([x,z])=>[x,this.terrain!.surface(x,z),z]));
      return;
    }
    const lake=this.world?.region?.peninsulaLake;
    if(id==="lake-park"&&lake){
      this.focus(lake.focus[0],lake.focus[2],id);this.pitch=.71;this.yaw=.3;
      this.distance=Math.max(lake.bounds[2]-lake.bounds[0],lake.bounds[3]-lake.bounds[1])*.98/Math.min(1,this.camera.aspect||1);
      return;
    }
    const transit=this.world?.region?.transit;
    if(id==="transit" && transit){
      const [x,y,z]=transit.station,[a,b]=transit.reaches[Math.floor(transit.reaches.length/2)].track;
      this.focus(x,z,id);this.target[1]=y+4;this.yaw=Math.atan2(a[0]-b[0],a[2]-b[2])-.72;
      this.pitch=.32;this.distance=90;return;
    }
    const places=this.world?.region?.settlements??[];
    const ward=places.flatMap(s=>s.neighborhoods??[]).find(n=>n.id===id);
    if(ward){
      this.focus(ward.focus[0],ward.focus[2],id);
      const parent=places.find(c=>c.neighborhoods?.includes(ward))!;
      this.yaw=Math.PI-parent.yaw-.62;this.pitch=.52;this.target[1]+=14;this.distance=680;
      const extents=this.world?.region?.peninsulaBlocks?.filter(b=>b.district===id).flatMap(b=>b.polygon);
      if(extents?.length)this.distance=Math.max(140,2.1*Math.max(...extents.map(([x,z])=>Math.hypot(x-ward.focus[0],z-ward.focus[2]))))/Math.min(1,this.camera.aspect||1);
      return;
    }
    const city=places.find(s=>s.id===(id==="skyline"?"cape":id));if(!city)return;
    if(id==="skyline"){
      const region=this.world!.region!;
      const towers=region.sites.filter(s=>region.models[s.model].floors>=15 &&
        Math.hypot(s.origin[0]-city.focus[0],s.origin[2]-city.focus[2])<600);
      const landmark=towers.reduce<typeof towers[number]|undefined>((best,s)=>
        !best||region.models[s.model].floors>region.models[best.model].floors?s:best,undefined);
      if(landmark){
        const [x,y,z]=landmark.origin;
        const cluster=towers.filter(s=>Math.hypot(s.origin[0]-x,s.origin[2]-z)<320);
        const frame:V3[]=cluster.flatMap(s=>{
          const top=region.models[s.model].skyline.reduce((max,p)=>Math.max(max,p.center[1]+p.size[1]/2),0);
          return [s.origin,[s.origin[0],s.origin[1]+top,s.origin[2]] as V3];
        });
        const mid=(k:0|2)=>cluster.reduce((sum,s)=>sum+s.origin[k]/cluster.length,0);
        this.focus(mid(0),mid(2),id);this.target[1]=y+(Math.max(...frame.map(p=>p[1]))-y)*.41;
        this.yaw=-.80;
        const twins=cluster.filter(s=>region.models[s.model].family==="tower" && region.models[s.model].floors===44);
        if(twins.length===2){
          // Look across their avenue so the second crown clears the first on a phone as well.
          const [a,b]=twins.map(s=>s.origin);
          const across=Math.atan2(a[2]-b[2],b[0]-a[0]);
          this.yaw=across+(Math.cos(across-this.yaw)<0?Math.PI:0);
        }
        this.pitch=.17;this.frameOverview(frame);return;
      }
    }
    this.focus(city.focus[0],city.focus[2],id);this.yaw=Math.PI-city.yaw-.46;
    this.pitch=id==="cape"?.49:.65;this.target[1]+=id==="cape"?90:12;
    const extent=Math.max(city.halfWidth,city.halfDepth);
    this.distance=id==="cape"?Math.max(1000,extent*2.05):Math.max(360,2.7*extent);
  }
  focusAtEyeLevel(id:"boulevard"|"headwater"|"frontage"|"civic-square"|"city-hall"|"commerce-house"|"market-hall"|"civic-garden"|"civic-station"|"cape-core-passage"|"cape-core-rear"|"cape-core-courtyard"|"palm-avenue"|typeof palmFacadeView){
    const terrain=this.terrain;
    if(!terrain || !this.world?.region)return false;
    this.leaveWalk();
    const clear=(x:number,z:number)=>this.canWalk(x,z);
    const palm=id===palmFacadeView?this.world.region.sites.find(site=>site.civicParcel===palmFacadeParcel):undefined;
    const view=id===palmFacadeView?(palm?{point:palmFacadePoint(palm,7.4,.81,12.2),ahead:palmFacadePoint(palm,.6,2.55,2.8)}:undefined):
      id==="palm-avenue"?capeWaterfrontWalkView(this.world.region.roads):
      id==="cape-core-passage"||id==="cape-core-rear"?(hasCivicInfrastructure(this.world)?capeCoreWalkView(id):undefined):
      id==="cape-core-courtyard"?civicBuildingView(this.world,"E2"):
      id==="civic-square"?(hasCivicInfrastructure(this.world)&&!this.world.region.capeCorePreview?civicStart:undefined):
      id==="city-hall"||id==="commerce-house"||id==="market-hall"||id==="civic-garden"?
        civicBuildingView(this.world,id==="city-hall"?"A1":id==="commerce-house"?"D1":id==="civic-garden"?"D2":"G1"):
      id==="civic-station"?civicFacilityView(this.civicFacility,id):
      id==="headwater"?headwaterView(terrain,clear):
      id==="frontage"?houseFrontageView(this.world.region,terrain,clear):boulevardView(this.world.region,terrain,clear);
    if(!view)return false;
    if(palm)view.point[1]=this.walkingHeight(view.point[0],view.point[2]);
    if(id==="cape-core-passage"||id==="cape-core-rear"){
      view.point[1]=this.walkingHeight(view.point[0],view.point[2]);
      view.ahead[1]=this.walkingHeight(view.ahead[0],view.ahead[2])+1.65;
    }
    const {point,ahead}=view, dx=point[0]-ahead[0],dz=point[2]-ahead[2];
    const dy=point[1]+1.80-ahead[1],run=Math.hypot(dx,dz);
    this.focus(ahead[0],ahead[2],id);this.target[1]=ahead[1];
    this.eyeLevelView=view;
    this.camera.setFOV(64);
    this.yaw=Math.atan2(dx,dz);this.pitch=Math.atan2(dy,run);this.distance=Math.hypot(run,dy);
    return true;
  }
  focusBeach(){
    if(!this.beach)return;
    const {point,ahead}=this.beach,t=this.terrain;if(!t)return;
    const level=t.settings.water,dx=ahead[0]-point[0],dz=ahead[2]-point[2];
    let dry=0,wet=1;
    for(let i=0;i<12;i++){
      const f=(dry+wet)/2;
      if(t.surface(point[0]+dx*f,point[2]+dz*f)>level)dry=f;else wet=f;
    }
    const x=point[0]+dx*wet,z=point[2]+dz*wet,n=t.surfaceNormal(x,z);
    const len=Math.hypot(n[0],n[2]),nx=len>.001?-n[0]/len:-dx/Math.hypot(dx,dz),nz=len>.001?-n[2]/len:-dz/Math.hypot(dx,dz);
    const tx=x-4*nx,tz=z-4*nz,ex=x+10*nx+23*nz,ez=z+10*nz-23*nx;
    const h=Math.max(level+4.6,t.surface(ex,ez)+2.7),run=Math.hypot(ex-tx,ez-tz);
    this.focus(tx,tz,"shore");this.target[1]=level+.22;
    this.yaw=Math.atan2(ex-tx,ez-tz);this.pitch=Math.atan2(h-this.target[1],run);
    this.distance=Math.hypot(run,h-this.target[1]);
  }
  focusRiver() {
    const terrain=this.terrain;if(!terrain)return;
    const bend=terrain.landscape.ford;
    this.focus(bend.x,bend.z,"river");this.target[1]=bend.level+.75;
    // Frame the current along the channel. Choose the clearer bank and keep
    // the camera above the surveyed hillside as the relief slider changes.
    const reach=clamp(bend.width*5.5,70,145),heading=Math.atan2(bend.dx,bend.dz);
    let rise=Infinity;
    for(const offset of [-.38,.38]){
      const yaw=heading+offset;
      let needed=reach*.33;
      for(let i=1;i<=12;i++){
        const fraction=i/12,x=bend.x+reach*fraction*Math.sin(yaw),z=bend.z+reach*fraction*Math.cos(yaw);
        needed=Math.max(needed,(terrain.surface(x,z)+.8-this.target[1])/fraction);
      }
      if(needed<rise){rise=needed;this.yaw=yaw;}
    }
    this.pitch=Math.atan2(rise,reach);this.distance=Math.hypot(reach,rise);
  }
  focusRegionalRoad() {
    if(this.focusRoadView("a4-west")||this.focusRoadView("ring"))return;
    const path=this.world?.region?.roads.find(r=>r.id==="regional-link")?.points;
    if(!path)return;
    const p=path[Math.floor(path.length*.48)],ahead=path[Math.floor(path.length*.70)];
    this.focus(p[0],p[2],"regional-link");
    this.yaw=Math.atan2(p[0]-ahead[0],p[2]-ahead[2])-.35;
    this.pitch=.53;
    this.distance=245;
  }
  focus(x: number, z: number, parcelId?: string) {
    this.leaveWalk();
    this.tourCue = undefined;
    this.selectedParcel = parcelId;
    this.eyeLevelView=undefined;
    this.camera.setFOV(48);
    this.orbitNear=0;this.camera.setClipping(0.8,MAP_SIZE * 4);
    this.target = [x, this.terrain?.surface(x, z) ?? 0, z];
    this.distance = 65;
    this.pitch = 0.65;
  }
  private loadNearby(x: number, z: number) {
    const region=this.world?.region;
    // Incrementally evict distant building colliders (> 95 m away) instead of resetting the whole CollisionWorld.
    const evictDistSq=95*95;
    for(const [id,pos] of this.townColliders){
      const dx=x-pos[0],dz=z-pos[1];
      if(dx*dx+dz*dz>evictDistSq){
        this.walker.world.removeGroup("site:"+id);
        this.townColliders.delete(id);
      }
    }
    for(const [b,meta] of this.loadedBuildings){
      const dx=x-meta.cx,dz=z-meta.cz;
      if(dx*dx+dz*dz>evictDistSq){
        this.walker.world.removeGroup(meta.id);
        this.loadedBuildings.delete(b);
      }
    }
    if(region)for(const i of this.townCells.get(Math.floor(x/32)+","+Math.floor(z/32))??[]){
      if(this.townColliders.has(i))continue;
      const site=region.sites[i];
      const m=region.models[site.model];
      const [u,v]=localPoint(site,x,z);
      if(Math.abs(u)>m.width/2+5 || Math.abs(v)>m.depth/2+5)continue;
      const solids:Solid[]=[];
      for(const p of m.near) for(const solid of partSolids(sitePart(site,p))) solids.push(solid);
      this.walker.world.addGroup("site:"+i,solids);
      this.townColliders.set(i,[site.origin[0],site.origin[2]]);
    }
    for (const b of this.world?.buildings ?? []) {
      if (this.loadedBuildings.has(b)) continue;
      const {min,max} = b.bounds;
      if (x < min[0]-3 || x > max[0]+3 || z < min[2]-3 || z > max[2]+3) continue;
      const solids:Solid[]=[];
      for (const part of b.parts) {
        if (part.joineryKind === "hardware") continue;
        for (const solid of partSolids(part)) solids.push(solid);
      }
      const tag="house:"+(++this.loadedBuildingSeq);
      this.walker.world.addGroup(tag,solids);
      this.loadedBuildings.set(b,{id:tag,cx:(min[0]+max[0])*0.5,cz:(min[2]+max[2])*0.5});
    }
  }
  private outdoorsClear(x:number,z:number) {
    if (
      this.world?.fences.some((f) => fenceDistance(x, z, f.start, f.end) < 0.27)
    )
      return false;
    if (!this.terrain || !this.world) return false;
    for(const reach of this.world.region?.transit?.reaches??[]){
      if(inside([x,z],reach.outline)&&!reach.bridges.some(([a,b,w])=>fenceDistance(x,z,[a[0],a[2]],[b[0],b[2]])<=w/2+3))return false;
    }
    for(const branch of this.world.region?.transit?.drainage?.branches??[]){
      if(inside([x,z],branch.apron.outline))return false;
    }
    const feet=this.walking?this.walker.position[1]:this.terrain.surface(x,z);
    if(railGuardBlocks(this.world.region?.islandRail,x,z,feet,this.walker.radius))return false;
    const pcx=Math.floor(x/16),pcz=Math.floor(z/16);
    for(let j=pcz-1;j<=pcz+1;j++)for(let i=pcx-1;i<=pcx+1;i++){
      const list=this.poleCells.get((i+32768)*65536+(j+32768));
      if(!list)continue;
      for(let k=0;k<list.length;k++){
        const base=list[k].base;
        if(feet+1.8>base[1] && feet<base[1]+8 && (x-base[0])**2+(z-base[2])**2<0.09) return false;
      }
    }
    const walking=this.walkingTrees?.();
    if(walking?.blocks(x,z,feet,this.walker.radius,this.walker.height))return false;
    if(!walking)for(let j=Math.floor((z-2)/16);j<=Math.floor((z+2)/16);j++)
    for(let i=Math.floor((x-2)/16);i<=Math.floor((x+2)/16);i++)
    if (this.trees.get(i+","+j)?.some(p => {
      const trunkRadius = p.scale * (p.kind === "hornbeam" ? 0.025 : 0.040);
      return feet+1.8>p.origin[1] && feet<p.origin[1]+p.scale*1.15 && Math.hypot(x-p.origin[0],z-p.origin[2]) < this.walker.radius + trunkRadius;
    })) return false;
    if (
      x < WEST || x > EAST ||
      (z < NORTH || z > SOUTH) ||
        (this.terrain.surface(x,z)<this.terrain.waterLevel(x,z)+.1 &&
          !this.waterfrontFloor?.(x,z) &&
          ferryFloor(this.world?.region?.ferry,x,z)===-Infinity &&
          islandRailFloor(this.world?.region?.islandRail,x,z,feet)===undefined &&
          this.railGround?.(x,z,feet)===undefined &&
          (this.structures?.floor(x,z,this.walker.position[1],-Infinity)??-Infinity)===-Infinity &&
          !(this.terrain.landscape.inFord(x,z) && this.terrain.surface(x,z)>=this.terrain.waterLevel(x,z)-.85))
    )
      return false;
    return true;
  }
  canWalk(x:number,z:number) {
    if (!this.outdoorsClear(x,z)) return false;
    this.loadNearby(x,z);
    const building = this.world?.buildings.find(b => inside([x,z],b.footprint) || b.wings.some(w => inside([x,z],w)));
    const feet = Math.max(this.walkingHeight(x,z), building?.floorElevation ?? -Infinity);
    return !this.walker.world.query(x,z,this.walker.radius,feet,feet+this.walker.height).some(s =>
      heightAt(s,x,z) > feet+this.walker.step && heightAt(s,x,z,false) < feet+this.walker.height &&
      !!circleContact(s.points,x,z,this.walker.radius));
  }
  private groundAt = (x:number,z:number) => {
    for (const b of this.loadedBuildings.keys())
      if (b.excavation && inside([x,z],b.excavation)) return -Infinity;
    return this.streetHeight(x,z);
  };
  private streetHeight(x:number,z:number) {
    const facility=civicFacilityFloor(this.civicFacility,x,z,this.walker.position[1]);
    if(facility!==undefined)return facility;
    const waterfront=this.waterfrontFloor?.(x,z);
    if(waterfront)return waterfront;
    const surveyed=this.surveyedWalk?.(x,z);
    if(surveyed)return surveyed;
    if(hasCivicInfrastructure(this.world)){
      const civic=civicFloor(x,z,this.walker.position[1],this.world?.region?.capeCorePreview);
      if(civic!==undefined)return civic;
    }
    // In a station stairwell the drawn tread replaces the excavated terrain.
    const platform=islandRailFloor(this.world?.region?.islandRail,x,z,this.walker.position[1]);
    if(platform!==undefined)return platform;
    const frontage=this.frontageFloor(x,z);
    if(frontage!==undefined)return this.structures?.floor(x,z,this.walker.position[1],frontage)??frontage;
    const ground=this.railGround?.(x,z,this.walker.position[1])??Math.max(this.terrain!.surface(x,z),this.stoneAt(x,z));
    const h=this.structures?.floor(x,z,this.walker.position[1],ground)??ground;
    const sidewalk = this.sidewalks.find(w => inside([x,z],w.outline));
    const walkLift=this.townWalkDistance(x,z)<=0 ? .052 : 0;
    return Math.max(ferryFloor(this.world?.region?.ferry,x,z),h+Math.max(this.capeWalk(x,z),walkLift,sidewalk?sidewalkLift(sidewalk,[x,z]):0));
  }
  walkingHeight(x: number, z: number) {
    let h = this.streetHeight(x,z);
    for (const p of this.yardSurfaces) {
      const dx = x-p.center[0], dz = z-p.center[2], yaw = p.yaw ?? 0;
      // Adjacent treads share an edge in local space. Allow for rotation roundoff.
      if (Math.abs(dx*Math.cos(yaw)+dz*Math.sin(yaw)) <= p.size[0]/2 + 1e-7 &&
          Math.abs(dz*Math.cos(yaw)-dx*Math.sin(yaw)) <= p.size[2]/2 + 1e-7)
        h = Math.max(h,p.center[1]+p.size[1]/2);
    }
    return h;
  }
  update(dt: number) {
    const liftPoint=this.civicLift?.update(dt);
    const railView=this.railPassenger?.view(performance.now()/1000);
    if(this.drive && this.motorway && this.terrain){
      const drive=this.drive;
      if(!drive.rider){
        const time=clamp(dt,0,.25),limit=[-35,0,90].some(d=>{
          const frame=this.motorway!.frame(drive.station+d*drive.direction);
          return frame.elevated&&!frame.bridge;
        })?kmh(80):kmh(130);
        drive.speed=clamp(limit,drive.speed-3*time,drive.speed+1.85*time);
        drive.station=wrap(drive.station+drive.direction*drive.speed*time,this.motorway.length);
      }
      const {point:p,ahead}=drive.rider?this.riderView(drive.rider):drivePose(this.motorway,this.terrain,drive.station,drive.direction);
      const heading=Math.atan2(ahead[0]-p[0],ahead[2]-p[2]);
      const offset=Math.atan2(Math.sin(this.yaw-drive.heading),Math.cos(this.yaw-drive.heading));
      this.yaw=heading+clamp(offset,-1.45,1.45);drive.heading=heading;
      const pitch=this.pitch-Math.atan2(ahead[1]-p[1],Math.hypot(ahead[0]-p[0],ahead[2]-p[2]));
      this.position=[p[0],p[2]];
      if(drive.chase&&drive.rider){
        // Sample behind the same interpolated vehicle along its lane so the eye follows the road grade and curves.
        const [x,y,z]=this.motorwayTraffic!.point(drive.rider,-6.5);
        this.camera.setPosition(x,y+2.75,z);
        this.camera.setTarget(p[0]+(ahead[0]-p[0])*.55,p[1]+(ahead[1]-p[1])*.55,p[2]+(ahead[2]-p[2])*.55);
      }else{
        this.camera.setPosition(...p);
        this.camera.setTarget(p[0]+Math.sin(this.yaw)*Math.cos(pitch),p[1]-Math.sin(pitch),p[2]+Math.cos(this.yaw)*Math.cos(pitch));
      }
    }else if(railView){
      const {point:p,yaw,grade}=railView;
      const delta=this.yaw-this.railHeading;
      this.yaw=yaw+Math.atan2(Math.sin(delta),Math.cos(delta));this.railHeading=yaw;
      this.position=[p[0],p[2]];
      this.camera.setPosition(...p);
      this.camera.setTarget(p[0]+Math.sin(this.yaw)*Math.cos(this.pitch),p[1]-Math.sin(this.pitch)+grade,
        p[2]+Math.cos(this.yaw)*Math.cos(this.pitch));
    }else if(this.ridingFerry && this.world?.region?.ferry){
      const {point:p,yaw}=ferryPose(this.world.region.ferry,performance.now()/1000,this.ferryWind);
      const c=Math.cos(yaw),s=Math.sin(yaw);
      this.position=[p[0]+7.8*c-3.65*s,p[2]+7.8*s+3.65*c];
      const [x,z]=this.position,y=p[1]+3.75;
      this.camera.setPosition(x,y,z);
      this.camera.setTarget(x+Math.sin(this.yaw)*Math.cos(this.pitch),y-Math.sin(this.pitch),z+Math.cos(this.yaw)*Math.cos(this.pitch));
    }else if(liftPoint&&this.walking){
      this.position=[liftPoint[0],liftPoint[2]];
      this.walker.spawn(liftPoint);
      const eye=liftPoint[1]+1.7;
      this.camera.setPosition(liftPoint[0],eye,liftPoint[2]);
      this.camera.setTarget(liftPoint[0]+Math.sin(this.yaw)*Math.cos(this.pitch),eye-Math.sin(this.pitch),
        liftPoint[2]+Math.cos(this.yaw)*Math.cos(this.pitch));
    }else if (this.walking && this.terrain) {
      const [px,pz] = this.position;
      this.loadNearby(px,pz);
      if (px !== this.walker.position[0] || pz !== this.walker.position[2])
        this.walker.spawn([px,this.walkingHeight(px,pz),pz]);
      const feet = this.walker.position[1];
      if (this.keys.has("c")) this.walker.height = 1.15;
      else if (this.walker.height < 1.78) {
        const blocked = this.walker.world.query(px,pz,this.walker.radius,feet+1.15,feet+1.78)
          .some(s => heightAt(s,px,pz,false) < feet+1.78 && heightAt(s,px,pz) > feet+1.15 &&
            !!circleContact(s.points,px,pz,this.walker.radius));
        if (!blocked&&!this.walkingTrees?.()?.blocks(px,pz,feet,this.walker.radius,1.78)) this.walker.height = 1.78;
      }
      const f =
          Number(this.keys.has("w") || this.keys.has("arrowup")) -
          Number(this.keys.has("s") || this.keys.has("arrowdown")),
        r =
          Number(this.keys.has("d") || this.keys.has("arrowright")) -
          Number(this.keys.has("a") || this.keys.has("arrowleft")),
        speed =
          ((this.walker.height < 1.78 ? 2 : this.keys.has("shift") ? 8 : 4) * Math.min(dt, 0.05)) /
          Math.max(1, Math.hypot(f, r));
      let dx = (Math.sin(this.yaw)*f - Math.cos(this.yaw)*r)*speed;
      let dz = (Math.cos(this.yaw)*f + Math.sin(this.yaw)*r)*speed;
      if ((dx || dz) && !this.outdoorsClear(px+dx,pz+dz)) {
        if (this.outdoorsClear(px+dx,pz)) dz = 0;
        else if (this.outdoorsClear(px,pz+dz)) dx = 0;
        else dx = dz = 0;
      }
      this.walker.update(Math.min(dt,0.05),dx,dz,this.jumpRequested,[...this.structures?.solids(px,pz)??[],...this.walkingTrees?.()?.solids(px,pz,feet,this.walker.height)??[]],this.groundAt);
      this.jumpRequested = false;
      this.position = [this.walker.position[0],this.walker.position[2]];
      const y = this.walker.position[1] + this.walker.height - 0.08;
      this.camera.setPosition(this.position[0], y, this.position[1]);
      this.camera.setTarget(
        this.position[0] + Math.sin(this.yaw) * Math.cos(this.pitch),
        y - Math.sin(this.pitch),
        this.position[1] + Math.cos(this.yaw) * Math.cos(this.pitch),
      );
    } else {
      const moving = this.keys.size > (this.keys.has("shift") ? 1 : 0);
      if (this.flightEye || moving) this.updateFlight(dt);
      const [x,y,z] = this.flightEye ?? this.presetEye();
      const near=this.depthRange?.(this.distance,x,y,z,this.camera.aspect||1,this.camera.fov,
        this.selectedParcel?.startsWith("road-"))??.8;
      if(Math.abs(near-this.orbitNear)>.001){
        this.camera.setClipping(near,MAP_SIZE*4);this.orbitNear=near;
      }
      this.camera.setPosition(x,y,z);
      this.camera.setTarget(...this.target);
    }
    this.camera.updateMatrix();
  }
  destroy() {
    this.leaveWalk();
    this.abort.abort();
  }
}
