import type {Road,World,XZ} from "./contracts.ts";
import {airportClearance} from "./islandAir.ts";
import type {IslandRailLine} from "./islandRail.ts";
import {offset,trackRadius,unit,xz} from "./islandRailAlignment.ts";
import {alignment,reserveRailParcels,transferStation,vertical} from "./branchRailSurvey.ts";
import {segment} from "./math.ts";
import {regionalDeckHalfWidth,viaductSoffitDepth} from "./regionalRailTrack.ts";
import {Terrain} from "./terrain.ts";

const id="works",terminalId="works-district",spacing=9.55;
const terminal:XZ=[4302,2190],arrival:XZ=[-1,0];

/** Continue the R1 bridge where its embankment would occupy the lower track's alignment. */
function extendEastViaduct(main:IslandRailLine,lower:IslandRailLine,stop:number,terrain:Terrain){
  const structures=main.structures!;
  const bridge=structures.findIndex((kind,i)=>i>stop&&kind==="viaduct");
  if(bridge<0)return;
  let start=bridge;
  for(let i=bridge-1;i>stop&&structures[i]==="formation";i--){
    const p=main.points[i],axis=xz(p),heading=unit(xz(main.points[i-1]),xz(main.points[i+1]));
    let nearest={distance:Infinity,height:Infinity};
    for(let j=1;j<lower.points.length;j++){
      const hit=segment(...axis,lower.points[j-1],lower.points[j]);
      if(hit.distance<nearest.distance)nearest=hit;
    }
    if(nearest.distance<regionalDeckHalfWidth+2.35||nearest.distance>12||nearest.height>p[1])break;
    if([-regionalDeckHalfWidth,0,regionalDeckHalfWidth].some(side=>
      terrain.surface(...offset(axis,heading,0,side))>p[1]-viaductSoffitDepth-.18))break;
    start=i;
  }
  if(start===bridge)return;
  structures.fill("viaduct",start,bridge);
  (main.retainingAbutments??=[]).push(start);
}

export function addWorksRail(world:World){
  const region=world.region,rail=region?.islandRail;
  const main=rail?.lines.find(l=>l.id==="regional");
  const east=rail?.stations.find(s=>s.id==="east");
  if(!region||!rail||!main?.structures||!east||!rail.lines.some(l=>l.id==="lower-terrace")||
    rail.lines.some(l=>l.id===id))return;
  const stop=main.stops[main.stations.indexOf(east.id)],axis=main.points[stop],dir=east.direction;
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const roads=[...world.roads,...region.roads],tracks=rail.lines.map(l=>({id:l.id,points:l.points,width:l.singleTrack?7:12} as Road));
  const entry=transferStation(east.id,"East Station",axis,dir,-east.side,roads,terrain,{line:id,spacing,code:"RE1"});
  if(!entry)return;
  const E=(u:number)=>offset(xz(axis),dir,u,spacing);
  const parallel=(i:number)=>offset(xz(main.points[i]),unit(xz(main.points[i-1]),xz(main.points[i+1])),0,spacing);
  const knots:XZ[]=[E(-44),E(0),E(47),parallel(stop+11),parallel(stop+19),parallel(stop+27),
    [4672,2016],[4590,2120],[4495,2165],terminal,offset(terminal,arrival,46)];
  const {points,indexes}=alignment(knots,new Map([[0,dir],[1,dir],[2,dir],[9,arrival],[10,arrival]]));
  const stops=[indexes[1],indexes[9]],height=axis[1];
  const profile=vertical(points,stops,new Map([[0,height],[stops[0],height]]),roads,tracks,terrain);
  if(!profile||points.some(p=>airportClearance(region.airports?.airports??[],...p,8))||
    points.slice(2).some((c,i)=>trackRadius(points[i],points[i+1],c)<80))return;
  const district=transferStation(terminalId,"Works District",profile.points[stops[1]],arrival,1,roads,terrain);
  if(!district)return;
  district.routeCode="RE1";
  // RE1 terminates on its own track; passengers connect to R1 at the platform.
  const line:IslandRailLine={...profile,id,name:"RE1 · Works Shuttle",kind:"regional",singleTrack:true,speedKph:90,
    stops,stations:[east.id,district.id]};
  extendEastViaduct(main,line,stop,terrain);
  Object.assign(east,entry);
  rail.stations.push(district);
  rail.lines.push(line);
  reserveRailParcels(region,line);
  return line;
}
