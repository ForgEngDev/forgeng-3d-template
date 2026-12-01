import type {CapeSportsDistrict} from "./capeSportsDistrict.ts";
import {sportsPolygon as rect} from "./capeSportsDistrict.ts";
import type {XZ} from "./contracts.ts";
import {ribbonPolygons} from "./roadRibbon.ts";

export function capeSportsGround(district:CapeSportsDistrict|undefined){
  if(!district?.stadium)return;
  const track:XZ[][]=[];
  ribbonPolygons(district.track,8.35,false,0,p=>track.push(p));
  const inside=track.map(p=>p[1]),outside=track.map(p=>p[0]);
  const concourse=[rect(536,674,-607,-414),rect(559,650,-414,-393)];
  const stone=[...concourse,...(district.monument?[district.monument]:[])];
  return {track,inside,outside,stone,cuts:[...stone,outside,...district.courts,...district.trainingFields??[]]};
}
