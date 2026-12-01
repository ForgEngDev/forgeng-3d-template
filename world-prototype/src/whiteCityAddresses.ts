import {capeCoreLocal} from "./capeCoreStreets.ts";
import type {Road,V3} from "./contracts.ts";
import {mix,segment} from "./math.ts";
import type {Region} from "./region.ts";
import {sitePoint,type TownSite} from "./townPlan.ts";
import type {WhiteCityDistrict} from "./whiteCityNames.ts";
import {gardenHeightsId,gardenHeightsSite,gardenHeightsStreets} from "./capeGardenHeights.ts";

// Surveyed axes in cape-local metres. All segments on an axis share the
// same name and numbering origin, including the approaches to Crown Square.
const across=new Map<number,string>([
  [-563.2,"Garden Drive"],[-463.2,"Vista Avenue"],[-363.2,"Linden Avenue"],
  [-263.2,"North Avenue"],[-177.2,"Jasmine Street"],[-91.2,"Marble Street"],
  [0,"Crown Avenue"],[91.2,"Pearl Street"],[177.2,"Cedar Street"],
  [263.2,"South Avenue"],[363.2,"Olive Avenue"],[463.2,"Harbor Avenue"],
]);
const along=new Map<number,string>([
  [-727.85,"Esplanade Street"],[-613.7,"Belvedere Street"],[-501.7,"West Avenue"],
  [-371.7,"Laurel Street"],[-306.7,"Tower Avenue"],[-241.7,"Colonnade Street"],
  [-111.7,"Park Avenue"],[0,"Juniper Street"],[106,"East Avenue"],
  [203,"Bay Street"],[300,"Station Street"],
]);

const local=([x,,z]:V3)=>capeCoreLocal([x,z]);
const rounded=(n:number)=>Math.round(n*100)/100;
const slug=(name:string)=>name.toLowerCase().replaceAll(" ","-");

export function whiteCityStreet(road:Road){
  const localStreet=road.id.match(/^cape-garden-heights-([a-z]+)-(\d+)$/);
  if(localStreet&&Object.hasOwn(gardenHeightsStreets,localStreet[1])){
    const key=localStreet[1] as keyof typeof gardenHeightsStreets;
    return {name:gardenHeightsStreets[key],section:Number(localStreet[2])};
  }
  if(/^cape-waterfront-avenue-[01]$/.test(road.id))return {name:"Palm Avenue"};
  if(/^cape-waterfront-park-edge(?:-homes)?$/.test(road.id))return {name:"Parkside Drive"};
  if(!road.id.startsWith("cape-core-")&&!road.id.startsWith("cape-waterfront-homes-"))return;
  const [u,v]=local(road.points[0]),[endU,endV]=local(road.points.at(-1)!);
  const axis=Math.abs(v-endV)<.02?0:Math.abs(u-endU)<.02?1:undefined;
  const name=axis===0?across.get(rounded(v)):axis===1?along.get(rounded(u)):undefined;
  return name&&axis!==undefined?{name,axis}:undefined;
}

function district(site:TownSite):WhiteCityDistrict{
  if(gardenHeightsSite(site))return gardenHeightsId;
  if(site.civicParcel?.startsWith("cape-waterfront-homes-"))return "garden-villas";
  const [u,v]=local(site.origin);
  if(v< -263.2)return "cape-core-north";
  if(v>263.2)return "cape-core-south";
  if(u< -501.7)return "cape-west-quarter";
  if(u< -111.7)return "cape-crown";
  if(u>106)return "cape-core-east";
  return v< -91.2?"cape-core-north":v>91.2?"cape-core-south":"cape-core";
}

export interface WhiteCityAddress {
  id:string;
  parcelId:string;
  district:WhiteCityDistrict;
  streetId:string;
  streetName:string;
  roadId:string;
  number:number;
  label:string;
  landmark?:string;
  entrance:V3;
  streetPoint:V3;
}

export function whiteCityAddresses(region:Region):WhiteCityAddress[]{
  const roads=new Map(region.roads.map(road=>[road.id,road]));
  const lengths=new Map<string,number>();
  for(const road of region.roads)if(road.id.startsWith(gardenHeightsId+"-")){
    const [a,b]=road.points;
    if(a&&b)lengths.set(road.id,Math.hypot(b[0]-a[0],b[2]-a[2]));
  }
  const lots=region.sites.flatMap(site=>{
    const {civicParcel:parcelId,frontStreet}=site;
    const model=region.models[site.model],road=frontStreet&&roads.get(frontStreet);
    if(!parcelId||!model||!road)return [];
    const street=whiteCityStreet(road);
    if(!street||(street.axis===undefined&&street.section===undefined))return [];
    const [x,z]=sitePoint(site,...model.entry),[a,b]=[road.points[0],road.points.at(-1)!];
    const {t,height}=segment(x,z,a,b);
    const streetPoint:V3=[mix(a[0],b[0],t),height,mix(a[2],b[2],t)];
    const entrance:V3=[x,site.origin[1]+model.entryHeight,z];
    const axis=street.axis;
    let station=axis===undefined?0:local(streetPoint)[axis];
    if(street.section!==undefined){
      const base=road.id.slice(0,road.id.lastIndexOf("-")+1);
      for(let i=0;i<street.section;i++)station+=lengths.get(base+i)??0;
      station+=t*(lengths.get(road.id)??0);
    }
    const [u,v]=local(site.origin),[streetU,streetV]=local(a);
    const odd=axis===undefined
      ?(site.origin[0]-a[0])*(b[2]-a[2])>(site.origin[2]-a[2])*(b[0]-a[0])
      :axis===0?v<streetV:u>streetU;
    const landmark=parcelId==="Crown Landmark"?"White Tower":undefined;
    const streetName=landmark?"Crown Square":street.name;
    return [{id:"address-"+slug(parcelId),parcelId,district:district(site),streetId:slug(streetName),
      streetName,roadId:road.id,entrance,streetPoint,landmark,station,odd,
      offset:axis===0?800:axis===1?600:100}];
  }).sort((a,b)=>Number(a.district===gardenHeightsId)-Number(b.district===gardenHeightsId)||
    a.station-b.station||a.parcelId.localeCompare(b.parcelId,"en"));

  const used=new Map<string,Set<number>>();
  const addresses=lots.map(({station,odd,offset,...address})=>{
    const numbers=used.get(address.streetId)??new Set<number>();
    const distance=station+offset;
    const block=Math.floor(distance/100);
    // A new block has its own hundred range. Even and odd addresses increase
    // independently along their respective sides of the street.
    let number=address.landmark?1:100*block+2*Math.floor((distance-100*block)/5)+(odd?1:2);
    while(numbers.has(number))number+=2;
    numbers.add(number);used.set(address.streetId,numbers);
    return {...address,number,label:number+" "+address.streetName};
  });
  return addresses.sort((a,b)=>a.streetName.localeCompare(b.streetName,"en")||a.number-b.number);
}
