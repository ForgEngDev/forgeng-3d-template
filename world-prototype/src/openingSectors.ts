import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import {createCameraFrustum} from "./cameraFrustum.ts";
import {surfaceGeometry} from "./renderGeometry.ts";
import {readIslandSectorManifest,validateIslandSector,type IslandSectorEntry,type IslandSectorPacket} from "./islandSectors.ts";
import {readIslandSector} from "./readIslandSector.ts";
import {sectorMaterials,openingHidden,openingShadows,type SectorLayer} from "./sectorMaterials.ts";
import {openingFootprint} from "./openingFootprint.ts";
import {sectorSeam} from "./sectorSeam.ts";
import {backdropGeometry,backdropRoads,type OpeningHeightfield} from "./sectorBackdrop.ts";

const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);

interface Sector {
  entry:IslandSectorEntry;
  coarse?:Backdrop;
  group:BackdropGroup;
  water?:GeometryData;
  detail?:InstancedMesh[];
  seams?:Map<string,InstancedMesh>;
  ground?:InstancedMesh[];
  lastVisible?:boolean;
  x:number;y:number;z:number;radius:number;
}

type Backdrop={setInstanceCount(n:number):void;destroy():void};
interface BackdropGroup {
  col:number;row:number;sectors:Sector[];mesh?:Backdrop;split?:Promise<void>;
}

export async function openingSectors(scene:Scene,url:URL,signal:AbortSignal,field:OpeningHeightfield,roadMesh?:GeometryData){
  const manifestUrl=new URL(field.sectorManifest??"island-sectors.json",url);
  const manifest=await readIslandSectorManifest(manifestUrl,signal);
  if(field.n<=1 || field.waterLevels?.length!==field.n*field.n || field.west!==manifest.originX || field.north!==manifest.originZ)
    throw Error("Opening terrain and sector grid do not match");
  const cancel=new AbortController(),lifetime=AbortSignal.any([signal,cancel.signal]);
  let dirty=true;
  const first=openingFootprint(scene.camera,manifest,field);
  const initialPackets=first.slice(0,2).map(entry=>{
    const packet=readIslandSector(new URL(entry.url,manifestUrl),lifetime,{priority:"high"});
    void packet.catch(()=>{}); // Upload consumes the result after the shared materials are ready.
    return packet;
  });
  const materials=await sectorMaterials(scene,url,lifetime,field,()=>{dirty=true;}).catch(error=>{cancel.abort();throw error;});
  const sectors=new Map<string,Sector>();
  const pending=new Map<string,AbortController>(),retry=new Map<string,number>();
  const groups=new Map<string,BackdropGroup>();
  const span=manifest.span;
  const roads=backdropRoads(roadMesh,manifest);
  let lastX=NaN,lastZ=NaN,lastTime=0;
  let nextRetry=Infinity;
  async function add(geometry:GeometryData,name:string,casts:boolean,normalMapped:boolean){
    const mesh=await scene.add.instancedMesh(surfaceGeometry(geometry,normalMapped),1,1)
      .name(name).castShadows(casts).skipCooperativeYield().build();
    mesh.setInstanceCount(0);setInstance(mesh,0,identity,[1,1,1,1]);
    return mesh;
  }
  async function makeBackdrop(span:number,cell:{col:number;row:number},road?:GeometryData){
    const {coarse,water}=backdropGeometry(field,span,cell);
    const meshes:InstancedMesh[]=[];
    try{
      if(coarse.indices.length){
        const mesh=await add(coarse,"island-backdrop/terrain",false,true);
        meshes.push(mesh);lifetime.throwIfAborted();await materials.apply(mesh,"terrain");
      }
      if(water)meshes.push(await add(water,"island-backdrop/water",false,false));
      if(road?.indices?.length)meshes.push(await add(road,"island-backdrop/roads",false,false));
      lifetime.throwIfAborted();
      return {water,mesh:{
        setInstanceCount(n:number){for(const m of meshes)m.setInstanceCount(n);},
        destroy(){for(const m of meshes)m.destroy();}
      }};
    }catch(error){for(const mesh of meshes)mesh.destroy();throw error;}
  }
  function show(sector:Sector,visible:boolean){
    if(visible===sector.lastVisible)return;
    sector.lastVisible=visible;
    sector.coarse?.setInstanceCount(visible&&!sector.detail?1:0);
    for(const mesh of sector.detail??[])mesh.setInstanceCount(visible?1:0);
  }
  function dispose(){
    cancel.abort();
    for(const {coarse,detail,seams} of sectors.values()){coarse?.destroy();for(const mesh of detail??[])mesh.destroy();for(const mesh of seams?.values()??[])mesh.destroy();}
    for(const group of groups.values())group.mesh?.destroy();
    groups.clear();sectors.clear();materials.dispose();
  }
  // Keep the 2 km backdrop visible until its sixteen 512 m children are ready to take over.
  async function splitGroup(group:BackdropGroup){
    const staged:{sector:Sector;mesh:Backdrop;water?:GeometryData}[]=[];
    try{
      let slice=performance.now();
      for(const sector of group.sectors){
        lifetime.throwIfAborted();
        const {mesh,water}=await makeBackdrop(span,sector.entry,roads.get(sector.entry.id));
        staged.push({sector,mesh,water});
        if(performance.now()-slice>8){await new Promise(resolve=>setTimeout(resolve,0));slice=performance.now();}
      }
      lifetime.throwIfAborted();
      for(const {sector,mesh,water} of staged){
        sector.coarse=mesh;sector.water=water;
        mesh.setInstanceCount(sector.lastVisible===false||sector.detail?0:1);
      }
      staged.length=0;group.mesh?.setInstanceCount(0);dirty=true;
    }finally{for(const {mesh} of staged)mesh.destroy();}
  }
  async function install(sector:Sector,request:AbortSignal,preload?:Promise<IslandSectorPacket>){
    const {entry}=sector;
    const packet=await (preload??readIslandSector(new URL(entry.url,manifestUrl),request));
    validateIslandSector(packet,entry);
    if(!sector.coarse){
      const group=sector.group;
      group.split??=splitGroup(group).finally(()=>{group.split=undefined;});
      await group.split;
    }
    request.throwIfAborted();
    const ground:{mesh:InstancedMesh;x:number;z:number}[]=[];
    const staged:InstancedMesh[]=[],seams=new Map<string,InstancedMesh>();
    let slice=performance.now();
    async function layer(name:SectorLayer,data:GeometryData){
      request.throwIfAborted();
      if(!data.indices?.length)return;
      const mesh=await add(data,"island-sector/"+entry.id+"/"+name,openingShadows.has(name),true);
      staged.push(mesh);
      request.throwIfAborted();
      await materials.apply(mesh,name);
      if(name==="terrain")ground.push({mesh,x:data.positions[0],z:data.positions[2]});
      if(performance.now()-slice>=8){await new Promise(resolve=>setTimeout(resolve,0));slice=performance.now();}
    }
    try{
      for(const {tile} of packet.tiles)await layer("terrain",tile);
      for(const [name,patches] of Object.entries(packet.surfaces)){
        if(openingHidden.has(name as SectorLayer))continue;
        for(const patch of patches)await layer(name as SectorLayer,patch);
      }
      for(const [dc,dr] of [[-1,0],[1,0],[0,-1],[0,1]]){
        const strip=sectorSeam(packet.tiles.map(t=>t.tile),field,manifest.span,entry.col,entry.row,dc?0:2,dc+dr>0);
        if(!strip)continue;
        const mesh=await add(strip,"island-sector/seam",false,true);
        seams.set((entry.col+dc)+"_"+(entry.row+dr),mesh);
        request.throwIfAborted();await materials.apply(mesh,"terrain");
      }
      if(sector.water)staged.push(await add(sector.water,"island-sector/water",false,false));
      request.throwIfAborted();
      sector.ground=ground.map(({mesh,x,z})=>{materials.groundDetail.add(mesh,x,z,manifest.span/2);return mesh;});
      sector.detail=staged.splice(0);sector.seams=new Map(seams);seams.clear();
      const visible=sector.lastVisible??true;
      sector.lastVisible=undefined;show(sector,visible);
      dirty=true;
    }finally{for(const mesh of staged)mesh.destroy();for(const mesh of seams.values())mesh.destroy();}
  }
  const near=(s:Sector,x:number,z:number)=>Math.hypot(Math.max(0,Math.abs(s.x-x)-span/2),Math.max(0,Math.abs(s.z-z)-span/2));
  function update(matrix:ArrayLike<number>){
    dirty=false;
    const {outsideSphere}=createCameraFrustum(matrix),eye=scene.camera.position,forward=scene.camera.getForward();
    // The orbit target is on the ground. During free flight, aim a short distance down the travel direction.
    const target=scene.camera.target,look=Math.min(900,Math.hypot(target[0]-eye[0],target[2]-eye[2]));
    const direction=Math.hypot(forward[0],forward[2])||1;
    const now=performance.now(),dt=(now-lastTime)/1000;
    const dx=eye[0]-lastX,dz=eye[2]-lastZ;
    const velocity=Number.isFinite(dx)&&dt>.005&&dt<1&&Math.hypot(dx,dz)<span/2?Math.min(2/dt,300/(Math.hypot(dx,dz)||1)):0;
    const focusX=eye[0]+forward[0]/direction*Math.max(90,look)+(velocity?dx*velocity:0);
    const focusZ=eye[2]+forward[2]/direction*Math.max(90,look)+(velocity?dz*velocity:0);
    lastX=eye[0];lastZ=eye[2];lastTime=now;nextRetry=Infinity;
    const candidates:{sector:Sector;score:number}[]=[];
    for(const sector of sectors.values()){
      const {id}=sector.entry;
      // Use actual geometry extents for culling. Edge tiles also cover the horizon beyond the island.
      const visible=!outsideSphere(sector.x,sector.y,sector.z,sector.radius);
      const distance=Math.min(near(sector,eye[0],eye[2]),near(sector,focusX,focusZ));
      if(distance>span*2.7){
        pending.get(id)?.abort();
        if(sector.detail){for(const mesh of sector.ground??[])materials.groundDetail.remove(mesh);sector.ground=undefined;for(const mesh of sector.detail)mesh.destroy();sector.detail=undefined;for(const mesh of sector.seams?.values()??[])mesh.destroy();sector.seams=undefined;sector.lastVisible=undefined;}
      }
      show(sector,visible);
      if(sector.detail||pending.has(id)||distance>span*1.35)continue;
      const retryAt=retry.get(id)??0;
      if(retryAt>now){nextRetry=Math.min(nextRetry,retryAt);continue;}
      candidates.push({sector,score:near(sector,focusX,focusZ)+(visible?0:span)});
    }
    for(const group of groups.values()){
      if(group.sectors[0].coarse&&!group.split&&!group.sectors.some(s=>s.detail||pending.has(s.entry.id))){
        for(const s of group.sectors){s.coarse?.destroy();s.coarse=undefined;s.water=undefined;}
      }
      group.mesh?.setInstanceCount(!group.sectors[0].coarse&&group.sectors.some(s=>s.lastVisible)?1:0);
    }
    for(const sector of sectors.values())for(const [id,seam] of sector.seams??[])seam.setInstanceCount(sector.lastVisible&&!sectors.get(id)?.detail?1:0);
    const viewDistance=scene.camera.getDistanceToTarget();
    materials.groundDetail.update(target,viewDistance<100,viewDistance<1250?Math.min(195,Math.max(40,viewDistance*.42)):0);
    candidates.sort((a,b)=>a.score-b.score);
    for(const {sector} of candidates.slice(0,Math.max(0,2-pending.size))){
      const {id}=sector.entry,controller=new AbortController();
      pending.set(id,controller);
      void install(sector,AbortSignal.any([lifetime,controller.signal])).catch(()=>{
        if(!lifetime.aborted&&!controller.signal.aborted)retry.set(id,performance.now()+5000);
      }).finally(()=>{pending.delete(id);dirty=true;});
    }
  }

  try{
    const groupWidth=4,groupSpan=groupWidth*span;
    const regionalRoads=backdropRoads(roadMesh,{...manifest,span:groupSpan});
    for(const entry of manifest.sectors){
      const col=Math.floor(entry.col/groupWidth),row=Math.floor(entry.row/groupWidth),key=col+"_"+row;
      let group=groups.get(key);
      if(!group){group={col,row,sectors:[]};groups.set(key,group);}
      const x=manifest.originX+(entry.col+.5)*span,z=manifest.originZ+(entry.row+.5)*span;
      const cells=span/field.step;
      let min=Infinity,max=-Infinity;
      for(let j=entry.row*cells;j<=(entry.row+1)*cells;j++)for(let i=entry.col*cells;i<=(entry.col+1)*cells;i++){
        const h=field.heights[j*field.n+i]/8;
        min=Math.min(min,h);max=Math.max(max,h);
      }
      const extension=Math.max(x-entry.minX,entry.maxX-x,z-entry.minZ,entry.maxZ-z,span/2);
      const edge=entry.col===0||entry.row===0||(entry.col+1)*span===(field.n-1)*field.step||(entry.row+1)*span===(field.n-1)*field.step;
      const sector={entry,group,x,y:(min+max)/2,z,radius:Math.hypot(extension,extension,(max-min)/2)+(edge?26000:55)};
      group.sectors.push(sector);sectors.set(entry.id,sector);
    }
    let slice=performance.now();
    for(const [key,group] of groups){
      lifetime.throwIfAborted();
      group.mesh=(await makeBackdrop(groupSpan,group,regionalRoads.get(key))).mesh;
      if(performance.now()-slice>14){await new Promise(resolve=>setTimeout(resolve,0));slice=performance.now();}
    }
    lifetime.throwIfAborted();
    let index=0;
    async function firstVisibleSectors(){
      while(index<first.length){
        const i=index++;
        const entry=first[i];
        const packet=initialPackets[i]??readIslandSector(new URL(entry.url,manifestUrl),lifetime,{priority:"high"});
        await install(sectors.get(entry.id)!,lifetime,packet);
      }
    }
    await Promise.all([firstVisibleSectors(),firstVisibleSectors()]);
    initialPackets.length=0;
    lifetime.throwIfAborted();
    return {get dirty(){return dirty||performance.now()>=nextRetry;},update,dispose};
  }catch(error){dispose();throw error;}
}
