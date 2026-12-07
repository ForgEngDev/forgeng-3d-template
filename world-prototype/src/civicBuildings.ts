import plan from "../civic-cape-block-plan.json" with {type:"json"};
import {rgb} from "../../src/scene/materials.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {applyCivicFrontageGrades,civicParcelAccess,civicStreetView,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {invalidateBlockGround} from "./blockGround.ts";
import {blockArea,invalidatePeninsulaPlan} from "./peninsulaPlan.ts";
import {seedOf} from "./math.ts";
import type {TownModel,TownPart} from "./townArchitecture.ts";
import {townEntrance,type TownEntryLeaf} from "./townJoinery.ts";
import type {TownSite} from "./townPlan.ts";
import {windowUV} from "./windowAtlas.ts";
import {capeCivicParcels,capeCoreBlocks,capeCoreStreets,capeCrownBuildingPlots,capeSideBuildingPlots,capeWestBuildingPlots} from "./capeCoreStreets.ts";
import {capeCoreFootprint,capeCoreModel,capeCoreModelKey,placeCapeCoreModel} from "./capeCoreBuildings.ts";
import {sitePoint} from "./townPlan.ts";
import {applyCapeCoreBlock,applyCapeCorePerimeter} from "./capeCoreTerraces.ts";
import {applyCapeCrown} from "./capeCrown.ts";
import {applyCapeWestQuarter} from "./capeWestQuarter.ts";
import {applyCapeStationDistrict} from "./capeStationDistrict.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";
import {capeGardenCourtSite} from "./capeGardenCourts.ts";
import {segment} from "./math.ts";

type Style = "hall"|"library"|"brick"|"retail"|"office"|"apartments"|"workshop"|"hotel"|"market";
type Design = [TownModel["family"],Style,string,string,string];
const designs:Record<string,Design>={
  A1:["assembly","hall","civic-masonry","#c4b8a5","#4c5954"],
  A2:["university","library","civic-masonry","#d0c6b3","#576864"],
  B1:["office","brick","sexkaitb","#a37961","#d3bf9f"],
  B2:["office","retail","uehgfgag","#bc9b7b","#567367"],
  C1:["office","brick","vjqifhu","#c9b8a0","#847b69"],
  C2:["office","office","vhjldck","#a8b6b7","#46595e"],
  C3:["office","retail","sexkaitb","#b9846f","#355d56"],
  D1:["office","office","vjqifhu","#b8b1a4","#736458"],
  D2:["residential","apartments","sexkaitb","#b88470","#c5bab0"],
  E1:["workshop","workshop","uehgfgag","#a67d68","#3f534d"],
  E2:["residential","apartments","vjqifhu","#cbbd9f","#aea38f"],
  F1:["hotel","hotel","vjqifhu","#ccc5b1","#707e77"],
  F2:["office","retail","vjqifhu","#b9b6a0","#5b7363"],
  G1:["assembly","market","sexkaitb","#b1856e","#496a61"],
  G2:["residential","apartments","sexkaitb","#a58472","#a9b0a7"],
};

type Geometry=TownModel["skins"][number]["geometry"];
type Draft={positions:number[];normals:number[];uvs:number[];colors:number[];indices:number[]};
type SampleUV=(u:number,v:number)=>XZ;
const palette=new Map<string,number[]>();
function face(mesh:Draft,points:readonly V3[],normal:V3,tint:string,uvs:XZ[]){
  const first=mesh.positions.length/3;
  let color=palette.get(tint);
  if(!color){color=rgb(tint);palette.set(tint,color);}
  for(const [i,p] of points.entries()){
    mesh.positions.push(...p);mesh.normals.push(...normal);mesh.uvs.push(...uvs[i]);mesh.colors.push(...color,1);
  }
  const [a,b,c]=points;
  const u=b.map((v,i)=>v-a[i]),v=c.map((value,i)=>value-a[i]);
  const forward=normal[0]*(u[1]*v[2]-u[2]*v[1])+normal[1]*(u[2]*v[0]-u[0]*v[2])+normal[2]*(u[0]*v[1]-u[1]*v[0])>0;
  for(let i=1;i<points.length-1;i++)mesh.indices.push(first,first+(forward?i:i+1),first+(forward?i+1:i));
}
function pack(m:Draft):Geometry {
  return {positions:Float32Array.from(m.positions),normals:Float32Array.from(m.normals),uvs:Float32Array.from(m.uvs),
    colors:Float32Array.from(m.colors),indices:Uint32Array.from(m.indices)};
}

type Parcel=typeof plan.parcels[number];
function designSite(parcel:Parcel):{model:TownModel;site:Omit<TownSite,"model">}{
  const [family,style,facade,masonry,frame]=designs[parcel.id];
  const outline=parcel.footprintXZ as XZ[];
  const [x,z]=outline.reduce<XZ>(([x,z],[a,b])=>[x+a/4,z+b/4],[0,0]);
  const {publicPath:path,cornerLevels}=civicParcelAccess.get(parcel.id)!;
  const door=path.at(-1)!;
  const level=door[1],service=parcel.rearDoorXYZ[1]-level;
  const local=([x0,,z0]:number[]):XZ=>[x0-x,z0-z];
  const ring=outline.map(([a,b]):XZ=>[a-x,b-z]);
  const entry=local(door),exit=local(path[0]);
  const roof=parcel.groundStoreyM+(parcel.storeys-1)*parcel.upperStoreyM;
  const base=Math.min(level,parcel.rearDoorXYZ[1],...parcel.groundAtFootprintCornersM)-level-2.0;
  const colliders:TownPart[]=[];
  const entries:TownEntryLeaf[]=[];
  const footprint=blockArea(ring);

  function shell(detail:boolean){
    const meshes=new Map<string,Draft>();
    function mesh(finish:string){
      const buffer=meshes.get(finish);
      if(buffer)return buffer;
      const next={positions:[],normals:[],uvs:[],colors:[],indices:[]};
      meshes.set(finish,next);
      return next;
    }
    function cap(outline:XZ[],y:number,tint:string,sign=1){
      face(mesh("plain"),outline.map(([x,z])=>[x,y,z]),[0,sign,0],tint,outline);
    }
    for(let side=0;side<ring.length;side++){
      const a=ring[side],b=ring[(side+1)%ring.length];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
      const direction=Math.sign(dz*a[0]-dx*a[1]),nx=direction*dz,nz=-direction*dx;
      const front=side===0,rear=side===2;
      const pos=(u:number,y:number,out=0):V3=>[a[0]+dx*u+nx*out,y,a[1]+dz*u+nz*out];
      const doorways:{left:number;right:number;bottom:number;top:number}[]=[];
      function wall(left:number,right:number,low:number,high:number,finish:string,tint:string,out=0,uv?:SampleUV){
        if(right-left<.0001||high-low<.0001)return;
        const samples=[[left,low],[right,low],[right,high],[left,high]] as XZ[];
        face(mesh(finish),samples.map(([u,v])=>pos(u,v,out)),[nx,0,nz],tint,uv?[uv(-1,0),uv(1,0),uv(1,1),uv(-1,1)]:samples);
      }
      function flat(left:number,right:number,y:number,from:number,to:number,tint:string,sign=1){
        face(mesh("plain"),[pos(left,y,from),pos(right,y,from),pos(right,y,to),pos(left,y,to)],
          [0,sign,0],tint,[[left,from],[right,from],[right,to],[left,to]]);
      }
      function jamb(u:number,low:number,high:number,from:number,to:number,tint:string,sign:number){
        face(mesh("plain"),[pos(u,low,from),pos(u,low,to),pos(u,high,to),pos(u,high,from)],
          [dx*sign,0,dz*sign],tint,[[from,low],[to,low],[to,high],[from,high]]);
      }
      function projection(left:number,right:number,low:number,high:number,out:number,tint:string){
        wall(left,right,low,high,"plain",tint,out);
        flat(left,right,high,0,out,tint);
        flat(left,right,low,0,out,tint,-1);
        jamb(left,low,high,0,out,tint,-1);
        jamb(right,low,high,0,out,tint,1);
      }
      const roomUse=family==="residential"||family==="hotel"?0:family==="workshop"?2:1;
      function panes(left:number,right:number,low:number,high:number,id:string,mullion=false){
        const recess=detail?(style==="office"?.10:.24):0;
        const tint=style==="office"?"#a6bdc5":"#b5c7c6";
        const jambTint=style==="office"?frame:"#a59d8c";
        if(detail){
          flat(left,right,low,-recess,0,jambTint);
          flat(left,right,high,-recess,0,jambTint,-1);
          jamb(left,low,high,-recess,0,jambTint,1);
          jamb(right,low,high,-recess,0,jambTint,-1);
        }
        const key=parcel.id+"/"+side+"/"+id,room=roomUse*64+(seedOf(key,"occupied")>>>0)%64;
        wall(left,right,low,high,"street-glazing",tint,-recess,(u,v)=>windowUV(key,u,v,right-left,room));
        if(mullion&&detail){
          const middle=(left+right)/2;
          wall(middle-.035,middle+.035,low,high,"plain",frame,-recess+.012);
        }
      }
      function row(low:number,high:number,bays:{left:number;right:number;bottom:number;top:number;door?:boolean}[],finish=facade,tint=masonry){
        let start=0;
        for(const [i,bay] of bays.entries()){
          const {left,right,bottom,top,door}=bay;
          wall(start,left,low,high,finish,tint);
          wall(left,right,low,bottom,finish,tint);
          wall(left,right,top,high,finish,tint);
          if(door){
            if(detail)doorways.push({left,right,bottom,top});
          }else panes(left,right,bottom,top,low.toFixed(3)+"/"+i,right-left>2.2);
          if(detail&&!door&&style!=="office")
            projection(left-.065,right+.065,bottom-.075,bottom,.085,style==="brick"?"#ac9a83":frame);
          start=right;
        }
        wall(start,length,low,high,finish,tint);
      }
      const serviceBase=front?0:Math.min(0,service);
      const plinth=style==="hall"||style==="library"?"#8d8477":"#685d53";
      wall(0,length,base,serviceBase,facade,plinth);
      if(!front&&service<-.8){
        // The walk-out level follows the rear service court. On a steep lot
        // it reads as a lower storey with its own openings and masonry rhythm.
        const lower=[];
        if(rear){
          lower.push({left:length/2-1.35,right:length/2+1.35,bottom:service,top:Math.min(-.14,service+2.50),door:true});
          if(service< -2.15)for(const at of [.16,.30,.70,.84]){
            const c=length*at,w=Math.min(.85,length*.047);
            lower.push({left:c-w,right:c+w,bottom:service+.84,top:Math.min(-.32,service+2.25),door:false});
          }
          lower.sort((a,b)=>a.left-b.left);
        }
        row(serviceBase,0,lower,facade,masonry);
      }else if(!front&&!rear)wall(0,length,serviceBase,0,facade,plinth);

      const broad=style==="office"||style==="retail"||style==="market"||style==="library";
      const rhythm=style==="office"?2.65:style==="workshop"?4.6:style==="market"?4.8:style==="hotel"?2.8:style==="hall"?4.1:3.55;
      const count=Math.max(3,2*Math.round((length/rhythm-1)/2)+1),bayWidth=length/count;
      for(let floor=0;floor<parcel.storeys;floor++){
        const low=floor===0?0:parcel.groundStoreyM+(floor-1)*parcel.upperStoreyM;
        const high=floor===0?parcel.groundStoreyM:low+parcel.upperStoreyM;
        const bays=[];
        for(let bay=0;bay<count;bay++){
          const center=(bay+.5)*bayWidth,central=bay===(count-1)/2;
          const door=floor===0&&central&&(front||rear&&service>=-.8);
          const store=floor===0&&(front||style==="market")&&(style==="market"||style==="retail"||style==="workshop"||style==="hotel");
          if(floor===0&&rear&&!door&&service<-.8&&style!=="office")continue;
          const ratio=door?(style==="hall"?.72:.76):store?.86:style==="office"?.83:broad?.71:.51;
          const w=bayWidth*ratio/2;
          if(door&&rear){
            bays.push({left:center-w,right:center+w,bottom:service,top:Math.min(high-.38,service+2.55),door});
            continue;
          }
          const sill=store?.30:style==="office"?.46:floorsill(style);
          const sidewalkAt=(u:number)=>cornerLevels[side]+(cornerLevels[(side+1)%4]-cornerLevels[side])*u/length-level;
          const atGrade=floor===0?Math.max(0,sidewalkAt(center-w),sidewalkAt(center+w)):0;
          const bottom=door?low:low+sill+atGrade;
          const top=high-(store?.74:style==="office"?.40:floor===0?.96:.58);
          if(top>bottom+.20)bays.push({left:center-w,right:center+w,bottom,top,door});
          if(floor>0&&style==="apartments"&&(front||rear)&&bay%3!==1){
            projection(center-w-.29,center+w+.29,low+.2,low+.38,.88,"#bab5a6");
            wall(center-w-.29,center+w+.29,low+.38,low+1.26,"plain","#8c9a91",.86);
            if(detail)projection(center-w-.29,center+w+.29,low+1.25,low+1.31,.90,frame);
          }
        }
        row(floor===0&&rear&&service>=-.8?serviceBase:low,high,bays);
        if(detail&&(style==="hall"||style==="library")){
          projection(.02,length-.02,high-.07,high-.032,.022,"#a79e8e");
        }
        if(front&&style==="hall"){
          for(let bay=1;bay<count;bay++){
            const u=bay*bayWidth;
            projection(u-.24,u+.24,low+.02,high-.02,floor===0?.34:.24,"#d4c9b5");
          }
        }else if(front&&(style==="hotel"||style==="library")&&detail){
          for(let bay=1;bay<count;bay++){
            const u=bay*bayWidth;
            projection(u-.108,u+.108,low+.03,high-.03,.22,frame);
          }
        }
        if(floor===0&&(front||style==="retail"||style==="market")){
          const wide=style==="market"||style==="retail";
          const span=wide?length*.40:Math.min(4.2,length*.21);
          projection(length/2-span,length/2+span,high-.66,high-.42,style==="hall"?1.30:1.02,frame);
        }
      }

      const crown=style==="hall"?.64:style==="market"?.40:.28;
      wall(0,length,roof,roof+.85,"plain",style==="market"?frame:masonry);
      projection(.02,length-.02,roof+.84,roof+.84+crown,style==="hall"?.30:.12,style==="office"?frame:"#bfb7a6");
      if(detail){
        function solid(left:number,right:number,bottom:number,top:number){
          if(right-left<.01||top-bottom<.01)return;
          colliders.push({id:parcel.id+"/wall-"+side+"-"+colliders.length,kind:"wall",variant:0,
            center:pos((left+right)/2,(bottom+top)/2,-.055),size:[right-left,top-bottom,.32],
            yaw:Math.atan2(dz,dx),collisionOnly:true});
        }
        let start=0;
        for(const [index,{left,right,bottom,top}] of doorways.sort((a,b)=>a.left-b.left).entries()){
          solid(start,left,base,roof+.85);
          solid(left,right,base,bottom);
          solid(left,right,top,roof+.85);
          const entry=townEntrance(parcel.id+"/"+side+"/"+index,pos(left,bottom,-.035),[dx,0,dz],
            [-nx,0,-nz],right-left,top-bottom,true);
          entries.push(...entry.entries);colliders.push(...entry.colliders);
          start=right;
        }
        solid(start,length,base,roof+.85);
      }
    }
    cap(ring,roof+.025,"#626863");
    const market=style==="market";
    const plant=ring.map(([x,z]):XZ=>[x*(market?.84:.56),z*(market?.84:.55)]);
    const plantHeight=market?1.5:style==="hall"?1.65:style==="office"?2.20:.98;
    const top=roof+plantHeight;
    if(!market)cap(plant,top,"#868e87");
    for(const [i,a] of plant.entries()){
      const b=plant[(i+1)%plant.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const sign=Math.sign(dz*a[0]-dx*a[1]);
      face(mesh("plain"),[[a[0],roof,a[1]],[b[0],roof,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]],
        [sign*dz/len,0,-sign*dx/len],style==="office"?frame:"#a19c8f",[[0,0],[len,0],[len,plantHeight],[0,plantHeight]]);
    }
    if(market){
      // A low gabled metal roof follows the length of the market shed.
      const corners=plant.map(([x,z]):V3=>[x,top,z]);
      const peak=(a:V3,b:V3):V3=>[(a[0]+b[0])/2,top+2.5,(a[2]+b[2])/2];
      const [a,b,c,d]=corners,front=peak(a,b),back=peak(c,d);
      for(const [points,up] of [[[a,front,back,d],true],[[b,c,back,front],true],
        [[a,b,front],false],[[c,d,back],false]] as const){
        const [p,q,r]=points,u=q.map((v,i)=>v-p[i]),v=r.map((n,i)=>n-p[i]);
        const raw:V3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        const dir=up?Math.sign(raw[1]):Math.sign(raw[0]*p[0]+raw[2]*p[2]),len=Math.hypot(...raw);
        const normal=raw.map(n=>n*dir/len) as V3;
        face(mesh("plain"),points,normal,up?"#657973":"#a39e8e",points.map(([x,,z])=>[x,z]));
      }
    }
    return meshes;
  }
  const fine=shell(true),distance=shell(false);
  const skins:TownModel["skins"]=Array.from(fine,([finish,mesh])=>{
    const geometry=pack(mesh);
    return {finish,geometry,distant:finish===facade?geometry:pack(distance.get(finish)!)};
  });
  const span=(axis:0|1)=>Math.max(...ring.map(p=>p[axis]))-Math.min(...ring.map(p=>p[axis]));
  const model:TownModel={family,facade,floors:parcel.storeys,entry,entryHeight:0,exit,opaqueStreetGlazing:true,
    width:span(0),depth:span(1),skins,near:colliders,far:[],skyline:[],entries,
    envelope:{plates:[ring],footprint,grossFloorArea:footprint*parcel.storeys,dwellings:0}};
  return {model,site:{origin:[x,level,z],yaw:0,civicParcel:parcel.id}};
}

function floorsill(style:Style){
  return style==="apartments"?.63:style==="hall"?.95:.83;
}

const civicModel=(parcel:Parcel)=>capeCoreModel(parcel.id)??designSite(parcel).model;
export function civicBuildingModels(){
  const unique=new Map<string,TownModel>();
  for(const parcel of capeCivicParcels){
    const key=capeCoreModelKey(parcel.id)??parcel.id;
    if(!unique.has(key))unique.set(key,civicModel(parcel));
  }
  return [...unique.values()];
}
export function civicBuildingFootprints(world:World){
  const region=world.region;
  return region?.sites.flatMap(site=>{
    if(!site.civicParcel)return [];
    const model=region.models[site.model];
    if(capeGardenCourtSite(site)&&model.envelope?.plates.length)
      return model.envelope.plates.map(plate=>plate.map(p=>sitePoint(site,...p)));
    return capeCoreModelKey(site.civicParcel)||capeCrownBuildingPlots.has(site.civicParcel)||
      capeWestBuildingPlots.has(site.civicParcel)||capeSideBuildingPlots.has(site.civicParcel)||capeGardenCourtSite(site)?
      [capeCoreFootprint(site,model)]:
      (model.envelope?.plates??[]).map(plate=>plate.map(p=>sitePoint(site,...p)));
  })??[];
}
export function civicBuildingView(world:World,id:string):{point:V3;ahead:V3}|undefined{
  const region=world.region,index=region?.sites.findIndex(site=>site.civicParcel===id)??-1;
  if(!region||index<0)return;
  if(id==="A1")return {point:[5773.4,55.78,322.8],ahead:[5769.0,61.4,351.4]};
  const road=capeCoreStreets.find(r=>r.id===region.sites[index].frontStreet);
  if(!road)return civicStreetView(id);
  const [door,curb]=region.walks[index],[a,b]=road.points;
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]),run=Math.hypot(curb[0]-door[0],curb[2]-door[2]);
  const along=2.6,back=run-.15;
  const x=door[0]+back*(curb[0]-door[0])/run+along*(b[0]-a[0])/length;
  const z=door[2]+back*(curb[2]-door[2])/run+along*(b[2]-a[2])/length;
  return {point:[x,segment(x,z,a,b).height+CAPE_WALK_LIFT,z],ahead:[door[0],door[1]+2.5,door[2]]};
}

export function applyCivicBuildings(world:World){
  if(!hasCivicInfrastructure(world))return;
  applyCivicFrontageGrades(world);
  const region=world.region!;
  if(region.civicBuildingsPrepared)return;
  const start=region.sites.length,walks:V3[][]=[];
  region.capeCoreAprons=[];
  region.capeCoreBeds=[];
  const coreModels=new Map<string,number>(),coreSites=new Map<string,ReturnType<typeof placeCapeCoreModel>[]>();
  for(const parcel of capeCivicParcels){
    const key=capeCoreModelKey(parcel.id);
    if(key){
      let index=coreModels.get(key);
      if(index===undefined){
        const model=capeCoreModel(parcel.id)!;
        index=region.models.push(model)-1;
        coreModels.set(key,index);
      }
      const placement=placeCapeCoreModel(parcel.id,region.models[index]);
      const {site,door,sidewalk}=placement;
      region.sites.push({...site,model:index});
      walks.push([door,sidewalk]);
      const block=parcel.id[0],sites=coreSites.get(block)??[];
      sites.push(placement);
      coreSites.set(block,sites);
    }else{
      const design=designSite(parcel);
      region.sites.push({...design.site,model:region.models.length});
      region.models.push(design.model);
      walks.push(civicParcelAccess.get(parcel.id)!.publicPath.slice().reverse());
    }
  }
  for(const block of capeCoreBlocks)applyCapeCoreBlock(world,block,coreSites.get(block.id)!);
  walks.push(...applyCapeCrown(world));
  walks.push(...applyCapeWestQuarter(world));
  applyCapeCorePerimeter(world);
  walks.push(...applyCapeStationDistrict(world));
  region.walks.splice(start,0,...walks);
  region.civicBuildingsPrepared=true;
  invalidatePeninsulaPlan(region);
  invalidateBlockGround(region);
}
