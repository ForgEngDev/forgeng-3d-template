import {airportControlTower,airportDimensions,airportHangar,airportTerminal,type AirportBox} from "./airportArchitecture.ts";
import type {ArchitecturalFamily} from "./architecturalFamilies.ts";
import {partMatrix,type BuildingPart,type PartGroup,type Vec3} from "./buildingData.ts";
import {coastalVilla} from "./coastalVillaData.ts";
import {familyProfile} from "./families.ts";
import {ferryShelter,marketStall} from "./marketStructures.ts";
import {addCapeStationHall,addStreetStationHall,platformShelter,streetStationRoof} from "./railStationArchitecture.ts";
import {marketHall,sportsHall,stadiumArchitecture,type ArchitectureBox} from "./sportsArchitecture.ts";
import type {SiteModel,SiteSettings} from "./siteData.ts";

function architectureParts(family:ArchitecturalFamily,preset:string,seed:number){
  if(family==="coastalVilla"){
    const {shell,detail}=coastalVilla(seed);
    return [...shell,...detail];
  }
  const parts:BuildingPart[]=[],usedIds=new Set<string>();
  const box:ArchitectureBox=(name,kind,x,z,y,size,options)=>{
    const id=usedIds.has(name)?name+":"+parts.length:name;
    usedIds.add(id);
    parts.push({id,kind,variant:0,center:[x,y,z],size,...options});
  };
  const band=(id:string,kind:BuildingPart["kind"],a:[number,number],b:[number,number],width:number,bottom:number,top:number,tint:string)=>{
    box(id,kind,(a[0]+b[0])/2,(a[1]+b[1])/2,(top+bottom)/2,
      [Math.hypot(b[0]-a[0],b[1]-a[1]),top-bottom,width],
      {tint,yaw:Math.atan2(b[1]-a[1],b[0]-a[0])});
  };
  const compact=preset==="compact";
  switch(family){
    case "sportsArena":
    case "aquaticCentre":
      sportsHall(family==="aquaticCentre",box,0,0,0);
      break;
    case "stadium":
      stadiumArchitecture((id,kind,x,z,y,size,options)=>box(id,kind,x,z,y-20,size,options));
      box("pitch","paving",605,-499.5,-.06,[62,.12,101],{tint:"#56804d"});
      break;
    case "marketHall":
      marketHall((id,kind,x,z,y,size,options)=>box(id,kind,x,z,y-21.50,size,options));
      break;
    case "airportTerminal":
    case "airportHangar":
    case "controlTower": {
      const major=!compact||family==="controlTower";
      const dimensions=airportDimensions(major,preset==="family"?650:1050);
      const airportBox:AirportBox=(id,x,z,y,size,tint,kind)=>box(id,kind,x,z,y,size,{tint});
      if(family==="airportTerminal")airportTerminal(airportBox,dimensions,major);
      if(family==="airportHangar")airportHangar(airportBox,dimensions,major);
      if(family==="controlTower")airportControlTower(airportBox,dimensions);
      break;
    }
    case "railStation": {
      const hall={
        at:(u:number,v:number):[number,number]=>[u,v],
        floor:()=>0,yaw:0,
        part:(id:string,x:number,y:number,z:number,size:Vec3,tint:string,yaw=0)=>
          box(id,id.includes("roof")?"roofing":"frame",x,z,y,size,{tint,yaw}),
        beam:(id:string,a:[number,number],b:[number,number],width:number,bottom:number,top:number,tint:string)=>
          band(id,"wall",a,b,width,bottom,top,tint),
        sign:()=>{}, // Text and route numbers are assigned at the station site.
      };
      if(compact){
        addStreetStationHall(hall,"Station");
        streetStationRoof((u0,u1,v,y0,y1,width,thickness)=>
          box("hall-roof","roofing",(u0+u1)/2,v,(y0+y1-thickness)/2,[u1-u0,thickness,width],{tint:"#3c505b",shearYx:(y1-y0)/(u1-u0)}));
      }else addCapeStationHall(hall);
      break;
    }
    case "railShelter":
      platformShelter(!compact,(kind,u0,u1,v,width,top,bottom)=>
        band(kind,kind,[u0,v],[u1,v],width,bottom,top,kind==="roofing"?"#52636d":"#33454a"));
      break;
    case "ferryShelter":
      ferryShelter((id,x,y,z,size,tint)=>box(id,id==="shelter-roof"?"roofing":id==="column"?"column":"frame",x,z,y,size,{tint}),compact?5.5:9,0);
      break;
    case "marketStall": {
      const colors=["#b35540","#428879","#bc8733"];
      marketStall((id,x,y,z,size,tint)=>box(id,id==="awning"?"roofing":"frame",x,z,y,size,{tint}),0,1,colors[seed%colors.length]);
      break;
    }
  }
  return parts;
}

/** Place the shared architectural parts in a standalone site with an exterior approach. */
export function generateArchitecturalSite(family:ArchitecturalFamily,preset:string,seed:number,settings:SiteSettings):SiteModel {
  const f=familyProfile(family);
  if(!["compact","family","large"].includes(preset)||!Number.isInteger(seed)||seed<0||seed>999999)
    throw new Error("Neispravan gabarit ili varijanta.");
  if(!Number.isFinite(settings.slope)||Math.abs(settings.slope)>20||!Number.isFinite(settings.clearance)||settings.clearance<350||settings.clearance>1000)
    throw new Error("Neispravan teren.");
  if(settings.form&&settings.form!=="rectangle"&&settings.form!=="auto")throw new Error("Nepoznat raspored");

  const design=architectureParts(family,preset,seed);
  const extents=design.map(part=>{
    const m=partMatrix(part,0);
    return [0,1,2].map(axis=>(Math.abs(m[axis])+Math.abs(m[axis+4])+Math.abs(m[axis+8]))/2);
  });
  const low=(axis:0|1|2)=>Math.min(...design.map((p,i)=>p.center[axis]-extents[i][axis]));
  const high=(axis:0|1|2)=>Math.max(...design.map((p,i)=>p.center[axis]+extents[i][axis]));
  const width=Math.ceil((high(0)-low(0))*1000),depth=Math.ceil((high(2)-low(2))*1000);
  const centreX=(high(0)+low(0))/2,centreZ=(high(2)+low(2))/2;
  const access=2400,pad=settings.yard?2000:0;
  const siteWidth=width+2*(access+pad),siteDepth=depth+2*(access+pad);
  const terrainMax=siteWidth/2*Math.abs(settings.slope)/100,terrainMin=-terrainMax;
  const groundElevation=terrainMax+settings.clearance,ground=groundElevation/1000;
  const baseDepth=Math.max(.35-low(1),(groundElevation-terrainMin)/1000+.25);
  const parts=design.map((part):BuildingPart=>{
    const level=f.floors===2&&part.center[1]>=3.55?1:0;
    const group:PartGroup=part.kind==="roofing"?"roof":part.kind==="foundation"?"foundation":level?"upper":"ground";
    return {...part,level,group,cutawayHidden:part.kind==="roofing",
      center:[part.center[0]-centreX,part.center[1]+ground,part.center[2]-centreZ]};
  });
  const apron={x0:-access-pad,x1:width+access+pad,z0:-access-pad,z1:depth+access+pad};
  parts.push({id:"preview-grade",kind:"terrain",group:"terrain",variant:0,tint:"#718571",shearYx:-settings.slope/100,
    center:[0,-1,0],size:[(siteWidth+2000)/1000,2,(siteDepth+2000)/1000]});
  parts.push({id:"preview-plinth",kind:"foundation",group:"foundation",variant:0,tint:"#b4afa1",
    center:[0,ground-.04-baseDepth/2,0],size:[siteWidth/1000,baseDepth,siteDepth/1000]});
  const axesX=[0,width],axesZ=[0,depth],footprint={x0:0,x1:width,z0:0,z1:depth};
  const emptyRect={x0:0,x1:0,z0:0,z1:0};
  const plan={presetId:preset,seed,width,depth,axesX,axesZ,rooms:[],walls:[],openings:[]};
  const storeys=Array.from({length:f.floors},(_,level)=>({
    name:level===0?"Prizemlje":`${level}. sprat`,elevation:level*f.pitch,
    model:{...plan,parts:parts.filter(p=>p.level===level).map(p=>({...p,center:[p.center[0],p.center[1]-ground-level*f.pitch/1000+.35,p.center[2]] as Vec3}))},
  }));
  return {...plan,storeys,parts,footprint,apron:[apron],stairOpening:emptyRect,stairOpenings:[],terrace:emptyRect,circulation:[],
    height:groundElevation+Math.ceil(high(1)*1000),minY:(ground-.04-baseDepth)*1000,terrainMin,terrainMax,groundElevation,
    family,floorCount:f.floors,profile:{pitch:f.pitch,frame:f.frame,slab:f.slab,partition:f.partition},
    walkStart:[0,ground+.02,-depth/2000-1.1],
    settings:{...settings,family,floors:f.floors,form:"rectangle",attic:false,basement:false,basementFloors:0}};
}
