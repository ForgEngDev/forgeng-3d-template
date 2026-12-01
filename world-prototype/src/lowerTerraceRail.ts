import type {Road,World,XZ} from "./contracts.ts";
import {airportClearance} from "./islandAir.ts";
import {alignment,at,chainage,reserveRailParcels,streetHallAccess,terminalTurnout,transferStation,vertical} from "./branchRailSurvey.ts";
import type {IslandRailLine,RailStation} from "./islandRail.ts";
import {offset,trackRadius,unit,xz} from "./islandRailAlignment.ts";
import {Terrain} from "./terrain.ts";
import {northGateId} from "./westInletRail.ts";

const lineId="lower-terrace",platformId="north-gate-platform-4";
const terraceCentre:XZ=[6003,-2406],terraceDir=unit([0,0],[-.4,1]);
const bayTrail:XZ=[5510,-3215];
const platformSpacing=25,walkAt=9.55;

export function addLowerTerraceRail(world:World){
  const region=world.region,rail=region?.islandRail;
  const spine=rail?.lines.find(l=>l.id==="regional"),gate=rail?.stations.find(s=>s.id===northGateId);
  if(!region||!rail||!spine?.structures||!gate||rail.lines.some(l=>l.id===lineId))return;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const roads=[...world.roads,...region.roads],tracks=rail.lines.map(l=>({id:l.id,points:l.points,width:l.singleTrack?7:12} as Road));
  const dir=gate.direction,departure:XZ=[-dir[0],-dir[1]],g=xz(gate.point);
  const north=(u:number)=>offset(g,dir,u,gate.side*platformSpacing);
  const knots=[north(44),north(0),north(-85),[4905,-3555],[5110,-3430],[5370,-3340],bayTrail,
    [5620,-3020],[5785,-2885],[5880,-2765],terraceCentre,offset(terraceCentre,terraceDir,44)] as XZ[];
  const directions=new Map<number,XZ>([[0,departure],[1,departure],[2,departure],
    [knots.length-2,terraceDir],[knots.length-1,terraceDir]]);
  const {points,indexes}=alignment(knots,directions),bayIndex=indexes[knots.indexOf(bayTrail)];
  const stops=[indexes[1],indexes.at(-2)!],height=gate.point[1];
  const platformDir=unit(points[stops[1]-3],points[stops[1]+3]);
  const site=transferStation(lineId,"Lower Terrace",at(terraceCentre,0),platformDir,-1,roads,terrain);
  if(!site)return;
  const terraceHeight=site.access[1]-1.02;
  const profile=vertical(points,[stops[0],bayIndex,stops[1]],
    new Map([[0,height],[stops[0],height],[stops[1],terraceHeight],[points.length-1,terraceHeight]]),roads,tracks,terrain);
  if(!profile||points.some(p=>airportClearance(region.airports?.airports??[],...p,8))||
    points.slice(2).some((c,i)=>trackRadius(points[i],points[i+1],c)<90))return;
  const terrace=transferStation(lineId,"Lower Terrace",profile.points[stops[1]],platformDir,-1,roads,terrain);
  if(!terrace||!streetHallAccess(terrace,roads))return;
  terrace.routeCode="RB4";
  const point=profile.points[stops[0]],y=gate.platform[1],side=-gate.side;
  const platform=at(offset(xz(point),dir,0,side*3.5),y);
  const entrance=at(offset(xz(point),dir,walkAt,side*4.95),y);
  const east:RailStation={id:platformId,name:gate.name,point,platform,access:entrance,parentStation:gate.id,
    routeCode:"RB4",direction:dir,side,metro:false,
    footings:[-14.8,14.8].map(u=>{
      const p=offset(xz(point),dir,u,side*3.7);
      return at(p,terrain.surface(...p)-.35);
    }),
    platformLink:{along:walkAt,end:at(offset(g,dir,walkAt,gate.side*4.95),y)}};
  const gateStop=spine.stops[spine.stations.indexOf(gate.id)];
  const turnout=terminalTurnout(spine,chainage(spine.points.map(xz)),gateStop,profile.points[0],terrain,roads,1,155);
  if(!turnout)return;
  const line:IslandRailLine={...profile,id:lineId,name:"RB4 · Lower Terrace",kind:"regional",singleTrack:true,speedKph:110,
    stops,stations:[east.id,terrace.id],turnout,turnoutAtStart:true,reservedStop:{name:"Bay Trail",index:bayIndex}};
  gate.platformLink={along:walkAt,end:entrance};
  rail.stations.push(east,terrace);
  rail.lines.push(line);
  reserveRailParcels(region,line);
  return line;
}
