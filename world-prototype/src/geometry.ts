import {ribbonPolygons} from "./roadRibbon.ts";
import {capeParkWalkLift} from "./capeCentralPark.ts";
import {capeStationAccessSurface} from "./capeStationAccess.ts";
import {capeWaterfrontMotorwayRamp,capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";
import {capeSportsGround} from "./capeSportsGround.ts";
import {capeDirectCrossover,capeSeawardRamp,capeSeawardTerminal,capeSportsBridge,capeSportsCrossover,capeSportsLandLink} from "./capeSportsRoads.ts";
import {capeSportsDeckLayout} from "./capeSportsDeck.ts";
import {capeWaterfrontAvenue,capeWaterfrontSurface} from "./capeWaterfrontSurface.ts";
import {lakeWaterTag,type LakeBasin} from "./lakeBasin.ts";
import {seaTile,shoreSurvey} from "./shoreSurvey.ts";
import {ribbonClipper,trimConfluences} from "./riverJunctions.ts";
import {estuary,flowSeconds} from "./estuary.ts";
import type {RiverStone} from "./riverStones.ts";
import {contactOverview,overviewStep} from "./terrainContact.ts";
import {cutTerrain,excavation,clip} from "./excavationMesh.ts";
import {highwayStructures,structureSpans,spanPath,tunnelBores,roadSections} from "./highwayStructures.ts";
import {motorwayGores} from "./motorwayGores.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import {motorwayCrossfall,motorwayHalfWidth,motorwaySection} from "./motorwayFormation.ts";
import {motorwayPaintLayout as atlas,motorwayTexturePitch} from "./motorwayPaintLayout.ts";
import {worldProtection,protectionMeshes} from "./motorwayProtection.ts";
import {gravelVerge,motorwayPavementTieIns,pavedStrip,rampTerminalGrade,type MotorwayTieIn} from "./motorwayPavement.ts";
import {bridgeDeck} from "./bridges.ts";
import {islandRailBores,islandRailMeshes} from "./islandRailMesh.ts";
import type { World, V3, XZ, Road, Access } from "./contracts.ts";
import { parkPath } from "./park.ts";
import { Terrain, terrainStep, outerSector, CHUNKS_PER_SIDE, CHUNK_SIZE, NORTH, SOUTH, WEST, EAST } from "./terrain.ts";
import {cityPatchLift,isCityStreet,subtract} from "./cityPavement.ts";
import type {WalkPatch} from "./cityWalkGrid.ts";
import {StreetFootprints,streetLayout} from "./streetFootprints.ts";
import {planBlockGround} from "./blockGround.ts";
import {civicFacilities,civicSlabHeight} from "./civicFacilities.ts";
import {civicBuildingFootprints} from "./civicBuildings.ts";
import {capeCoreLocal} from "./capeCoreStreets.ts";
import {sitePoint} from "./townPlan.ts";
import { CURB_WIDTH, planSidewalks, sidewalkLift } from "./sidewalks.ts";
import type { RiverStation } from "./watershed.ts";
export interface MeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}
export interface RenderTile {
  cuts?:ReturnType<typeof excavation>[];
  positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array;
}
/** Combine adjacent render tiles after baking their masks. The settlement
 * retains its metre-resolution detail textures and original draw bounds. */
export function* terrainBatches(tiles:RenderTile[]){
  for(let row=0;row<CHUNKS_PER_SIDE;row+=2)for(let col=0;col<CHUNKS_PER_SIDE;col+=2){
    const start=row*CHUNKS_PER_SIDE+col;
    const x=tiles[start].positions[0],z=tiles[start].positions[2];
    // The outer countryside uses kilometre sectors. Only the approached
    // sectors acquire a local detail atlas through GroundDetail.
    const width=outerSector(x,z)?4:2;
    if(row%width||col%width)continue;
    const group:RenderTile[]=[];
    for(let j=0;j<width;j++)for(let i=0;i<width;i++)group.push(tiles[start+j*CHUNKS_PER_SIDE+i]);
    if(x<1024 && x+2*CHUNK_SIZE>-128 && z<1024 && z+2*CHUNK_SIZE>-128){
      for(const tile of group)yield {tile,span:CHUNK_SIZE};
      continue;
    }
    const vertices=group.reduce((n,t)=>n+t.positions.length/3,0);
    const tile:RenderTile={cuts:[...new Set(group.flatMap(tile=>tile.cuts??[]))],positions:new Float32Array(vertices*3),normals:new Float32Array(vertices*3),
      uvs:new Float32Array(vertices*2),indices:new Uint32Array(group.reduce((n,t)=>n+t.indices.length,0))};
    let v=0,k=0;
    for(const part of group){
      tile.positions.set(part.positions,3*v);tile.normals.set(part.normals,3*v);tile.uvs.set(part.uvs,2*v);
      for(const id of part.indices)tile.indices[k++]=id+v;
      v+=part.positions.length/3;
    }
    yield {tile,span:width*CHUNK_SIZE};
  }
}

// Measure the error against the same triangle planes the walker uses.
export function terrainOverview(tile:RenderTile,span:number,contact?:(x:number,z:number)=>boolean){
  const step=overviewStep,n=span/step+1,x0=tile.positions[0],z0=tile.positions[2];
  if(terrainStep(x0)>step || terrainStep(z0)>step)return;
  if(tile.indices.length<12*(n-1)**2)return;
  const mesh:MeshData={positions:Array(n*n*3),normals:Array(n*n*3),uvs:Array(n*n*2),indices:[]};
  for(let i=0;i<tile.positions.length;i+=3){
    const x=(tile.positions[i]-x0)/step,z=(tile.positions[i+2]-z0)/step;
    if(!Number.isInteger(x)||!Number.isInteger(z))continue;
    const k=z*n+x;
    for(let j=0;j<3;j++){mesh.positions[k*3+j]=tile.positions[i+j];mesh.normals[k*3+j]=tile.normals[i+j];}
    mesh.uvs[2*k]=tile.positions[i]/16;mesh.uvs[2*k+1]=tile.positions[i+2]/16;
  }
  let error=0;
  for(let i=0;i<tile.positions.length;i+=3){
    const u=(tile.positions[i]-x0)/step,v=(tile.positions[i+2]-z0)/step;
    const x=Math.min(n-2,Math.floor(u)),z=Math.min(n-2,Math.floor(v)),k=z*n+x;
    const a=mesh.positions[k*3+1],b=mesh.positions[(k+1)*3+1],
      c=mesh.positions[(k+n)*3+1],d=mesh.positions[(k+n+1)*3+1],tx=u-x,tz=v-z;
    const h=tx+tz<=1?a+(b-a)*tx+(c-a)*tz:d+(d-c)*(tx-1)+(d-b)*(tz-1);
    error=Math.max(error,Math.abs(h-tile.positions[i+1]));
  }
  for(let z=0;z<n-1;z++)for(let x=0;x<n-1;x++){
    const k=z*n+x;mesh.indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
  }
  const restoreContact=contact && contactOverview(tile,mesh,n,contact);
  if(restoreContact===false)return;
  const skirtStart=mesh.positions.length/3;
  // Skirts hide subpixel cracks between neighbouring resolutions.
  const ring:number[]=[];
  for(let i=0;i<n-1;i++)ring.push(i);
  for(let i=0;i<n-1;i++)ring.push(i*n+n-1);
  for(let i=n-1;i>0;i--)ring.push((n-1)*n+i);
  for(let i=n-1;i>0;i--)ring.push(i*n);
  for(const k of ring){
    mesh.positions.push(mesh.positions[k*3],mesh.positions[k*3+1]-error-1,mesh.positions[k*3+2]);
    mesh.normals.push(...mesh.normals.slice(k*3,k*3+3));mesh.uvs.push(...mesh.uvs.slice(k*2,k*2+2));
  }
  for(let i=0;i<ring.length;i++){
    const j=(i+1)%ring.length,a=ring[i]*3,b=ring[j]*3;
    const x=(mesh.positions[a]+mesh.positions[b])/2,z=(mesh.positions[a+2]+mesh.positions[b+2])/2;
    if(contact && (contact(x-.01,z-.01)||contact(x+.01,z+.01)))continue;
    mesh.indices.push(ring[i],skirtStart+i,ring[j],ring[j],skirtStart+i,skirtStart+j);
  }
  if(tile.cuts?.length)cutTerrain(mesh,tile.cuts);
  restoreContact?.();
  if(mesh.indices.length>=tile.indices.length*.90)return;
  return {mesh,error};
}

/** A single sea level clips against the island. Only coastal tiles need
 * a grid for the colour transition from the shallows to open water. */
export function waterSurface(tiles:RenderTile[], level:number, channels:RiverStation[][]=[],stones:RiverStone[]=[],beach?:V3,canal:import("./urbanTransit.ts").CanalReach[]=[],drainage?:import("./canalDrainage.ts").Drainage,
  lakes?:{basins:LakeBasin[];ground:(x:number,z:number)=>number}) {
  const outlet=tiles.length && channels.length?estuary(channels[0],level):undefined;
  const mesh={positions:[] as number[],normals:[] as number[],uvs:[] as number[],
    flowReference:outlet?.reference??0,mouthWidth:outlet?.width??0,
    indices:[] as number[],colors:[] as number[],coarseIndices:[] as number[],
    sectors:[] as {x:number;z:number;first:number;count:number;coarseFirst:number;coarseCount:number}[]};
  const surveys=tiles.map(seaTile),shore=shoreSurvey(surveys,level,lakes?.basins);
  const key=(x:number,z:number)=>z*65536+x,spacing=new Map<number,number>();
  for(const tile of surveys){
    if(tile.low>level+3 || tile.high<level-18&&!outlet?.near(tile.x+CHUNK_SIZE/2,tile.z+CHUNK_SIZE/2,CHUNK_SIZE/2))continue;
    for(let j=0;j<CHUNK_SIZE;j+=32)for(let i=0;i<CHUNK_SIZE;i+=32){
      const x=tile.x+i+16,z=tile.z+j+16,d=shore(x,z).distance;
      if(outlet?.sample(x,z)){spacing.set(key(x,z),8);continue;}
      if(d>=84)continue;
      const close=beach && Math.abs(x-beach[0])<114 && Math.abs(z-beach[2])<150;
      // Resolve both sides of a curling lip even on a diagonal shoreline.
      const step=close?(d<24?.5:d<55?1:2):outerSector(x,z)?(d<40?8:16):(d<40?4:8);
      spacing.set(key(x,z),step);
    }
  }
  const stepAt=(x:number,z:number)=>spacing.get(key(x,z))??32;
  for(const tile of surveys){
    if(tile.low>level+3)continue;
    const begin=mesh.indices.length,coarseFirst=mesh.coarseIndices.length;
    const {x:left,z:top}=tile,step=32,segments=CHUNK_SIZE/step,n=segments+1,first=mesh.positions.length/3;
    const extra=new Map<number,number>();
    function vertex(i:number,j:number){
      const x=left+i*step,z=top+j*step,depth=level-tile.height(x,z),coast=shore(x,z);
      mesh.positions.push(x,level,z);mesh.normals.push(coast.nx,coast.slope,coast.nz);
      mesh.uvs.push(depth>0?-coast.distance:coast.distance,
        Math.max(0,Math.min(1,(82-coast.distance)/32)));
      const flow=outlet?.sample(x,z);
      if(flow)mesh.colors.push(depth,-flow.influence,flow.time*flow.influence,flow.across*flow.influence);
      else mesh.colors.push(depth,0,0,0);
    }
    const tidalTile=outlet?.near(left+CHUNK_SIZE/2,top+CHUNK_SIZE/2,CHUNK_SIZE/2);
    if(level-tile.high>18&&!tidalTile){
      vertex(segments/2,segments/2);
      for(let j=0;j<segments;j++)vertex(0,j);
      for(let i=0;i<segments;i++)vertex(i,segments);
      for(let j=segments;j>0;j--)vertex(segments,j);
      for(let i=segments;i>0;i--)vertex(i,0);
      for(let k=0;k<4*segments;k++)mesh.indices.push(first,first+k+1,first+1+(k+1)%(4*segments));
      mesh.coarseIndices.push(...mesh.indices.slice(begin));
    }else{
      for(let j=0;j<n;j++)for(let i=0;i<n;i++)vertex(i,j);
      const station=(u:number,v:number)=>{
        if(u%32===0&&v%32===0)return first+(v/32)*n+u/32;
        const k=key(u,v),prior=extra.get(k);if(prior!==undefined)return prior;
        const id=mesh.positions.length/3;vertex(u/32,v/32);extra.set(k,id);return id;
      };
      for(let j=0;j<segments;j++)for(let i=0;i<segments;i++){
        const k=first+j*n+i,x=left+i*32+16,z=top+j*32+16,res=stepAt(x,z);
        if(res===32){
          mesh.indices.push(k,k+n,k+1,k+1,k+n,k+n+1);
          mesh.coarseIndices.push(k,k+n,k+1,k+1,k+n,k+n+1);continue;
        }
        const west=stepAt(x-32,z),east=stepAt(x+32,z),north=stepAt(x,z-32),south=stepAt(x,z+32);
        const ids:number[]=[],stride=32/res+1,cellStart=mesh.indices.length;
        // Snap the fine rim to the neighbouring cell's spacing. Coarse/fine
        // edges share both the position and wave phase, including across tiles.
        for(let v=0;v<=32;v+=res)for(let u=0;u<=32;u+=res){
          const ex=v===0?north:v===32?south:res,ez=u===0?west:u===32?east:res;
          ids.push(station(i*32+Math.round(u/ex)*ex,j*32+Math.round(v/ez)*ez));
          if(u && v){
            const q=ids.length-1,a=ids[q-stride-1],b=ids[q-1],c=ids[q-stride],d=ids[q];
            if(a!==b&&a!==c&&b!==c)mesh.indices.push(a,b,c);
            if(b!==c&&b!==d&&c!==d)mesh.indices.push(b,d,c);
          }
        }
        // Retain the exact animated boundary vertices where the adjoining
        // sector may still show the breaking wave geometry.
        if(tidalTile){
          mesh.coarseIndices.push(...mesh.indices.slice(cellStart));
        }else if(i===0||j===0||i===segments-1||j===segments-1){
          const m=stride-1,ring:number[]=[];
          for(let v=0;v<m;v+=i===0?1:m)ring.push(ids[v*stride]);
          for(let u=0;u<m;u+=j===segments-1?1:m)ring.push(ids[m*stride+u]);
          for(let v=m;v>0;v-=i===segments-1?1:m)ring.push(ids[v*stride+m]);
          for(let u=m;u>0;u-=j===0?1:m)ring.push(ids[u]);
          const mid=ids[(m/2)*stride+m/2];
          for(let q=0;q<ring.length;q++){
            const a=ring[q],b=ring[(q+1)%ring.length];
            if(a!==b)mesh.coarseIndices.push(mid,a,b);
          }
        }else mesh.coarseIndices.push(k,k+n,k+1,k+1,k+n,k+n+1);
      }
    }
    mesh.sectors.push({x:left+CHUNK_SIZE/2,z:top+CHUNK_SIZE/2,first:begin,count:mesh.indices.length-begin,
      coarseFirst,coarseCount:mesh.coarseIndices.length-coarseFirst});
  }
  // Continue the deep-water surface beyond the simulated terrain without
  // allocating seabed tiles or introducing another draw call.
  const apron=24576;
  const corners:XZ[]=[[WEST,NORTH],[WEST,SOUTH],[EAST,SOUTH],[EAST,NORTH]];
  const first=mesh.positions.length/3;
  for(const offset of [0,apron])for(const [x,z] of corners){
    const ox=x+(x===WEST?-offset:offset),oz=z+(z===NORTH?-offset:offset);
    mesh.positions.push(ox,level,oz);mesh.normals.push(0,1,0);
    mesh.uvs.push(0,0);mesh.colors.push(80,0,0,0);
  }
  for(let i=0;i<4;i++){
    const a=first+i,b=first+(i+1)%4;
    mesh.indices.push(a,a+4,b+4,a,b+4,b);
  }
  const channelStarts:number[]=[];
  const tidalMask:number[]=[];
  for(const [channelId,original] of channels.entries()){
    const channel=channelId===0&&outlet?outlet.river:original;
    channelStarts.push(mesh.indices.length);
    const rocks=stones.filter(s=>s.channel===channelId);
    let chainage=0,travelTime=0;
    if(channel.length<2)continue;
    const spring=channel[0],outflow=channel[1];
    const reach=Math.hypot(outflow.x-spring.x,outflow.z-spring.z);
    const tx=(outflow.x-spring.x)/reach,tz=(outflow.z-spring.z)/reach;
    // Close the spring beneath its uphill bank. Its mouth shares the first
    // cross-section, leaving a small pool clipped by its natural bed.
    const cap=mesh.positions.length/3;
    for(let j=1;j<8;j++){
      const angle=j*Math.PI/8,across=-1.65*spring.width*Math.cos(angle);
      const upstream=2.3*spring.width*Math.sin(angle);
      mesh.positions.push(spring.x-tz*across-tx*upstream,spring.level,spring.z+tx*across-tz*upstream);
      mesh.normals.push(tx,(outflow.level-spring.level)/reach,tz);
      mesh.uvs.push(across,0);mesh.colors.push(spring.width,1,0,0);
    }
    const first=mesh.positions.length/3;
    for(let j=0;j<8;j++)mesh.indices.push(first+1,j===0?first:cap+j-1,j===7?first+2:cap+j);
    channel.forEach((p,i)=>{
      const a=channel[Math.max(0,i-1)],b=channel[Math.min(i+1,channel.length-1)];
      const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
      const slope=(b.level-a.level)/length;
      if(i){
        const segment=Math.hypot(p.x-a.x,p.z-a.z);
        chainage+=segment;
        // In this coordinate a material patch takes equal time to move past each section,
        // even as the physical speed changes. Its spatial frequency stays fixed over time.
        travelTime+=flowSeconds(a,p);
      }
      let extent=p.width*(i===0?1.65:1.45);
      for(const neighbor of [i-1,i+1]){
        if(neighbor<0 || neighbor>=channel.length)continue;
        const q=channel[neighbor],before=channel[Math.max(0,neighbor-1)],after=channel[Math.min(channel.length-1,neighbor+1)];
        const tx=after.x-before.x,tz=after.z-before.z;
        // Keep both banks on this side of the adjacent cross section, also
        // when the last segment entering a confluence is longer than the rest.
        const swing=Math.abs((dx*tz-dz*tx)/length);
        if(swing>1e-8)extent=Math.min(extent,.90*Math.abs((p.x-q.x)*tx+(p.z-q.z)*tz)/swing);
      }
      const wake=rocks.find(s=>chainage>=s.along-3 && chainage<s.along+18);
      const strength=wake?Math.max(0,1-Math.abs(chainage-wake.along-4)/15):0;
      // Both outer edges continue beneath the sloped banks. The intersection
      // with the actual terrain determines the visible shoreline.
      for(const side of [-1,0,1]){
        const offset=side*extent;
        mesh.positions.push(p.x-dz*offset/length,p.level,p.z+dx*offset/length);
        mesh.normals.push(dx/length,slope,dz/length);
        mesh.uvs.push(offset,chainage);
        mesh.colors.push(p.width,1+travelTime,wake?.across??0,strength);
      }
      if(i>0)for(let lane=0;lane<2;lane++){
        const k=first+3*(i-1)+lane;
        mesh.indices.push(k,k+1,k+3,k+1,k+4,k+3);
        if(outlet&&channelId===0&&p.level<level+4)tidalMask.push(k,k+1,k+3,k+1,k+4,k+3);
      }
    });
  }
  trimConfluences(mesh,channelStarts);
  function cutSea(mask:number[]){
    const clip=ribbonClipper(mesh,mask),pos=mesh.positions;
    const xs=mask.map(i=>pos[3*i]),zs=mask.map(i=>pos[3*i+2]);
    const xmin=Math.min(...xs),xmax=Math.max(...xs),zmin=Math.min(...zs),zmax=Math.max(...zs);
    const fine:number[]=[],coarse:number[]=[],half=CHUNK_SIZE/2;
    const lastSector=mesh.sectors.at(-1),tail=lastSector?lastSector.first+lastSector.count:0;
    for(const sector of mesh.sectors){
      const affected=sector.x+half>xmin && sector.x-half<xmax && sector.z+half>zmin && sector.z-half<zmax;
      function copy(src:number[],start:number,count:number,dst:number[]){
        if(affected){for(let i=start;i<start+count;i+=3)clip(src,i,dst);}
        else for(let i=start;i<start+count;i++)dst.push(src[i]);
      }
      const start=fine.length,far=coarse.length;
      copy(mesh.indices,sector.first,sector.count,fine);
      copy(mesh.coarseIndices,sector.coarseFirst,sector.coarseCount,coarse);
      Object.assign(sector,{first:start,count:fine.length-start,coarseFirst:far,coarseCount:coarse.length-far});
    }
    for(let i=tail;i<mesh.indices.length;i++)fine.push(mesh.indices[i]);
    mesh.indices=fine;mesh.coarseIndices=coarse;
  }
  // The tidal river owns its banks through the final cross section. The lake
  // owns its entire basin at both sea LODs, including when the sea level rises.
  if(tidalMask.length)cutSea(tidalMask);
  if(lakes)for(const {level:stage,bounds:[west,north,east,south]} of lakes.basins){
    function lakeVertex(x:number,z:number,depth:number){
      const index=mesh.positions.length/3;
      mesh.positions.push(x,stage,z);mesh.normals.push(0,1,0);
      mesh.uvs.push(0,0);mesh.colors.push(depth,lakeWaterTag,0,0);
      return index;
    }
    const maskStart=mesh.positions.length/3;
    lakeVertex(west,north,0);lakeVertex(west,south,0);lakeVertex(east,north,0);lakeVertex(east,south,0);
    cutSea([maskStart,maskStart+1,maskStart+2,maskStart+2,maskStart+1,maskStart+3]);

    const cols=Math.ceil((east-west)/4),rows=Math.ceil((south-north)/4),stride=cols+1;
    const dx=(east-west)/cols,dz=(south-north)/rows;
    const depths=new Float32Array(stride*(rows+1)),vertices=new Int32Array(depths.length).fill(-1);
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++)depths[j*stride+i]=stage-lakes.ground(west+dx*i,north+dz*j);
    const vertex=(k:number)=>vertices[k]>=0?vertices[k]:vertices[k]=lakeVertex(west+dx*(k%stride),north+dz*Math.floor(k/stride),depths[k]);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const a=j*stride+i,b=a+1,c=a+stride,d=c+1;
      // Leave a small underwater-mesh margin behind the visible shoreline.
      // Depth testing against terrain resolves the irregular edge.
      if(Math.max(depths[a],depths[b],depths[c],depths[d])<-.6)continue;
      mesh.indices.push(vertex(a),vertex(c),vertex(b),vertex(b),vertex(c),vertex(d));
    }
  }
  let along=0;
  for(const reach of canal){
    const first=mesh.positions.length/3,[a,b]=reach.outline,dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    for(const [i,[x,z]] of reach.outline.entries()){
      const chain=along+(i===1||i===2?len:0);
      const flow=reach.flow??1;
      mesh.positions.push(x,reach.level,z);mesh.normals.push(flow*dx/len,0,flow*dz/len);
      mesh.colors.push(10,1+chain*.5,0,0);mesh.uvs.push(i<2?-8:8,chain);
    }
    mesh.indices.push(first,first+2,first+1,first,first+3,first+2);along+=len;
  }
  const spills=canal.flatMap(r=>r.spill?[r.spill]:[]).concat(drainage?.branches.map(b=>b.apron)??[]);
  for(const {outline,up,down} of spills){
    const first=mesh.positions.length/3,[a,b,c]=outline,dx=b[0]-a[0],dz=b[1]-a[1],run=Math.hypot(dx,dz),width=Math.hypot(c[0]-b[0],c[1]-b[1]);
    for(const [i,[x,z]] of outline.entries()){
      const lower=i===1||i===2;
      mesh.positions.push(x,lower?down:up,z);mesh.normals.push(dx/run,(up-down)/run,dz/run);
      mesh.colors.push(width/2,lower?1+run*.42:1,0,0);mesh.uvs.push((i<2?-1:1)*width/2,lower?run:0);
    }
    mesh.indices.push(first,first+2,first+1,first,first+3,first+2);
  }
  return mesh;
}
export interface TerrainTile {
  cuts?:ReturnType<typeof excavation>[];
  id: string;
  data: MeshData;
}
export interface SurfaceLayers {
  boundaryFence:MeshData;safetyRail:MeshData;sidewalkGuards:MeshData;
  railBallast:MeshData;railSteel:MeshData;railConcrete:MeshData;railCanopies:MeshData;
  railTrackbed:MeshData;railEarth:MeshData;railOverhead:MeshData;
  structures:MeshData;tunnelExterior:MeshData;
  tunnelLights:MeshData;
  tunnelLining:MeshData;roadDividers:MeshData;tunnelDividers:MeshData;tunnelAsphalt:MeshData;motorwayAsphalt:MeshData;
  waterfrontAsphalt:MeshData;waterfrontWalk:MeshData;waterfrontConcrete:MeshData;
  roads: MeshData;
  streetBed: MeshData;
  shoulders: MeshData;
  sidewalks: MeshData;
  sidewalkJoints: MeshData;
  curbs: MeshData;
  access: MeshData;
  marks: MeshData;
  cityCrossings: MeshData;
  parcels: MeshData;
  zones: MeshData;
  rejected: MeshData;
  park: MeshData;
  sportsTrack: MeshData;
  sportsCourts: MeshData;
  sportsField: MeshData;
  sportsPaint: MeshData;
  sportsStone: MeshData;
  villaPaving: MeshData;
  plazas: MeshData;
  gardens: MeshData;
}
export function mergeGeometry(items: MeshData[]): MeshData {
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (const g of items) {
    const offset = positions.length / 3;
    for (const value of g.positions) positions.push(value);
    for (const value of g.normals) normals.push(value);
    for (const value of g.uvs) uvs.push(value);
    for (const i of g.indices) indices.push(i + offset);
  }
  return { positions, normals, uvs, indices };
}
/** Keep the asphalt visible through a driveway mouth. The complete access
 * centreline is still used for grading, navigation and the parcel contract. */
function pavedAccess(access: Access, road: Road): V3[] {
  const [a, b, ...rest] = access.points;
  const fraction =
    (road.width / 2 - 0.02) / Math.hypot(b[0] - a[0], b[2] - a[2]);
  return [
    [a[0] + fraction * (b[0] - a[0]), a[1], a[2] + fraction * (b[2] - a[2])],
    b,
    ...rest,
  ];
}

/** Station the broken centreline continuously through bends. Leave the
 * junction mouths clear even when one road branches mid-segment. */
function ruralMarkings(roads:Road[]) {
  const masks=new Map<Road,StreetFootprints>();
  const junction=roads.find(r=>r.id==="regional-link")?.points[0];
  const junctions=new Map<string,number[]>();
  for(const road of roads)for(const node of [road.from,road.to]){
    const widths=junctions.get(node)??[];widths.push(road.width);junctions.set(node,widths);
  }
  const setback=(node:string)=>{
    const widths=junctions.get(node)!;
    return widths.length>=3?Math.max(...widths)/2+2:0;
  };
  for(const road of roads){
    const structures=structureSpans(road);
    const paint=new StreetFootprints();masks.set(road,paint);
    if(road.id==="vip-bay-road"){
      const sections=roadSections(road.points);
      for(const side of [-1,1]){
        const line=sections.slice(8,-5).map(({p,nx,nz}):V3=>
          [p[0]+side*(road.width/2-.2)*nx,p[1],p[2]+side*(road.width/2-.2)*nz]);
        ribbonPolygons(line,.115,false,0,polygon=>paint.add(polygon));
      }
    }
    const total=road.points.slice(1).reduce((length,p,i)=>
      length+Math.hypot(p[0]-road.points[i][0],p[2]-road.points[i][2]),0);
    const first=setback(road.from),last=total-setback(road.to);
    let station=0;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      const ux=dx/length,uz=dz/length;
      const at=(u:number,v:number):XZ=>[a[0]+ux*u-uz*v,a[2]+uz*u+ux*v];
      const clear=(!junction || Math.hypot(a[0]-junction[0],a[2]-junction[2])>10+length)
        && (road.id!=="regional-link" || i<road.points.length-2);
      if(clear&&!structures.some(({a,b})=>i>a&&i<=b))for(let mark=Math.floor(station/12)*12;mark<station+length;mark+=12){
        const from=Math.max(0,mark-station,first-station),to=Math.min(length,mark+3-station,last-station);
        if(to>from){
          const polygon=[at(from,-.065),at(to,-.065),at(to,.065),at(from,.065)];
          paint.add(polygon);
        }
      }
      station+=length;
    }
  }
  return masks;
}

export function motorwayDetails(network:Road[],t:Terrain,separateBores=false,rampInlays?:Map<Road,StreetFootprints>,waterfrontOwnership?:XZ[][]){
  const route=motorwayRoute(network),tieIns=motorwayPavementTieIns(route);
  const capeDeck=capeSportsDeckLayout(network);
  const pitch=motorwayTexturePitch(route?.length??0);
  // Define the uninterrupted mainline first. The feeder mouths use those same
  // edge coordinates to remove their overlap and tie into the draining crown.
  // The continuous connector owns the surface where a slip joins its lane.
  const capeLinks=network.filter(r=>capeDirectCrossover(r)||capeSportsLandLink(r));
  const roads=[...network.filter(r=>r.motorway),...capeLinks,...network.filter(r=>!r.motorway&&r.id.startsWith("ring-"))];
  const paint=pavement(t,()=>.069),shoulder=pavement(t,()=>.021);
  const merges=new StreetFootprints(),edgeLines=new StreetFootprints();
  const junctions=motorwayGores(network,route);
  for(const stripe of junctions.edgeLines)edgeLines.add(stripe);
  for(const exit of route?.exits??[]){
    const feeder=exit.road,start=feeder.from===exit.node;
    const points=start?feeder.points.slice(0,20):feeder.points.slice(-20);
    const arms=roadSections(points),w=feeder.width/2;
    const side=(arm:typeof arms[number],sign:number):XZ=>[arm.p[0]+sign*w*arm.nx,arm.p[2]+sign*w*arm.nz];
    for(let j=1;j<arms.length;j++)merges.add([side(arms[j-1],1),side(arms[j-1],-1),side(arms[j],-1),side(arms[j],1)]);
  }
  const mesh=():MeshData=>({positions:[],indices:[],uvs:[],normals:[]});
  const asphalt=mesh(),pavedShoulder=mesh(),pavedPaint=mesh(),tunnelAsphalt=mesh();
  for(const {slices} of junctions.gores){
    for(let i=1;i<slices.length;i++){
      const a=slices[i-1],b=slices[i];
      const corners=[a.a,a.b,b.b,b.a];
      merges.add(corners.map(([x,,z]):XZ=>[x,z]));
      const uv=(slice:typeof a,side:number):XZ=>[(atlas.goreCenter+side*slice.width/2)/atlas.width,(slice.s-slices[0].s)/atlas.period];
      pavedStrip(asphalt,corners,undefined,[uv(a,-1),uv(a,1),uv(b,1),uv(b,-1)]);
    }
  }
  const rampMarks:MeshData[]=[],rampVerges:MeshData[]=[],renderedCape=new Set<Road>();
  for(const r of roads){
    const spans=structureSpans(r),profile=r.points.slice(),half=r.width/2,tie=tieIns.roads.get(r);
    const coast=capeDeck?.sections.get(r);
    const landing=r.id===capeSportsCrossover?coast?.[spans[0]?.a]?.p:undefined;
    const inlay=rampInlays&&!r.motorwayRamp&&r.id.startsWith("ring-ramp-")?new StreetFootprints():undefined;
    if(inlay)rampInlays!.set(r,inlay);
    if(!r.motorway&&!r.motorwayRamp&&!coast)for(const {a,b} of spans)for(const j of [a,b]){
      const [x,,z]=profile[j];profile[j]=[x,t.surface(x,z),z];
    }
    const sections=coast??route?.sections(r)??roadSections(profile),design=motorwaySection(half);
    const slip=r.motorwayRamp;
    const terminal=slip?.destination&&!coast?new StreetFootprints():undefined;
    const terminalPoint=terminal?(slip!.entering?profile.at(-1)!:profile[0]):undefined;
    if(terminal){
      const node=slip!.entering?r.to:r.from;
      for(const receiver of network.filter(p=>!p.motorway&&!p.motorwayRamp&&(p.from===node||p.to===node))){
        if(capeWaterfrontAvenue(receiver)&&waterfrontOwnership){
          // The coastal avenue ends at its surveyed cross-section. A rounded
          // generic cap would erase the first metres of the joining ramp.
          for(const polygon of waterfrontOwnership)terminal.add(polygon);
        }else ribbonPolygons(receiver.points,receiver.width,true,0,p=>terminal.add(p));
      }
    }
    const rampPaint=tie?pavement(t,([x,z])=>.069+tie.heightCorrection(x,z,t)):paint;
    const rampShoulder=tie?pavement(t,([x,z])=>.021+tie.heightCorrection(x,z,t)):shoulder;
    let station=capeDeck?.stations.get(r)??route?.offsets.get(r)??0;
    for(let i=1;i<sections.length;i++){
      const a=sections[i-1],b=sections[i],len=Math.hypot(b.p[0]-a.p[0],b.p[2]-a.p[2]);
      if(!len)continue;
      const span=spans.find(({a,b})=>i>a&&i<=b),elevated=!!span,mainline=r.motorway;
      const fromNose=slip?.entering?i:sections.length-i,mouth=!!slip&&fromNose<=21;
      function point(at:number,off:number,lift=0):V3{
        const f=at/len;
        const x=a.p[0]+a.nx*off+(b.p[0]-a.p[0]+(b.nx-a.nx)*off)*f;
        const z=a.p[2]+a.nz*off+(b.p[2]-a.p[2]+(b.nz-a.nz)*off)*f;
        const noseDistance=slip?.entering?i-1+f:sections.length-i-f;
        const rampCrown=slip?.throughJoin?-.025*off*Math.max(0,Math.min(1,(42-noseDistance)/21)):0;
        const height=a.p[1]+(b.p[1]-a.p[1])*f+(r.motorway?motorwayCrossfall(off):rampCrown);
        const surveyedTerminal=capeSeawardRamp(r)||capeWaterfrontMotorwayRamp(r);
        return [x,rampTerminalGrade(t,x,z,height,surveyedTerminal?undefined:terminalPoint)+lift,z];
      }
      function strip(l:number,r:number,layer:"paint"|"verge",endL=l,endR=r){
        const lift=layer==="verge"?.021:.069;
        const corners=[point(0,l,lift),point(0,r,lift),point(len,endR,lift),point(len,endL,lift)];
        if(mainline){
          if(!elevated)pavedStrip(pavedShoulder,corners,merges);
        }else if(!elevated){
          const polygon=corners.map(([x,,z]):XZ=>[x,z]);
          if(inlay){
            if(layer==="paint")inlay.add(polygon);
            return;
          }
          const mesh=layer==="verge"?rampShoulder:rampPaint;
          for(const part of tie?tie.footprint.outside(polygon):[polygon])mesh.drape(part);
        }else if(layer==="paint"){
          pavedStrip(pavedPaint,corners);
        }
      }
      if(coast&&!mouth){
        const plan=capeDeck!,mask=new StreetFootprints();
        for(const other of plan.neighbours(r,a,b))if(renderedCape.has(other.road))mask.add(other.polygon);
        const approach=landing&&!elevated&&!plan.hasLandLinks;
        const localPoint=(fraction:number,lateral:number):V3=>{
          const p=point(fraction*len,lateral,.035);
          if(approach){
            const along=station+len*fraction;
            const fromDeck=Math.hypot(landing[0]-a.p[0],landing[2]-a.p[2])-len*fraction;
            const groundBlend=Math.min(1,Math.max(0,fromDeck)/2.5);
            const ground=t.surface(p[0],p[2])+.035+.06*Math.min(1,along/2);
            p[1]+=(ground-p[1])*groundBlend;
          }
          return p;
        };
        const band=(first:number,last:number,left:number,right:number,u:number,v:number)=>{
          // Sample the terrain more finely at the landing. Wide triangles
          // can cut through the bank even when all four corners clear it.
          const longitudinal=approach?2:1,lateral=approach?Math.ceil(Math.abs(right-left)/1.4):1;
          for(let j=0;j<longitudinal;j++)for(let k=0;k<lateral;k++){
            const f0=first+(last-first)*j/longitudinal,f1=first+(last-first)*(j+1)/longitudinal;
            const l0=left+(right-left)*k/lateral,l1=left+(right-left)*(k+1)/lateral;
            const h0=(station+len*f0)/pitch,h1=(station+len*f1)/pitch;
            const u0=(u+(v-u)*k/lateral)/atlas.width,u1=(u+(v-u)*(k+1)/lateral)/atlas.width;
            pavedStrip(asphalt,[localPoint(f0,l0),localPoint(f0,l1),localPoint(f1,l1),localPoint(f1,l0)],mask,
              [[u0,h0],[u1,h0],[u1,h1],[u0,h1]]);
          }
        };
        band(0,1,-half+.36,half-.36,atlas.main+1.25,atlas.main+4.28);
        for(const side of [-1,1]){
          const edge=side*half,inner=side*(half-.36),empty=atlas.openEdge-atlas.edge;
          let start=0;
          for(const [first,last] of plan.exposed(r,a,b,side*(half-.16))){
            if(first>start)band(start,first,edge,inner,atlas.edge+.20+empty,atlas.edge-.16+empty);
            band(first,last,edge,inner,atlas.edge+.20,atlas.edge-.16);
            start=last;
          }
          if(start<1)band(start,1,edge,inner,atlas.edge+.20+empty,atlas.edge-.16+empty);
        }
        if(plan.hasLandLinks&&!slip&&!r.oneWay){
          for(let mark=Math.floor(station/12)*12;mark<station+len;mark+=12){
            const first=Math.max(0,(mark-station)/len),last=Math.min(1,(mark+3-station)/len);
            if(last<=first)continue;
            const points=[localPoint(first,-.07),localPoint(first,.07),localPoint(last,.07),localPoint(last,-.07)];
            for(const p of points)p[1]+=.037;
            pavedStrip(pavedPaint,points,mask);
          }
        }
        station+=len;continue;
      }
      if(r.motorwayRamp){
        const mat=separateBores&&span?.tunnel?tunnelAsphalt:asphalt;
        // Only clip at the merge. A flyover crossing the A1 owns its own deck.
        const atTerminal=slip?.entering?sections.length-i<=8:i<=8;
        const mask=mouth?tie?.footprint:atTerminal?terminal:undefined;
        const band=(l:number,h:number,u:number,v:number)=>{
          pavedStrip(mat,[point(0,l,.035),point(0,h,.035),point(len,h,.035),point(len,l,.035)],mask,
            [[u/atlas.width,station/pitch],[v/atlas.width,station/pitch],[v/atlas.width,(station+len)/pitch],[u/atlas.width,(station+len)/pitch]]);
        };
        band(-half,-half+.36,atlas.edge+.20,atlas.edge-.16);
        if(slip?.lanes===2)band(-half+.36,half-.36,atlas.main+1.05,atlas.main+8.05);
        else band(-half+.36,half-.36,atlas.main+1.25,atlas.main+4.28);
        band(half-.36,half,atlas.edge-.16,atlas.edge+.20);
        if(slip?.destination&&!coast&&!slip.bridgeMouth&&slip.entering&&i===sections.length-4){
          // Yield markings end before the collector. The collector owns
          // the asphalt through the junction to avoid stacked road faces.
          for(const lateral of [-1.02,0,1.02]){
            const p=point(0,lateral,.062),a=point(len*.47,lateral-.34,.062),b=point(len*.47,lateral+.34,.062);
            const n=pavedPaint.positions.length/3;
            pavedPaint.positions.push(...a,...p,...b);
            pavedPaint.normals.push(0,1,0,0,1,0,0,1,0);
            pavedPaint.uvs.push(a[0],a[2],p[0],p[2],b[0],b[2]);
            pavedPaint.indices.push(n,n+1,n+2);
          }
        }
        station+=len;continue;
      }
      const widths:[number,number][]=[];
      for(const side of [-1,1]){
        const width=(s:number)=>mainline&&route?.offsets.has(r)&&!elevated?route.auxiliary(s,side):0;
        const extra=width(station),next=width(station+len);
        const edge=side*(half+extra),endEdge=side*(half+next);
        if(mainline){
          widths.push([edge,endEdge]);
          const surface=separateBores&&span?.tunnel?tunnelAsphalt:asphalt;
          // UVs run in road metres across the carriageway and follow the same
          // stationing on approaches, decks and bored sections. The paint and
          // wheel paths are samples of one piece of actual crowned pavement.
          const band=(from:number,to:number,endFrom:number,endTo:number,u0:number,u1:number,v0=u0,v1=u1,cut=false)=>{
            const corners=[point(0,side*from,.035),point(0,side*to,.035),point(len,side*endTo,.035),point(len,side*endFrom,.035)];
            const uv:XZ[]=[[u0/atlas.width,station/pitch],[u1/atlas.width,station/pitch],
              [v1/atlas.width,(station+len)/pitch],[v0/atlas.width,(station+len)/pitch]];
            pavedStrip(surface,corners,cut?merges:undefined,uv,cut?(atlas.openEdge-atlas.edge)/atlas.width:undefined,cut?edgeLines:undefined,atlas.edge/atlas.width);
          };
          const through=design.edgeLine-.12,standard=motorwaySection(motorwayHalfWidth);
          const main=(lo:number,hi:number,u:number,v:number)=>band(lo,hi,lo,hi,atlas.main+u,atlas.main+v);
          if(Math.abs(half-motorwayHalfWidth)<1e-6)main(0,through,0,through);
          else{
            main(0,design.median,0,standard.median);
            main(design.median,design.laneDivider,standard.median,standard.laneDivider);
            main(design.laneDivider,through,standard.laneDivider,standard.edgeLine-.12);
          }
          if(extra+next>0){
            const aux=width(station+len/2)>1.8?atlas.aux:atlas.blankAux;
            band(through,through+extra,through,through+next,aux,aux+extra,aux,aux+next);
          }
          band(through+extra,half+extra,through+next,half+next,atlas.edge-.12,atlas.edge+half-design.edgeLine,
            atlas.edge-.12,atlas.edge+half-design.edgeLine,!elevated||!!route?.bridgeMouthAt(station+len/2,side));
        }else{
          const x=side*(half-.45);
          strip(x-.08,x+.08,"paint");
        }
        const q=side*(half+extra+.41),nq=side*(half+next+.41);
        strip(q-.41,q+.41,"verge",nq-.41,nq+.41);
        if(mainline&&!elevated){
          const inner=point(0,edge+side*.82,.021),innerEnd=point(len,endEdge+side*.82,.021);
          const outer=point(0,edge+side*1.55),outerEnd=point(len,endEdge+side*1.55);
          gravelVerge(pavedShoulder,inner,innerEnd,outer,outerEnd,t,merges);
        }
      }
      if(mainline){
        const [left,right]=widths;
        const polygon=[point(0,left[0]),point(0,right[0]),point(len,right[1]),point(len,left[1])];
        if(route?.offsets.has(r))tieIns.add(a,b,station,len,widths,polygon.map(([x,,z]):XZ=>[x,z]),elevated);
      }
      station+=len;
    }
    if(coast)renderedCape.add(r);
    if(tie){rampMarks.push(rampPaint.mesh);rampVerges.push(rampShoulder.mesh);}
  }
  return {paint:mergeGeometry([paint.mesh,pavedPaint,...rampMarks]),shoulder:mergeGeometry([shoulder.mesh,pavedShoulder,...rampVerges]),asphalt,tunnelAsphalt,tieIns:tieIns.roads};
}
function carriageway(road:Road,t:Terrain,width:number,lift:number,shoulder=false,tie?:MotorwayTieIn){
  const spans=structureSpans(road);
  if(!spans.length)return ribbon(road.points,width,t,lift,!road.id.startsWith("ring-"),shoulder?road.width:0,tie);
  const parts:MeshData[]=[];let start=0;
  for(const {a,b,tunnel} of spans){
    if(a>start)parts.push(ribbon(road.points.slice(start,a+1),width,t,lift,false,shoulder?road.width:0,tie));
    if(!shoulder)parts.push(bridgeDeck(spanPath(road,a,b,t,tunnel),width,lift,false));start=b;
  }
  if(start<road.points.length-1)parts.push(ribbon(road.points.slice(start),width,t,lift,false,shoulder?road.width:0,tie));
  return mergeGeometry(parts);
}

function capeSportsDecks(roads:Road[],t:Terrain){
  if(roads.some(capeDirectCrossover))return mergeGeometry([]);
  const bridges=roads.filter(capeSportsBridge),terminals=bridges.filter(capeSeawardTerminal);
  const mesh:MeshData={positions:[],indices:[],normals:[],uvs:[]},occupied=new StreetFootprints();
  const decks:MeshData[]=[];
  for(const road of [...terminals,...bridges.filter(r=>!capeSeawardTerminal(r))]){
    const parts=carriageway(road,t,road.width,.035);
    if(road.id===capeSportsCrossover)cutTerrain(parts,occupied.areas.map(a=>excavation(a.polygon)));
    else {
      const end=road.points.at(-1)!;
      ribbonPolygons(road.points,road.width,true,0,p=>{
        occupied.add(p);
        if(p.length>4&&p[0][0]===end[0]&&p[0][1]===end[2]){
          for(let i=1;i<p.length-1;i++){
            const a:V3=[p[i][0],end[1]+.035,p[i][1]],b:V3=[p[i+1][0],end[1]+.035,p[i+1][1]];
            pavedStrip(mesh,[[end[0],end[1]+.035,end[2]],a,b,b]);
          }
        }
      });
    }
    decks.push(parts);
  }
  return mergeGeometry([mesh,...decks]);
}
/** Join only the two paved verges at each urban junction. An asphalt street
 * no longer covers a second, almost coplanar textured street underneath. */
function urbanSidewalkOutlines(roads:Road[],occupied:StreetFootprints,emit:(part:XZ[],origin:V3)=>void){
  type Arm={dx:number;dz:number;half:number};
  const junctions=new Map<string,Arm[]>();
  const streets=roads.filter(r=>!r.motorway && !r.motorwayRamp && r.points.length>=2 &&
    r.id!=="regional-link" && !r.id.startsWith("island-link-") && !r.id.startsWith("ring-"));
  function arm(a:V3,b:V3,half:number):Arm{
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    return {dx:dx/len,dz:dz/len,half};
  }
  for(const r of streets){
    const a=r.points[0],b=r.points.at(-1)!;
    for(const [id,dir] of [[r.from,arm(a,r.points[1],r.width/2)],[r.to,arm(b,r.points.at(-2)!,r.width/2)]] as const){
      const arms=junctions.get(id)??[];arms.push(dir);junctions.set(id,arms);
    }
  }
  function corner(p:V3,d:Arm,id:string,side:number,offset:number,limit:number):XZ{
    let trim=0;
    for(const other of junctions.get(id)??[]){
      const sin=side*(d.dx*other.dz-d.dz*other.dx),cos=d.dx*other.dx+d.dz*other.dz;
      if(sin>.1)trim=Math.max(trim,(other.half+offset+(d.half+offset)*cos)/sin);
    }
    trim=Math.min(trim,limit);
    const n=side*(d.half+offset);
    return [p[0]+d.dx*trim-d.dz*n,p[2]+d.dz*trim+d.dx*n];
  }
  function bend(r:Road,index:number,side:number,offset:number):XZ{
    const p=r.points[index],before=arm(r.points[index-1],p,r.width/2),after=arm(p,r.points[index+1],r.width/2);
    const miter=side*(r.width/2+offset)/Math.max(.25,1+before.dx*after.dx+before.dz*after.dz);
    return [p[0]-(before.dz+after.dz)*miter,p[2]+(before.dx+after.dx)*miter];
  }
  for(const r of streets){
    const width=r.sidewalkWidth??1.7;
    for(let i=1;i<r.points.length;i++){
      const a=r.points[i-1],b=r.points[i],d=arm(a,b,r.width/2),back=arm(b,a,d.half);
      const len=Math.hypot(b[0]-a[0],b[2]-a[2]);
      for(const side of [-1,1]){
        const start=(n:number)=>i===1?corner(a,d,r.from,side,n,len*.45):bend(r,i-1,side,n);
        const end=(n:number)=>i===r.points.length-1?corner(b,back,r.to,-side,n,len*.45):bend(r,i,side,n);
        const polygon=[start(0),end(0),end(width),start(width)];
        for(const part of occupied.outside(polygon))emit(part,a);
        occupied.add(polygon);
      }
    }
  }
}

function secondarySidewalkRoads(world:World,layout:ReturnType<typeof streetLayout>){
  return (world.region?.roads??[]).filter(r=>!capeSportsBridge(r)&&!capeSportsLandLink(r)&&
    !capeWaterfrontAvenue(r)&&(!layout.city||!isCityStreet(r.id)||r.points.length!==2));
}

function sidewalkOwnership(layout:ReturnType<typeof streetLayout>){
  const occupied=new StreetFootprints();
  for(const {polygon} of layout.streets.areas)occupied.add(polygon);
  for(const {outline} of layout.entranceGround)occupied.add(outline);
  for(const {polygon} of layout.city?.surfaces??[])occupied.add(polygon);
  return occupied;
}

// Thresholds and the back of the public sidewalk are survey controls. Build
// the finished surface through those heights even on coarse terrain tiles.
function frontageMeshes(patches:ReturnType<typeof streetLayout>["frontages"],ground:Terrain){
  const tops:MeshData={positions:[],normals:[],uvs:[],indices:[]};
  const edges:MeshData={positions:[],normals:[],uvs:[],indices:[]};
  for(const {polygon,x,z,h,gx,gz,exposed} of patches){
    const elevation=(u:number,v:number)=>h+(u-x)*gx+(v-z)*gz;
    const normalLength=Math.hypot(gx,1,gz),first=tops.positions.length/3;
    for(const [u,v] of polygon){
      tops.positions.push(u,elevation(u,v),v);
      tops.normals.push(-gx/normalLength,1/normalLength,-gz/normalLength);
      tops.uvs.push(u,v);
    }
    for(let i=1;i+1<polygon.length;i++){
      const [a,b,c]=[polygon[0],polygon[i],polygon[i+1]];
      const up=(b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1]);
      if(up>0)tops.indices.push(first,first+i,first+i+1);
      else if(up<0)tops.indices.push(first,first+i+1,first+i);
    }
    for(let i=0;i<polygon.length;i++){
      if(exposed && !exposed[i])continue;
      const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length];
      const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(length<.01)continue;
      const segments=Math.ceil(length/2),nx=-dz/length,nz=dx/length;
      const skirtBottom=(px:number,pz:number,topY:number)=>Math.min(
        topY-.14,
        Math.min(ground.surface(px,pz),ground.surface(px+nx*.45,pz+nz*.45),ground.surface(px-nx*.45,pz-nz*.45))-.42,
      );
      let u=ax,v=az,top=elevation(u,v),soil=skirtBottom(u,v,top);
      for(let k=1;k<=segments;k++){
        const uu=ax+dx*k/segments,vv=az+dz*k/segments,tt=elevation(uu,vv),ss=skirtBottom(uu,vv,tt);
        const start=edges.positions.length/3;
        edges.positions.push(u,top,v,u,soil,v,uu,ss,vv,uu,tt,vv);
        for(let j=0;j<4;j++)edges.normals.push(nx,0,nz);
        edges.uvs.push(0,top,0,soil,length/segments,ss,length/segments,tt);
        edges.indices.push(start,start+1,start+2,start,start+2,start+3);
        // Backface so both left/right walkway edges seal cleanly regardless of winding.
        const bStart=edges.positions.length/3;
        edges.positions.push(u,top,v,uu,tt,vv,uu,ss,vv,u,soil,v);
        for(let j=0;j<4;j++)edges.normals.push(-nx,0,-nz);
        edges.uvs.push(0,top,length/segments,tt,length/segments,ss,0,soil);
        edges.indices.push(bStart,bStart+1,bStart+2,bStart,bStart+2,bStart+3);
        u=uu;v=vv;top=tt;soil=ss;
      }
    }
  }
  return {tops,edges};
}

export function prepareSurfaces(world: World, t = new Terrain(world.settings, world.earthworks).enableCache(), layout=streetLayout(world,t), protectionRuns=worldProtection(world,t),walkHeights?:WalkPatch[],includeHiddenRoadbed=true): SurfaceLayers {
  const outline = (
      boundary: World["parcels"][number]["boundary"],
      width: number,
      lift: number,
    ) => {
      const points: V3[] = boundary.map((p) => [p[0], 0, p[1]]);
      points.push(points[0]);
      return ribbon(points, width, t, lift);
    };
  const rampInlays=new Map<Road,StreetFootprints>();
  const waterfront=capeWaterfrontSurface(world.region?.roads??[],t);
  const highway=motorwayDetails(world.region?.roads??[],t,true,rampInlays,waterfront?.pavement);
  const protection=protectionMeshes(protectionRuns);
  const rail=islandRailMeshes(world.region?.islandRail??{lines:[],stations:[]},t);
  const stationPassages=(civicFacilities(world)?.passageCuts??[]).map(bore=>excavation(bore.outline,bore));
  for(const layer of [rail.earth,rail.concrete])cutTerrain(layer,stationPassages,true);
  const structures=highwayStructures(world.region?.roads??[],t,(world.region?.settlements??[]).filter(c=>c.id==="cape"||c.id==="terraces"));
  const rural=[...world.roads.filter(r=>r.id.startsWith("approach")),...(world.region?.roads ?? []).filter(r=>
    r.id==="regional-link"||r.id.startsWith("island-link-")||r.id===world.region?.vipCoast?.roadId||
    capeStationAccessSurface(r)||capeWaterfrontParkRoad(r))];
  const ruralPaint=ruralMarkings(rural.filter(r=>!r.motorway)),localSurfaces:MeshData[]=[],localPaint:MeshData[]=[];
  const verges:MeshData[]=[];
  for(const [road,polygons] of layout.ruralAsphalt){
    const tie=highway.tieIns.get(road),mask=ruralPaint.get(road)??rampInlays.get(road);
    const lift=tie?([x,z]:XZ)=>.035+tie.heightCorrection(x,z,t):()=>.035;
    const asphalt=pavement(t,lift),paint=pavement(t,lift);
    const verge=pavement(t,tie?([x,z])=>.016+tie.heightCorrection(x,z,t):()=>.016);
    for(const p of layout.shoulder.get(road)??[])
      for(const part of tie?tie.footprint.outside(p):[p])verge.drape(part);
    verges.push(verge.mesh);
    for(const p of polygons)for(const part of tie?tie.footprint.outside(p):[p]){
      // An inlaid dash and the surrounding pavement share the same plane
      // and boundary, including at junctions and in the distant view.
      const stripes:XZ[][]=[];
      for(const piece of mask?mask.outside(part,stripes):[part])asphalt.drape(piece);
      for(const stripe of stripes)paint.drape(stripe);
    }
    localSurfaces.push(asphalt.mesh);localPaint.push(paint.mesh);
    for(const {a,b,tunnel} of structureSpans(road))
      localSurfaces.push(bridgeDeck(spanPath(road,a,b,t,tunnel),road.width,.035,false));
  }
  const accepted = world.parcels.filter((p) => p.validation.accepted);
  const sidewalks: MeshData[] = [], curbs: MeshData[] = [], joints: MeshData[] = [];
  for (const run of planSidewalks(world)) {
    const [a,b,c,d] = run.outline;
    const inner = (fence:XZ, edge:XZ):XZ => {
      const dx=fence[0]-edge[0], dz=fence[1]-edge[1];
      const fraction=CURB_WIDTH/(dx*run.normal[0]+dz*run.normal[1]);
      return [edge[0]+dx*fraction,edge[1]+dz*fraction];
    };
    const e=inner(a,d), f=inner(b,c);
    const lift=(p:XZ)=>sidewalkLift(run,p);
    const walk=pavement(t,lift), curb=pavement(t,lift);
    const seam=pavement(t,lift);
    const section=(start:XZ,end:XZ,u:number):XZ => [start[0]+(end[0]-start[0])*u,start[1]+(end[1]-start[1])*u];
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const slabs=Math.max(1,Math.round(length/1.65));
    const halfJoint=0.006/length;
    let previous=0;
    for (let i=1;i<=slabs;i++) {
      const end=i===slabs ? 1 : i/slabs-halfJoint;
      walk.drape([section(a,b,previous),section(a,b,end),section(e,f,end),section(e,f,previous)]);
      previous=end;
      if (i<slabs) {
        previous=i/slabs+halfJoint;
        seam.drape([section(a,b,end),section(a,b,previous),section(e,f,previous),section(e,f,end)]);
      }
    }
    joints.push(seam.mesh);
    curb.drape([e,f,c,d]);
    sidewalks.push(walk.mesh);
    curbs.push(curb.mesh);
  }
  const plazas=pavement(t,()=>0.028);
  const villaPaving=pavement(t,()=>0.028);
  const sports=world.region?.capeSportsDistrict,sportsGround=capeSportsGround(sports);
  const sportsHeight=sportsGround ? .028 : .075;
  const sportsStone=pavement(t,()=>sportsHeight);
  const {city}=layout;
  const occupied=sidewalkOwnership(layout);
  const entrancePlots=new StreetFootprints();
  for(const {outline} of layout.entranceGround)entrancePlots.add(outline);
  const entrancePaving=frontageMeshes(layout.frontages,t);
  sidewalks.push(entrancePaving.tops);
  curbs.push(entrancePaving.edges);
  let capeForecourts:MeshData|undefined,medianSoil:MeshData|undefined;
  const cityRoads=pavement(t,()=>0),crossings=pavement(t,()=>.014),cityLanePaint=pavement(t,()=>.014);
  const stripeFootprints=new StreetFootprints(),asphaltCuts=new StreetFootprints(),streetBed=pavement(t,()=>0);
  const gardens=pavement(t,()=>.075);
  const streetPaint=pavement(t,()=>0);
  if(city){
    let patch:typeof city.surfaces[number];
    const height=(p:XZ)=>cityPatchLift(patch,p[0],p[1]);
    const curb=pavement(t,height);
    const buffers={walk:pavement(t,height),warning:pavement(t,height),curb,curbCap:curb,forecourt:pavement(t,height),
      medianSoil:pavement(t,height),medianEdge:pavement(t,height)};
    for(patch of city.surfaces){
      const pieces=patch.kind==="forecourt"?entrancePlots.outside(patch.polygon):[patch.polygon];
      if(!patch.surveyed||!layout.civic)
        for(const piece of pieces)buffers[patch.kind].drape(piece);
    }
    for(const stripe of city.markings){crossings.drape(stripe);stripeFootprints.add(stripe);}
    for(const stripe of city.laneDashes){cityLanePaint.drape(stripe);stripeFootprints.add(stripe);}
    for(const island of city.medians){stripeFootprints.add(island);asphaltCuts.add(island);}
    sidewalks.push(buffers.walk.mesh,buffers.medianEdge.mesh);curbs.push(buffers.curb.mesh);
    medianSoil=buffers.medianSoil.mesh;
    capeForecourts=buffers.forecourt.mesh;
  }
  const secondaryWalks=pavement(t,()=>.071);
  urbanSidewalkOutlines(secondarySidewalkRoads(world,layout),occupied,(polygon,[x,,z])=>{
    secondaryWalks.drape(polygon);
    walkHeights?.push({polygon,x,z,h:.071,gx:0,gz:0});
  });
  sidewalks.push(secondaryWalks.mesh);
  for(const garden of [...world.region?.gardens??[],...world.region?.capeCoreBeds??[]]){
    for(const part of occupied.outside(garden))gardens.drape(part);
    occupied.add(garden);
  }
  if(sportsGround){
    for(const polygon of sportsGround.stone){
      for(const part of occupied.outside(polygon))for(const piece of subtract(part,sportsGround.outside))sportsStone.drape(piece);
      occupied.add(polygon);
    }
    occupied.add(sportsGround.outside);
  }
  for(const boundary of world.region?.capeVillaGardens?.paving??[]){
    for(const part of occupied.outside(boundary))villaPaving.drape(part);
    occupied.add(boundary);
  }
  for(const boundary of world.region?.plazas ?? []){
    for(const part of occupied.outside(boundary))plazas.drape(part);
    occupied.add(boundary);
  }
  // The footprint is also baked into the terrain for distant views. Give the
  // narrow alley its physical edge and full-resolution street finish in town.
  let currentLane:ReturnType<typeof planBlockGround>["alleys"][number];
  const laneLift=([x,z]:XZ)=>{
    const h=currentLane.kind==="service"?.035:.052;
    const d=Math.min(Math.hypot(x-currentLane.from[0],z-currentLane.from[1]),
      currentLane.through?Math.hypot(x-currentLane.to[0],z-currentLane.to[1]):Infinity);
    return h+(.15-h)*Math.max(0,1-d/5);
  };
  const service=pavement(t,laneLift),passages=pavement(t,laneLift);
  if(world.region)for(currentLane of planBlockGround(world.region).alleys){
    const surface=currentLane.kind==="service"?service:passages;
    for(const polygon of [currentLane.polygon,...currentLane.bays??[]])
      for(const part of occupied.outside(polygon))surface.drape(part);
  }
  sidewalks.push(passages.mesh);
  for(const stripe of world.region?.markings ?? []){
    for(const part of stripeFootprints.outside(stripe)){
      streetPaint.drape(part);asphaltCuts.add(part);
    }
    stripeFootprints.add(stripe);
  }
  for(const polygon of layout.asphalt){
    // Paint sits above continuous asphalt, including between zebra bars.
    for(const part of asphaltCuts.outside(polygon))cityRoads.drape(part);
  }
  if(includeHiddenRoadbed)for(const polygon of [...layout.asphalt,...layout.regionalBed])streetBed.drape(polygon);
  // Landscape atlases use the same world-space UVs as the uncut terrain tiles.
  for(let i=0;i<streetBed.mesh.uvs.length;i++)streetBed.mesh.uvs[i]/=16;
  const villaSites=new Set(world.region?.vipCoast?.hardscape.map(lot=>lot.site));
  const sportsTrack=pavement(t,()=>sportsHeight),sportsCourts=pavement(t,()=>sportsHeight),sportsField=pavement(t,()=>sportsHeight),sportsPaint=pavement(t,()=>sportsHeight);
  if(sports){
    const lines=new StreetFootprints();
    const mark=(polygon:XZ[])=>{
      for(const part of lines.outside(polygon))sportsPaint.drape(part);
      lines.add(polygon);
    };
    for(const polygon of sports.markings)mark(polygon);
    for(const line of sports.trackLines)ribbonPolygons(line,.09,false,0,mark);
    const surface=(target:ReturnType<typeof pavement>,polygon:XZ[])=>{
      for(const part of lines.outside(polygon))target.drape(part);
    };
    for(const polygon of sports.courts)surface(sportsCourts,polygon);
    surface(sportsField,sportsGround?.inside??sports.field);
    for(const polygon of sports.trainingFields??[])surface(sportsField,polygon);
    if(sportsGround)for(const polygon of sportsGround.track)surface(sportsTrack,polygon);
    else ribbonPolygons(sports.track,8.35,false,0,polygon=>surface(sportsTrack,polygon));
  }
  const parkPaving=pavement(t,()=>.06);
  for(const {points,width,paved} of world.region?.capeCentralPark?.walks??[])if(paved)
    ribbonPolygons(points,width,true,0,polygon=>{
      for(const part of occupied.outside(polygon))parkPaving.drape(part);
    });
  sidewalks.push(parkPaving.mesh);
  const gardenPlay=pavement(t,()=>.052);
  const gardenLawn=pavement(t,()=>.027);
  const gardenSurface=(polygon:XZ[],target:ReturnType<typeof pavement>)=>{
    for(const part of occupied.outside(polygon))target.drape(part);
    occupied.add(polygon);
  };
  for(const park of world.region?.capeGardenHeights?.publicRealm?.parks??[]){
    if(park.playground)gardenSurface(park.playground,gardenPlay);
    if(park.square)gardenSurface(park.square,sportsStone);
    for(const path of park.paths)gardenSurface(path,villaPaving);
    for(const bed of park.beds)gardenSurface(bed,gardens);
    gardenSurface(park.boundary,gardenLawn);
  }
  const layers={
    sportsTrack:mergeGeometry([sportsTrack.mesh,gardenPlay.mesh]),
    sportsCourts:sportsCourts.mesh,
    sportsField:mergeGeometry([sportsField.mesh,gardenLawn.mesh]),
    sportsPaint:sportsPaint.mesh,
    sportsStone:sportsStone.mesh,
    villaPaving:villaPaving.mesh,
    structures:structures.concrete,tunnelExterior:structures.exterior,tunnelLights:structures.lights,tunnelLining:structures.lining,
    roadDividers:structures.divider,tunnelDividers:structures.coveredDivider,tunnelAsphalt:highway.tunnelAsphalt,motorwayAsphalt:highway.asphalt,
    waterfrontAsphalt:waterfront?.asphalt??mergeGeometry([]),waterfrontWalk:waterfront?.walk??mergeGeometry([]),
    waterfrontConcrete:mergeGeometry(waterfront?[waterfront.curbs,waterfront.concrete]:[]),
    railBallast:rail.ballast,railSteel:rail.steel,railConcrete:rail.concrete,railCanopies:rail.canopies,
    railTrackbed:rail.trackbed,railEarth:rail.earth,railOverhead:rail.overhead,
    boundaryFence:protection.fence,safetyRail:protection.steel,sidewalkGuards:layout.civic?.guardMesh??mergeGeometry([]),
    cityCrossings:crossings.mesh,
    plazas:capeForecourts?mergeGeometry([plazas.mesh,capeForecourts]):plazas.mesh,
    gardens:medianSoil?mergeGeometry([gardens.mesh,medianSoil]):gardens.mesh,
    sidewalks: mergeGeometry(sidewalks),
    sidewalkJoints: mergeGeometry(joints),
    curbs: mergeGeometry(curbs),
    streetBed:streetBed.mesh,
    roads: mergeGeometry([cityRoads.mesh,service.mesh,capeSportsDecks(world.region?.roads??[],t),...localSurfaces,...[...world.roads,...world.region?.roads ?? []]
      .filter(r=>!r.motorway&&!r.motorwayRamp&&!capeSportsBridge(r)&&!capeSportsLandLink(r)&&!capeWaterfrontAvenue(r)&&!layout.roadIds.has(r.id)&&!layout.ruralAsphalt.has(r)).map(r=>carriageway(r,t,r.width,.035,false,highway.tieIns.get(r)))]),
    shoulders: mergeGeometry([highway.shoulder,...verges,...world.roads.filter(r => /^(lane|cross)-/.test(r.id))
      .map(r => ribbon(r.points,r.width+1.15,t,0.015,true,r.width))]),
    access: mergeGeometry([
      ...(world.region?.walks ?? []).flatMap((path,i)=>{
        const site=world.region?.sites[i];
        return site && (site.civicParcel || site.frontage || villaSites.has(site) || city && site.frontStreet && isCityStreet(site.frontStreet))
          ? [] : [ribbon(path,2,t,0.052)];
      }),
      ...accepted.flatMap((p) =>
        [p.street.pedestrian, p.street.vehicle]
          .filter((a) => a !== undefined)
          .map((a) =>
            ribbon(
              pavedAccess(
                a,
                world.roads.find((r) => r.id === a.roadId)!,
              ),
              a.width,
              t,
              0.05,
            ),
          ),
      ),
      ...world.buildings
        .filter((b) => b.pedestrianRoute)
        .map((b) => ribbon(b.pedestrianRoute!, 1.1, t, 0.05)),
    ]),
    marks: mergeGeometry([streetPaint.mesh,cityLanePaint.mesh,structures.markings,highway.paint,...localPaint,
      ...world.roads
        .filter((r) => r.id.startsWith("main"))
        .map((r) => ribbon(r.points, 0.12, t, 0.055)),
    ]),
    parcels: mergeGeometry(
      accepted.map((p) => outline(p.boundary, 0.14, 0.12)),
    ),
    zones: mergeGeometry(accepted.map((p) => outline(p.buildable, 0.14, 0.14))),
    rejected: mergeGeometry(
      world.parcels
        .filter((p) => !p.validation.accepted)
        .map((p) => outline(p.boundary, 0.2, 0.12)),
    ),
    park: mergeGeometry([
      ...(world.region?.capeCentralPark?.walks??[]).filter(walk=>!walk.paved).map(({points,width})=>ribbon(points,width,t,capeParkWalkLift,true)),
      ...accepted
        .filter((p) => p.use === "green")
        .map((p) => ribbon(parkPath(p),1.65,t,0.048,true)),
    ]),
  };
  // A retaining bank or verge is a separate mesh from the natural ground.
  // Intersect it with the same bore even where a railway crosses the road.
  const bores=tunnelBores(world.region?.roads??[],t).map(b=>excavation(b.outline,b));
  for(const layer of [layers.railEarth,layers.railConcrete,layers.shoulders,layers.streetBed,layers.roads])
    cutTerrain(layer,bores,true);
  if(layout.civic){
    const {ownershipCuts,publicCuts,layers:planned}=layout.civic;
    for(const key of ["sidewalks","sidewalkJoints","curbs","access","plazas","gardens"] as const)
      cutTerrain(layers[key],publicCuts);
    for(const key of ["streetBed","roads","sidewalks","sidewalkJoints","curbs","access","plazas","gardens","marks","cityCrossings"] as const)
      cutTerrain(layers[key],ownershipCuts);
    for(const key of ["roads","sidewalks","sidewalkJoints","curbs","plazas","cityCrossings","gardens"] as const)
      layers[key]=mergeGeometry([layers[key],planned[key]]);
  }
  if(waterfront){
    const cuts=waterfront.ownership.map(p=>excavation(p));
    // Feeder streets join the avenue at its outside edge. The dedicated
    // surface owns the whole mouth, including openings in the sidewalk.
    for(const key of ["streetBed","roads","shoulders","sidewalks","curbs","plazas","gardens","marks","cityCrossings"] as const)
      cutTerrain(layers[key],cuts);
    layers.gardens=mergeGeometry([layers.gardens,waterfront.green]);
  }
  const slabs=layers.sidewalks;
  for(let i=0,j=0;i<slabs.positions.length;i+=3,j+=2){
    const [u,v]=capeCoreLocal([slabs.positions[i],slabs.positions[i+2]]);
    slabs.uvs[j]=u;slabs.uvs[j+1]=v;
  }
  return layers;
}
export function terrainTiles(world:World,t?:Terrain,layout?:ReturnType<typeof streetLayout>):TerrainTile[]{
  return Array.from(terrainTileStream(world,t,layout));
}
export function* terrainTileStream(world: World, t = new Terrain(world.settings, world.earthworks).enableCache(), layout=streetLayout(world,t)):Generator<TerrainTile> {
  const cuts=world.buildings.flatMap(b=>[b.excavation??b.footprint,...b.wings].map(p=>excavation(p)));
  const region=world.region;
  for(const site of region?.sites??[]){
    if(site.civicParcel)continue;
    const m=region!.models[site.model],w=m.width/2,d=m.depth/2;
    if(m.family==="carport"||m.family==="undergroundGarage")continue;
    for(const plate of m.envelope?.plates??[[[-w,-d],[w,-d],[w,d],[-w,d]] as XZ[]])
      cuts.push(excavation(plate.map(p=>sitePoint(site,...p))));
  }
  for(const {outline} of planSidewalks(world))cuts.push(excavation(outline));
  urbanSidewalkOutlines(secondarySidewalkRoads(world,layout),sidewalkOwnership(layout),polygon=>cuts.push(excavation(polygon)));
  for(const road of [...world.roads,...region?.roads??[]]){
    if(layout.roadIds.has(road.id)||layout.ruralAsphalt.has(road)||road.motorway||road.motorwayRamp||
      capeSportsBridge(road)||capeSportsLandLink(road)||capeWaterfrontAvenue(road))continue;
    const spans=structureSpans(road);
    const seal=(points:V3[],round:boolean)=>ribbonPolygons(points,road.width,round,0,p=>cuts.push(excavation(p)));
    let start=0;
    for(const {a,b} of spans){
      if(a>start)seal(road.points.slice(start,a+1),false);
      start=b;
    }
    if(start<road.points.length-1)seal(road.points.slice(start),!spans.length&&!road.id.startsWith("ring-"));
  }
  for(const bore of tunnelBores(world.region?.roads??[],t))cuts.push(excavation(bore.outline,bore));
  for(const bore of islandRailBores(world.region?.islandRail,t))cuts.push(excavation(bore.outline,bore));
  for(const reach of world.region?.transit?.reaches??[])cuts.push(excavation(reach.outline));
  for(const branch of world.region?.transit?.drainage?.branches??[])cuts.push(excavation(branch.apron.outline));
  for(const polygon of world.region?.vipCoast?.publicPaving??[])cuts.push(excavation(polygon));
  for(const polygon of capeSportsGround(world.region?.capeSportsDistrict)?.cuts??[])cuts.push(excavation(polygon));
  for(const polygon of world.region?.capeVillaGardens?.pools??[])cuts.push(excavation(polygon));
  // Keep one visible surface inside each ground-level slip footprint, just
  // as urban roadbeds do. The same cuts accompany the overview terrain.
  const capeDeck=capeSportsDeckLayout(world.region?.roads??[]);
  for(const {polygon} of capeDeck?.groundPavement??[])cuts.push(excavation(polygon));
  const waterfront=capeWaterfrontSurface(world.region?.roads??[],t);
  for(const bore of waterfront?.terrainCuts??[])cuts.push(excavation(bore.outline,bore));
  for(const ramp of world.region?.roads.filter(capeWaterfrontMotorwayRamp)??[]){
    const sections=roadSections(ramp.points),half=ramp.width/2;
    for(let i=1;i<sections.length;i++){
      const mouth=ramp.motorwayRamp!.entering?i:sections.length-i;
      if(mouth<=(ramp.motorwayRamp!.throughJoin?7:21))continue;
      const a=sections[i-1],b=sections[i],dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2];
      const grade=(b.p[1]-a.p[1])/(dx*dx+dz*dz);
      const edge=(s:typeof a,side:number):XZ=>[s.p[0]+side*half*s.nx,s.p[2]+side*half*s.nz];
      const outline=[edge(a,-1),edge(a,1),edge(b,1),edge(b,-1)];
      // At the abutment, clear only ground high enough to protrude through the deck.
      cuts.push(excavation(outline,{outline,x:a.p[0],z:a.p[2],gx:dx*grade,gz:dz*grade,floor:a.p[1]-.20,roof:a.p[1]+100}));
    }
  }
  for(const cut of layout.cuts)cuts.push(cut);
  if(world.region?.civicBuildingsPrepared)for(const footprint of civicBuildingFootprints(world))cuts.push(excavation(footprint));
  const facilities=civicFacilities(world);
  for(const shaft of facilities?.shaftCuts??[])cuts.push(excavation(shaft));
  for(const passage of facilities?.passageCuts??[])cuts.push(excavation(passage.outline,passage));
  for(const slab of facilities?.slabs??[]){
    if(slab.covered)continue;
    const centre=slab.outline.reduce(([x,z],[a,b])=>[x+a/slab.outline.length,z+b/slab.outline.length] as XZ,[0,0] as XZ);
    if(slab.cut||slab.plane){
      // Keep the ground beneath elevated paving and remove only the material
      // that could poke through the finished deck.
      const [x,z]=centre,y=civicSlabHeight(slab,x,z),[gx,gz]=slab.plane?.gradient??[0,0];
      const outline=slab.outline;
      cuts.push(excavation(outline,{outline,x,z,gx,gz,floor:y-.08,roof:y+100}));
    }else if([...slab.outline,centre].some(([x,z])=>t.surface(x,z)>slab.y-.035)){
      cuts.push(excavation(slab.outline));
    }
  }
  for (let z = 0; z < CHUNKS_PER_SIDE; z++)
    for (let x = 0; x < CHUNKS_PER_SIDE; x++) {
      const { positions, normals, uvs, indices } = t.chunk(x, z, false);
      const data = {positions,normals,uvs,indices};
      const left = x * CHUNK_SIZE + WEST, top = z * CHUNK_SIZE + NORTH;
      const nearby = cuts.filter(c => c.xmax >= left && c.xmin <= left + CHUNK_SIZE && c.zmax >= top && c.zmin <= top + CHUNK_SIZE);
      cutTerrain(data,nearby);
      yield {id:x+","+z,data,cuts:nearby.length?nearby:undefined};
    }
}
function pavement(terrain: Terrain, lift: (point:XZ)=>number) {
  const mesh: MeshData = { positions: [], normals: [], uvs: [], indices: [] };
  const vertices = new Map<number,Map<number,number>>();
  const sampleGround=terrain.surfaceWithNormal?.bind(terrain)??((x:number,z:number)=>{
    const y=terrain.surface(x,z),[nx,ny,nz]=terrain.surfaceNormal(x,z);
    return {y,nx,ny,nz};
  });
  function vertex([x, z]: XZ) {
    const col=Math.round(x*1e7),row=Math.round(z*1e7);
    let column=vertices.get(col);
    const cached=column?.get(row);
    if (cached !== undefined) return cached;
    const id = mesh.positions.length / 3;
    const sample=sampleGround(x,z);
    mesh.positions.push(x,sample.y+lift([x,z]),z);
    mesh.normals.push(sample.nx,sample.ny,sample.nz);
    mesh.uvs.push(x, z);
    if(!column){column=new Map();vertices.set(col,column);}
    column.set(row,id);
    return id;
  }
  function triangles(p: XZ[]) {
    if (p.length < 3) return;
    const a = p[0];
    let first:number|undefined;
    for (let i = 1; i < p.length - 1; i++) {
      const b = p[i],
        c = p[i + 1],
        cross = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      if (Math.abs(cross) < 1e-9) continue;
      first??=vertex(a);
      if (cross > 0) mesh.indices.push(first, vertex(b), vertex(c));
      else mesh.indices.push(first, vertex(c), vertex(b));
    }
  }
  function drape(p: XZ[]) {
    const start=mesh.indices.length;
    const xs = p.map((v) => v[0]),
      zs = p.map((v) => v[1]);
    const xEnd = Math.min(EAST, Math.ceil(Math.max(...xs))),
      zEnd = Math.min(SOUTH, Math.ceil(Math.max(...zs)));
    const startX = Math.max(WEST, Math.min(...xs)), startZ = Math.max(NORTH, Math.min(...zs));
    for (let x = Math.floor(startX/terrainStep(startX))*terrainStep(startX); x < xEnd; x+=terrainStep(x)) {
      const sx=terrainStep(x);
      const strip = clip(clip(p, -1, 0, -x), 1, 0, x + sx);
      if (strip.length < 3) continue;
      for (let z = Math.floor(startZ/terrainStep(startZ))*terrainStep(startZ); z < zEnd; z+=terrainStep(z)) {
        const sz=terrainStep(z);
        const cell = clip(clip(strip, 0, -1, -z), 0, 1, z + sz);
        if (cell.length < 3) continue;
        const step=terrain.detailStep(x,z),dx=Math.min(step,sx),dz=Math.min(step,sz);
        const cellStart=mesh.indices.length;
        let left=x,right=x+sx,top=z,bottom=z+sz;
        if(dx<sx || dz<sz){
          const px=cell.map(p=>p[0]),pz=cell.map(p=>p[1]);
          left=Math.max(left,Math.floor(Math.min(...px)/dx)*dx);
          right=Math.min(right,Math.ceil(Math.max(...px)/dx)*dx);
          top=Math.max(top,Math.floor(Math.min(...pz)/dz)*dz);
          bottom=Math.min(bottom,Math.ceil(Math.max(...pz)/dz)*dz);
        }
        for(let j=top;j<bottom;j+=dz)for(let i=left;i<right;i+=dx){
          const sub=dx===sx && dz===sz ? cell :
            clip(clip(clip(clip(cell,-1,0,-i),1,0,i+dx),0,-1,-j),0,1,j+dz);
          if(sub.length<3)continue;
          const local=terrain.plinthStep?.(i,j)??Infinity,hx=Math.min(dx,local),hz=Math.min(dz,local);
          for(let v=j;v<j+dz;v+=hz)for(let u=i;u<i+dx;u+=hx){
            const face=hx===dx&&hz===dz?sub:clip(clip(clip(clip(sub,-1,0,-u),1,0,u+hx),0,-1,-v),0,1,v+hz);
            if(face.length<3)continue;
            const diagonal=hz*u+hx*v+hx*hz;
            triangles(clip(face,hz,hx,diagonal));
            triangles(clip(face,-hz,-hx,-diagonal));
          }
        }
        if(dx<sx || dz<sz)collapse(cell,cellStart);
      }
    }
    // The native grid often cuts one graded street plane into dozens of
    // triangles. Keep the polygon's own boundary when the sampled surface
    // certifies that those cuts add neither relief nor shading detail.
    if(startX===Math.min(...xs) && startZ===Math.min(...zs) && Math.max(...xs)<=EAST && Math.max(...zs)<=SOUTH)collapse(p,start);
  }
  function collapse(p:XZ[],start:number){
    if(mesh.indices.length-start>(p.length-2)*6 && spansPavementPlane(mesh,start,p.map(vertex))){
      mesh.indices.length=start;
      triangles(p);
    }
  }

  return {mesh,drape};
}

/** A convex pavement polygon can span the native grid only where every native
 * triangle agrees with one plane. Because both surfaces are piecewise linear,
 * the vertex residual bounds the error over every triangle, including its interior. */
export function spansPavementPlane(mesh:MeshData,start:number,boundary:number[]){
  if(boundary.length<3)return false;
  const xyz=mesh.positions,n=mesh.normals,o=boundary[0]*3;
  let dx=0,dz=0,largest=0,sign=0;
  for(let i=0;i<boundary.length;i++){
    const a=boundary[i]*3,b=boundary[(i+1)%boundary.length]*3,c=boundary[(i+2)%boundary.length]*3;
    const abx=xyz[b]-xyz[a],abz=xyz[b+2]-xyz[a+2],acx=xyz[c]-xyz[a],acz=xyz[c+2]-xyz[a+2];
    const det=abx*acz-acx*abz;
    if(Math.abs(det)<1e-8)continue;
    if(sign && Math.sign(det)!==sign)return false;
    sign=Math.sign(det);
    if(Math.abs(det)>largest){
      const aby=xyz[b+1]-xyz[a+1],acy=xyz[c+1]-xyz[a+1];
      dx=(aby*acz-acy*abz)/det;dz=(abx*acy-acx*aby)/det;largest=Math.abs(det);
    }
  }
  if(!largest)return false;
  function same(id:number){
    const k=id*3,offset=xyz[k+1]-xyz[o+1]-(xyz[k]-xyz[o])*dx-(xyz[k+2]-xyz[o+2])*dz;
    return Math.abs(offset)<.0000001 && Math.abs(n[k]-n[o])<.012 && Math.abs(n[k+1]-n[o+1])<.012 && Math.abs(n[k+2]-n[o+2])<.012;
  }
  for(const id of boundary)if(!same(id))return false;
  for(let j=start;j<mesh.indices.length;j++)if(!same(mesh.indices[j]))return false;
  return true;
}

/** Every pavement triangle follows the terrain, including across native cells
 * that share exactly the same plane. */
export function ribbon(
  points: V3[],
  width: number,
  terrain: Terrain,
  lift = 0.035,
  roundEnds = false,
  innerWidth = 0,
  tie?:MotorwayTieIn,
): MeshData {
  const paving=pavement(terrain,tie?([x,z])=>lift+tie.heightCorrection(x,z,terrain):()=>lift);
  const {mesh}=paving;
  const drape=tie?(polygon:XZ[])=>{for(const part of tie.footprint.outside(polygon))paving.drape(part);}:paving.drape;
  ribbonPolygons(points,width,roundEnds,innerWidth,drape);
  return mesh;
}
