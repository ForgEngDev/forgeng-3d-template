import plan from "../civic-cape-block-plan.json" with {type:"json"};
import type {Terrain} from "./terrain.ts";
import {isPublishedIsland,type V3,type World} from "./contracts.ts";
import {horizontal,offset,xz} from "./islandRailAlignment.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";
import {hasCivicInfrastructure} from "./civicInfrastructure.ts";
import {applyCapeStationRoads} from "./capeStationRoads.ts";

const capePlatformLevel=plan.stationInterface.groundPlatformY;

function transition(s:number,length:number,a:number,b:number,enter:number,exit:number){
  const t=s/length,u=1-t;
  return a*(1+2*t)*u*u+length*enter*t*u*u+b*(3-2*t)*t*t-length*exit*t*t*u;
}

/** Lower the surveyed Cape tangent. The two transitions meet untouched R1
 * at its existing gradient. A station span leaves the lower passage open. */
export function applyCapeStationProfile(world:World,terrain:Terrain){
  if(!isPublishedIsland(world.settings)||!hasCivicInfrastructure(world))return;
  const rail=world.region!.islandRail!;
  const line=rail.lines.find(l=>l.id==="regional");
  const station=rail.stations.find(s=>s.id==="cape");
  if(!line?.structures||!station||station.groundPlatforms)return;
  const stop=line.stops[line.stations.indexOf("cape")];
  if(stop===undefined)return;
  const {points,structures}=line,chain=[0];
  for(let i=1;i<points.length;i++)chain.push(chain[i-1]+horizontal(xz(points[i-1]),xz(points[i])));
  const datum=chain[stop],chainage=chain.map(s=>s-datum);
  const first=chainage.findIndex(s=>s>=-752),last=chainage.findIndex(s=>s>=525);
  if(first<1||last<=stop||last+1>=points.length)return;
  const start=chainage[first],end=chainage[last],trackLevel=capePlatformLevel-1.02;
  const grade=(i:number)=>(points[i+1][1]-points[i-1][1])/(chain[i+1]-chain[i-1]);
  const a=points[first][1],b=points[last][1],enter=grade(first),exit=grade(last);
  const south=-145,north=25;
  const lowered=points.map((p,i):V3=>{
    if(i<=first||i>=last)return p;
    const s=chainage[i];
    const y=s<south?transition(s-start,south-start,a,trackLevel,enter,0):
      s>north?transition(s-north,end-north,trackLevel,b,0,exit):trackLevel;
    return [p[0],y,p[2]];
  });
  if(!applyCapeStationRoads(world,{...line,points:lowered},stop))return;
  line.points=lowered;
  for(let i=first;i<last;i++){
    const [a,b]=[lowered[i],lowered[i+1]],s=(chainage[i]+chainage[i+1])/2;
    const [az,bz]=[xz(a),xz(b)],groundA=terrain.surface(...az),groundB=terrain.surface(...bz);
    const wet=groundA<terrain.waterLevel(...az)+.35||groundB<terrain.waterLevel(...bz)+.35;
    const fill=(a[1]+b[1]-groundA-groundB)/2;
    const stationSpan=s>-46&&s<14,roadSpan=s>-136&&s<-76;
    structures[i]=wet||stationSpan||roadSpan||fill>12?"viaduct":fill<-6.5?"tunnel":fill<-.45?"cut":"formation";
    if(s>-26&&s<19)line.piers[i]=false;
  }

  const side=station.side;
  const [x,z]=offset(xz(station.point),station.direction,-6.55,side*(-2*regionalTrackOffset-4.86));
  station.point[1]=trackLevel;
  station.platform[1]=capePlatformLevel;
  station.access=[x,capePlatformLevel,z];
  station.name="Cape Station";
  station.groundPlatforms=true;
  station.footings=station.footings.filter(foot=>horizontal(xz(foot),xz(station.point))>11);
}
