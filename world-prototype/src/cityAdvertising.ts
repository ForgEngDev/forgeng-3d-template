import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {isCapeSurveyedPlot} from "./capeCoreTerraces.ts";
import {VIDEO_SQUARE_PARCELS} from "./cityVideoScreens.ts";
import {CAPE_WALK_LIFT,cityWalkWidth} from "./cityPavement.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {seedOf} from "./math.ts";
import type {SignPanel} from "./motorwaySign.ts";
import type {Terrain} from "./terrain.ts";
import {sitePoint} from "./townPlan.ts";

export interface CityAdvertising {
  panels:SignPanel[];
  frames:BuildingPart[];
}

const FRAME_TINT="#222830";
const BRACKET_TINT="#38414a";

function signYaw(nx:number,nz:number){
  return Math.atan2(-nx,nz);
}

/** Generate tasteful metropolitan signage in the city center (Cape Core):
 * - Ground-floor storefront fascia signs above shop windows
 * - Framed facade billboards on mid/high-rise commercial towers
 * - Double-sided vertical corner blade signs
 * - Free-standing sidewalk Citylight / MUPI totems along wide boulevards */
export function cityAdvertising(
  world:World,
  walkSurface?:(x:number,z:number)=>number,
  terrain?:Pick<Terrain,"surface">,
):CityAdvertising{
  const region=world.region;
  if(!region?.models.length)return {panels:[],frames:[]};
  const panels:SignPanel[]=[],frames:BuildingPart[]=[];
  const {sites,models,roads,trees}=region;

  const pushFramedSign=(
    id:string,
    center:V3,
    w:number,
    h:number,
    nx:number,
    nz:number,
    signFace:SignPanel["signFace"],
    depth=.12,
    border=.11,
  )=>{
    const yaw=signYaw(nx,nz);
    panels.push({id:id+"-face",kind:"frame",variant:0,center,size:[w,h,depth],yaw,tint:FRAME_TINT,signFace});
    // Slim dark anthracite backing frame seated just behind the face.
    const backOffset=depth*.45;
    frames.push({
      id:id+"-frame",kind:"frame",variant:0,
      center:[center[0]-nx*backOffset,center[1],center[2]-nz*backOffset],
      size:[w+border*2,h+border*2,depth*.85],yaw,tint:FRAME_TINT,
    });
  };

  for(const [i,site] of sites.entries()){
    if(!site.civicParcel||!isCapeSurveyedPlot(site.civicParcel))continue;
    const model=models[site.model];
    if(!model)continue;
    const hSeed=seedOf(world.settings.seed,"city-ad-"+site.civicParcel+"-"+i);
    const exLen=Math.hypot(model.exit[0],model.exit[1])||1;
    const ex=model.exit[0]/exLen,ez=model.exit[1]/exLen;
    // Local tangent along the front wall
    const tx=-ez,tz=ex;
    const halfDepth=Math.abs(ex)*model.width*.5+Math.abs(ez)*model.depth*.5;
    const halfWidth=Math.abs(ez)*model.width*.5+Math.abs(ex)*model.depth*.5;
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    const toWorldDir=(lx:number,lz:number):XZ=>[c*lx-s*lz,s*lx+c*lz];
    const [fnx,fnz]=toWorldDir(ex,ez);
    const sillY=site.origin[1]+model.entryHeight;

    // 1. Storefront fascia signs cleanly proud of the spandrel above ground-floor awnings
    const shopCount=halfWidth>=13?3:halfWidth>=8?2:1;
    const shopOffsets=shopCount===3?[-halfWidth*.58,0,halfWidth*.58]:shopCount===2?[-halfWidth*.45,halfWidth*.45]:[0];
    for(const [k,along] of shopOffsets.entries()){
      // Skip placing a shop sign directly above the main lobby door on tall towers
      if(along===0&&model.floors>=16)continue;
      const [wx,wz]=sitePoint(site,ex*(halfDepth+.38)+tx*along,ez*(halfDepth+.38)+tz*along);
      const shopW=Math.min(4.4,Math.max(3.0,halfWidth*.38));
      const shopId=(hSeed+k*5)%12;
      pushFramedSign(
        `city-shop-${i}-${k}`,
        [wx,sillY+3.62,wz],
        shopW,.82,fnx,fnz,
        {kind:"shopSign",id:shopId},
        .12,.07,
      );
    }

    // 2. Large framed billboards on mid/high-rise buildings (skip Times Square LED video screen buildings)
    if(!VIDEO_SQUARE_PARCELS.has(site.civicParcel)&&model.floors>=4&&model.floors<=6&&(hSeed%7)<3){
      // Rooftop parapet billboard with twin steel legs on 4-6 floor commercial blocks
      const boardW=Math.min(6.8,Math.max(4.8,halfWidth*.65));
      const boardH=boardW*.49;
      const roofY=sillY+model.floors*3.5+1.15;
      const [wx,wz]=sitePoint(site,ex*(halfDepth-.65),ez*(halfDepth-.65));
      pushFramedSign(
        `city-bb-roof-${i}`,
        [wx,roofY+boardH*.5,wz],
        boardW,boardH,fnx,fnz,
        {kind:"billboard",id:(hSeed>>4)%12},
        .16,.15,
      );
      const yaw=signYaw(fnx,fnz),rx=Math.cos(yaw),rz=Math.sin(yaw);
      for(const leg of [-boardW*.34,boardW*.34]){
        frames.push({
          id:`city-bb-roof-${i}-leg-${leg>0?1:0}`,kind:"frame",variant:0,
          center:[wx+rx*leg-fnx*.12,roofY-.45,wz+rz*leg-fnz*.12],
          size:[.18,1.5,.18],yaw,tint:BRACKET_TINT,
        });
      }
    }else if(!VIDEO_SQUARE_PARCELS.has(site.civicParcel)&&model.floors>=7&&(hSeed%10)<5){
      const boardW=Math.min(6.4,Math.max(4.6,halfWidth*.60));
      const boardH=boardW*.49;
      const tier=model.floors>=16?11.2:7.6;
      const sideChoice=(hSeed>>3)%3;
      if(sideChoice===0){
        // Front facade podium billboard, offset cleanly to one side
        const shift=(hSeed&1?1:-1)*Math.min(halfWidth-boardW*.5-1.2,halfWidth*.36);
        const [wx,wz]=sitePoint(site,ex*(halfDepth+.40)+tx*shift,ez*(halfDepth+.40)+tz*shift);
        pushFramedSign(
          `city-bb-front-${i}`,
          [wx,sillY+tier,wz],
          boardW,boardH,fnx,fnz,
          {kind:"billboard",id:(hSeed>>4)%12},
          .14,.14,
        );
      }else{
        // Side facade corner billboard visible from the cross-street / avenue approach
        const sideSign=sideChoice===1?1:-1;
        const [snx,snz]=toWorldDir(tx*sideSign,tz*sideSign);
        const sideHalfDepth=halfWidth,sideHalfWidth=halfDepth;
        if(sideHalfWidth>=6){
          const sbW=Math.min(6.2,Math.max(4.4,sideHalfWidth*.58));
          const sbH=sbW*.49;
          const alongFront=sideHalfWidth-sbW*.5-1.4;
          const [wx,wz]=sitePoint(site,tx*sideSign*(sideHalfDepth+.40)+ex*alongFront,tz*sideSign*(sideHalfDepth+.40)+ez*alongFront);
          pushFramedSign(
            `city-bb-side-${i}`,
            [wx,sillY+tier,wz],
            sbW,sbH,snx,snz,
            {kind:"billboard",id:(hSeed>>5)%12},
            .14,.14,
          );
        }
      }
    }

    // 3. Double-sided vertical corner blade signs on ~35% of Cape Core buildings
    if(model.floors>=5&&(hSeed%11)<4){
      const cornerSign=(hSeed>>2)&1?1:-1;
      const bladeW=1.12,bladeH=2.55;
      const reach=halfDepth+bladeW*.5+.40;
      const edgeU=cornerSign*(halfWidth-.55);
      const [wx,wz]=sitePoint(site,ex*reach+tx*edgeU,ez*reach+tz*edgeU);
      // Blade faces sideways along the avenue so pedestrians approaching from either direction read it
      const [bnx,bnz]=toWorldDir(tx*cornerSign,tz*cornerSign);
      const yaw=signYaw(bnx,bnz);
      const bladeY=sillY+6.1;
      panels.push({
        id:`city-blade-${i}-face`,kind:"frame",variant:0,
        center:[wx,bladeY,wz],size:[bladeW,bladeH,.14],yaw,tint:FRAME_TINT,
        signFace:{kind:"citylight",id:(hSeed>>6)%8},
      });
      // Twin dark-steel mounting brackets anchoring the blade to the corner wall
      const [bx,bz]=sitePoint(site,ex*(halfDepth+.24)+tx*edgeU,ez*(halfDepth+.24)+tz*edgeU);
      for(const dy of [-bladeH*.34,bladeH*.34]){
        frames.push({
          id:`city-blade-${i}-arm-${dy>0?1:0}`,kind:"frame",variant:0,
          center:[bx,bladeY+dy,bz],size:[.54,.09,.09],yaw:Math.atan2(fnz,fnx),tint:BRACKET_TINT,
        });
      }
    }
  }

  // 4. Free-standing sidewalk Citylight / MUPI totems along wide Cape Core boulevards
  const placedTotems:XZ[]=[];
  const treeNear=(x:number,z:number)=>trees.some(([tx,tz])=>(tx-x)**2+(tz-z)**2<7.5);
  const totemNear=(x:number,z:number)=>placedTotems.some(([px,pz])=>(px-x)**2+(pz-z)**2<28*28);
  for(const [rIdx,road] of roads.entries()){
    if(!road.id.startsWith("cape-core-")||road.points.length!==2||road.bridges?.length||road.tunnels?.length)continue;
    const walkW=cityWalkWidth(road);
    if(walkW<3.0)continue;
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    if(len<42)continue;
    const ux=dx/len,uz=dz/len;
    const rSeed=seedOf(world.settings.seed,"citylight-"+road.id+"-"+rIdx);
    const stations=len>=88?[len*.30,len*.70]:[len*.50];
    for(const [sIdx,st] of stations.entries()){
      const side=((rSeed+sIdx)&1)?1:-1;
      const nx=-uz*side,nz=ux*side;
      // Place cleanly in the outer street-furniture band of the sidewalk (0.85 m back from curb)
      const offset=road.width*.5+.92;
      const x=a[0]+ux*st+nx*offset,z=a[2]+uz*st+nz*offset;
      if(treeNear(x,z)||totemNear(x,z))continue;
      const groundY=(walkSurface?.(x,z)||0)||(terrain?terrain.surface(x,z)+CAPE_WALK_LIFT:a[1]+(b[1]-a[1])*(st/len)+CAPE_WALK_LIFT);
      if(!groundY||groundY<world.settings.water+.5)continue;
      placedTotems.push([x,z]);
      // Face along the sidewalk direction so approaching pedestrians & drivers see the poster
      const yaw=signYaw(ux,uz);
      const pw=1.22,ph=1.78,pedestalH=.52,frameW=pw+.16,frameH=ph+.16;
      const boxCenterY=groundY+pedestalH+frameH*.5;
      // Pedestal + dark anthracite outer casing
      const rx=Math.cos(yaw),rz=Math.sin(yaw);
      frames.push(
        {id:`citylight-${rIdx}-${sIdx}-base`,kind:"frame",variant:0,
          center:[x,groundY+pedestalH*.5-.05,z],size:[.46,pedestalH+.10,.22],yaw,tint:FRAME_TINT},
        {id:`citylight-${rIdx}-${sIdx}-top`,kind:"frame",variant:0,
          center:[x,boxCenterY+frameH*.5-.04,z],size:[frameW,.08,.22],yaw,tint:FRAME_TINT},
        {id:`citylight-${rIdx}-${sIdx}-bot`,kind:"frame",variant:0,
          center:[x,boxCenterY-frameH*.5+.04,z],size:[frameW,.08,.22],yaw,tint:FRAME_TINT},
        {id:`citylight-${rIdx}-${sIdx}-left`,kind:"frame",variant:0,
          center:[x+rx*(frameW*.5-.04),boxCenterY,z+rz*(frameW*.5-.04)],size:[.08,frameH,.22],yaw,tint:FRAME_TINT},
        {id:`citylight-${rIdx}-${sIdx}-right`,kind:"frame",variant:0,
          center:[x-rx*(frameW*.5-.04),boxCenterY,z-rz*(frameW*.5-.04)],size:[.08,frameH,.22],yaw,tint:FRAME_TINT},
      );
      panels.push({
        id:`citylight-${rIdx}-${sIdx}-face`,kind:"frame",variant:0,
        center:[x,boxCenterY,z],size:[pw,ph,.14],yaw,tint:FRAME_TINT,
        signFace:{kind:"citylight",id:(rSeed+sIdx*3)%8},
      });
    }
  }
  return {panels,frames};
}
