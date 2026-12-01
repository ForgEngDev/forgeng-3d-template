import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3,World,XZ} from "./contracts.ts";
import type {RailStation} from "./islandRail.ts";
import {offset,unit,xz} from "./islandRailAlignment.ts";
import {regionalTrackOffset,viaductSoffitDepth} from "./regionalRailTrack.ts";
import {civicStreetView,hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {inside} from "./math.ts";
import type {SignPanel} from "./motorwaySign.ts";
import {ribbonPolygons} from "./roadRibbon.ts";
import {addCapeStationHall} from "./capeStationHall.ts";
import {capeHallAt,capeHallAxis,capeHallLevel,capeParking} from "./capeStationParking.ts";
import type {Bore} from "./highwayStructures.ts";

type Stop={point:V3;name:string};
type PublicLift={id:string;name:string;shaft:XZ;stops:[Stop,Stop];yaw:number};
type Slab={outline:XZ[];y:number;plane?:{origin:XZ;gradient:XZ};cut?:boolean;covered?:boolean};
const stone="#c1b7a6",steel="#33454a",glass="#8ba9af",trim="#1d615d";
const farLiftAlong=11.5,crossingAlong=12.75;
export const civicPlatformOpenings = {near:[-19,14],far:[-19,farLiftAlong]};
export const capeGroundCirculation = {mainEntrance:-6.55,passage:11.5};

function facilities(station:RailStation){
  const lifts:PublicLift[]=[],parts:BuildingPart[]=[],slabs:Slab[]=[],shaftCuts:XZ[][]=[];
  const passageCuts:Bore[]=[];
  const result={lifts,parts,slabs,shaftCuts,passageCuts};
  const p=xz(station.point),dir=station.direction;
  const stationPoint=(u:number,v:number):XZ=>offset(p,dir,u,station.side*v);
  const platform=station.platform[1],bridge=platform+6.35,street=station.access[1];
  const far=-2*regionalTrackOffset;
  const point=([x,z]:XZ,y:number):V3=>[x,y,z];
  function part(id:string,x:number,y:number,z:number,size:V3,tint:string,rotation=0){
    parts.push({id:station.id+"-civic-"+id,center:[x,y,z],size,variant:0,kind:"frame",tint,yaw:rotation});
  }
  function sign(label:string,detail:string,position:XZ,y:number,yaw:number,size:V3){
    const panel:SignPanel={id:station.id+"-sign-"+label,kind:"frame",variant:0,center:point(position,y),
      yaw,size,tint:trim,signFace:{kind:"station",label,detail}};
    parts.push(panel);
  }
  function beam(id:string,a:XZ,b:XZ,width:number,bottom:number,top:number,tint:string){
    part(id,(a[0]+b[0])/2,(top+bottom)/2,(a[1]+b[1])/2,
      [Math.hypot(b[0]-a[0],b[1]-a[1]),top-bottom,width],tint,Math.atan2(b[1]-a[1],b[0]-a[0]));
  }
  function deck(a:XZ,b:XZ,width:number,y:number,thickness=.26,tint=stone,cut=false,covered=false){
    const yaw=Math.atan2(b[1]-a[1],b[0]-a[0]),dx=-Math.sin(yaw)*width/2,dz=Math.cos(yaw)*width/2;
    const ex=.045*Math.cos(yaw),ez=.045*Math.sin(yaw);
    slabs.push({y,cut,covered,outline:[[a[0]+dx-ex,a[1]+dz-ez],[b[0]+dx+ex,b[1]+dz+ez],
      [b[0]-dx+ex,b[1]-dz+ez],[a[0]-dx-ex,a[1]-dz-ez]]});
    beam("walk",a,b,width,y-thickness,y,tint);
  }
  function paving(path:V3[],width:number,id:string,tint:string){
    let index=0;
    ribbonPolygons(path,width,false,0,outline=>{
      const a=path[index],b=path[++index],heights=[a[1],a[1],b[1],b[1]];
      for(const [i,j,k] of [[0,1,2],[0,2,3]]){
        const [p,q,r]=[outline[i],outline[j],outline[k]];
        const ux=q[0]-p[0],uz=q[1]-p[1],vx=r[0]-p[0],vz=r[1]-p[1],det=ux*vz-vx*uz;
        if(Math.abs(det)<1e-6)continue;
        const du=heights[j]-heights[i],dv=heights[k]-heights[i],thickness=.34;
        const gradient:XZ=[(du*vz-dv*uz)/det,(dv*ux-du*vx)/det];
        slabs.push({outline:[p,q,r],y:heights[i],plane:{origin:p,gradient}});
        parts.push({id:station.id+"-civic-"+id,kind:"paving",variant:0,shape:"triFloor",
          center:[(p[0]+q[0]+r[0])/3,(heights[i]+heights[j]+heights[k])/3-thickness/2,(p[1]+q[1]+r[1])/3],
          size:[1,thickness,1],basis:det>0?[ux,uz,vx,vz]:[vx,vz,ux,uz],slopeXZ:gradient,tint});
      }
    });
  }
  function pier([x,z]:XZ,top:number){
    const bottom=station.footings.reduce((lowest,foot)=>Math.min(lowest,foot[1]),street)-1;
    if(top>bottom)part("pier",x,(top+bottom)/2,z,[.82,top-bottom,.82],stone);
  }
  function lift(id:string,name:string,shaft:XZ,landing:XZ,low:number,high:number,a:string,b:string,underground=false){
    const yaw=Math.atan2(landing[1]-shaft[1],landing[0]-shaft[0])-Math.PI/2;
    const [x,z]=shaft;
    const at=(u:number,v:number):XZ=>[x+Math.cos(yaw)*u-Math.sin(yaw)*v,z+Math.sin(yaw)*u+Math.cos(yaw)*v];
    const base=low-.65,roof=high+2.92;
    lifts.push({id:station.id==="cape"?id:station.id+"-"+id,name,shaft,yaw,
      stops:[{point:point(landing,low),name:a},{point:point(landing,high),name:b}]});
    shaftCuts.push([at(-1.29,-1.2),at(1.29,-1.2),at(1.29,1.18),at(-1.29,1.18)]);
    for(const u of [-1.22,1.22])for(const v of [-1.12,1.12]){
      const [cx,cz]=at(u,v);
      part(id+"-column",cx,(base+roof)/2,cz,[.15,roof-base,.15],steel,yaw);
    }
    part(id+"-roof",x,roof,z,[2.62,.22,2.5],steel,yaw);
    part(id+"-base",x,base,z,[2.62,1.0,2.5],stone,yaw);
    pier(shaft,base-.49);
    beam(id+"-shaft-back",at(-1.22,-1.12),at(1.22,-1.12),.12,base,roof,glass);
    beam(id+"-shaft-side",at(-1.22,-1.12),at(-1.22,1.12),.12,base,roof,glass);
    beam(id+"-shaft-side",at(1.22,-1.12),at(1.22,1.12),.12,base,roof,glass);
    for(const y of [low,high]){
      const door=at(0,1.18),marker=at(0,1.27);
      // The cabin transfers from a level landing. A fixed shaft gate keeps the
      // open shaft out of the walkable world, including while the car is away.
      const reach=Math.hypot(landing[0]-x,landing[1]-z);
      const covered=underground&&y===low;
      const sharedDeck=covered||y===street&&(id==="cape-street"||id==="cape-street-far");
      deck(door,at(0,reach+.17),2.65,sharedDeck?y-.026:y,.26,stone,false,covered);
      for(const u of [-1.25,1.25]){
        const opening=station.transfer&&id!=="street"?.48:.08;
        beam(id+"-landing-rail",at(u,1.18),at(u,reach-opening),.11,y,y+1.05,steel);
      }
      beam(id+"-gate",at(-1.21,1.18),at(1.21,1.18),.12,y,y+1.08,steel);
      part(id+"-call",marker[0],y+1.24,marker[1],[.29,.22,.09],trim,yaw);
      sign(name,y===low?a:b,at(0,1.265),y+2.65,yaw,[2.22,.55,.06]);
    }
  }

  if(station.id!=="cape"){
    if(station.streetHall){
      const yaw=Math.atan2(dir[1],dir[0]),floor=street;
      for(const u of [-12.12,-3.88]){
        beam("hall-plinth",stationPoint(u,9.78),stationPoint(u,14.25),.27,floor-.16,floor+.85,stone);
        beam("hall-windows",stationPoint(u,9.78),stationPoint(u,14.25),.13,floor+.85,floor+2.56,glass);
        beam("hall-lintel",stationPoint(u,9.78),stationPoint(u,14.25),.26,floor+2.56,floor+3.32,stone);
        for(const v of [9.79,11.28,12.77,14.25]){
          const [x,z]=stationPoint(u,v);
          part("hall-post",x,floor+1.58,z,[.21,3.35,.19],steel,yaw);
        }
      }
      for(const v of [9.78,14.25]){
        for(const [a,b] of [[-12.12,-9.78],[-6.22,-3.88]]){
          beam("hall-front-base",stationPoint(a,v),stationPoint(b,v),.23,floor-.16,floor+.76,stone);
          beam("hall-front-window",stationPoint(a,v),stationPoint(b,v),.14,floor+.76,floor+2.58,glass);
        }
        beam("hall-front-beam",stationPoint(-12.24,v),stationPoint(-3.76,v),.28,floor+2.58,floor+3.31,stone);
        sign(station.name,station.routeCode??"RB3",stationPoint(-8,v+(v<12?-.19:.19)),floor+2.94,yaw,[3.58,.58,.06]);
      }
      beam("ticket-counter",stationPoint(-11.68,11.40),stationPoint(-10.42,11.40),.54,floor+.42,floor+1.02,trim);
      beam("station-bench",stationPoint(-5.45,12.12),stationPoint(-4.08,12.12),.47,floor+.32,floor+.49,steel);
      return result;
    }
    if(station.parentStation){
      const yaw=Math.atan2(dir[1],dir[0]);
      sign("Platform 4","RB4 · Lower Terrace",stationPoint(5.5,5.05),platform+2.65,yaw,[3.45,.74,.07]);
      return result;
    }
    const u=14,door=stationPoint(u,5.45),shaft=stationPoint(u,station.id==="north-gate"?7.95:8.25);
    if(Math.abs(street-platform)>.28){
      if(street<platform)lift("street","Station Lift",shaft,door,street,platform,"Entrance","Platform 1");
      else lift("street","Station Lift",shaft,door,platform,street,"Platform 1","Entrance");
    }
    const walkOffset=station.id==="north-gate"?9.54:10.50;
    const approach=stationPoint(u,walkOffset),edge=stationPoint(u,5.5);
    // Separate the concourse finish from the stair landing where the two
    // walking surfaces overlap at Lower Terrace.
    const walkingLevel=station.routeCode==="RB4"?street-.035:street;
    deck(xz(station.access),stationPoint(-8,walkOffset),2.4,walkingLevel);
    deck(stationPoint(-8,walkOffset),approach,2.4,walkingLevel);
    // Approach the low landing beside the tower, leaving the shaft closed.
    deck(approach,stationPoint(u+2.2,walkOffset),2.4,walkingLevel);
    deck(stationPoint(u+2.2,walkOffset),stationPoint(u+2.2,5.05),2.15,walkingLevel);
    deck(stationPoint(u+2.2,5.05),edge,2.25,walkingLevel);
    deck(edge,stationPoint(u,3.6),2.45,platform);
    for(const q of [approach,stationPoint(3,walkOffset),stationPoint(-8,walkOffset)])pier(q,street-.28);
    const entry=station.approach?.[0]??station.access;
    const branchCode=station.transfer?.code??"RB3";
    const gate=xz(entry),routes=station.platformLink?"R1 / RB3 / RB4":station.transfer?"R1 / "+branchCode:station.routeCode??"RB3";
    const yaw=Math.atan2(dir[1],dir[0]);
    const walk=station.approach?unit(gate,xz(station.approach[1])):dir;
    const portal=offset(gate,walk,1.5);
    sign(station.name,routes,portal,entry[1]+3.05,Math.atan2(walk[1],walk[0])+Math.PI/2,[5.2,.83,.08]);
    for(const side of [-1,1]){
      const [x,z]=offset(portal,walk,0,side*2.43);
      part("entry-column",x,entry[1]+1.4,z,[.16,3.6,.16],steel,yaw);
    }
    sign("Platform 1",station.transfer?"R1":station.routeCode??"RB3",stationPoint(6,4.95),platform+2.61,yaw,[2.9,.63,.07]);
    if(station.platformLink)
      sign("Platform 4","RB4 · Lower Terrace",stationPoint(station.platformLink.along,6.25),platform+2.65,yaw,[2.53,.61,.07]);
    if(station.transfer){
      const lane=2.95,near=stationPoint(-19.3,lane),opposite=stationPoint(-19.3,far-lane);
      lift("near","Platform 1 Lift",stationPoint(-22.7,lane),near,platform,bridge,"Platform 1","Footbridge");
      lift("far","Platforms 2 / 3 Lift",stationPoint(-22.7,far-lane),opposite,platform,bridge,"Platforms 2 / 3","Footbridge");
      deck(near,opposite,2.75,bridge);
      beam("footbridge-roof",near,opposite,3.20,bridge+2.49,bridge+2.72,steel);
      for(const end of [-20.61,-17.99])
        beam("footbridge-rail",stationPoint(end,lane),stationPoint(end,far-lane),.14,bridge,bridge+1.12,steel);
      sign("Platform 2 · R1","Platform 3 · "+branchCode,stationPoint(4,far-3.62),platform+2.68,yaw,[3.05,.77,.07]);
    }
    return result;
  }

  const at=capeHallAt,tile="#c2b8a7",floor=capeHallLevel;
  const hallYaw=Math.atan2(capeHallAxis[1],capeHallAxis[0]);
  // The hall and quay meet at their sill. Separate overlapping finish
  // surfaces by 18 mm to prevent distant depth flicker.
  deck(at(6,0),at(28,0),30,floor+(station.groundPlatforms?.018:0),.48,tile,true);
  // The graded forecourt meets the front of the hall at the threshold.
  // Retain its foundation where the back still meets the lower hillside.
  for(const v of [-14.75,14.75])
    beam("hall-foundation",at(6.05,v),at(27.95,v),.43,floor-6.4,floor-.33,"#81786d");
  for(const u of [6.21,27.79])
    beam("hall-foundation",at(u,-14.74),at(u,14.74),.43,floor-6.4,floor-.33,"#81786d");
  for(const [i,{label,detail,point:base,yaw}] of capeParking.signs.entries()){
    const [x,y,z]=base;
    part("parking-signpost-"+i,x,y+.94,z,[.12,2.12,.12],steel,yaw);
    sign(label,detail,[x,z],y+2.06,yaw,[2.65,.63,.075]);
  }
  addCapeStationHall({at,floor:()=>floor,yaw:hallYaw,part,beam,
    sign:(label,detail,p,y,yaw,width)=>sign(label,detail,p,y,yaw,[width,width*.22,.08])});

  if(station.groundPlatforms){
    const {mainEntrance,passage:u}=capeGroundCirculation;
    const lower=platform-5.2,roof=station.point[1]-viaductSoffitDepth-.08;
    const west=far-6.96,east=6.96,half=2.14;
    const railYaw=Math.atan2(dir[1],dir[0]);
    const passagePoint=(v:number)=>stationPoint(u,v);
    const [x,z]=passagePoint((west+east)/2);
    const outline=[stationPoint(u-half-.11,west-.21),stationPoint(u+half+.11,west-.21),
      stationPoint(u+half+.11,east+.21),stationPoint(u-half-.11,east+.21)];
    passageCuts.push({outline,x,z,gx:0,gz:0,floor:lower-.12,roof:roof-.23});
    deck(passagePoint(west),passagePoint(east),2*half,lower,.32,tile,false,true);
    beam("passage-ceiling",passagePoint(west),passagePoint(east),2*half+.24,roof-.25,roof,"#e0d8c8");
    for(const side of [-1,1]){
      const wall=(v:number)=>stationPoint(u+side*half,v);
      beam("passage-wall",wall(west),wall(east),.24,lower-.38,roof,"#ddd8cc");
      beam("passage-base-trim",wall(west),wall(east),.27,lower+.1,lower+.7,"#888f8a");
      for(const v of [west,east])
        beam("passage-jamb",stationPoint(u+side*1.29,v),wall(v),.28,lower-.38,roof,"#d5c8b6");
    }
    for(const v of [west+2.7,(west+east)/2,east-2.7]){
      const q=passagePoint(v);
      part("passage-luminaire",q[0],roof-.29,q[1],[1.12,.075,.22],"#f8eee0",railYaw);
    }
    for(const [id,label,shaft,landing,edge] of [
      ["cape-platform-2","Platform 2",far-8.25,far-5.6,far-5.29],
      ["cape-platform-1","Platform 1",8.25,5.6,5.29]
    ] as const){
      lift(id,label+" Lift",passagePoint(shaft),passagePoint(landing),
        lower,platform,"Underpass",label,true);
      deck(passagePoint(landing),passagePoint(edge),2.86,platform,.32,tile,true);
    }
    const front=stationPoint(mainEntrance,far-4.05);
    beam("level-entrance-canopy",at(28.24,0),front,5.12,platform+3.16,platform+3.42,steel);
    sign("Platform 2","R1  ·  Platform 1 via underpass",front,platform+2.76,railYaw+Math.PI,[4.35,.51,.07]);
    sign("Platform 1","R1  ·  Regional Rail",stationPoint(u,3.96),platform+2.65,railYaw+Math.PI,[3.15,.51,.07]);
    return result;
  }

  lift("cape-street","Platform 1 Lift",stationPoint(14,8.25),stationPoint(14,5.6),street,platform,"Concourse","Platform 1");
  deck(stationPoint(14,3.7),stationPoint(14,5.65),2.85,platform);
  for(const [id,v1,v2,name] of [
    ["cape-near",6.85,4.15,"Platform 1"],["cape-far",far-6.85,far-4.15,"Platform 2"]] as const){
    lift(id,name+" Lift",stationPoint(-19,v1),stationPoint(-19,v2),platform,bridge,name,"Footbridge");
  }
  const near=stationPoint(-19,4.15),opposite=stationPoint(-19,far-4.15);
  deck(near,opposite,2.85,bridge);
  beam("bridge-roof",near,opposite,3.15,bridge+2.49,bridge+2.70,steel);
  for(const u of [-20.38,-17.62]){
    beam("bridge-balustrade",stationPoint(u,4.15),stationPoint(u,far-4.15),.14,bridge,bridge+1.12,steel);
  }

  // Keep the transfer corridor below the railway, with its own lift straight
  // to each platform. The upper bridge remains useful for changing platforms.
  lift("cape-street-far","Platform 2 Lift",stationPoint(farLiftAlong,far-8.25),
    stationPoint(farLiftAlong,far-5.6),street,platform,"Concourse","Platform 2");
  deck(stationPoint(farLiftAlong,far-3.55),stationPoint(farLiftAlong,far-5.7),2.85,platform);
  const west=stationPoint(crossingAlong,far-5.75),east=stationPoint(crossingAlong,5.75);
  const transfer=stationPoint(farLiftAlong,far-3.35);
  const rearTurn=at(32.5,0);
  const rear=[point(at(28,0),floor),point(rearTurn,floor),point(transfer,street+.035)];
  paving(rear,4.8,"concourse-approach",tile);
  const galleryRoofTop=street+4.02;
  beam("gallery-entrance-roof",at(28.08,0),rearTurn,5.10,galleryRoofTop-.23,galleryRoofTop,"#3d494b");
  beam("gallery-roof",offset(rearTurn,unit(rearTurn,transfer),-2.55),transfer,5.08,
    galleryRoofTop-.27,galleryRoofTop-.035,"#3d494b");
  // The approach slopes gently over the hillside. Keep the edge guarded as it
  // clears the slope, leaving the concourse doorway and the landings open.
  const rampAxis=unit(rearTurn,transfer),rampLength=Math.hypot(transfer[0]-rearTurn[0],transfer[1]-rearTurn[1]);
  const rampGrade=(rear[2][1]-rear[1][1])/rampLength;
  for(const side of [-1,1]){
    const lateral=side*2.28;
    const from=offset(rearTurn,rampAxis,2.5,lateral),to=offset(rearTurn,rampAxis,rampLength-2.95,lateral);
    const span=rampLength-5.45,fromY=rear[1][1]+2.5*rampGrade;
    const yaw=Math.atan2(rampAxis[1],rampAxis[0]);
    for(const height of [.36,1.04]){
      const [x,z]=offset(from,rampAxis,span/2);
      parts.push({id:station.id+"-civic-concourse-rail",kind:"frame",variant:0,center:[x,fromY+span/2*rampGrade+height,z],
        size:[span,.093,.095],tint:steel,yaw,shearYx:rampGrade});
    }
    for(let d=0;d<=span;d+=span/5){
      const [x,z]=offset(from,rampAxis,d);
      part("concourse-railing-post",x,fromY+d*rampGrade+.50,z,[.095,1.10,.095],steel,yaw);
    }
    for(const d of [0,span*.5,span]){
      const [x,z]=offset(from,rampAxis,d),base=fromY+d*rampGrade,top=galleryRoofTop-.23;
      part("gallery-column",x,(base+top)/2,z,[.20,top-base,.20],steel,yaw);
    }
  }
  deck(west,east,6,street,.42,tile,true);
  beam("transfer-roof",west,east,6.38,street+3.82,street+4.10,"#3d494b");
  // Keep the southwest entrance and the two landing thresholds open.
  for(const [u,from,to] of [[15.62,far-5.6,5.6],[9.88,far-.1,5.6]]){
    beam("transfer-wall",stationPoint(u,from),stationPoint(u,to),.25,street-.41,street+1.05,stone);
    for(let v=from+.45;v<to-.18;v+=3.6){
      const p=stationPoint(u,v);
      part("transfer-column",p[0],street+2.40,p[1],[.25,2.85,.25],steel,Math.atan2(dir[1],dir[0]));
    }
  }
  for(const q of [rearTurn,offset(rearTurn,rampAxis,rampLength/2),west,east])
    pier(q,street-.43);
  const transverseYaw=Math.atan2(dir[1],dir[0]);
  const gallerySignYaw=Math.atan2(rampAxis[1],rampAxis[0])+Math.PI/2;
  sign("Platforms 1 & 2","R1  ·  Regional Rail",offset(transfer,rampAxis,-2.85),
    street+3.28,gallerySignYaw,[3.7,.64,.07]);
  sign("City Exit","Cape Station Hall",stationPoint(crossingAlong+.42,far+.05),
    street+3.24,transverseYaw,[3.3,.61,.07]);
  return result;
}

const cache=new WeakMap<NonNullable<NonNullable<World["region"]>["islandRail"]>,ReturnType<typeof facilities>>();
const isBranchStation=(s:RailStation)=>!!(s.transfer||s.approach||s.parentStation);
export function civicFacilities(world:World|undefined){
  const rail=world?.region?.islandRail;if(!rail)return;
  let result=cache.get(rail);
  if(!result){
    const plans=rail.stations.filter(s=>isBranchStation(s)||s.id==="cape"&&hasCivicInfrastructure(world)).map(facilities);
    if(!plans.length)return;
    result={lifts:plans.flatMap(p=>p.lifts),parts:plans.flatMap(p=>p.parts),
      slabs:plans.flatMap(p=>p.slabs),shaftCuts:plans.flatMap(p=>p.shaftCuts),
      passageCuts:plans.flatMap(p=>p.passageCuts)};
    cache.set(rail,result);
  }
  return result;
}
export function applyCivicFacilities(world:World){
  const facility=civicFacilities(world);
  if(!facility)return;
  const region=world.region!;
  for(const station of region.islandRail!.stations){
    const cape=station.id==="cape"&&hasCivicInfrastructure(world);
    const gardenParts=(p:BuildingPart)=>p.id.startsWith("cape-civic-garden-")||p.id==="cape-sign-Garden Lift"
      ||p.id==="cape-civic-walk"&&Math.hypot(p.center[0]-6111,p.center[2]-259)<5
      ||p.id==="cape-civic-pier"&&Math.hypot(p.center[0]-6111,p.center[2]-259)<5;
    if(cape&&region.furniture.some(gardenParts))region.furniture=region.furniture.filter(p=>!gardenParts(p));
    const legacyForecourt=cape&&region.furniture.some(p=>p.id==="cape-civic-forecourt-retaining-wall");
    if((station.civicHall&&!legacyForecourt)||(!isBranchStation(station)&&!cape))continue;
    if(cape)station.civicHall=true;
    const prefix=station.id+"-",owned=(p:BuildingPart)=>p.id.startsWith(prefix+"civic-")||p.id.startsWith(prefix+"sign-");
    if(legacyForecourt)region.furniture=region.furniture.filter(p=>!owned(p));
    if(!region.furniture.some(p=>p.id===prefix+"civic-walk"||p.id.startsWith(prefix+"sign-")))
      region.furniture.push(...facility.parts.filter(owned));
  }
}

export function civicFacilityFloor(facility:ReturnType<typeof civicFacilities>,x:number,z:number,feet:number){
  if(!facility)return;
  let best:number|undefined,delta=.6;
  for(const slab of facility.slabs){
    const y=civicSlabHeight(slab,x,z),gap=Math.abs(feet-y);
    if(gap<delta&&inside([x,z],slab.outline)){delta=gap;best=y;}
  }
  return best;
}
export function civicSlabHeight(slab:Slab,x:number,z:number){
  const plane=slab.plane;
  return plane?slab.y+plane.gradient[0]*(x-plane.origin[0])+plane.gradient[1]*(z-plane.origin[1]):slab.y;
}
export function civicFacilityView(facility:ReturnType<typeof civicFacilities>,id:"civic-garden"|"civic-station"){
  if(!facility)return;
  if(id==="civic-garden")return civicStreetView("D2");
  return capeParking.approach;
}

export function cabinParts(lift:PublicLift,y:number):BuildingPart[]{
  const [x,z]=lift.shaft,c=Math.cos(lift.yaw),s=Math.sin(lift.yaw);
  const piece=(u:number,h:number,v:number,size:V3,tint:string):BuildingPart=>({
    id:lift.id+"-car",kind:"frame",center:[x+c*u-s*v,y+h,z+s*u+c*v],size,tint,yaw:lift.yaw,variant:0,
  });
  return [
    piece(0,-.075,0,[2.18,.15,2.0],stone),
    piece(0,2.39,0,[2.22,.12,2.04],steel),
    piece(0,1.16,-.96,[2.18,2.34,.09],glass),
    piece(-1.05,1.16,0,[.075,2.34,1.99],glass),
    piece(1.05,1.16,0,[.075,2.34,1.99],glass),
    piece(0,.50,.96,[2.18,1.04,.09],trim),
  ];
}

export class CivicLiftTravel {
  readonly lifts:PublicLift[];
  private readonly cars:Map<string,number>;
  private trip?:{lift:PublicLift;end:number;from:number;to:number;elapsed:number;duration:number;rider:boolean};
  constructor(lifts:PublicLift[]){
    this.lifts=lifts;
    this.cars=new Map(lifts.map(lift=>[lift.id,lift.stops[0].point[1]]));
  }
  height(id:string){return this.cars.get(id)!;}
  get active(){return this.trip!==undefined;}
  get rideHeading(){
    if(!this.trip?.rider)return;
    const {lift}=this.trip;
    const [x,,z]=lift.stops[0].point;
    return Math.atan2(x-lift.shaft[0],z-lift.shaft[1]);
  }
  private landing(position:V3){
    for(const lift of this.lifts)for(const [i,stop] of lift.stops.entries()){
      const [x,y,z]=stop.point;
      if(Math.abs(position[1]-y)<.6 && Math.hypot(position[0]-x,position[2]-z)<2.0)return {lift,i};
    }
  }
  action(position:V3){
    const at=this.landing(position);
    if(this.trip?.rider||at&&this.trip?.lift===at.lift)return "Lift u pokretu";
    if(!this.trip&&at){
      const {lift,i}=at;
      return this.height(lift.id)===lift.stops[i].point[1]
        ? lift.name+" · "+lift.stops[1-i].name:"Pozovi "+lift.name;
    }
    return "";
  }
  activate(position:V3){
    if(this.trip)return false;
    const at=this.landing(position);
    if(!at)return false;
    const {lift,i}=at,from=this.height(lift.id),rider=from===lift.stops[i].point[1],end=rider?1-i:i,to=lift.stops[end].point[1];
    this.trip={lift,end,from,to,elapsed:0,duration:1.1+Math.abs(to-from)/2.2,rider};
    return true;
  }
  cancelRider(){
    if(this.trip)this.trip.rider=false;
  }
  update(dt:number):V3|undefined{
    const trip=this.trip;
    if(!trip)return;
    trip.elapsed+=Math.min(dt,.1);
    const t=Math.min(1,trip.elapsed/trip.duration),f=t*t*(3-2*t);
    const y=trip.from+(trip.to-trip.from)*f;
    this.cars.set(trip.lift.id,y);
    if(t===1){
      this.trip=undefined;
      this.cars.set(trip.lift.id,trip.to);
      return trip.rider?trip.lift.stops[trip.end].point:undefined;
    }
    return trip.rider?[trip.lift.shaft[0],y,trip.lift.shaft[1]]:undefined;
  }
}
