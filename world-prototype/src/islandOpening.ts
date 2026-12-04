import {openingSectors} from "./openingSectors.ts";
import {surfaceGeometry} from "./renderGeometry.ts";
import {isSolidFacade} from "./proceduralFacade.ts";
import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import {openingDistricts,readPacket,type OpeningCity,type DistrictPacket,type ArrivalPose} from "./openingDistricts.ts";
import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import type {HarborFrame} from "./harborFrame.ts";

import {openingTree} from "./plantModels.ts";
import {openingTrees} from "./openingTrees.ts";
import type {Season} from "./vegetationSeason.ts";
import {woodlandTreeKind,type PlantKind} from "./planting.ts";
import {openingMaterials,type ReflectionPacket} from "./openingMaterials.ts";

interface OpeningData {
  n:number;step:number;west:number;north:number;water:number;waterLevels:Int16Array;
  heights:Int16Array;colors:Uint8Array;frame:HarborFrame;
  city:OpeningCity;
  groups:{roadOverview?:boolean;model?:number;tree?:Exclude<PlantKind,"fern">;mesh?:GeometryData;sites:Float32Array}[];
}
/** Actual island relief and skyline in the same scene and coordinates as the final meshes. */
export async function loadOpening(scene:Scene,url:URL,signal:AbortSignal,startInCity:boolean,place:(pose:ArrivalPose)=>void,initialSeason:Season="summer"){
  type Arrival={districts:DistrictPacket[];props:Record<string,GeometryData>;reflection:ReflectionPacket};
  const [data,arrival]=await Promise.all([readPacket<OpeningData>(url,signal),
    startInCity?readPacket<Arrival>(new URL("island-arrival.bin",url),signal):undefined]);
  if(startInCity)place(data.city.spawn);
  const firstView=createCameraFrustum(scene.camera.viewProjectionMatrix);
  const materials=openingMaterials(scene,()=>arrival?Promise.resolve(arrival.reflection):readPacket<ReflectionPacket>(new URL("island-reflection.bin",url),signal),signal);
  const districts=openingDistricts(scene,url,signal,data.city,materials.prepare,true);
  const meshes:InstancedMesh[]=[];
  const updateGroups:((outside:OutsideSphere)=>void)[]=[];
  let sectors:Awaited<ReturnType<typeof openingSectors>>|undefined;
  let alive=true,dirty=true;
  let season=initialSeason,revision=0;
  let trees=openingTrees(scene,signal,()=>{dirty=true;},undefined,season);
  let staging:typeof trees|undefined;
  const treeGroups=data.groups.flatMap<{tree:Exclude<PlantKind,"fern">;sites:Float32Array}>(({tree,sites})=>{
    if(!tree)return [];
    if(tree!=="hornbeam")return [{tree,sites}];
    const species=new Map<Exclude<PlantKind,"fern">,number[]>();
    for(let i=0;i<sites.length;i+=8){
      const kind=woodlandTreeKind(tree,sites[i],sites[i+2],sites[i+4]);
      let group=species.get(kind);
      if(!group){group=[];species.set(kind,group);}
      group.push(...sites.subarray(i,i+8));
    }
    return [...species].map(([tree,group])=>({tree,sites:Float32Array.from(group)}));
  });
  const dispose=()=>{alive=false;trees.dispose();staging?.dispose();sectors?.dispose();districts.dispose();for(const mesh of meshes.splice(0))mesh.destroy();materials.dispose();};
  async function setSeason(next:Season){
    if(!alive || next===season && !staging)return;
    staging?.dispose();
    const change=++revision;
    const candidate=staging=openingTrees(scene,signal,()=>{dirty=true;},undefined,next);
    try {
      for(const {tree,sites} of treeGroups){
        if(!alive || change!==revision)return;
        await candidate.add(tree,sites,()=>openingTree(tree,next),materials.prepare);
      }
      if(!alive || change!==revision)return;
      trees.dispose();trees=candidate;season=next;dirty=true;
    }catch(error){
      if(alive && change===revision)throw error;
    }finally{
      if(staging===candidate)staging=undefined;
      if(trees!==candidate && change===revision && alive)candidate.dispose();
    }
  }
  const spawnEye=[...scene.camera.position];
  try{
    const roads=data.groups.find(group=>group.roadOverview);
    sectors=await openingSectors(scene,url,signal,data,roads?.mesh);
    if(arrival)await districts.arrive(arrival.districts,arrival.props,(x,z)=>Math.hypot(x-spawnEye[0],z-spawnEye[2])<200||!firstView.outsideSphere(x,scene.camera.target[1],z,210));
    for(const {tree,sites} of treeGroups){
      signal.throwIfAborted();
      await trees.add(tree,sites,()=>openingTree(tree,season),materials.prepare);
    }
    for(const group of data.groups){
      if(group.roadOverview)continue;
      const {sites,model,tree,mesh}=group;
      signal.throwIfAborted();
      if(tree)continue;
      if(!mesh?.indices?.length || !sites.length)continue;
      const count=sites.length/8;
      const object=await scene.add.instancedMesh(surfaceGeometry(mesh,false),count,1).name("island-overview").castShadows(false).skipCooperativeYield().build();
      meshes.push(object);
      object.setInstanceCount(0);
      const matrix=new Float32Array(16);matrix[15]=1;
      function write(id:number,slot:number,dest=object){
        const k=8*id,scale=sites[k+4],c=scale*Math.cos(sites[k+3]),s=scale*Math.sin(sites[k+3]);
        matrix[0]=c;matrix[2]=s;matrix[5]=scale;matrix[8]=-s;matrix[10]=c;
        matrix[12]=sites[k];matrix[13]=sites[k+1];matrix[14]=sites[k+2];
        setInstance(dest,slot,matrix,[sites[k+5],sites[k+6],sites[k+7],1]);
      }
      if(count===1 && model===undefined){write(0,0);object.setInstanceCount(1);continue;}
      let reach=0;
      for(let k=0;k<mesh.positions.length;k+=3)
        reach=Math.max(reach,Math.hypot(mesh.positions[k],mesh.positions[k+1],mesh.positions[k+2]));
      const cells=new Map<string,{x:number;y:number;z:number;r:number;ids:number[]}>();
      for(let id=0;id<count;id++){
        const k=id*8,x=sites[k],y=sites[k+1],z=sites[k+2],cx=Math.floor(x/256),cz=Math.floor(z/256);
        const key=cx+","+cz;
        let cell=cells.get(key);
        if(!cell){cell={x:(cx+.5)*256,y,z:(cz+.5)*256,r:0,ids:[]};cells.set(key,cell);}
        cell.ids.push(id);
        cell.r=Math.max(cell.r,Math.hypot(x-cell.x,y-cell.y,z-cell.z)+reach*sites[k+4]);
      }
      const detailRadius=Math.min(1600,Math.max(360,reach*9));
      const canRefine=model!==undefined;
      let detail:InstancedMesh[]|undefined,loading=false,retryAt=0;
      async function loadDetail(){
        if(!canRefine || detail || loading || performance.now()<retryAt)return;
        loading=true;
        const staged:InstancedMesh[]=[];
        try{
          const layers=await readPacket<{mesh:GeometryData;finish:string}[]>(new URL("districts/model-"+model+".bin",url),signal);
          for(const layer of layers){
            if(!alive || signal.aborted)return;
            if(!layer.mesh?.indices?.length)continue;
            const m=await scene.add.instancedMesh(surfaceGeometry(layer.mesh,isSolidFacade(layer.finish)),count,1).name("district-detail").castShadows(true).build();
            m.setInstanceCount(0);staged.push(m);
            if(!alive || signal.aborted)return;
            await materials.prepare(m,layer.finish);
          }
          if(alive && !signal.aborted){detail=staged.splice(0);meshes.push(...detail);dirty=true;}
        }catch{retryAt=performance.now()+5000;}
        finally{for(const m of staged)m.destroy();loading=false;}
      }
      if(startInCity && canRefine && Array.from(cells.values()).some(c=>Math.hypot(c.x-spawnEye[0],c.z-spawnEye[2])<detailRadius+182 && !firstView.outsideSphere(c.x,c.y,c.z,c.r)))
        void loadDetail();
      const nearSlots=new Int32Array(count).fill(-1);
      const slots=new Int32Array(count).fill(-1);
      updateGroups.push(outside=>{
        let slot=0,near=0;
        const eye=scene.camera.position;
        for(const cell of cells.values()){
          if(outside(cell.x,cell.y,cell.z,cell.r))continue;
          if(canRefine && !loading && !detail && Math.hypot(cell.x-eye[0],cell.z-eye[2])<detailRadius+240)
            void loadDetail().catch(()=>{});
          for(const id of cell.ids){
            const k=id*8;
            if(detail && Math.hypot(sites[k]-eye[0],sites[k+1]-eye[1],sites[k+2]-eye[2])<detailRadius){
              if(nearSlots[near]!==id){for(const m of detail)write(id,near,m);nearSlots[near]=id;}
              near++;continue;
            }
            if(slots[slot]!==id){write(id,slot);slots[slot]=id;}
            slot++;
          }
        }
        object.setInstanceCount(slot);if(detail)for(const m of detail)m.setInstanceCount(near);
      });
    }
    signal.throwIfAborted();

    return {frame:data.frame,spawn:data.city.spawn,dispose,setSeason,get dirty(){return dirty||districts.dirty||!!sectors?.dirty;},update(matrix:ArrayLike<number>,viewportHeight:number,shadowReach:number){
      dirty=false;sectors?.update(matrix);districts.update(scene.camera.position,scene.camera.getForward());
      const {outsideSphere}=createCameraFrustum(matrix);
      trees.update({eye:scene.camera.position,matrix,focal:viewportHeight*Math.abs(scene.camera.projectionMatrix[5])/2,outside:outsideSphere,shadowReach});
      for(const update of updateGroups)update(outsideSphere);
    }};
  }catch(error){dispose();throw error;}
}
