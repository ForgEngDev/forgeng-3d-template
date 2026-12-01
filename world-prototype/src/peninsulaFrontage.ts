import type {Road,V3,XZ} from "./contracts.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import {seedOf} from "./math.ts";
import {onPeninsula} from "./peninsulaStreets.ts";
import {districtBuildings} from "./districtBuildings.ts";
import {metroBand} from "./metroZoning.ts";
import type {TowerGroup} from "./peninsulaSkyline.ts";
import type {TownModel} from "./townArchitecture.ts";
import type {streetFrontage} from "./urbanFrontage.ts";

interface Corner {id:string;point:V3}
interface Block {center:XZ;corners:Corner[];streets:Road[];landmark?:boolean}
type Frontage=ReturnType<typeof streetFrontage>;
export type PeninsulaUse="business"|"station-mixed"|"high-street"|"residential"|"garden"|"employment";

// Project design envelopes. Both ratios use the gross block to street
// centrelines. Building area comes from the catalogue's occupied floor plates.
export const peninsulaEnvelopes:Record<PeninsulaUse,{coverage:number;plotRatio:number;frontGarden:number;sideGap:number}>={
  "business":{coverage:.54,plotRatio:4.6,frontGarden:1,sideGap:3.0},
  "station-mixed":{coverage:.50,plotRatio:3.3,frontGarden:1.2,sideGap:3.0},
  "high-street":{coverage:.46,plotRatio:2.4,frontGarden:1.2,sideGap:3.2},
  "residential":{coverage:.42,plotRatio:1.8,frontGarden:2.2,sideGap:3.3},
  "garden":{coverage:.28,plotRatio:.75,frontGarden:4.2,sideGap:5.5},
  "employment":{coverage:.52,plotRatio:1.35,frontGarden:4,sideGap:4.5},
};

function walkingDistances(wards:Block[],destination:Block|undefined){
  const distances=new Map<string,number>();
  if(!destination)return distances;
  const graph=new Map<string,Map<string,number>>();
  for(const {corners} of wards)for(let i=0;i<corners.length;i++){
    const a=corners[i],b=corners[(i+1)%corners.length];
    const length=Math.hypot(b.point[0]-a.point[0],b.point[2]-a.point[2]);
    for(const [from,to] of [[a,b],[b,a]]){
      if(!graph.has(from.id))graph.set(from.id,new Map());
      graph.get(from.id)!.set(to.id,length);
    }
  }
  const queue=destination.corners.map(({id,point})=>{
    distances.set(id,Math.hypot(point[0]-destination.center[0],point[2]-destination.center[1]));
    return id;
  });
  // Only the first 600 walking metres change the land-use decision.
  for(let i=0;i<queue.length;i++){
    const from=queue[i],distance=distances.get(from)!;
    for(const [to,length] of graph.get(from)??[]){
      const cost=distance+length;
      if(cost>600||cost>=(distances.get(to)??Infinity))continue;
      distances.set(to,cost);queue.push(to);
    }
  }
  return distances;
}

function walkTo(b:Block,distances:Map<string,number>){
  return Math.min(...b.corners.map(({point,id})=>(distances.get(id)??Infinity)
    +Math.hypot(point[0]-b.center[0],point[2]-b.center[1])));
}

/** Parcel a frontage in real metres. The main street gets the first corner,
 * local frontages address housing, and an accessible break remains on a side
 * street into the middle of larger perimeter blocks. */
export function buildPeninsulaBlock(block:Block,use:PeninsulaUse,models:TownModel[],frontage:Frontage,group?:TowerGroup,
  program?:(street:Road,key:number,main:boolean)=>TownModel[],existing?:{footprint:number;floorArea:number}){
  const {center,corners,streets}=block;
  const edges=streets.map((street,k)=>{
    const a=corners[k].point,b=corners[(k+1)%corners.length].point;
    return {street,k,a,b,length:Math.hypot(b[0]-a[0],b[2]-a[2])};
  }).sort((a,b)=>b.street.width-a.street.width||b.length-a.length);
  const area=Math.abs(edges.reduce((sum,{a,b})=>sum+(a[0]-center[0])*(b[2]-center[1])-(a[2]-center[1])*(b[0]-center[0]),0))/2;
  const code=peninsulaEnvelopes[use],main=edges[0],garden=use==="garden";
  if(!garden&&area>=4500){
    const side=edges.at(-1)!,mid:XZ=[(side.a[0]+side.b[0])/2,(side.a[2]+side.b[2])/2];
    const run=Math.hypot(center[0]-mid[0],center[1]-mid[1]);
    if(run>15){
      const nx=-(center[1]-mid[1])*2/run,nz=(center[0]-mid[0])*2/run;
      frontage.reserve([[mid[0]+nx,mid[1]+nz],[center[0]+nx,center[1]+nz],
        [center[0]-nx,center[1]-nz],[mid[0]-nx,mid[1]-nz]]);
      frontage.reserve([[center[0]-4,center[1]-4],[center[0]+4,center[1]-4],
        [center[0]+4,center[1]+4],[center[0]-4,center[1]+4]]);
    }
  }
  const apartments=models.filter(m=>m.family==="residential"),houses=models.filter(m=>m.family==="house");
  const offices=models.filter(m=>m.family==="office"),hotel=models.filter(m=>m.family==="hotel");
  const towers=models.filter(m=>m.family==="tower");
  const seed=seedOf(main.street.id,corners[main.k].id);
  let footprint=existing?.footprint??0,floorArea=existing?.floorArea??0;
  const plate=(m:TownModel)=>m.envelope?.footprint??m.width*m.depth;
  const gross=(m:TownModel)=>m.envelope?.grossFloorArea??plate(m)*m.floors;
  const fitsBudget=(m:TownModel,count=1)=>footprint+count*plate(m)<=area*code.coverage && floorArea+count*gross(m)<=area*code.plotRatio;
  if(use==="employment"){
    // Survey a loading hall before the small workshop lots consume the long frontage.
    const halls=models.filter(m=>m.family==="industrial"||m.family==="warehouse")
      .sort((a,b)=>Number(b.family==="industrial")-Number(a.family==="industrial")||plate(b)-plate(a));
    freight:for(const edge of edges)for(const hall of halls){
      if(!fitsBudget(hall))continue;
      for(const along of [.5,.32,.68,.23,.77,.42,.58]){
        if(!frontage.place(models.indexOf(hall),edge.k,along,cityWalkWidth(edge.street)+5))continue;
        footprint+=plate(hall);floorArea+=gross(hall);break freight;
      }
    }
  }
  // Survey the larger office parcel before subdividing the remaining street
  // frontages. Its entrance and setbacks use the same terrain and access tests
  // as every other address. Leave at least 6 m beyond the public sidewalk.
  if(use==="business" && group){
    const twin=towers.find(m=>m.floors===44);
    let paired=false;
    if(twin&&group.twins&&!group.twins.built&&fitsBudget(twin,2)){
      pair:for(const edge of edges){
        if(edge.street.width<10)break;
        const setback=cityWalkWidth(edge.street)+6;
        for(const along of [.28,.23,.34]){
          if(!frontage.placePair(models.indexOf(twin),[edge.k,along,setback],[edge.k,1-along,setback]))continue;
          footprint+=2*plate(twin);floorArea+=2*gross(twin);
          paired=group.twins.built=true;break pair;
        }
      }
    }
    const byHeight=paired?[]:towers.filter(m=>m!==twin).sort((a,b)=>Math.abs(a.floors-group.floors)-Math.abs(b.floors-group.floors));
    tower:for(const edge of edges){
      if(edge.street.width<10)break;
      for(const model of byHeight){
        if(!fitsBudget(model))continue;
        for(const along of [.30,.70,.50,.20,.80,.40,.60]){
          if(!frontage.place(models.indexOf(model),edge.k,along,cityWalkWidth(edge.street)+6))continue;
          footprint+=plate(model);floorArea+=gross(model);break tower;
        }
      }
    }
  }
  for(const edge of edges){
    const flank=streets[(edge.k+streets.length-1)%streets.length],far=streets[(edge.k+1)%streets.length];
    const corner=(road:Road)=>road.width/2+cityWalkWidth(road)+1.5;
    let start=corner(flank),ordinal=0;
    const end=edge.length-corner(far);
    while(start+6<end){
      const key=seedOf(seed,edge.k+"/"+ordinal++);
      let preferred=apartments;
      if(garden)preferred=houses;
      else if(edge===main && use==="business")preferred=key%4===0?hotel:offices;
      else if(edge.street.width>=10 && (use==="station-mixed"||use==="high-street"))
        preferred=key%3===0?hotel:key%3===1?offices:apartments;
      const ordered=program?.(edge.street,key,edge===main)??[
        ...preferred.slice(key%preferred.length),...preferred.slice(0,key%preferred.length),...apartments,...(garden?houses:[])];
      let advanced=false;
      for(const model of new Set(ordered)){
        if(garden&&model.floors>3)continue;
        const width=Math.abs(model.exit[1])*model.width+Math.abs(model.exit[0])*model.depth;
        if(start+width>end || !fitsBudget(model))continue;
        if(!frontage.place(models.indexOf(model),edge.k,(start+width/2)/edge.length,cityWalkWidth(edge.street)+code.frontGarden))continue;
        footprint+=plate(model);floorArea+=gross(model);
        start+=width+code.sideGap;advanced=true;break;
      }
      if(!advanced)start+=program?2:5;
    }
  }
}

export function peninsulaFrontagePlan(id:string,wards:Block[],station:Block|undefined,square:Block|undefined,models:TownModel[],centre?:XZ){
  if(!onPeninsula(id)&&!id.startsWith("cape-"))return;
  const toStation=walkingDistances(wards,station),toSquare=walkingDistances(wards,square);
  const toLandmark=walkingDistances(wards,id==="cape"?wards.find(b=>b.landmark):undefined);
  const towerParcels=new Map<Block,TowerGroup>(),twins={built:false};
  const program=centre?districtBuildings(models,centre):undefined;
  if(toLandmark.size)for(const ward of wards){
    const distance=walkTo(ward,toLandmark);
    const width=Math.max(...ward.streets.map(s=>s.width));
    if(width<10 || distance>(width>=13?490:330))continue;
    const variety=seedOf(ward.streets[0].id,ward.corners[0].id)%2;
    const floors=distance<205?32:distance<260?18+4*variety:distance<=330?18+6*variety:15+3*variety;
    towerParcels.set(ward,{floors,twins:distance<=330?twins:undefined});
  }
  function zone(block:Block):PeninsulaUse{
    const rank=Math.max(...block.streets.map(s=>s.width));
    const civicWalk=walkTo(block,toSquare),stationWalk=walkTo(block,toStation);
    if(towerParcels.has(block) || id==="cape"&&civicWalk<=245&&rank>=12)return "business";
    if(centre){
      const band=metroBand(centre,block.center);
      if(band==="core")return "business";
      if(stationWalk<=400)return "station-mixed";
      if(band==="outer")return rank>=10&&civicWalk<=280?"high-street":"garden";
      return rank>=10&&civicWalk<=325?"high-street":"residential";
    }
    if(stationWalk<=400)return "station-mixed";
    if(rank>=10&&civicWalk<=325)return "high-street";
    if(id==="gardens"||civicWalk>510&&rank<10)return "garden";
    return "residential";
  }
  return {zone,towerParcel:(block:Block)=>towerParcels.has(block),institutionWalk:(block:Block)=>walkTo(block,station?toStation:toSquare),
    build:(block:Block,frontage:Frontage)=>{
      const use=zone(block);
      buildPeninsulaBlock(block,use,models,frontage,towerParcels.get(block),
        program?(street,key,main)=>program(id,street,key,main,use,block.center):undefined);
    }};
}
