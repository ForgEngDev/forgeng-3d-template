import {doorAngle,streetJoinery,streetWindowProxies,wallLining,type TownEntryLeaf} from "./townJoinery.ts";
import {townFacades,landmarkFacades,buildTownSkins,balconyScreens} from "./townFacades.ts";
import {textureRole} from "../../src/scene/textures.ts";
import {exteriorMaterials} from "./exteriorMaterials.ts";
import {townEnvelope} from "./townEnvelope.ts";
import {towerCrown} from "./towerCrown.ts";
import {getBuildingsApi} from "./buildingsApiAdapter.ts";
import {isCrossOrRingForm,type BuildingForm,type FamilyId} from "../../src/scene/families.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {SiteModel,SiteSettings} from "../../src/scene/siteData.ts";
import type {XZ,V3} from "./contracts.ts";

export interface TownPart extends BuildingPart { finish?:string; face?:number; liningFace?:number; collisionOnly?:boolean; indoor?:boolean; windowOpening?:string; roomCode?:number; reveal?:{normal:number;depth:number}; curtainUV?:{bays:number;pitch:number;topBand:boolean}; glazedStorey?:[number,number]; contactMasks?:[outside:number,inside:number] }
export interface TownModel {
  opaqueStreetGlazing?:boolean;
  glassInMiddle?:boolean;
  envelope?:ReturnType<typeof townEnvelope>;
  entries?:TownEntryLeaf[];
  skins:(ReturnType<typeof buildTownSkins>["skins"][number] & {middle?:ReturnType<typeof wallLining>})[];
  family:FamilyId; facade:string; floors:number; entry:XZ; entryHeight:number; exit:XZ;
  width:number; depth:number; near:TownPart[]; far:TownPart[]; skyline:TownPart[];
}
type Spec = [FamilyId,number,string,BuildingForm,string];
const specs:Spec[]=[
  ["residential",4,"large","wide","sexkaitb"],
  ["residential",6,"family","u","vjqifhu"],
  ["residential",3,"family","l","uehgfgag"],
  ["office",7,"large","wide","vhjldck"],
  ["office",5,"family","l","uehgfgag"],
  ["tower",22,"large","stepped","vhjldck"],
  ["tower",15,"compact","l","vhjldck"],
  ["hotel",6,"large","stepped","vjqifhu"],
  ["theater",2,"compact","rectangle","vjqifhu"],
  ["house",2,"compact","rectangle","vjqifhu"],
  ["house",1,"family","l","uehgfgag"],
  ["tower",24,"large","stepped","sexkaitb"],
  ["tower",18,"family","rectangle","vjqifhu"],
  ["supertall",80,"compact","stepped","vhjldck"],
  ["industrial",1,"large","rectangle","vjqifhu"],
  ["university",3,"family","u","uehgfgag"],
  ["residential",2,"compact","rectangle","vjqifhu"],
  ["residential",5,"large","u","sexkaitb"],
  ["tower",44,"large","stepped","vhjldck"],
  ["tower",32,"family","rectangle","sexkaitb"],
  ["workshop",1,"family","rectangle","uehgfgag"],
  ["hotel",4,"compact","rectangle","sexkaitb"],
  ["warehouse",1,"compact","rectangle","vhjldck"],
  ["garageRow",1,"compact","rectangle","vjqifhu"],
  ["assembly",3,"compact","rectangle","vjqifhu"],
  ["office",4,"compact","rectangle","sexkaitb"],
  ["residential",6,"compact","rectangle","uehgfgag"],
  ["industrial",1,"compact","rectangle","sexkaitb"],
];
function townCatalog([family,floors,preset,form]:Spec,seed:number,entrance:Pick<SiteSettings,"courtyardEntrance"|"streetEntrance">={}){
  const {generateCatalog}=getBuildingsApi();
  return generateCatalog(preset,seed%100000,{family,floors,form,...entrance,
    institutionStyle:family==="assembly"?"classical":"expressive",basement:false,slope:0,clearance:350,attic:false,yard:false});
}

export function townModels(seed:number):TownModel[]{
  return specs.map((spec,index)=>compileTownModel(townCatalog(spec,seed+index),spec[4]));
}

export function townCourtResidences(seed:number):TownModel[]{
  return specs.flatMap((spec,index)=>{
    const [family,,preset,form,facade]=spec;
    if(family!=="residential"||preset==="large")return [];
    const court=form==="u",model=townCatalog(spec,seed+index,{courtyardEntrance:court,streetEntrance:!court});
    const doorWall=court?model.axesZ[1]:0;
    const closed=new Set<string>(),infill:BuildingPart[]=[];
    let entries=0;
    for(const wall of model.walls){
      if(!wall.exterior)continue;
      wall.openings=wall.openings.filter(opening=>{
        if(opening.type!=="door"||opening.level!==0||!opening.connects.includes("outside"))return true;
        const along=wall.axis==="x";
        if(along&&wall.at===doorWall){entries++;return true;}
        closed.add(opening.id);
        const u=(opening.offset+opening.width/2)/1000,v=wall.at/1000;
        infill.push({id:opening.id+":infill",kind:"wall",wallId:wall.id,group:"ground",level:0,variant:0,
          center:[(along?u:v)-model.width/2000,(opening.baseY??model.groundElevation/1000)+(opening.sill+opening.height/2)/1000,
            (along?v:u)-model.depth/2000],
          size:[(along?opening.width:wall.thickness)/1000,opening.height/1000,(along?wall.thickness:opening.width)/1000]});
        return false;
      });
    }
    if(entries!==1)throw Error("Garden Court residence needs exactly one garage-facing entrance");
    model.openings=model.openings.filter(opening=>!closed.has(opening.id));
    model.parts=model.parts.filter(part=>part.group!=="yard"&&!closed.has(part.openingId??"")).concat(infill);
    return [compileTownModel(model,facade)];
  });
}

export function compileTownModel(model:SiteModel,facade:string,{includeFoundation=false,includeBasement=false,catalogFacade=false,facadeTint=""}={}){
    const {familyProfile,generateJoinery}=getBuildingsApi();
    const family=familyProfile(model.family??"house").id,floors=model.floorCount??1;
    const {width,depth,groundElevation}=model, pitch=(model.profile?.pitch??3000)/1000;
    const walls=model.walls.filter(w=>w.exterior);
    const exterior=new Set(walls.map(w=>w.id));
    const partitions=new Set(model.walls.filter(w=>!w.exterior).map(w=>w.id));
    const indoorOpenings=new Set(model.openings.filter(o=>partitions.has(o.wallId)).map(o=>o.id));
    const roofId=exteriorMaterials(model.seed).roof;
    const near:TownPart[]=[], far:TownPart[]=[];
    const both=(p:TownPart)=>{near.push(p);far.push(p);};

    const elevations=townFacades(model,facade,catalogFacade,facadeTint);
    const weatherFaces=new Map<string,number>();
    for(const p of elevations)weatherFaces.set(p.id.slice(0,p.id.indexOf("/skin-")),p.face!);
    const domesticRoof=family==="house"||family==="attachedGarage";
    const flatDeck=!!model.massing?.length && family!=="theater" && !domesticRoof;
    for(const part of model.parts){
      if(part.kind==="terrain"||(!includeBasement&&part.group==="basement")||
        (!includeFoundation&&part.group==="foundation")||catalogFacade&&part.group==="yard")continue;
      const skin=textureRole(part,exterior)==="facade";
      const roof=part.kind==="roofing" && part.group==="roof" && !part.roofFinish && !part.shape;
      const p:TownPart={...part};
      if(((p.kind==="wall"||p.kind==="frame")&&p.wallId&&partitions.has(p.wallId)) ||
        (p.openingId&&indoorOpenings.has(p.openingId)) ||
        /^L-?\d+:lift\d+:/.test(p.id))p.indoor=true;
      if(roof && domesticRoof){p.finish="roof:"+roofId;p.tint="#ffffff";}
      if(skin){
        p.finish=facade;
        if(facade!=="plain")p.tint="#ffffff";
        else if(facadeTint)p.tint=facadeTint;
        if(p.wallId && !p.shape && !p.basis && !p.yaw && !p.shearYx)p.liningFace=weatherFaces.get(p.wallId);
      }
      const roofDeck=flatDeck && p.group==="roof" && p.id.startsWith("deck");
      if(roofDeck)p.tint="#707571";
      near.push(p);
      // The exterior model uses complete roof bays in place of the individual
      // slab panels and joints. Keeping both produces two depth values per roof.
      if(roofDeck||p.indoor)continue;
      if(p.group==="roof" || p.group==="terrace" && (p.kind==="floor" || p.id.includes(":rail1")) ||
        p.id.startsWith("institution:") || p.id.startsWith("civic-roof:") || p.id.includes(":balcony") && p.kind==="floor") far.push(p);
    }
    if(flatDeck){
      const roofs=new Map<string,NonNullable<typeof model.massing>[number]>();
      for(const bay of model.massing!){
        const key=bay.rect.x0+","+bay.rect.z0,prior=roofs.get(key);
        if(!prior||bay.top>prior.top)roofs.set(key,bay);
      }
      const slab=(model.profile?.slab??300)/1000;
      for(const [key,{rect:r,top}] of roofs)far.push({id:"weather-roof:"+key,kind:"roofing",variant:0,
        size:[(r.x1-r.x0)/1000,slab,(r.z1-r.z0)/1000],center:[(r.x0+r.x1-width)/2000,top/1000-slab/2,(r.z0+r.z1-depth)/2000],tint:"#707571"});
    }
    // Roof service equipment sits on a real top-floor bay, including on stepped towers.
    const top=model.massing?.filter(b=>Math.abs(b.top-(groundElevation+floors*pitch*1000))<1);
    if(top?.length && family!=="theater"){
      const r=top[Math.floor(top.length/2)].rect,x=(r.x0+r.x1-width)/2000,z=(r.z0+r.z1-depth)/2000;
      const y=groundElevation/1000+floors*pitch;
      both({id:"roof-services",kind:"frame",variant:0,center:[x,y+.55,z],size:[3.8,1.1,1.7],tint:"#686e6d",finish:"metal"});
      for(let i=0;i<3;i++) both({id:"vent-"+i,kind:"frame",variant:0,center:[x-1.1+i*1.1,y+1.13,z],size:[.83,.10,.83],shape:"roundColumn",tint:"#39464a"});
    }
    const joinery=generateJoinery(model);
    if(family==="supertall"){
      elevations.push(...landmarkFacades(model,joinery));
    }
    if(family==="hotel" || family==="residential" && floors>=6)elevations.push(...balconyScreens(near,family==="hotel"));
    const compiled=buildTownSkins(elevations,!catalogFacade&&(family==="tower"||family==="supertall"),model,facade);
    const {coarse}=compiled,skins:TownModel["skins"]=compiled.skins;
    const join=streetJoinery(joinery,elevations,catalogFacade && family==="tower");
    const proxies=streetWindowProxies(joinery,elevations);
    const windows=skins.find(s=>s.finish==="street-glazing");
    if(windows){windows.geometry=join.glazing;windows.middle=proxies.glazing;}
    const addClose=(finish:string,geometry:typeof join.glazing,middle?:typeof join.glazing)=>{
      if(geometry.indices.length || middle?.indices.length)skins.push({finish,geometry,middle,distant:undefined});
    };
    addClose("window-sashes",join.sashes,proxies.returns);
    addClose("interior-lining",wallLining(near));
    addClose("entry-leaves",join.doors);
    addClose("entry-glazing",join.entryGlass);
    // Broad weather panels also seal the walking collision at windows.
    near.push(...coarse,...join.colliders);far.push(...coarse);
    const publicDoors=joinery.openings.filter(o=>o.type==="door"&&o.exterior&&(o.level??0)===0&&o.connects.includes("outside"));
    const streetEntrance=model.settings.urbanGrid==="6x4"||model.settings.streetEntrance||isCrossOrRingForm(model.settings.form);
    const entrance=streetEntrance?publicDoors.find(o=>o.leaves.some(l=>Math.abs(l.along[0])>.5&&l.pivot[2]<0)):
      model.settings.courtyardEntrance?publicDoors.find(o=>o.leaves.some(l=>Math.abs(l.along[0])>.5)):publicDoors[0];
    if(!entrance?.leaves.length)throw Error("Nedostaje ulaz za "+family);
    const leaf=entrance.leaves[0],total=entrance.leaves.reduce((sum,p)=>sum+p.width,0);
    const entry:XZ=[0,0];
    // Route the footpath between both open leaves of double doors.
    for(const p of entrance.leaves){
      entry[0]+=(p.pivot[0]+p.along[0]*p.width/2)*p.width/total;
      entry[1]+=(p.pivot[2]+p.along[2]*p.width/2)*p.width/total;
    }
    if(entrance.leaves.length===1){
      const hingeClearance=.5*leaf.width*Math.cos(doorAngle(entrance));
      entry[0]+=hingeClearance*leaf.along[0];entry[1]+=hingeClearance*leaf.along[2];
    }
    const exit:XZ=model.settings.courtyardEntrance||streetEntrance?[0,-1]:
      Math.abs(leaf.along[0])>.5 ? [0,Math.sign(entry[1])] : [Math.sign(entry[0]),0];
    if(["residential","office","hotel","university","industrial","tower"].includes(family)){
      const lobby=family==="hotel"||family==="tower";
      const projection=lobby?1.95:1.15,span=Math.max(total+.8,lobby?4.6:2.75);
      const y=groundElevation/1000+leaf.height+.43;
      const awning=(id:string,across:number,depth:number,height:number,run:number,thick:number,reach:number,tint:string)=>{
        both({id:"entrance-canopy-"+id,kind:"frame",finish:"metal",variant:0,tint,
          center:[entry[0]+exit[1]*across+exit[0]*depth,y+height,entry[1]-exit[0]*across+exit[1]*depth],
          size:exit[0]?[reach,thick,run]:[run,thick,reach]});
      };
      awning("hood",0,projection/2,0,span,.13,projection,"#64706b");
      for(const side of [-1,1])awning("bracket"+side,side*(span/2-.26),projection*.25,-.11,.09,.13,projection*.63,"#424946");
    }
    const skyline:TownPart[]=[];
    const roofSilhouette=(p:TownPart)=>p.group==="roof" &&
      (p.kind==="roofing" || p.kind==="wall" || p.kind==="column");
    if(family==="supertall")skyline.push(...far.filter(p=>p.face || roofSilhouette(p)));
    else {
      skyline.push(...coarse,...far.filter(p=>(roofSilhouette(p) && !(flatDeck && p.kind==="roofing" && p.id.startsWith("deck"))) || p.id.startsWith("weather-roof:") || p.id.startsWith("entrance-canopy-") || p.id==="roof-services" || p.id.includes(":balcony")&&p.kind==="floor"));
      if(!elevations.length)skyline.push(...near.filter(p=>p.kind==="wall" && p.wallId && exterior.has(p.wallId)));
    }
    if(family==="tower"&&floors>=30){
      const crown=towerCrown(model);
      near.push(...crown);far.push(...crown);skyline.push(...crown);
    }
    return {skins,skyline,family,facade,floors,width:width/1000,depth:depth/1000,entry,entryHeight:groundElevation/1000,entries:join.entries,
      envelope:townEnvelope(model),exit,near,far};
}
