import type {XZ} from "./contracts.ts";
import {metroBand,metroCentre} from "./metroZoning.ts";
import {indexPeninsulaPlan,type MappedBlock} from "./peninsulaPlan.ts";
import type {Region} from "./region.ts";

export const urbanPlaceNames={
  "civic-centre":"Poslovni centar i institucije",
  "apartment-quarter":"Stambeni blokovi",
  "outer-houses":"Porodične kuće na obodu",
  "industrial-quarter":"Industrijski i servisni kvart"
};
type PlaceId=keyof typeof urbanPlaceNames;
type Place={id:PlaceId;name:string;block:MappedBlock;point:XZ};
const cache=new WeakMap<Region,Place[]>();

/** Select built addresses players can visit on this seed, after grading and lot rejection. */
export function urbanPlanPlaces(region:Region){
  const cached=cache.get(region);
  if(cached)return cached;
  const centre=metroCentre(region),best=new Map<PlaceId,{place:Place;score:number}>();
  function offer(id:PlaceId,block:MappedBlock,point:XZ,score:number){
    if(score>(best.get(id)?.score??0))best.set(id,{place:{id,name:urbanPlaceNames[id],block,point},score});
  }
  if(centre)for(const b of indexPeninsulaPlan(region).blocks){
    if(!b.buildings.length)continue;
    const p:XZ=[(b.west+b.east)/2,(b.north+b.south)/2],dist=Math.hypot(p[0]-centre[0],p[1]-centre[1]);
    const band=metroBand(centre,p),counts=new Map<string,number>();
    for(const {family} of b.buildings)counts.set(family,(counts.get(family)??0)+1);
    const n=(f:string)=>counts.get(f)??0;
    if(band==="core"&&(n("assembly")||n("university")))
      offer("civic-centre",b,p,n("assembly")*10+n("university")+1/(1+dist));
    if(band==="urban"&&n("residential")>b.buildings.length/2)
      offer("apartment-quarter",b,p,n("residential")+n("residential")/b.buildings.length);
    if(band==="outer"&&n("house")>b.buildings.length/2){
      // Prefer a residential street with gardens over a local centre containing houses.
      const frontage=b.use==="garden"?3:b.use==="residential"?2:1;
      offer("outer-houses",b,p,frontage*100+n("house")+n("house")/b.buildings.length);
    }
    const jobs=n("industrial")+n("warehouse")+n("workshop")+n("garageRow");
    if(b.use==="employment"&&jobs)offer("industrial-quarter",b,p,jobs+2*n("warehouse")+n("industrial"));
  }
  const places=Object.keys(urbanPlaceNames).flatMap(id=>best.get(id as PlaceId)?.place??[]);
  cache.set(region,places);return places;
}
