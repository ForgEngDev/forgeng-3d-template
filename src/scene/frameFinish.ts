import {optimizeRendering} from './performanceOptions.ts';
import {isUrban,isAuxiliary} from './families.ts';
import type {GeometryData,InstancedMesh,Scene} from 'forgeng';
import {partMatrix,type BuildingPart,type Vec3} from './buildingData.ts';
import {cubeGeometry} from './exporter.ts';
import {prismGeometry} from './shapes.ts';
import {textureRole,exteriorWalls,type SurfaceRole,type BuildingTextures} from './textures.ts';
import {surface,rgb,applySurface,joinerySurface,type JoineryMaterial,type Finish} from './materials.ts';
import {setInstance} from './instances.ts';
import type {SiteModel} from './siteData.ts';
import {interiorFloorZones,floorPolygons} from './interiorData.ts';
import {compileStaticBatches,shouldUseStaticBatches,type StaticBatch} from './staticBatches.ts';
import {WalkingBatches} from './walkingBatches.ts';

export const isFramePart=(p:BuildingPart)=>['beam','column','joint'].includes(p.kind);
export const isYardSurface=(p:BuildingPart)=>p.group==='yard'&&['paving','stairs'].includes(p.kind);
const isRoofDrainagePipe=(p:BuildingPart)=>p.kind==='railing'&&(p.id.startsWith('rain:')||p.id.startsWith('urban-rain:'))&&
 (p.shape==='roundColumn'||p.shape==='pipeHorizontal'||p.shape==='pipeElbowUp'||p.shape==='pipeElbowDown');
export const isFinishedPart=(p:BuildingPart)=>isFramePart(p)||['frame','roofing','wall','floor','ceiling'].includes(p.kind)||isYardSurface(p)||isRoofDrainagePipe(p);
type Face={indices:number[];normal:Vec3;point:Vec3;vertices:Vec3[];min:Vec3;max:Vec3};
type Support=Face&{role:SurfaceRole};
type ContactBounds=Pick<Face,'min'|'max'>;
type ContactBox={part:BuildingPart;center:Vec3;size:Vec3;frame:string;turn:number};
type ContactFace=ContactBounds&{axis:number;sign:number};
export type FrameBatch={key:string;geometry:GeometryData;role?:SurfaceRole;parts:BuildingPart[];contactOnly?:boolean;contactSupports?:Map<BuildingPart,BuildingPart[]>};
const geometryCache=new Map<string,GeometryData>();
const EPS=.002, CELL=4, CONTACT_TOL=1e-6;
const hasRectangularBase=(p:BuildingPart)=>p.kind==='wall'&&p.shape==='gable';
const isSlab=(p:BuildingPart)=>p.kind==='floor'||p.kind==='ceiling';
const isRoofTimber=(p:BuildingPart)=>p.id.includes('rafter-')||p.id.includes('roof-fascia:');
function roofContactSlope(p:BuildingPart){
 if(p.group==='roof'&&(p.kind==='roofing'||isRoofTimber(p))&&!p.shape&&!p.yaw&&!p.basis&&!p.slopeXZ&&p.terrainSlope===undefined)return p.shearYx??0;
 return 0;
}
function contactBox(part:BuildingPart,rotatedContacts:boolean):ContactBox|undefined{
 if(part.basis||part.slopeXZ||part.terrainSlope!==undefined||(part.shape&&!hasRectangularBase(part)))return;
 const yaw=part.yaw??0,slope=roofContactSlope(part);
 if((yaw&&!rotatedContacts)||(part.shearYx&&!slope))return;
 // Orthogonal boxes can share the same grid even when their local X/Z axes
 // are swapped. Distinct wing orientations and roof pitches use separate grids.
 const quarter=Math.PI/2,turns=Math.round(yaw/quarter),turn=((turns%4)+4)%4;
 const heading=Math.round((yaw-turns*quarter)*1e10)/1e10;
 const c=Math.cos(heading),s=Math.sin(heading),[x,y,z]=part.center,[sx,sy,sz]=part.size;
 return {part,frame:`${heading}/${slope}`,turn,center:[c*x+s*z,y-slope*x,-s*x+c*z],size:turn%2?[sz,sy,sx]:part.size};
}
function contactBounds(box:ContactBox):ContactBounds{
 const {center,size}=box;
 return {min:center.map((v,k)=>v-size[k]/2) as Vec3,max:center.map((v,k)=>v+size[k]/2) as Vec3};
}
function contactFace(box:ContactBox,face:Pick<Face,'indices'>):ContactFace|undefined{
 const normals=geometry(box.part.shape).normals!,i=face.indices[0]*3;
 const x=normals[i],y=normals[i+1],z=normals[i+2];
 if(box.part.shape&&y>-.99999)return;
 const normal=box.turn===0?[x,y,z]:box.turn===1?[-z,y,x]:box.turn===2?[-x,y,-z]:[z,y,-x];
 const axis=normal.findIndex(v=>Math.abs(v)>.99999);
 if(axis<0)return;
 const sign=Math.sign(normal[axis]),{min,max}=contactBounds(box);
 // Use model coordinates instead of Float32 world vertices. At tower height,
 // rounding of the latter can erase a real contact between two storeys.
 if(sign>0)min[axis]=max[axis];else max[axis]=min[axis];
 return {axis,sign,min,max};
}
export const instanceCapacity=(count:number)=>count<=128?2**Math.ceil(Math.log2(Math.max(1,count))):Math.ceil(count/128)*128;
function geometry(shape:BuildingPart['shape']){
 const key=shape??'cube';if(!geometryCache.has(key)){const g=shape?prismGeometry(shape):cubeGeometry();geometryCache.set(key,{...g,uvs:g.uvs??Array(g.positions.length/3*2).fill(0)});}return geometryCache.get(key)!;
}
export function worldFaces(p:BuildingPart):Face[]{
 const g=geometry(p.shape),m=partMatrix(p,0),vertices:Vec3[]=[];
 for(let i=0;i<g.positions.length;i+=3){const x=g.positions[i],y=g.positions[i+1],z=g.positions[i+2];vertices.push([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]);}
 const faces:Face[]=[],indices=g.indices!;
 for(let i=0;i<indices.length;i+=3){const i0=indices[i],i1=indices[i+1],i2=indices[i+2],v0=vertices[i0],v1=vertices[i1],v2=vertices[i2];
  const ax=v1[0]-v0[0],ay=v1[1]-v0[1],az=v1[2]-v0[2],bx=v2[0]-v0[0],by=v2[1]-v0[1],bz=v2[2]-v0[2];
  const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,length=Math.hypot(nx,ny,nz);
  if(length<1e-12)continue;
  faces.push({indices:[i0,i1,i2],normal:[nx/length,ny/length,nz/length],point:v0,vertices:[v0,v1,v2],min:[Math.min(v0[0],v1[0],v2[0]),Math.min(v0[1],v1[1],v2[1]),Math.min(v0[2],v1[2],v2[2])],max:[Math.max(v0[0],v1[0],v2[0]),Math.max(v0[1],v1[1],v2[1]),Math.max(v0[2],v1[2],v2[2])]});
 }return faces;
}
function cells(f:Pick<Face,'min'|'max'>){const result:string[]=[];for(let x=Math.floor((f.min[0]-EPS)/CELL);x<=Math.floor((f.max[0]+EPS)/CELL);x++)for(let y=Math.floor((f.min[1]-EPS)/CELL);y<=Math.floor((f.max[1]+EPS)/CELL);y++)for(let z=Math.floor((f.min[2]-EPS)/CELL);z<=Math.floor((f.max[2]+EPS)/CELL);z++)result.push(`${x},${y},${z}`);return result;}
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function adjacentFace(a:Face,b:Face){return dot(a.normal,b.normal)>.99999&&Math.abs(a.normal[0]*(a.point[0]-b.point[0])+a.normal[1]*(a.point[1]-b.point[1])+a.normal[2]*(a.point[2]-b.point[2]))<EPS&&a.min.every((v,i)=>v<=b.max[i]+EPS&&a.max[i]>=b.min[i]-EPS);}

function contactCandidates(p:BuildingPart,face:ContactFace,candidates:ContactBox[],slab:boolean){
 const {axis,sign}=face;
 return candidates.filter(({part:q,center,size})=>{
  if(q===p)return false;
  // A gable only covers the face directly below its rectangular base.
  if(q.shape&&!(hasRectangularBase(q)&&axis===1&&sign>0))return false;
  const signedCenter=sign*(center[axis]-face.min[axis]);
  const halfDepth=size[axis]/2;
  if(!q.shape&&(slab||q.kind==='wall'&&(p.kind==='wall'||p.kind==='beam'))){
   // A solid that crosses the plane hides the contact only when it extends
   // beyond the face. Coplanar outer skins must remain visible.
   return signedCenter-halfDepth<=CONTACT_TOL&&signedCenter+halfDepth>CONTACT_TOL;
  }
  return Math.abs(signedCenter-halfDepth)<=CONTACT_TOL;
 });
}
/** Union coverage, including a wall split into several solids around a window. */
function coveringContacts(bounds:ContactBounds,axis:number,candidates:ContactBox[]):BuildingPart[]{
 if(!candidates.length)return [];
 const [u,v]=[0,1,2].filter(k=>k!==axis),tol=CONTACT_TOL;
 let remaining=[[bounds.min[u],bounds.max[u],bounds.min[v],bounds.max[v]]];const supports:BuildingPart[]=[];
 for(const {part,center,size} of candidates){
  const a=center[u]-size[u]/2,b=center[u]+size[u]/2,c=center[v]-size[v]/2,d=center[v]+size[v]/2;
  let touched=false;const next:number[][]=[];
  for(const [x0,x1,y0,y1] of remaining){
   const lo=Math.max(x0,a),hi=Math.min(x1,b),bottom=Math.max(y0,c),top=Math.min(y1,d);
   if(hi-lo<=tol||top-bottom<=tol){next.push([x0,x1,y0,y1]);continue;}
   touched=true;
   for(const r of [[x0,lo,y0,y1],[hi,x1,y0,y1],[lo,hi,y0,bottom],[lo,hi,top,y1]])if(r[1]-r[0]>tol&&r[3]-r[2]>tol)next.push(r);
  }
  if(touched)supports.push(part);remaining=next;if(!remaining.length)return supports;
 }
 return [];
}

function contactLookup(parts:BuildingPart[],rotatedContacts:boolean){
 const contacts=new Map<string,ContactBox[]>(),boxes=new Map<BuildingPart,ContactBox>();
 for(const p of parts){
  if(!isFinishedPart(p))continue;
  const box=contactBox(p,rotatedContacts);
  if(!box)continue;
  boxes.set(p,box);
  for(const cell of cells(contactBounds(box))){
   const key=box.frame+'/'+cell;
   if(!contacts.has(key))contacts.set(key,[]);
   contacts.get(key)!.push(box);
  }
 }
 return {boxes,nearby:(face:ContactFace,box:ContactBox)=>[...new Set(cells(face).flatMap(cell=>contacts.get(box.frame+'/'+cell)??[]))]};
}

/** Visible unit-cube faces in their geometry order, before applying instance transforms. */
export function structuralContactMasks(parts:BuildingPart[],canCover?:(part:BuildingPart,support:BuildingPart)=>boolean):Map<BuildingPart,number>{
 const {boxes,nearby}=contactLookup(parts,true),result=new Map<BuildingPart,number>();
 const cube=geometry(undefined);
 for(const [part,box] of boxes){
  if(part.shape)continue;
  let mask=63;
  for(let side=0;side<6;side++){
   const face=contactFace(box,{indices:[cube.indices![side*6]]});
   if(!face)continue;
   const neighbors=nearby(face,box);
   const candidates=contactCandidates(part,face,canCover?neighbors.filter(q=>canCover(part,q.part)):neighbors,isSlab(part));
   if(coveringContacts(face,face.axis,candidates).length)mask&=~(1<<side);
  }
  if(mask!==63)result.set(part,mask);
 }
 return result;
}

/** Material ownership is geometric, independent of the camera and cutaway mode. */
export function faceFinishResolver(model:SiteModel){
 const exterior=exteriorWalls(model),walls=new Map(model.walls.map(w=>[w.id,w])),rooms=new Map(model.rooms?.map(r=>[r.id,r])??[]);
 return (p:BuildingPart,face:Face):SurfaceRole|undefined=>{
  const role=textureRole(p,exterior);
  if(p.id.startsWith('ramp:')||p.id.includes('vehicle:approach'))return face.normal[1]>.05?'utilityFloor':'interior';
  if(isYardSurface(p))return face.normal[1]>.99?'terrace':'interior';
  if(p.kind==='floor'&&p.group==='terrace')return face.normal[1]>.99?'terrace':'interior';
  if(p.kind==='wall'){
   if(role!=='facade')return 'interior';
   const wall=p.wallId?walls.get(p.wallId):undefined;
   if(wall){
    const room=rooms.get(wall.rooms?.[0]);
    const axis=wall.axis==='x'?2:0;
    const middle=room?(axis===2?(room.z0+room.z1)/2:(room.x0+room.x1)/2):(axis===2?model.depth:model.width)/2;
    const sign=wall.at<middle?-1:1;
    return face.normal[axis]*sign>.99?'facade':'interior';
   }
   // Gables and polygonal outer skins have no canonical rectangular wall.
   return face.normal[0]*p.center[0]+face.normal[2]*p.center[2]>.001?'facade':'interior';
  }
  if(role==='floor')return face.normal[1]>.99?'floor':'interior';
  if(p.kind==='ceiling')return 'interior';
  if(p.kind==='roofing'){
   if(isAuxiliary(model.family??'')&&model.family!=='attachedGarage'||p.roofFinish==='membrane')return face.normal[1]>.99?(p.roofFinish?undefined:'roof'):'interior';
   if(isUrban(model.family??''))return face.normal[1]>.99?'roof':'interior';
   return p.roofFinish?undefined:face.normal[1]>.05?'roof':p.shearYx?'timber':undefined;
  }
  return role;
 };
}

/** Partition existing faces, never add a coplanar coating/overlay. World UVs
 * have a single origin for the whole building, including every frame batch. */
export function frameFinishPlan(model:SiteModel,{slabContacts=true,rotatedContacts=true}: {
 slabContacts?:boolean;rotatedContacts?:boolean;
}={}):FrameBatch[]{
 const zones=interiorFloorZones({...model,rooms:model.rooms??[]});
 const zonesByHeight=new Map<number,typeof zones>();for(const z of zones){const key=Math.round(z.y*100);if(!zonesByHeight.has(key))zonesByHeight.set(key,[]);zonesByHeight.get(key)!.push(z);}
 const resolve=faceFinishResolver(model),grid=new Map<string,Support[]>();
 const faceCache=new Map<BuildingPart,Face[]>();
 const {boxes,nearby:nearbyContacts}=contactLookup(model.parts,rotatedContacts);
 for(const p of model.parts){if(!['wall','floor','ceiling','roofing'].includes(p.kind))continue;
  const faces=worldFaces(p);faceCache.set(p,faces);
  for(const face of faces){const role=resolve(p,face);if(!role)continue;const support={...face,role};for(const cell of cells(face)){if(!grid.has(cell))grid.set(cell,[]);grid.get(cell)!.push(support);}}
 }
 const batches=new Map<string,FrameBatch>();
 for(const p of model.parts.filter(isFinishedPart)){
  const coverSlab=slabContacts&&isSlab(p);
  const coverFloorFinish=coverSlab||slabContacts&&p.kind==='joint';
  const box=boxes.get(p);
  const byRole=new Map<SurfaceRole|undefined,number[]>(),byContact=new Map<SurfaceRole|undefined,number[]>(),contactSupports=new Set<BuildingPart>(),contactCache=new Map<number,BuildingPart[]>();let floorTopDone=false;
  for(const face of faceCache.get(p)??worldFaces(p)){
   let role=resolve(p,face);
   if(isFramePart(p)){
    for(const cell of cells(face)){const match=grid.get(cell)?.find(other=>adjacentFace(face,other));if(match){role=match.role;break;}}
    role??='interior';
   }
   if(isRoofTimber(p))role='timber';
   const heightKey=Math.round(face.point[1]*100);
   const floorZones=role==='floor'&&!p.shape&&!p.yaw&&!p.shearYx?[heightKey-1,heightKey,heightKey+1].flatMap(k=>zonesByHeight.get(k)??[]).filter(z=>Math.abs(z.y-face.point[1])<.002&&z.x1>face.min[0]&&z.x0<face.max[0]&&z.z1>face.min[2]&&z.z0<face.max[2]):[];
   const clipFloor=floorZones.length>0||role==='floor'&&(isUrban(model.family??'')||isAuxiliary(model.family??''));
   const localFace=box&&contactFace(box,face);
   if(box&&localFace&&(role!=='floor'||!clipFloor&&(coverFloorFinish||p.kind==='beam'))){
    const contactKey=(localFace.axis+1)*localFace.sign;
    if(!contactCache.has(contactKey)){
     const nearby=nearbyContacts(localFace,box);
     const candidates=role==='floor'&&!coverFloorFinish?nearby.filter(q=>q.part.kind==='wall'):nearby;
     contactCache.set(contactKey,coveringContacts(localFace,localFace.axis,contactCandidates(p,localFace,candidates,coverSlab)));
    }
    const supports=contactCache.get(contactKey)!;
    if(supports.length){supports.forEach(q=>contactSupports.add(q));if(!byContact.has(role))byContact.set(role,[]);byContact.get(role)!.push(...face.indices);continue;}
   }
   if(role==='floor'&&clipFloor){
    if(floorTopDone)continue;floorTopDone=true;
    // Clip one complete quad instead of two diagonal triangles. This keeps
    // identical room/deck fragments reusable across floors in GPU batches.
    const y=face.point[1],x0=p.center[0]-p.size[0]/2,x1=p.center[0]+p.size[0]/2,z0=p.center[2]-p.size[2]/2,z1=p.center[2]+p.size[2]/2;
    const top:Vec3[]=[[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]];
    const candidates=box&&localFace&&coverFloorFinish?contactCandidates(p,localFace,nearbyContacts(localFace,box),coverSlab):[];
    for(const fragment of floorPolygons(top,floorZones,isAuxiliary(model.family??'')?'utilityFloor':isUrban(model.family??'')?'terrace':'floor')){
     const positions:number[]=[],indices:number[]=[],normals:number[]=[];
     for(let t=1;t<fragment.poly.length-1;t++){
      const tri=[fragment.poly[0],fragment.poly[t],fragment.poly[t+1]];
      const area=Math.abs((tri[1][0]-tri[0][0])*(tri[2][2]-tri[0][2])-(tri[2][0]-tri[0][0])*(tri[1][2]-tri[0][2]));if(area<1e-10)continue;
      for(const v of tri){indices.push(indices.length);positions.push(...v.map((n,k)=>(n-p.center[k])/p.size[k]));normals.push(0,1,0);}
     }
     if(!indices.length)continue;
     // Keep the material fragment available for cuts and hidden layers.
     const min:Vec3=[Infinity,y,Infinity],max:Vec3=[-Infinity,y,-Infinity];
     if(candidates.length&&!p.yaw)for(const [x,,z] of fragment.poly){
      min[0]=Math.min(min[0],x); min[2]=Math.min(min[2],z);
      max[0]=Math.max(max[0],x); max[2]=Math.max(max[2],z);
     }
     // Rotated panels without room clips retain one full top in their own grid.
     const supports=coveringContacts(p.yaw&&localFace?localFace:{min,max},1,candidates);
     const contactOnly=supports.length>0;
     const key=`room-floor:${p.kind}:${fragment.role}:${contactOnly?'contact:':''}${positions.map(v=>v.toFixed(8)).join(',')}`;
     if(!batches.has(key))batches.set(key,{key,geometry:{positions,normals,indices,uvs:Array(indices.length*2).fill(0)},role:fragment.role,parts:[],contactOnly,contactSupports:contactOnly?new Map():undefined});
     const batch=batches.get(key)!;batch.parts.push(p);batch.contactSupports?.set(p,supports);
    }
   }else{if(!byRole.has(role))byRole.set(role,[]);byRole.get(role)!.push(...face.indices);}
  }
  for(const [contactOnly,groups] of [[false,byRole],[true,byContact]] as const)for(const [role,indices] of groups){const key=`${p.kind}:${p.shape??'cube'}:${role??'plain'}:${contactOnly?'contact:':''}${indices.join(',')}`;
   if(!batches.has(key))batches.set(key,{key,geometry:{...geometry(p.shape),indices},role,contactOnly,parts:[],contactSupports:contactOnly?new Map():undefined});const batch=batches.get(key)!;batch.parts.push(p);if(contactOnly)batch.contactSupports!.set(p,[...contactSupports]);
  }
 }return [...batches.values()];
}

export class FrameFinishRenderer {
 private walking?:WalkingBatches;onReady:()=>void=()=>{};
 private scene?:Scene;private slots=new Map<string,{mesh:InstancedMesh;capacity:number}>();private plan:FrameBatch[]=[];
 private prepared=new Map<FrameBatch[],{batch:StaticBatch;mesh:InstancedMesh}[]>();private compiled:{batch:StaticBatch;mesh:InstancedMesh}[]=[];
 statistics={path:'editable',draws:0,triangles:0};
 count=0;
 initialize(scene:Scene){this.scene=scene;this.walking=new WalkingBatches(scene,()=>this.onReady());}
 async prepare(model:SiteModel,isCurrent:()=>boolean=()=>true){
  const plan=frameFinishPlan(model);let lastYield=Date.now();
  for(const batch of plan){if(!isCurrent())return undefined;const capacity=instanceCapacity(batch.parts.length),key=batch.key+':'+capacity;
   if(this.slots.has(key))continue;
   const builder=this.scene!.add.instancedMesh(batch.geometry,capacity,1).name('finished-frame');builder.skipCooperativeYield?.();
   const mesh=await builder.build();mesh.setInstanceCount(0);
   if(!isCurrent()){mesh.destroy();return undefined;}this.slots.set(key,{mesh,capacity});
   if(Date.now()-lastYield>12){await new Promise(resolve=>setTimeout(resolve,0));lastYield=Date.now();}
  }
  const compiled=compileStaticBatches(plan),ready:{batch:StaticBatch;mesh:InstancedMesh}[]=[];
  try{if(shouldUseStaticBatches(plan,compiled))for(const batch of compiled){
   const builder=this.scene!.add.instancedMesh(batch.geometry,1,1).name('compiled-building');builder.skipCooperativeYield?.();const mesh=await builder.build();mesh.setInstanceCount(0);ready.push({batch,mesh});
   if(!isCurrent()){ready.forEach(x=>x.mesh.destroy());return undefined;}
   if(Date.now()-lastYield>12){await new Promise(resolve=>setTimeout(resolve,0));lastYield=Date.now();}
  }}catch(error){ready.forEach(x=>x.mesh.destroy());throw error;}
  if(!isCurrent()){ready.forEach(x=>x.mesh.destroy());return undefined;}
  this.prepared.set(plan,ready);return plan;
 }
 discard(plan:FrameBatch[]){this.prepared.get(plan)?.forEach(x=>x.mesh.destroy());this.prepared.delete(plan);}
 commit(plan:FrameBatch[]){this.compiled.forEach(x=>x.mesh.destroy());this.compiled=this.prepared.get(plan)??[];this.prepared.delete(plan);this.plan=plan;const keep=new Set(plan.map(b=>b.key+':'+instanceCapacity(b.parts.length)));for(const [key,{mesh}] of this.slots)if(!keep.has(key)){mesh.destroy();this.slots.delete(key);}}
 render(visible:ReadonlySet<BuildingPart>,finish:Finish,textures:BuildingTextures,separation:number,joineryMaterial:JoineryMaterial='plastic',allowCompiled=false,walking=false){
  this.count=visible.size;for(const {mesh} of this.slots.values())mesh.setInstanceCount(0);
  for(const {mesh} of this.compiled)mesh.setInstanceCount(0);
  for(const {mesh} of this.walking?.ready??[])mesh.setInstanceCount(0);
  const useWalk=optimizeRendering&&walking&&separation===0&&finish!=='construction'&&this.plan.every(b=>!b.role||b.role==='interior'||b.role==='joinery'||textures.active(b.role));
  if(useWalk)this.walking?.request(this.plan,visible);else this.walking?.clear();
  this.statistics={path:'editable',draws:0,triangles:0};
  const compiled=allowCompiled&&this.compiled.length>0&&separation===0&&finish!=='construction'&&this.plan.every(b=>b.parts.every(p=>visible.has(p)))&&this.compiled.every(({batch:b})=>!b.role||b.role==='interior'||b.role==='joinery'||textures.active(b.role));
  const batches=useWalk&&this.walking?.ready.length?this.walking.ready:compiled?this.compiled:[];
  if(batches.length){
   this.statistics.path=useWalk?'walking-compiled':'compiled';
   const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
   for(const {batch,mesh} of batches){const p=batch.sample,interior=batch.role==='interior',joinery=batch.role==='joinery',useTexture=!joinery||joineryMaterial==='wood';
    setInstance(mesh,0,identity,[...(interior||useTexture&&textures.active(batch.role)&&!textures.isTinted?.(batch.role)?[1,1,1]:rgb(joinery?joinerySurface(joineryMaterial).color:surface(p.kind,finish,p).color)),1]);
    applySurface(mesh,interior?{color:'#ffffff',roughness:.9,metallic:0}:joinery?joinerySurface(joineryMaterial):surface(p.kind,finish));textures.apply(mesh,batch.role,useTexture);mesh.setInstanceCount(1);
    this.statistics.draws++;this.statistics.triangles+=batch.geometry.indices!.length/3;
   }return;
  }
  for(const batch of this.plan){const items=batch.parts.filter(p=>visible.has(p)&&(!batch.contactOnly||separation!==0||batch.contactSupports?.get(p)?.some(q=>!visible.has(q))));if(!items.length)continue;
   const mesh=this.slots.get(batch.key+':'+instanceCapacity(batch.parts.length))!.mesh,kind=items[0].kind;
   const interior=finish!=='construction'&&batch.role==='interior';
   const joinery=finish!=='construction'&&batch.role==='joinery',useTexture=finish!=='construction'&&(!joinery||joineryMaterial==='wood');
   items.forEach((p,i)=>setInstance(mesh,i,partMatrix(p,separation),[...(interior||useTexture&&textures.active(batch.role)&&!textures.isTinted?.(batch.role)?[1,1,1]:rgb(joinery?joinerySurface(joineryMaterial).color:surface(kind,finish,p).color)),1]));
   applySurface(mesh,interior?{color:'#ffffff',roughness:.9,metallic:0}:joinery?joinerySurface(joineryMaterial):surface(kind,finish));textures.apply(mesh,batch.role,useTexture);mesh.setInstanceCount(items.length);
   this.statistics.draws++;this.statistics.triangles+=batch.geometry.indices!.length/3*items.length;
  }
 }
 destroy(){this.walking?.clear();for(const {mesh} of this.slots.values())mesh.destroy();this.slots.clear();this.compiled.forEach(x=>x.mesh.destroy());this.compiled=[];for(const plan of this.prepared.keys())this.discard(plan);}
}
