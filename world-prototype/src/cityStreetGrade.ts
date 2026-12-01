import type {Earthwork,Road,V3} from "./contracts.ts";
import {cityWalkWidth} from "./cityPavement.ts";
import {onPeninsula} from "./peninsulaStreets.ts";

/** Survey the roadbed through each block. Shared intersections constrain all
 * their approaches, while the ground on either side keeps its own elevation. */
export function gradeCityStreets(roads:Road[],ground:(x:number,z:number)=>number,limit:number):Earthwork[]{
  type Station={point:V3;lower:number;upper:number;next:{station:Station;rise:number}[];queued:boolean};
  const stations=new Map<V3,Station>(),queue:Station[]=[];
  function station(point:V3){
    let value=stations.get(point);
    if(!value){
      const height=ground(point[0],point[2]);
      value={point,lower:height,upper:height,next:[],queued:true};
      stations.set(point,value);queue.push(value);
    }
    return value;
  }
  const beds=roads.map(road=>{
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    const count=Math.max(1,Math.ceil(length/12)),points=[a];
    const peninsula=onPeninsula(road.id.split("-",1)[0]);
    const target=peninsula?(road.width>=17?.06:road.width>=10?.075:.09):road.id.startsWith("terraces-")?.079:road.width>=12?.092:.12;
    const maxGrade=Math.min(limit,target);
    const rise=maxGrade*length/count;
    let last=station(a);
    for(let i=1;i<=count;i++){
      const p:V3=i===count?b:[a[0]+dx*i/count,0,a[2]+dz*i/count],current=station(p);
      last.next.push({station:current,rise});current.next.push({station:last,rise});
      last=current;points.push(p);
    }
    return {road,points};
  });
  // Propagate minimum cuts and fills until all connecting grades are feasible.
  // Their midpoint is still feasible and shares the correction across a break of slope.
  for(let head=0;head<queue.length;head++){
    const current=queue[head];current.queued=false;
    for(const {station:neighbour,rise} of current.next){
      const lower=Math.min(neighbour.lower,current.lower+rise);
      const upper=Math.max(neighbour.upper,current.upper-rise);
      if(lower===neighbour.lower && upper===neighbour.upper)continue;
      neighbour.lower=lower;neighbour.upper=upper;
      if(!neighbour.queued){queue.push(neighbour);neighbour.queued=true;}
    }
  }
  for(const s of stations.values())s.point[1]=(s.lower+s.upper)/2;
  return beds.map(({road,points})=>{
    let steepest=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      steepest=Math.max(steepest,Math.abs(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]));
    }
    road.maxGrade=steepest;
    return {id:road.id,kind:"road",points,halfWidth:road.width/2+cityWalkWidth(road),blend:5,operation:"cut-fill"};
  });
}
