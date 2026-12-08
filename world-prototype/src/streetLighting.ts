import {finishWork,streamWork} from "./workSlices.ts";
import type { PointLight, Scene, SpotLight } from "forgeng";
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
import {capeCoreBlocks,capeCorePoint,capeCoreYaw,capeCrownBlocks,capeSideDistricts,capeWestBlocks} from "./capeCoreStreets.ts";
import {isCapeSurveyedPlot} from "./capeCoreTerraces.ts";
import {sitePoint} from "./townPlan.ts";
import {StreetGrid} from "./cityStreets.ts";
declare const GPUTextureUsage:{readonly TEXTURE_BINDING:number;readonly COPY_DST:number};

export type TimeOfDay = "day" | "dusk" | "night";
export interface StreetLamp {
  base: V3;
  head: V3;
  yaw: number;
  town?: boolean;
  district?:string;
  spillRadius?:number;
  spillStrength?:number;
  fixture?:BuildingPart;
  sharedPole?:boolean;
  spillOnly?:boolean;
  style?:"road"|"pedestrian"|"wall";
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
    const capeCore=road.id.startsWith("cape-core-");
    if(road.motorway || road.id===world.region?.vipCoast?.roadId || !(peninsula || capeCore || road.surveyedSidewalk || frontages.has(road.id) || blockEdge ||
      road.id.startsWith("town-") || road.id.endsWith("-avenue")))continue;
    const main=road.width>=10,spacing=main?(capeCore?20:27):(capeCore?18:39),height=main?7.4:5.4,arm=main?2.4:1.35;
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
      for(const side of main||capeCore?[1,-1]:[i%2?1:-1, i%2?-1:1]){
        if(road.pullout?.parking&&pulloutWidth(road,station,side)>.05)continue;
        const x=a[0]+(b[0]-a[0])*u+side*nx*(road.width/2+.85);
        const z=a[2]+(b[2]-a[2])*u+side*nz*(road.width/2+.85);
        if(stationWalks(x,z)<=0||doorways(x,z)<1 || civic&&civicCrossingClearance(x,z))continue;
        const y=(capeCore?sidewalk?.(x,z):undefined)||terrain.surface(x,z)+.02;
        const distKey=peninsula?"peninsula":capeCore?"cape-core":road.id.split("-")[0];
        lamps.push({base:[x,y,z],head:[x-side*arm*nx,y+height,z-side*arm*nz],yaw:Math.atan2(-side*nz,-side*nx),
          town:true,spillRadius:main?(capeCore?21:17.5):14,district:distKey,style:"road"});
        if(capeCore){
          // Back-to-back lower pedestrian lantern aimed onto the sidewalk & storefronts (shares the same pole).
          const pedArm=.72;
          lamps.push({base:[x,y,z],head:[x+side*pedArm*nx,y+3.85,z+side*pedArm*nz],yaw:Math.atan2(side*nz,side*nx),
            sharedPole:true,town:true,spillRadius:13.5,spillStrength:.85,district:"cape-core",style:"pedestrian"});
        }
        if(!main&&!capeCore)break;
      }
    }
  }
  // Spatial occupancy check so pedestrian passage lamps never clip buildings or trees.
  const region=world.region;
  if(region){
    const siteGrid=new StreetGrid<{x:number;z:number;c:number;s:number;hw:number;hd:number;r:number}>();
    for(const site of region.sites){
      const m=region.models[site.model];
      if(!m)continue;
      const hw=m.width*.5+1.1,hd=m.depth*.5+1.1,r=Math.hypot(hw,hd);
      const x=site.origin[0],z=site.origin[2];
      siteGrid.add({x,z,c:Math.cos(site.yaw),s:Math.sin(site.yaw),hw,hd,r},x-r,z-r,x+r,z+r);
    }
    const insideBuilding=(x:number,z:number)=>{
      for(const b of siteGrid.at(x,z)){
        const dx=x-b.x,dz=z-b.z;
        if(dx*dx+dz*dz>b.r*b.r)continue;
        const lx=dx*b.c+dz*b.s,lz=-dx*b.s+dz*b.c;
        if(Math.abs(lx)<b.hw&&Math.abs(lz)<b.hd)return true;
      }
      return false;
    };
    const treeGrid=new StreetGrid<[number,number]>();
    for(const tPos of region.trees??[]){
      treeGrid.add(tPos,tPos[0]-2,tPos[1]-2,tPos[0]+2,tPos[1]+2);
    }
    const nearTree=(x:number,z:number)=>treeGrid.at(x,z).some(([tx,tz])=>(tx-x)**2+(tz-z)**2<1.85*1.85);
    const passageGrid=new StreetGrid<V3>();
    const nearPassageLamp=(x:number,z:number,minDist:number)=>
      passageGrid.at(x,z).some(([px,,pz])=>(px-x)**2+(pz-z)**2<minDist*minDist);
    const addPassageLamp=(p:V3)=>passageGrid.add(p,p[0]-12,p[2]-12,p[0]+12,p[2]+12);

    // 1. Interior pedestrian passages between downtown blocks (Cape Core / Crown / West / Side).
    const allCapeBlocks=[...capeCoreBlocks,...capeCrownBlocks,...capeWestBlocks,...capeSideDistricts.flatMap(d=>d.blocks)];
    const tryPassageLamp=(u:number,v:number,yaw:number)=>{
      const [x,,z]=capeCorePoint(u,v,0);
      if(insideBuilding(x,z)||nearTree(x,z)||nearPassageLamp(x,z,11.5))return;
      const y=(sidewalk?.(x,z)||0)||terrain.surface(x,z)+.2;
      if(!y||y<world.settings.water+.5)return;
      addPassageLamp([x,y,z]);
      lamps.push({
        base:[x,y,z],head:[x,y+3.85,z],yaw,
        town:true,spillRadius:13,spillStrength:1.0,district:"cape-core",style:"pedestrian",
      });
    };
    for(const block of allCapeBlocks){
      const {west,east,north,south}=block;
      // Central N-S pedestrian passage between left & right buildings in each block
      const nsSpan=south-north-14;
      const nsSteps=Math.max(2,Math.round(nsSpan/16));
      for(let k=0;k<=nsSteps;k++){
        const pv=north+7+(nsSpan*k)/nsSteps;
        const sideShift=(k%2===0?1:-1)*.85;
        tryPassageLamp(block.u+sideShift,pv,capeCoreYaw);
      }
      // Cross E-W pedestrian passage between north & south buildings in each block
      for(const pu of [west+13,west+29,east-29,east-13]){
        if(pu<west+7||pu>east-7||Math.abs(pu-block.u)<7)continue;
        tryPassageLamp(pu,block.v-.85,capeCoreYaw+Math.PI*.5);
      }
    }

    // 2. Pedestrian passage lamps in other district block alleys (urban alleys outside Cape Core).
    for(const alley of region.blockAlleys??[]){
      const dx=alley.to[0]-alley.from[0],dz=alley.to[1]-alley.from[1],len=Math.hypot(dx,dz);
      if(len<7)continue;
      const ux=dx/len,uz=dz/len,nx=-uz,nz=ux;
      const count=Math.max(1,Math.min(4,Math.round(len/15)));
      for(let k=0;k<count;k++){
        const f=(k+.5)/count;
        const side=(k%2===0?1:-1)*Math.max(.35,alley.width*.5-.4);
        const x=alley.from[0]+dx*f+nx*side,z=alley.from[1]+dz*f+nz*side;
        if(insideBuilding(x,z)||nearTree(x,z)||nearPassageLamp(x,z,11))continue;
        const y=(sidewalk?.(x,z)||0)||terrain.surface(x,z)+.16;
        if(!y||y<world.settings.water+.5)continue;
        addPassageLamp([x,y,z]);
        lamps.push({
          base:[x,y,z],head:[x,y+3.65,z],yaw:Math.atan2(uz,ux),
          town:true,spillRadius:11.5,spillStrength:.92,district:"alleys",style:"pedestrian",
        });
      }
    }

    // 3. Warm storefront canopy / entrance wall sconces along ground-floor downtown facades.
    for(const site of region.sites){
      if(!site.civicParcel||!isCapeSurveyedPlot(site.civicParcel))continue;
      const model=region.models[site.model];
      if(!model)continue;
      const exLen=Math.hypot(model.exit[0],model.exit[1])||1;
      const ex=model.exit[0]/exLen,ez=model.exit[1]/exLen;
      const tx=-ez,tz=ex;
      const halfDepth=Math.abs(ex)*model.width*.5+Math.abs(ez)*model.depth*.5;
      const halfWidth=Math.abs(ez)*model.width*.5+Math.abs(ex)*model.depth*.5;
      const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
      const fnx=c*ex-s*ez,fnz=s*ex+c*ez;
      const yaw=Math.atan2(fnz,fnx);
      const sillY=site.origin[1]+model.entryHeight;
      const count=halfWidth>=13?3:halfWidth>=7?2:1;
      const offsets=count===3?[-halfWidth*.62,0,halfWidth*.62]:count===2?[-halfWidth*.48,halfWidth*.48]:[0];
      for(const along of offsets){
        const [wx,wz]=sitePoint(site,ex*(halfDepth+.34)+tx*along,ez*(halfDepth+.34)+tz*along);
        lamps.push({
          base:[wx,sillY,wz],head:[wx,sillY+3.18,wz],yaw,
          town:true,spillRadius:10.5,spillStrength:.88,district:"cape-core",style:"wall",
        });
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
      // Share the "cape-core" district so median and roadside lamps bake into one
      // continuous lightmap without overlapping coplanar spill meshes on the boulevard.
      lamps.push({base,head,yaw:Math.atan2(side*nz,side*nx),sharedPole:side>0,
        town:true,spillRadius:19,spillStrength:.92,district:"cape-core"});
    }
  }
  // Soft overhead intersection & crosswalk fill in the baked cape-core lightmap so wide
  // boulevard junctions and tower plazas stay continuously lit without dark bands.
  if(region?.streetFixtures){
    const seenJunctions=new Set<string>();
    for(const crossing of region.streetFixtures.pedestrianCrossings??[]){
      if(!crossing.ends?.length)continue;
      let cx=0,cy=0,cz=0;
      for(const end of crossing.ends){cx+=end.origin[0];cy+=end.origin[1];cz+=end.origin[2];}
      const n=crossing.ends.length;
      cx/=n;cy/=n;cz/=n;
      const cellKey=`${Math.round(cx/12)},${Math.round(cz/12)}`;
      if(seenJunctions.has(cellKey))continue;
      seenJunctions.add(cellKey);
      lamps.push({
        base:[cx,cy,cz],head:[cx,cy+7.4,cz],yaw:0,
        town:true,spillOnly:true,spillRadius:20,spillStrength:.78,district:"cape-core",style:"road",
      });
    }
    const junctionAccum=new Map<string,{x:number;y:number;z:number;n:number}>();
    for(const sig of region.streetFixtures.signals){
      let slot=junctionAccum.get(sig.junction);
      if(!slot){slot={x:0,y:0,z:0,n:0};junctionAccum.set(sig.junction,slot);}
      slot.x+=sig.origin[0];slot.y+=sig.origin[1];slot.z+=sig.origin[2];slot.n++;
    }
    for(const {x,y,z,n} of junctionAccum.values()){
      const jx=x/n,jy=y/n,jz=z/n;
      lamps.push({
        base:[jx,jy,jz],head:[jx,jy+8.0,jz],yaw:0,
        town:true,spillOnly:true,spillRadius:24,spillStrength:.84,district:"cape-core",style:"road",
      });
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
  for (const {base:[x,y,z],head:[hx,hy,hz],yaw,fixture,sharedPole,spillOnly,style} of lamps) {
    if(spillOnly)continue;
    if(fixture){lenses.push(fixture);continue;}
    const part=(center:V3,size:V3,tint:string):BuildingPart=>({id:"street-lamp",kind:"frame",variant:0,center,size,yaw,tint});
    if(style==="wall"){
      // Compact architectural facade sconce / canopy downlight above storefronts.
      bodies.push(part([hx,hy+0.05,hz],[0.22,0.10,0.34],"#363e42"));
      lenses.push(part([hx,hy-0.015,hz],[0.17,0.04,0.28],"#ffebd0"));
      continue;
    }
    const height=hy+0.13-y;
    const armLen=Math.hypot(hx-x,hz-z);
    if(style==="pedestrian"){
      if(!sharedPole){
        bodies.push(part([x,y+0.12,z],[0.22,0.24,0.22],"#454d4e"),
          part([x,y+height/2,z],[0.09,height,0.09],"#464f50"));
      }
      if(armLen>.15){
        bodies.push(part([(hx+x)/2,hy+0.09,(hz+z)/2],[armLen,0.07,0.08],"#454e50"));
      }
      // Modern architectural pedestrian lantern head
      bodies.push(part([hx,hy+0.07,hz],[0.42,0.11,0.42],"#3a4346"));
      lenses.push(part([hx,hy-0.01,hz],[0.34,0.05,0.34],"#ffecd2"));
      continue;
    }
    if(!sharedPole)bodies.push(part([x,y+0.13,z],[0.26,0.26,0.26],"#59615e"),
      part([x,y+height/2,z],[0.12,height,0.12],"#57605e"));
    bodies.push(part([(hx+x)/2,hy+0.13,(hz+z)/2],[armLen,0.09,0.10],"#505958"),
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
  // A street pool is 18 m across. Large districts need enough texels per metre
  // to resolve sidewalk & passage pools cleanly without blurring into walls.
  const target=Math.max(spanX,spanZ)>400?.85:2;
  const density=Math.min(target,limit/Math.max(spanX,spanZ),1536/Math.sqrt(spanX*spanZ));
  const width=Math.max(1,Math.min(limit,Math.floor(spanX*density))),height=Math.max(1,Math.min(limit,Math.floor(spanZ*density)));
  return {left,top,right,bottom,width,height,sx:width/spanX,sz:height/spanZ};
}
/** Project the static spill onto the same triangles as the asphalt and paving,
 * including curb ramps, plazas and interior block passages. */
function* spillSteps(scene:Scene, lamps:StreetLamp[], surfaces:PackedSurfaces,lightWaterfrontRoad=false) {
  const device=scene.getEngine().getDevice();
  const {left,top,right,bottom,width,height,sx,sz}=lampAtlas(lamps,device.limits.maxTextureDimension2D);
  const pixels=new Uint8Array(width*height*4);
  const mesh:MeshData={positions:[],normals:[],uvs:[],indices:[]};
  let painted=0;
  for (const {head:[x,,z],spillRadius=9,spillStrength=1,style} of lamps) {
    if((painted++ & 15)===15)yield;
    const cx=(x-left)*sx, cz=(z-top)*sz;
    const warm=style==="pedestrian"||style==="wall"||spillRadius>12;
    for(let j=Math.max(0,Math.floor(cz-spillRadius*sz));j<Math.min(height,cz+spillRadius*sz);j++)
      for(let i=Math.max(0,Math.floor(cx-spillRadius*sx));i<Math.min(width,cx+spillRadius*sx);i++){
        const radius=Math.hypot((i+0.5-cx)/sx,(j+0.5-cz)/sz)/spillRadius;
        if(radius>=1) continue;
        const r2=radius*radius;
        const gain=((1-r2)*(1-r2)/(1+2.1*r2))*spillStrength, k=(j*width+i)*4;
        // Soft screen-like accumulation with smooth zero floor at radius = 1 so pools never show hard rings.
        // Keep alpha <= ~0.29 so dark night asphalt texture, lane lines, and curbs stay crisp rather than washed-out tan.
        const maxAlpha=74;
        const prev=pixels[k+3]/maxAlpha;
        const next=Math.min(1,prev+gain*(1-prev*.70));
        if(next<=prev+0.002)continue;
        const grain=0.97+0.03*Math.sin(i*8.17+j*1.93);
        pixels[k]=Math.round((warm?138:128)*next*grain);
        pixels[k+1]=Math.round((warm?88:78)*next*grain);
        pixels[k+2]=Math.round((warm?40:32)*next*grain);
        pixels[k+3]=Math.round(maxAlpha*next);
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
  for(const surface of [...surfaces.roads,...surfaces.sidewalks,...(surfaces.access??[]),...(surfaces.plazas??[]),...surfaces.park,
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
          mesh.positions.push(p[v],p[v+1]+0.013,p[v+2]);mesh.normals.push(0,1,0);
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

type LampSpot = SpotLight & {setEnabled(on:boolean):void;setShadowParticipation(on:boolean):void;setIntensity?(v:number):void;setRange?(v:number):void};
type CanopyBounce = PointLight & {setEnabled(on:boolean):void;setShadowParticipation(on:boolean):void;setIntensity?(v:number):void};
export class StreetLightPool {
  private lights: LampSpot[] = [];
  private canopyLights: CanopyBounce[] = [];
  private lastEye = [Infinity,Infinity,Infinity];
  private lastFwd = [0,0];
  private active = false;
  private scene:Scene;
  private lamps:StreetLamp[];
  private maxSpots:number;
  private maxCanopy:number;
  private maxDist:number;
  private candidates:{lamp:StreetLamp;dist:number;score:number}[]=[];
  private near:{lamp:StreetLamp;dist:number}[]=[];
  private canopyTargets:{lamp:StreetLamp;dist:number}[]=[];
  constructor(scene:Scene,lamps:StreetLamp[],limits?:{maxSpots?:number;maxCanopy?:number;maxDist?:number}) {
    this.scene=scene;this.lamps=lamps;
    this.maxSpots=limits?.maxSpots??10;
    this.maxCanopy=limits?.maxCanopy??3;
    this.maxDist=limits?.maxDist??135;
  }
  update(eye:ArrayLike<number>,active:boolean,target?:ArrayLike<number>) {
    let fx=0,fz=0;
    if(target){
      const tx=target[0]-eye[0],tz=target[2]-eye[2],len=Math.hypot(tx,tz);
      if(len>1e-3){fx=tx/len;fz=tz/len;}
    }
    const moved=Math.hypot(eye[0]-this.lastEye[0],eye[1]-this.lastEye[1],eye[2]-this.lastEye[2])>=2.5;
    const turned=fx*this.lastFwd[0]+fz*this.lastFwd[1]<0.96;
    if (active === this.active && (!active || (!moved && !turned))) return;
    this.active=active;
    this.lastEye[0]=eye[0];this.lastEye[1]=eye[1];this.lastEye[2]=eye[2];
    this.lastFwd[0]=fx;this.lastFwd[1]=fz;
    if (!active) {
      for (const light of this.lights) light.setEnabled(false);
      for (const light of this.canopyLights) light.setEnabled(false);
      return;
    }
    const maxDist=this.maxDist,fadeStart=Math.max(55,maxDist-55),maxDistSq=maxDist*maxDist;
    const candidates=this.candidates;
    candidates.length=0;
    for(const lamp of this.lamps){
      if(lamp.spillOnly)continue;
      const dx=lamp.head[0]-eye[0],dz=lamp.head[2]-eye[2];
      const d2=dx*dx+dz*dz;
      if(d2>=maxDistSq || Math.abs(eye[1]-lamp.head[1])>=65)continue;
      const dist=Math.sqrt(d2);
      const dot=(fx||fz)?(dx*fx+dz*fz)/Math.max(1,dist):1;
      // Strongly prefer lamps ahead down the street so dynamic pools stretch far down the boulevard
      // instead of bunching behind the camera, eliminating the "moving light bubble" effect.
      const score=dist*(dot>=-0.15?(1.0-0.38*Math.max(0,dot)):2.3);
      candidates.push({lamp,dist,score});
    }
    candidates.sort((a,b)=>a.score-b.score);
    // Spread dynamic spotlights ahead (12 m min spacing) with smooth distance fade
    // so they blend seamlessly into the baked infinite-distance streetSpill lightmap.
    const near=this.near;
    near.length=0;
    for(let c=0;c<candidates.length;c++){
      const item=candidates[c];
      let tooClose=false;
      for(let k=0;k<near.length;k++){
        const dx=near[k].lamp.head[0]-item.lamp.head[0],dz=near[k].lamp.head[2]-item.lamp.head[2];
        if(dx*dx+dz*dz<144){tooClose=true;break;}
      }
      if(tooClose)continue;
      near.push(item);
      if(near.length>=this.maxSpots)break;
    }
    for(let i=0;i<near.length;i++){
      const {lamp:{head,style},dist}=near[i];
      let light=this.lights[i];
      if (!light) {
        light=this.scene.add.spotLight({position:head,direction:[0,-1,0],color:[1,0.82,0.56],intensity:2.2,
          innerAngle:48,outerAngle:84,range:28}) as LampSpot;
        light.setAttenuation(1,0.055,0.018);
        light.setShadowParticipation(i===0);
        this.lights.push(light);
      }
      const fade=dist<=fadeStart?1:Math.max(0,1-(dist-fadeStart)/(maxDist-fadeStart));
      const smoothFade=fade*fade*(3-2*fade);
      const baseIntensity=style==="wall"?1.45:style==="pedestrian"?1.75:2.1;
      const intensity=baseIntensity*smoothFade;
      const range=style==="wall"?18:style==="pedestrian"?22:28;
      if(light.setIntensity)light.setIntensity(intensity);else light.intensity=intensity;
      if(light.setRange)light.setRange(range);else light.range=range;
      light.setPosition(...head); light.setEnabled(intensity>0.05);
    }
    for (let i=near.length;i<this.lights.length;i++) this.lights[i].setEnabled(false);

    // Soft warm omnidirectional bounce lights spread along the boulevard at canopy height
    // to gently enrich nearby palms/facades without creating a brightness cliff at mid-distance.
    const canopyTargets=this.canopyTargets;
    canopyTargets.length=0;
    for(let k=0;k<near.length;k++){
      const item=near[k];
      let tooClose=false;
      for(let m=0;m<canopyTargets.length;m++){
        const dx=canopyTargets[m].lamp.head[0]-item.lamp.head[0],dz=canopyTargets[m].lamp.head[2]-item.lamp.head[2];
        if(dx*dx+dz*dz<676){tooClose=true;break;}
      }
      if(tooClose)continue;
      canopyTargets.push(item);
      if(canopyTargets.length>=this.maxCanopy)break;
    }
    for(let i=0;i<canopyTargets.length;i++){
      const {lamp:{base},dist}=canopyTargets[i];
      let light=this.canopyLights[i];
      if(!light){
        light=this.scene.add.pointLight({position:[base[0],base[1]+8.5,base[2]],color:[1.0,0.80,0.52],intensity:1.8,range:36}) as CanopyBounce;
        light.setAttenuation(1,0.044,0.013);
        light.setShadowParticipation(false);
        this.canopyLights.push(light);
      }
      const fade=dist<=fadeStart?1:Math.max(0,1-(dist-fadeStart)/(maxDist-fadeStart));
      const intensity=1.75*fade*fade*(3-2*fade);
      if(light.setIntensity)light.setIntensity(intensity);else light.intensity=intensity;
      light.setPosition(base[0],base[1]+8.5,base[2]);
      light.setEnabled(intensity>0.05);
    }
    for(let i=canopyTargets.length;i<this.canopyLights.length;i++)this.canopyLights[i].setEnabled(false);
  }
  destroy() {
    for (const light of this.lights) {light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}
    for (const light of this.canopyLights) {light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}
  }
}
