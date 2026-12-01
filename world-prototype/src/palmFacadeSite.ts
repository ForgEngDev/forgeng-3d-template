import type {V3} from "./contracts.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";

export const palmFacadeParcel="cape-waterfront-homes-0-0";
export const palmFacadeView="palm-facade";

export function palmFacadePoint(site:TownSite,x:number,y:number,z:number):V3{
  const [worldX,worldZ]=sitePoint(site,x,z);
  return [worldX,site.origin[1]+y,worldZ];
}
