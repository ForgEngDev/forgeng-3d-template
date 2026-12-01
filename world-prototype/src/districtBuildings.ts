import type {Road,XZ} from "./contracts.ts";
import {seedOf} from "./math.ts";
import {metroBand} from "./metroZoning.ts";
import type {TownModel} from "./townArchitecture.ts";

/** Catalogue buildings small enough to share a street frontage, selected by
 * the quarter's economy and the position of the address in the street network. */
export function districtBuildings(models:TownModel[],centre?:XZ){
  const family=(id:TownModel["family"])=>models.filter(m=>m.family===id);
  const homes=family("house").sort((a,b)=>a.width*a.depth-b.width*b.depth);
  const flats=family("residential"),low=flats.filter(m=>m.floors<=3),mid=flats.filter(m=>m.floors>=4);
  const offices=family("office"),hotels=family("hotel"),shops=family("workshop");
  const depots=[...family("industrial"),...family("warehouse")],garages=family("garageRow");
  function vary(pool:TownModel[],key:number){
    if(pool.length<2)return pool;
    const start=key%pool.length;
    return [...pool.slice(start),...pool.slice(0,start)];
  }
  const streets=new Map<Road,number>();
  return (district:string,road:Road,key:number,main=false,use?:string,point?:XZ)=>{
    const avenue=road.width>=10;
    let strip=streets.get(road);
    if(strip===undefined){strip=seedOf(road.id,"district-street-use");streets.set(road,strip);}
    const housing=vary(flats,key),small=vary(low,key),apartments=vary(mid,key);
    if(centre){
      const a=road.points[0],b=road.points.at(-1)!;
      const band=metroBand(centre,point??[(a[0]+b[0])/2,(a[2]+b[2])/2]);
      if(use==="employment"){
        if(main||avenue)return [...vary(depots,key),...shops,...garages,...offices];
        return [...(key%4===0?garages:shops),...vary(depots,key),...offices];
      }
      if(band==="core"){
        const frontage=avenue&&key%11===0?vary(hotels,key):!avenue&&strip%7===0?apartments:vary(offices,key);
        return [...frontage,...offices];
      }
      if(band==="outer"){
        if(use==="business"||use==="station-mixed"&&avenue)return [...apartments,...offices,...housing];
        if(district==="bay-south-shore"&&avenue&&strip%3!==1)return [...vary(hotels,key),...apartments,...small];
        if(use==="high-street"&&avenue&&strip%4===0)return [...(key%3===0?offices:apartments),...small,...homes];
        return vary(homes,key);
      }
      if(use==="garden")return [...small,...homes];
      if(district==="bay-south-shore"&&avenue&&strip%3!==1)return [...vary(hotels,key),...apartments,...small];
      if(use==="station-mixed"&&avenue&&key%4===0)return [...vary(offices,key),...apartments,...housing];
      return [...apartments,...housing,...(avenue?offices:homes)];
    }
    switch(district){
      case "east-estuary":
        // Distribution sheds and their offices line the collectors. Smaller
        // repair premises share the adjacent streets with workers' housing.
        if(avenue&&main)return strip%3===0?[...vary(depots,key),...shops,...offices,...housing,...homes]:
          [...(key%3===0?offices:apartments),...housing,...homes];
        if(strip%5===0)return [...(key%4===0?garages:key%4===1?depots:shops),...shops,...small,...homes];
        return [...(main?apartments:housing),...small,...homes];
      case "east-uplands":
        return [...(avenue||main&&strip%3===0?apartments:key%3===0?homes:small),...small,...homes];
      case "gardens":
      case "gardens-lakeside":
        return [...(avenue?apartments:key%3===0?small:homes),...small,...homes];
      case "bay-meadows":
      case "bay-lowlands":
        if(avenue)return [...(key%3===0?offices:apartments),...housing,...homes];
        return [...(strip%9===0?shops:strip%3===0?housing:apartments),...small,...homes];
      case "bay":
      case "bay-south-shore":
        if(avenue)return [...(strip%3===0?apartments:vary(hotels,key)),...housing,...homes];
        // Residential streets behind the hotel avenues carry mid-rise flats.
        // Lower blocks step down toward the more sheltered local lanes.
        return [...(main&&strip%6===0?vary(hotels,key):strip%3===0?small:apartments),...small,...homes];
      case "east":
        if(!avenue&&strip%7===0)return [...shops,...small,...homes];
        return [...(avenue?offices:apartments),...housing,...homes];
      default: // Cape business centre and the transition to Podgrađe.
        return [...(avenue&&key%3!==0?offices:apartments),...housing,...homes];
    }
  };
}
