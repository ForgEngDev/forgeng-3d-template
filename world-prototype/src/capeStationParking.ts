import civicPlan from "../civic-cape-block-plan.json" with {type:"json"};
import type {Earthwork,V3,XZ} from "./contracts.ts";
import {offset,unit,xz} from "./islandRailAlignment.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";

type Finish="roads"|"sidewalks"|"plazas"|"cityCrossings";
type Surface={polygon:XZ[];x:number;z:number;h:number;gx:number;gz:number;finish:Finish;onGradedGround:true};

export const capeHallLevel=civicPlan.stationInterface.groundPlatformY;
export const capeHallAxis=unit([6240,246.5],xz(civicPlan.stationInterface.streetEntranceXYZ as V3));
export const capeHallAt=(u:number,v:number):XZ=>offset([6238.65,266.8],capeHallAxis,u,v);
const door=capeHallAt(6,0),gx=-.0175,gz=-.0095;
const forecourtPlane={x:door[0],z:door[1],h:capeHallLevel,gx,gz};
const level=([x,z]:XZ)=>capeHallLevel+gx*(x-door[0])+gz*(z-door[1]);
const graded=([x,z]:XZ):V3=>[x,level([x,z]),z];
const lotSurface=(polygon:XZ[],finish:Finish):Surface=>({polygon,...forecourtPlane,finish,onGradedGround:true});

export const capeStationAvenueYaw=Math.PI/12;
const axis:XZ=[Math.cos(capeStationAvenueYaw),Math.sin(capeStationAvenueYaw)];
// Keep the surveyed meeting point with the city avenue.
const gate:XZ=[6206.670834875401,273.6226896031438];
const at=(u:number,v=0):XZ=>offset(gate,axis,u,v);
const atLevel=(u:number,v=0)=>graded(at(u,v));
const rect=(u0:number,u1:number,v0:number,v1:number)=>[at(u0,v0),at(u1,v0),at(u1,v1),at(u0,v1)];
const aisleHalf=3.30,stallEdge=8.40,walkWidth=2.30,walkEdge=stallEdge+walkWidth;
const lotStart=0,lotEnd=31.8,firstBay=2.85,turnAt=29.15,arrival=-1.45;
const junction=15.50,crossWidth=6.6,crossStart=junction-crossWidth/2,crossEnd=junction+crossWidth/2;
const avenueGrade=gx*axis[0]+gz*axis[1];

const bays:{outline:XZ[];accessible:boolean}[]=[];
const paint:Surface[]=[];
const stripe=.10;
for(const side of [-1,1]){
  const low=side<0?-stallEdge:aisleHalf,high=side<0?-aisleHalf:stallEdge;
  for(const start of [firstBay,19.5]){
    let station=start;
    for(let i=0;i<3;i++){
      const accessible=side<0&&start!==firstBay&&i===2;
      const end=station+(accessible?4.15:2.65);
      bays.push({outline:rect(station,end,low,high),accessible});
      paint.push(lotSurface(rect(station-stripe/2,station+stripe/2,low,high),"cityCrossings"));
      if(accessible){
        const transfer=end-1.5;
        paint.push(lotSurface(rect(transfer-stripe/2,transfer+stripe/2,low,high),"cityCrossings"));
        for(let v=low+.18;v<high-.35;v+=.56)
          paint.push(lotSurface([at(transfer+.10,v),at(end-.10,v+.24),at(end-.10,v+.34),at(transfer+.10,v+.1)],"cityCrossings"));
      }
      station=end;
    }
    paint.push(lotSurface(rect(station-stripe/2,station+stripe/2,low,high),"cityCrossings"));
    const edge=side*stallEdge;
    paint.push(lotSurface(rect(start,station,edge-(side>0?.12:0),edge+(side>0?0:.12)),"cityCrossings"));
  }
  // Keep the sidewalk route to the platform open across both parking accesses.
  for(let u=crossStart+.28;u<crossEnd-.50;u+=.78)
    paint.push(lotSurface(rect(u,u+.35,side*9.55-.77,side*9.55+.77),"cityCrossings"));
}
const crossing=30.32;
for(let v=-stallEdge+.25;v<stallEdge-.25;v+=.80)
  paint.push(lotSurface(rect(crossing-.68,crossing+.68,v,v+.38),"cityCrossings"));

const mainDrive=lotSurface([at(arrival,-4.10),at(lotStart,-aisleHalf),
  at(lotStart,aisleHalf),at(arrival,4.10)],"roads");
const walkStart=-1.30,walkEnd=2.55,fall=CAPE_WALK_LIFT/(walkEnd-walkStart);
const entryWalks=[-1,1].map(side=>{
  const start=at(walkStart,side*4.10);
  const polygon=[start,at(walkEnd,side*stallEdge),at(walkEnd,side*walkEdge),at(walkStart,side*6.25)];
  return {...lotSurface(polygon,"sidewalks"),x:start[0],z:start[1],h:level(start)+CAPE_WALK_LIFT,
    gx:gx-fall*axis[0],gz:gz-fall*axis[1]};
});
const parkingWalks=[[walkEnd,crossStart],[crossEnd,lotEnd]].flatMap(([start,end])=>[
  lotSurface(rect(start,end,-walkEdge,-stallEdge),"plazas"),lotSurface(rect(start,end,stallEdge,walkEdge),"plazas"),
]);
const frontNorth=capeHallAt(6,-17.5),frontSouth=capeHallAt(6,17.5);
const northEnd=capeHallAt(19.5,-17.5),southEnd=capeHallAt(19.5,17.5);
const forecourtFootprint=[at(18,-walkEdge),frontNorth,frontSouth,at(lotEnd,walkEdge)];
const forecourtSides=[
  [frontNorth,capeHallAt(6,-14.98),capeHallAt(19.5,-14.98),northEnd],
  [capeHallAt(6,14.98),frontSouth,southEnd,capeHallAt(19.5,14.98)],
];
const walk=[atLevel(crossing,aisleHalf-.3),atLevel(crossing,-9.45),atLevel(31.2,-9.45),graded(capeHallAt(1.85,0))];
const lotFootprint=rect(lotStart,lotEnd,-stallEdge,stallEdge);
const turningApron=rect(turnAt,lotEnd,-stallEdge,stallEdge);
const surfaces=[...paint,...entryWalks,...parkingWalks,mainDrive,
  lotSurface(rect(crossStart,crossEnd,-walkEdge,walkEdge),"roads"),
  lotSurface(rect(lotStart,lotEnd,-aisleHalf,aisleHalf),"roads"),
  lotSurface(rect(firstBay,lotEnd,-stallEdge,-aisleHalf),"roads"),
  lotSurface(rect(firstBay,lotEnd,aisleHalf,stallEdge),"roads"),
  ...[forecourtFootprint,...forecourtSides].map(polygon=>lotSurface(polygon,"plazas")),
];
function gradePad(id:string,footprint:XZ[],centre:XZ,blend:number):Earthwork{
  return {id,kind:"pad",footprint,points:[[centre[0],level(centre)-.075,centre[1]]],
    halfWidth:Math.max(...footprint.map(p=>Math.abs(p[0]-centre[0]))),
    halfDepth:Math.max(...footprint.map(p=>Math.abs(p[1]-centre[1]))),
    gradient:[gx,gz],blend,operation:"cut-fill"};
}
const parkingOutline=[at(arrival,-6.25),at(walkEnd,-walkEdge),at(lotEnd,-walkEdge),at(lotEnd,walkEdge),
  at(walkEnd,walkEdge),at(arrival,6.25)];
const courtOutline=[at(18,-walkEdge),frontNorth,northEnd,southEnd,frontSouth,at(lotEnd,walkEdge)];
const earthworks=[gradePad("cape-station-forecourt-court",courtOutline,at(34,-8),9),
  gradePad("cape-station-forecourt-parking",parkingOutline,at(15),8)];
const drive=Array.from({length:21},(_,i)=>atLevel(arrival+(28-arrival)*i/20));
const approach={point:atLevel(28.8,-9.45),ahead:[door[0],capeHallLevel+2.5,door[1]] as V3};
const signs=[
  {label:"Cape Station Parking",detail:`${bays.length} spaces · Station and civic centre`,point:atLevel(-7.4,-4.75),
    yaw:capeStationAvenueYaw+Math.PI},
  {label:"Accessible Parking",detail:"Clear transfer aisle",point:atLevel(23.4,-10.37),yaw:capeStationAvenueYaw},
];

export const capeParking={surfaces,earthworks,approach,signs,drive,walk,bays,lotFootprint,forecourtFootprint,
  forecourtPlane,forecourtSides,turningApron,aisleWidth:2*aisleHalf,walkWidth,turnaround:atLevel(28.3),
  pavedOutline:parkingOutline,streetJunction:atLevel(junction),crossPoint:(v:number)=>atLevel(junction,v),crossWidth,crossEdge:walkEdge,
  point:atLevel,avenue:{gate:graded(gate),end:atLevel(-1.25),grade:avenueGrade}};
