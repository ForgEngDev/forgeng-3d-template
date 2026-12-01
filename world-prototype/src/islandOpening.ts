import {surfaceGeometry} from "./renderGeometry.ts";
import {isSolidFacade} from "./proceduralFacade.ts";
import {createCameraFrustum,type OutsideSphere} from "./cameraFrustum.ts";
import {arrivalEye,openingDistricts,readPacket,type OpeningCity,type DistrictPacket,type ArrivalPose} from "./openingDistricts.ts";
import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import type {HarborFrame} from "./harborFrame.ts";

import {openingTree,botanicalMiddle} from "./plantModels.ts";
import type {PlantKind} from "./planting.ts";
import {openingMaterials,type ReflectionPacket} from "./openingMaterials.ts";

interface OpeningData {
  n:number;step:number;west:number;north:number;water:number;
  heights:Int16Array;colors:Uint8Array;frame:HarborFrame;
  city:OpeningCity;
  groups:{model?:number;tree?:PlantKind;mesh?:GeometryData;sites:Float32Array}[];
}
function ground(data:OpeningData):GeometryData{
  const {n,heights,colors,step,west,north}=data;
  const count=n*n,positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const tint=new Float32Array(count*4),indices=new Uint32Array((n-1)*(n-1)*6);
  const linear=Float32Array.from({length:256},(_,i)=>i<11?i/3294.6:((i/255+.055)/1.055)**2.4);
  let offset=0;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    // Extend the outer ocean to the horizon, keeping inland spacing in metres.
    positions[k*3]=west+i*step+(i===0?-18000:i===n-1?18000:0);
    positions[k*3+1]=heights[k]/8;
    positions[k*3+2]=north+j*step+(j===0?-18000:j===n-1?18000:0);
    const dx=(heights[k+(i>0?-1:0)]-heights[k+(i<n-1?1:0)])/(16*step);
    const dz=(heights[k-(j>0?n:0)]-heights[k+(j<n-1?n:0)])/(16*step);
    const len=Math.hypot(dx,1,dz);
    normals[k*3]=dx/len;normals[k*3+1]=1/len;normals[k*3+2]=dz/len;
    for(let c=0;c<3;c++)tint[k*4+c]=linear[colors[k*3+c]];
    tint[k*4+3]=1;
    if(i<n-1 && j<n-1){
      indices[offset++]=k;indices[offset++]=k+n;indices[offset++]=k+1;
      indices[offset++]=k+1;indices[offset++]=k+n;indices[offset++]=k+n+1;
    }
  }
  return {positions,normals,indices,colors:tint};
}

/** Actual island relief and skyline in the same scene and coordinates as the final meshes. */
export async function loadOpening(scene:Scene,url:URL,signal:AbortSignal,startInCity:boolean,place:(pose:ArrivalPose)=>void){
  type Arrival={districts:DistrictPacket[];props:Record<string,GeometryData>;reflection:ReflectionPacket};
  const [data,arrival]=await Promise.all([readPacket<OpeningData>(url,signal),
    startInCity?readPacket<Arrival>(new URL("island-arrival.bin",url),signal):undefined]);
  if(startInCity)place(data.city.spawn);
  const firstView=createCameraFrustum(scene.camera.viewProjectionMatrix);
  const materials=openingMaterials(scene,()=>arrival?Promise.resolve(arrival.reflection):readPacket<ReflectionPacket>(new URL("island-reflection.bin",url),signal),signal);
  const districts=openingDistricts(scene,url,signal,data.city,materials.prepare);
  const meshes:InstancedMesh[]=[];
  const updateGroups:((outside:OutsideSphere)=>void)[]=[];
  const nearModels:Promise<void>[]=[];
  let alive=true,dirty=true;
  const dispose=()=>{alive=false;districts.dispose();for(const mesh of meshes.splice(0))mesh.destroy();materials.dispose();};
  const spawnEye=arrivalEye(data.city.spawn);
  try{
    if(arrival){const initial=districts.arrive(arrival.districts,arrival.props,(x,z)=>Math.hypot(x-spawnEye[0],z-spawnEye[2])<200||!firstView.outsideSphere(x,spawnEye[1]-30,z,210));void initial.catch(()=>{});nearModels.push(initial);}
    const single=new Float32Array([0,0,0,0,1,1,1,1]);
    for(const group of [{mesh:ground(data),sites:single,model:undefined,tree:undefined},...data.groups]){
      const {sites,model,tree}=group,plant=tree?openingTree(tree):undefined;
      const mesh=group.mesh??plant!.mesh;
      signal.throwIfAborted();
      if(!mesh.indices?.length || !sites.length)continue;
      const count=sites.length/8;
      const object=await scene.add.instancedMesh(surfaceGeometry(mesh,false),count,1).name("island-overview").castShadows(false).skipCooperativeYield().build();
      meshes.push(object);
      object.setInstanceCount(0);
      if(plant?.texture)await materials.prepare(object,plant.texture);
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
      const detailRadius=tree?130:Math.min(1600,Math.max(360,reach*9));
      const canRefine=model!==undefined || plant?.texture==="botanical";
      let detail:InstancedMesh[]|undefined,loading=false,retryAt=0;
      async function loadDetail(){
        if(!canRefine || detail || loading || performance.now()<retryAt)return;
        loading=true;
        const staged:InstancedMesh[]=[];
        try{
          const layers=tree?[{mesh:(await botanicalMiddle(tree))!,finish:"botanical"}]:
            await readPacket<{mesh:GeometryData;finish:string}[]>(new URL("districts/model-"+model+".bin",url),signal);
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
        nearModels.push(loadDetail());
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
    await Promise.all(nearModels);
    signal.throwIfAborted();
    return {frame:data.frame,spawn:data.city.spawn,dispose,get dirty(){return dirty||districts.dirty;},update(matrix:ArrayLike<number>){
      dirty=false;districts.update(scene.camera.position,scene.camera.getForward());
      const {outsideSphere}=createCameraFrustum(matrix);
      for(const update of updateGroups)update(outsideSphere);
    }};
  }catch(error){dispose();throw error;}
}
