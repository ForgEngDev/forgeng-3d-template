import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {Region} from "./region.ts";
import type {V3} from "./contracts.ts";
import {offset,xz} from "./islandRailAlignment.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";

/** Suspended luminaires follow the passenger roofs, including sloping quays.
 * Runway lamps already have posts and lenses in the airport furniture. */
export function transitLighting(region:Region){
  const runway=region.furniture.filter(p=>p.id==="airport-edge-light"||p.id==="airfield-edge-light");
  const platforms:BuildingPart[]=[];
  for(const roof of region.furniture){
    if(!/^metro-\d+-canopy$|^ferry-\d+-shelter-roof$/.test(roof.id))continue;
    const yaw=roof.yaw??0;
    for(const end of [-1,1]){
      const u=end*roof.size[0]*.24;
      const center:V3=[roof.center[0]+Math.cos(yaw)*u,roof.center[1]+(roof.shearYx??0)*u-roof.size[1]/2-.045,
        roof.center[2]+Math.sin(yaw)*u];
      platforms.push({...roof,center,id:roof.id+"-light",size:[roof.size[0]*.32,.085,.22]});
    }
  }
  for(const s of region.islandRail?.stations??[]){
    for(const v of s.doubleTrack?[3.55,-2*regionalTrackOffset-3.55]:[3.55]){
      for(const u of s.doubleTrack?[6.3,14.5]:[-8,0,8]){
        const [x,z]=offset(xz(s.point),s.direction,u,v*s.side);
        platforms.push({id:"rail-platform-light",kind:"frame",variant:0,yaw:Math.atan2(s.direction[1],s.direction[0]),
          center:[x,s.platform[1]+2.95,z],size:[2.8,.09,.24]});
      }
    }
  }
  return {platforms,runway};
}
