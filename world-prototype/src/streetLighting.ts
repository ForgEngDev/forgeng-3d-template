import {finishWork,streamWork} from "./workSlices.ts";
import type { Scene, SpotLight } from "forgeng";
import type { World, V3 } from "./contracts.ts";
import type { Terrain } from "./terrain.ts";
import { planSidewalks, sidewalkLift } from "./sidewalks.ts";
import type { BuildingPart } from "../../src/scene/buildingData.ts";
import type {PackedSurfaces} from "./surfacePatches.ts";
import type { MeshData } from "./geometry.ts";
import {corridorDistance} from "./woodland.ts";
import {inside,transform} from "./math.ts";
import {civicCrossingClearance,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {cityPavement} from "./cityPavement.ts";
import {pulloutWidth} from "./capeSidewalk.ts";
declare const GPUTextureUsage:{readonly TEXTURE_BINDING:number;readonly COPY_DST:number};

export type TimeOfDay = "day" | "dusk" | "night";
export interface StreetLamp {
  base: V3;
  head: V3;
  yaw: number;
  town?: boolean;
  district?:string;
  spillRadius?:number;
  fixture?:BuildingPart;
  sharedPole?:boolean;
}

export function streetLamps(world: World, terrain: Terrain, sidewalk?:(x:number,z:number)=>number) {
  const lamps: StreetLamp[] = [];
  const civic=hasCivicInfrastructure(world);
  const stationWalks=corridorDistance((world.region?.islandRail?.stations??[]).flatMap(s=>
    s.approach?[{points:s.approach,width:3.3}]:[]),2);
  for (const park of world.parcels.filter(p=>p.validation.accepted && p.use==="green")) {
    const p=transform([2.95,0,4.7],park.coordinates.origin,park.coordinates.yaw);
    if(!inside([p[0],p[2]],park.boundary)) continue;
    p[1]=terrain.surface(p[0],p[2]);
    const head=transform([-0.80,3.5,0],p,park.coordinates.yaw);
    lamps.push({base:p,head,yaw:Math.atan2(head[2]-p[2],head[0]-p[0])});
  }
  for (const run of planSidewalks(world)) {
    const [,,b,a] = run.outline;
    const length = Math.hypot(b[0]-a[0],b[1]-a[1]);
    for (let along=5; along < length-2; along+=23) {
      const x=a[0]+(b[0]-a[0])*along/length+run.normal[0]*0.45;
      const z=a[1]+(b[1]-a[1])*along/length+run.normal[1]*0.45;
      const station=x*run.tangent[0]+z*run.tangent[1];
      if (stationWalks(x,z)<=0||run.openings.some(([lo,hi])=>station>lo-1 && station<hi+1) ||
          lamps.some(l=>Math.hypot(x-l.base[0],z-l.base[2])<15)) continue;
      const y=terrain.surface(x,z)+sidewalkLift(run,[x,z]);
      lamps.push({base:[x,y,z],head:[x-run.normal[0]*0.94,y+4.85,z-run.normal[1]*0.94],
        yaw:Math.atan2(-run.normal[1],-run.normal[0])});
    }
  }
  const doorways=corridorDistance((world.region?.walks??[]).map(points=>({points,width:2.8})),3);
  const frontages=new Set(world.region?.sites?.map(site=>site.frontStreet));
  for(const road of world.region?.roads ?? []) {
    const peninsula=road.from.startsWith("peninsula-node-") && road.to.startsWith("peninsula-node-");
    const blockEdge=road.id.startsWith([road.from,road.to].sort().join("_"));
    if(road.motorway || road.id===world.region?.vipCoast?.roadId || !(peninsula || frontages.has(road.id) || blockEdge ||
      road.id.startsWith("town-") || road.id.endsWith("-avenue")))continue;
    const main=road.width>=10,spacing=main?27:39,height=main?7.4:5.2,arm=main?2.4:1.35;
    const lengths=road.points.slice(1).map((p,i)=>Math.hypot(p[0]-road.points[i][0],p[2]-road.points[i][2]));
    const total=lengths.reduce((a,b)=>a+b,0),count=Math.round(total/spacing);
    if(!count)continue;
    let segment=0,start=0;
    for(let i=0;i<count;i++){
      const station=(i+.5)*total/count;
      while(segment<lengths.length-1 && start+lengths[segment]<=station)start+=lengths[segment++];
      if([...road.bridges??[],...road.tunnels??[]].some(([a,b])=>segment>=a && segment<b))continue;
      const a=road.points[segment],b=road.points[segment+1],len=lengths[segment],u=(station-start)/len;
      const nx=(a[2]-b[2])/len,nz=(b[0]-a[0])/len;
      for(const side of main?[1,-1]:[i%2?1:-1, i%2?-1:1]){
        if(road.pullout?.parking&&pulloutWidth(road,station,side)>.05)continue;
        const x=a[0]+(b[0]-a[0])*u+side*nx*(road.width/2+.85);
        const z=a[2]+(b[2]-a[2])*u+side*nz*(road.width/2+.85);
        if(stationWalks(x,z)<=0||doorways(x,z)<1 || civic&&civicCrossingClearance(x,z))continue;
        const y=(road.id.startsWith("cape-core-")?sidewalk?.(x,z):undefined)||terrain.surface(x,z)+.02;
        lamps.push({base:[x,y,z],head:[x-side*arm*nx,y+height,z-side*arm*nz],yaw:Math.atan2(-side*nz,-side*nx),
          town:true,spillRadius:main?16:11,district:peninsula?"peninsula":road.id.split("-")[0]});
        if(!main)break;
      }
    }
  }
  for(const fixture of world.region?.furniture??[]){
    if(!fixture.id.startsWith("vip-road-")||!fixture.id.endsWith("-lamp-lens"))continue;
    const [x,,z]=fixture.center;
    lamps.push({base:[x,terrain.surface(x,z),z],head:fixture.center,yaw:fixture.yaw??0,
      fixture,town:true,district:"vip",spillRadius:11});
  }
  const civicRoads=world.region?.roads.filter(road=>road.surveyedSidewalk)??[];
  const {medianLamps}=cityPavement({roads:civicRoads,sites:[],models:[]});
  for(const {point:[x,z],normal:[nx,nz]} of medianLamps){
    const y=terrain.surface(x,z)+.17,base:V3=[x,y,z];
    for(const side of [-1,1]){
      const head:V3=[x+side*nx*2.7,y+7.4,z+side*nz*2.7];
      lamps.push({base,head,yaw:Math.atan2(side*nz,side*nx),sharedPole:side>0,
        town:true,spillRadius:12,district:"cape-median"});
    }
  }
  for(const {point:base,normal:[nx,nz]} of world.region?.capeWaterfront?.medianLights??[]){
    const [x,y,z]=base;
    for(const side of [-1,1]){
      const head:V3=[x+side*nx*2.65,y+7.4,z+side*nz*2.65];
      lamps.push({base,head,yaw:Math.atan2(side*nz,side*nx),sharedPole:side>0,town:true,spillRadius:13,district:"cape-waterfront"});
    }
  }
  return lamps;
}

export function streetFixtures(lamps: StreetLamp[]) {
  const bodies: BuildingPart[] = [], lenses: BuildingPart[] = [];
  for (const {base:[x,y,z],head:[hx,hy,hz],yaw,fixture,sharedPole} of lamps) {
    if(fixture){lenses.push(fixture);continue;}
    const part=(center:V3,size:V3,tint:string):BuildingPart=>({id:"street-lamp",kind:"frame",variant:0,center,size,yaw,tint});
    const height=hy+0.13-y;
    if(!sharedPole)bodies.push(part([x,y+0.13,z],[0.26,0.26,0.26],"#59615e"),
      part([x,y+height/2,z],[0.12,height,0.12],"#57605e"));
    bodies.push(part([(hx+x)/2,hy+0.13,(hz+z)/2],[Math.hypot(hx-x,hz-z),0.09,0.10],"#505958"),
      part([hx,hy+0.08,hz],[0.73,0.15,0.37],"#454e50"));
    lenses.push(part([hx,hy-0.02,hz],[0.65,0.065,0.31],"#f4e5c4"));
  }
  return {bodies,lenses};
}

export function lampAtlas(lamps:StreetLamp[],deviceLimit:number){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const {head:[x,,z],spillRadius=9} of lamps){
    const pad=spillRadius+3;
    left=Math.min(left,Math.floor(x-pad));top=Math.min(top,Math.floor(z-pad));
    right=Math.max(right,Math.ceil(x+pad));bottom=Math.max(bottom,Math.ceil(z+pad));
  }
  const spanX=right-left,spanZ=bottom-top,limit=Math.min(2048,deviceLimit);
  // A street pool is 18 m across. Large districts need much less than two
  // texels per metre to resolve its falloff on the road surface.
  const target=Math.max(spanX,spanZ)>400?.65:2;
  const density=Math.min(target,limit/Math.max(spanX,spanZ),1280/Math.sqrt(spanX*spanZ));
  const width=Math.max(1,Math.min(limit,Math.floor(spanX*density))),height=Math.max(1,Math.min(limit,Math.floor(spanZ*density)));
  return {left,top,right,bottom,width,height,sx:width/spanX,sz:height/spanZ};
}
/** Project the static spill onto the same triangles as the asphalt and paving,
 * including curb ramps. One world-space lightmap covers every distant fixture. */
function* spillSteps(scene:Scene, lamps:StreetLamp[], surfaces:PackedSurfaces,lightWaterfrontRoad=false) {
  const device=scene.getEngine().getDevice();
  const {left,top,right,bottom,width,height,sx,sz}=lampAtlas(lamps,device.limits.maxTextureDimension2D);
  const pixels=new Uint8Array(width*height*4);
  const mesh:MeshData={positions:[],normals:[],uvs:[],indices:[]};
  let painted=0;
  for (const {head:[x,,z],spillRadius=9} of lamps) {
    if((painted++ & 15)===15)yield;
    const cx=(x-left)*sx, cz=(z-top)*sz;
    for(let j=Math.max(0,Math.floor(cz-spillRadius*sz));j<Math.min(height,cz+spillRadius*sz);j++)
      for(let i=Math.max(0,Math.floor(cx-spillRadius*sx));i<Math.min(width,cx+spillRadius*sx);i++){
        const radius=Math.hypot((i+0.5-cx)/sx,(j+0.5-cz)/sz)/spillRadius;
        if(radius>=1) continue;
        const gain=(1-radius*radius)**3/(1+3*radius*radius), k=(j*width+i)*4;
        if (gain*255<=pixels[k+3]) continue;
        const grain=0.92+0.08*Math.sin(i*8.17+j*1.93);
        pixels[k]=Math.round((5+69*gain)*grain);
        pixels[k+1]=Math.round((5+(spillRadius>12?58:48)*gain)*grain);
        pixels[k+2]=Math.round((6+(spillRadius>12?43:30)*gain)*grain);
        pixels[k+3]=Math.round(255*gain);
      }
  }
  const lightsAt=new Map<number,StreetLamp[]>();
  for(const lamp of lamps){
    const [x,,z]=lamp.head;
    const reach=(lamp.spillRadius??9)+2;
    for(let j=Math.floor((z-reach)/24);j<=Math.floor((z+reach)/24);j++)
      for(let i=Math.floor((x-reach)/24);i<=Math.floor((x+reach)/24);i++){
        const key=i+j*1024,lights=lightsAt.get(key);
        if(lights)lights.push(lamp);else lightsAt.set(key,[lamp]);
      }
  }
  for(const surface of [...surfaces.roads,...surfaces.sidewalks,...surfaces.park,
    ...(surfaces.waterfrontWalk??[]),...(lightWaterfrontRoad?surfaces.waterfrontAsphalt:[])]) {
    if(surface.maxX<left || surface.minX>right || surface.maxZ<top || surface.minZ>bottom)continue;
    yield;
    const ids=new Map<number,number>();
    for(let i=0;i<surface.indices.length;i+=3){
      if(i && i%6144===0)yield;
      const a=surface.indices[i]*3,b=surface.indices[i+1]*3,c=surface.indices[i+2]*3,p=surface.positions;
      // A single planar street triangle can span several lamp stations.
      const minX=Math.max(left,Math.min(p[a],p[b],p[c])),maxX=Math.min(right,Math.max(p[a],p[b],p[c]));
      const minZ=Math.max(top,Math.min(p[a+2],p[b+2],p[c+2])),maxZ=Math.min(bottom,Math.max(p[a+2],p[b+2],p[c+2]));
      if(minX>maxX||minZ>maxZ)continue;
      let lit=false;
      for(let j=Math.floor(minZ/24);!lit && j<=Math.floor(maxZ/24);j++)for(let k=Math.floor(minX/24);k<=Math.floor(maxX/24);k++){
        if(lightsAt.get(k+j*1024)?.some(({head:[x,,z],spillRadius=9})=>
          Math.max(minX-x,0,x-maxX)**2+Math.max(minZ-z,0,z-maxZ)**2<(spillRadius+2)**2)){lit=true;break;}
      }
      if(!lit)continue;
      for(const v of [a,b,c]){
        let id=ids.get(v);
        if(id===undefined){
          id=mesh.positions.length/3;ids.set(v,id);
          mesh.positions.push(p[v],p[v+1]+0.008,p[v+2]);mesh.normals.push(0,1,0);
          mesh.uvs.push((p[v]-left)/(right-left),(p[v+2]-top)/(bottom-top));
        }
        mesh.indices.push(id);
      }
    }
  }
  const texture=device.createTexture({label:"Street lighting",size:[width,height],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture},pixels,{bytesPerRow:width*4},[width,height]);
  return {mesh,texture};
}

export function streetSpill(scene:Scene,lamps:StreetLamp[],surfaces:PackedSurfaces){
  return finishWork(spillSteps(scene,lamps,surfaces));
}

export async function cooperativeStreetSpill(scene:Scene,lamps:StreetLamp[],surfaces:PackedSurfaces,pause:()=>Promise<void>,lightWaterfrontRoad=false){
  return streamWork(spillSteps(scene,lamps,surfaces,lightWaterfrontRoad),pause);
}

type LampSpot = SpotLight & {setEnabled(on:boolean):void;setShadowParticipation(on:boolean):void};
export class StreetLightPool {
  private lights: LampSpot[] = [];
  private lastEye = [Infinity,Infinity,Infinity];
  private active = false;
  private scene:Scene;
  private lamps:StreetLamp[];
  constructor(scene:Scene,lamps:StreetLamp[]) {this.scene=scene;this.lamps=lamps;}
  update(eye:ArrayLike<number>,active:boolean) {
    if (active === this.active && (!active || Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])<4)) return;
    this.active=active;
    this.lastEye=[eye[0],eye[1],eye[2]];
    if (!active) { for (const light of this.lights) light.setEnabled(false); return; }
    const distance=(lamp:StreetLamp)=>(eye[0]-lamp.head[0])**2+(eye[2]-lamp.head[2])**2;
    const near=this.lamps.filter(l=>distance(l)<55**2 && Math.abs(eye[1]-l.head[1])<40).sort((a,b)=>distance(a)-distance(b)).slice(0,4);
    near.forEach(({head},i)=>{
      let light=this.lights[i];
      if (!light) {
        light=this.scene.add.spotLight({position:head,direction:[0,-1,0],color:[1,0.80,0.56],intensity:5.8,
          innerAngle:35,outerAngle:65,range:14}) as LampSpot;
        light.setAttenuation(1,0.09,0.06);
        light.setShadowParticipation(i===0);
        this.lights.push(light);
      }
      light.setPosition(...head); light.setEnabled(true);
    });
    for (let i=near.length;i<this.lights.length;i++) this.lights[i].setEnabled(false);
  }
  destroy() {
    for (const light of this.lights) {light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}
  }
}
