import type {GeometryData} from "forgeng";
import type {CapeWalker} from "./capeCrossingWalkers.ts";
import {rightGrip,handPosition} from "./quaySurface.ts";
import type * as HumansApi from "../vendor/humans/humans.esm.mjs";
import {retryAsset} from "./assetRetry.ts";
import type {StartupReporter} from "./startupProgress.ts";
import {startupTransfers} from "./startupTransfers.ts";
import {humanFaceUvs,humanFinish,strandUvs,type EyeReference} from "./humanSurface.ts";

export const HUMANS_API_RELEASE="2.7.0";
export const HUMANS_API_PATH=`humans-api/${HUMANS_API_RELEASE}/`;
export const HUMAN_DETAIL_DISTANCE=22;
const humanDetailPreloadDistance=30;
const humanDetailCapacity=10;
const white=[1,1,1,1];
type Part=HumansApi.HumanPart|HumansApi.GroomingPart;
type Color=readonly number[];
export type HumanSurface={
  roughness:number;
  texture?:string;
  finishTexture?:string;
  cutout?:boolean;
  vat?:{
    poses:readonly HumansApi.HumanGeometry[];
    walkCount:number;
    idleCount:number;
    createTexture:(device:GPUDevice,poses:readonly HumansApi.HumanGeometry[],walkCount:number,idleCount:number)=>{texture:GPUTexture;view:GPUTextureView};
  };
};

function finishDetails(geometry:HumansApi.HumanGeometry,height:number){
  const {positions}=geometry;
  const colors=geometry.colors.slice();
  let xMin=Infinity,xMax=-Infinity,yMin=Infinity,yMax=-Infinity,zMin=Infinity,zMax=-Infinity;
  for(let i=0,j=0;i<positions.length;i+=3,j+=4){
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    if(y>=height*.85&&y<height*.929&&colors[j]>.75&&colors[j+1]>.73){
      // Teeth sit behind nearly closed lips in these two animation loops.
      colors[j]*=.34;colors[j+1]*=.29;colors[j+2]*=.25;
    }
    // The exported eye white is a distinct, neutral vertex material above the teeth.
    if(y<height*.929||colors[j]<.66||colors[j]>.75||Math.abs(colors[j]-colors[j+1])>.03)continue;
    xMin=Math.min(xMin,x);xMax=Math.max(xMax,x);
    yMin=Math.min(yMin,y);yMax=Math.max(yMax,y);
    zMin=Math.min(zMin,z);zMax=Math.max(zMax,z);
    colors[j]*=.66;colors[j+1]*=.62;colors[j+2]*=.56;
  }
  const eyes:EyeReference={x:(xMin+xMax)*.5,y:(yMin+yMax)*.5,z:(zMin+zMax)*.5,halfSpacing:(xMax-xMin)*.343};
  return {colors,eyes:Number.isFinite(eyes.y)&&eyes.halfSpacing>.015?eyes:undefined};
}

function mergeHumanGeometries(a:HumansApi.HumanGeometry,b:HumansApi.HumanGeometry):HumansApi.HumanGeometry{
  const va=a.positions.length/3,vb=b.positions.length/3;
  const positions=new Float32Array((va+vb)*3);
  positions.set(a.positions,0);positions.set(b.positions,a.positions.length);
  const normals=new Float32Array((va+vb)*3);
  normals.set(a.normals,0);normals.set(b.normals,a.normals.length);
  const colors=new Float32Array((va+vb)*4);
  colors.set(a.colors,0);colors.set(b.colors,a.colors.length);
  const indices=new Uint32Array(a.indices.length+b.indices.length);
  indices.set(a.indices,0);
  for(let i=0;i<b.indices.length;i++)indices[a.indices.length+i]=b.indices[i]+va;
  return {positions,normals,colors,indices,skipTangentGeneration:a.skipTangentGeneration};
}

export async function humanCrowdBatches<Batch>(
  population:{capacity:number;walkers:readonly CapeWalker[]},
  create:(geometry:GeometryData,capacity:number,surface:HumanSurface)=>Promise<Batch|undefined>,
  write:(batch:Batch,slot:number,matrix:Float32Array,color:Color)=>void,
  resize:(batch:Batch,count:number)=>void,
  report?:StartupReporter,
  active=()=>true,
){
  const {capacity,walkers}=population;
  const started=performance.now();
  report?.({task:"pedestrians",loaded:0,total:3,detail:"Učitavanje Humans API-ja"});
  const url=import.meta.env.VITE_HUMANS_MODULE_URL||
    new URL(import.meta.env.BASE_URL+HUMANS_API_PATH+"humans.esm.js",document.baseURI).href;
  const api=await retryAsset(()=>import(/* @vite-ignore */ url)) as typeof HumansApi;
  if(api.API_VERSION!==HUMANS_API_RELEASE)throw new Error("Unsupported Humans Delivery API version "+api.API_VERSION);
  report?.({task:"pedestrians",loaded:1,total:3,detail:"Preuzimanje modela, garderobe i animacija"});
  const asset=await retryAsset(()=>api.getHumanAsset("adult-male"));
  const transfers=startupTransfers([url,api.HUMAN_ASSET_URL],started);
  const bytes=transfers.measuredFiles===transfers.expectedFiles?transfers.encodedBytes:asset.bytes;
  report?.({task:"pedestrians",loaded:2,total:3,bytes,transfers,detail:`Priprema za ${capacity} pešaka`});

  const getLook=(seed:number)=>{
    const look=api.getHumanAppearance(seed);
    const casual=look.outfit==="tshirt";
    const body:[HumansApi.HumanPart,Color][]=[
      ["skin",look.skin],["details",white],[look.outfit,look.shirt],[casual?"straight":"slim",look.trousers],
    ];
    if(casual)body.push(["arms",look.skin]);
    const groom:HumansApi.GroomingPart[]=[];
    if(look.haircut!=="bald")groom.push(look.haircut);
    if(look.beard)groom.push("beard");
    if(look.moustache)groom.push("moustache");
    const idleOffset=(Math.imul(seed,0x9e3779b1)>>>0)/0x100000000;
    return {...look,body,groom,scale:look.height/asset.height,idleOffset};
  };
  const appearances=new Map<number,ReturnType<typeof getLook>>();
  function appearance(seed:number){
    let look=appearances.get(seed);
    if(!look){look=getLook(seed);appearances.set(seed,look);}
    return look;
  }
  const limits=new Map<Part,number>();
  const knownPopulation=walkers.length===capacity;
  if(knownPopulation)for(const walker of walkers){
    const {body,groom}=appearance(walker.variant);
    for(const part of [...body.map(([name])=>name),...groom])limits.set(part,(limits.get(part)??0)+1);
  }
  type Slot={batch:Batch;count:number};
  type Frame={head:Float32Array;hand:number[];parts:Partial<Record<HumansApi.HumanPart|"skinArms",Slot>>};
  const slots:Slot[]=[];
  const shared=new Map<GeometryData,Slot>();
  async function make(part:Part|"skinArms",geometry:HumansApi.HumanGeometry,detailed=false,skinUvs?:Float32Array,colors?:Float32Array,vat?:HumanSurface["vat"]){
    const existing=vat?undefined:shared.get(geometry);
    if(existing)return existing;
    const populationLimit=knownPopulation?(part==="skinArms"?limits.get("arms")??0:limits.get(part)??0):capacity;
    const limit=detailed?Math.min(populationLimit,humanDetailCapacity):populationLimit;
    if(!limit||!active())return;
    const grooming=api.HUMAN_GROOMING.some(name=>name===part);
    const denim=part==="straight"||part==="slim";
    const haircut=geometry.uvs&&(part==="crop"||part==="swept")?api.HUMAN_GROOM_TEXTURES[part]:undefined;
    const fabric=geometry.uvs&&!grooming?(denim?api.HUMAN_MATERIAL_MAPS.denim:api.HUMAN_MATERIAL_MAPS.cotton):undefined;
    const isSkin=part==="skin"||part==="arms"||part==="skinArms";
    const skin=isSkin&&skinUvs?api.HUMAN_MATERIAL_MAPS.skin:undefined;
    const maps=skin??fabric;
    const roughness=skin?(part==="arms"?humanFinish.skinBodyMapped:humanFinish.skinMapped):isSkin?humanFinish.skinPlain:
      haircut?humanFinish.hairTextured:grooming?humanFinish.hair:part==="details"?
      (detailed?humanFinish.accessoriesNear:humanFinish.accessories):
      fabric?(denim?humanFinish.denimMapped:humanFinish.cottonMapped):humanFinish.fabricPlain;
    const uvs=skinUvs??geometry.uvs??(grooming?strandUvs(geometry.positions):undefined);
    const batch=await create({...geometry,uvs,colors:colors??geometry.colors},limit,
      {roughness,texture:haircut??maps?.color,finishTexture:maps?.finish,cutout:!!haircut,vat});
    if(!batch)return;
    const slot={batch,count:0};
    slots.push(slot);
    if(!vat)shared.set(geometry,slot);
    return slot;
  }

  const createVat=(api as unknown as {createHumanVatTexture?:NonNullable<HumanSurface["vat"]>["createTexture"]}).createHumanVatTexture;

  async function prepareFrames(model:HumansApi.HumanAsset,detailed=false){
    const poses=[...model.walk,...model.idle];
    const walkLen=model.walk.length;
    const idleLen=model.idle.length;
    const reference=model.idle[0].parts;
    const {colors,eyes}=finishDetails(reference.details,model.height);
    const skinUvs=detailed&&eyes?{
      skin:humanFaceUvs(reference.skin.positions,eyes),
      arms:humanFaceUvs(reference.arms.positions,eyes),
    }:undefined;
    // Pack all 36 poses into 1 GPU Vertex Animation Texture per body part (7 draw calls total,
    // silky-smooth continuous GPU interpolation for both close-up Studio and crowd pedestrians!).
    if(createVat){
      const vatParts:Frame["parts"]={};
      for(const part of api.HUMAN_BODY_PARTS){
        if(!detailed&&part==="arms")continue;
        const partPoses=poses.map(pose=>pose.parts[part]);
        const partColors=part==="details"?colors:undefined;
        const coordinates=part==="skin"||part==="arms"?skinUvs?.[part]:undefined;
        vatParts[part]=await make(part,partPoses[0],detailed,coordinates,partColors,{
          poses:partPoses,walkCount:walkLen,idleCount:idleLen,createTexture:createVat,
        });
      }
      if(!detailed&&poses[0].parts.skin&&poses[0].parts.arms){
        const mergedPoses=poses.map(pose=>mergeHumanGeometries(pose.parts.skin,pose.parts.arms));
        vatParts.skinArms=await make("skinArms",mergedPoses[0],false,undefined,undefined,{
          poses:mergedPoses,walkCount:walkLen,idleCount:idleLen,createTexture:createVat,
        });
      }
      if(!detailed)report?.({task:"pedestrians",loaded:3,total:3,detail:`GPU VAT animacija za ${capacity} pešaka`});
      return poses.map(pose=>({head:pose.head,hand:rightGrip(pose.parts.skin.positions),parts:vatParts}));
    }
    const frames:Frame[]=new Array(poses.length);
    const built=new Map<number,Frame>();
    for(const [index,pose] of poses.entries()){
      if(!active())return;
      const canonical=detailed?index:index<walkLen?Math.floor(index/2)*2:walkLen+Math.floor((index-walkLen)/3)*3;
      const reused=built.get(canonical);
      if(reused){frames[index]=reused;continue;}
      const parts:Frame["parts"]={};
      for(const part of api.HUMAN_BODY_PARTS){
        if(!detailed&&part==="arms")continue;
        const coordinates=part==="skin"||part==="arms"?skinUvs?.[part]:undefined;
        parts[part]=await make(part,pose.parts[part],detailed,coordinates,part==="details"?colors:undefined);
      }
      if(!detailed&&pose.parts.skin&&pose.parts.arms){
        parts.skinArms=await make("skinArms",mergeHumanGeometries(pose.parts.skin,pose.parts.arms),false);
      }
      const frame={head:pose.head,hand:rightGrip(pose.parts.skin.positions),parts};
      built.set(canonical,frame);
      frames[index]=frame;
      if(!detailed)report?.({task:"pedestrians",loaded:2+(index+1)/(poses.length+1),total:3,
        detail:`Priprema faza hoda i čekanja ${index+1}/${poses.length}`});
    }
    return frames;
  }
  const frames=await prepareFrames(asset);
  if(!frames)return;
  const grooming:Partial<Record<HumansApi.GroomingPart,Slot>>={};
  for(const part of api.HUMAN_GROOMING)grooming[part]=await make(part,asset.grooming[part]);
  const walkCount=asset.walk.length,idleCount=asset.idle.length;
  report?.({task:"pedestrians",done:true,detail:`${capacity} pešaka · jedan model · hod i čekanje`});
  type StudioGroom=Partial<Record<"crop"|"swept",Slot>>;
  let detailFrames:Frame[]|undefined,detailedCount=0,detailRequested=false;
  const studioGroom:StudioGroom={};
  const requestDetails=()=>{
    if(detailRequested||!active())return;
    detailRequested=true;
    void retryAsset(()=>api.getHumanDetailAsset()).then(async model=>{
      if(model.walk.length!==walkCount||model.idle.length!==idleCount||model.stride!==asset.stride)
        throw Error("The Studio and crowd motion are not synchronized");
      detailFrames=await prepareFrames(model,true);
      // Prepare textures in the background without blocking the new face/body.
      for(const part of ["crop","swept"] as const){
        if(!model.grooming[part].uvs)continue;
        try {studioGroom[part]=await make(part,model.grooming[part],true);}
        catch(error){if(active())console.warn("Obala Humans Studio hairstyle:",error);}
      }
    }).catch(error=>{if(active())console.warn("Obala Humans Studio detail:",error);});
  };

  const matrix=new Float32Array(16),headMatrix=new Float32Array(16);
  matrix[15]=headMatrix[15]=1;
  return {
    appearance,
    begin(){detailedCount=0;for(const slot of slots)slot.count=0;},
    draw(person:CapeWalker,floor:number,distanceSquared:number,seconds:number){
      const look=appearance(person.variant);
      const distance=person.walkMetres??person.gait*1.48/(2*Math.PI);
      const {scale,width}=look,x=scale*width,c=Math.cos(person.heading),s=Math.sin(person.heading);
      const phase=distance/(asset.stride*scale);
      const moving=person.moving??person.stage!=="waiting";
      const idlePhase=(seconds/asset.idleSeconds+look.idleOffset)%1;
      const walkFloat=((phase%1)+1)%1*walkCount;
      const idleFloat=idlePhase*idleCount;
      const rawWalk=Math.floor(walkFloat)%walkCount;
      const rawIdle=Math.floor(idleFloat)%idleCount;
      const frameIndex=moving?rawWalk:walkCount+rawIdle;
      const nextFrameIndex=moving?(rawWalk+1)%walkCount:walkCount+((rawIdle+1)%idleCount);
      const frameFrac=moving?walkFloat-Math.floor(walkFloat):idleFloat-Math.floor(idleFloat);
      if(distanceSquared<=humanDetailPreloadDistance**2)requestDetails();
      const detailed=detailFrames&&distanceSquared<=HUMAN_DETAIL_DISTANCE**2&&detailedCount<humanDetailCapacity;
      const activeFrames=detailed?detailFrames!:frames;
      const frame=activeFrames[frameIndex];
      const nextFrame=activeFrames[nextFrameIndex];
      if(detailed)detailedCount++;
      const vatAlpha=createVat?10+(moving?walkFloat:walkCount+idleFloat):1;
      matrix[0]=c*x;matrix[2]=-s*x;matrix[5]=scale;matrix[8]=s*scale;matrix[10]=c*scale;
      if(person.seatBlend)matrix[5]*=1-.21*person.seatBlend;
      matrix[12]=person.position[0];matrix[13]=floor;matrix[14]=person.position[2];
      if(person.grip)handPosition(person.grip,matrix,frame.hand);
      const casualMerged=!detailed&&look.outfit==="tshirt"&&!!frame.parts.skinArms;
      for(const [part,color] of look.body){
        if(casualMerged&&part==="arms")continue;
        const slot=casualMerged&&part==="skin"?frame.parts.skinArms:frame.parts[part];
        if(slot)write(slot.batch,slot.count++,matrix,vatAlpha!==1?[color[0],color[1],color[2],vatAlpha]:color);
      }
      if(!look.groom.length)return;
      const h0=frame.head,h1=nextFrame.head,t0=1-frameFrac,t1=frameFrac;
      for(let col=0;col<16;col+=4){
        const px=createVat?h0[col]*t0+h1[col]*t1:h0[col];
        const py=createVat?h0[col+1]*t0+h1[col+1]*t1:h0[col+1];
        const pz=createVat?h0[col+2]*t0+h1[col+2]*t1:h0[col+2];
        headMatrix[col]=matrix[0]*px+matrix[8]*pz;
        headMatrix[col+1]=matrix[5]*py;
        headMatrix[col+2]=matrix[2]*px+matrix[10]*pz;
      }
      headMatrix[12]+=matrix[12];headMatrix[13]+=matrix[13];headMatrix[14]+=matrix[14];
      for(const part of look.groom){
        if(distanceSquared>65**2&&(part==="beard"||part==="moustache"))continue;
        const styled=detailed&&(part==="crop"||part==="swept")?studioGroom[part]:undefined;
        const slot=styled??grooming[part];
        if(slot)write(slot.batch,slot.count++,headMatrix,look.hair);
      }
    },
    end(){for(const slot of slots)resize(slot.batch,slot.count);},
  };
}
