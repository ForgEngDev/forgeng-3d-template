import type {XZ} from "./contracts.ts";

export type ShippingKind="tanker"|"cargoShip"|"touristShip";
export type CoastalSector="south"|"east"|"north"|"west";
type Bounds={west:number;east:number;north:number;south:number};
type WaterClear=(x:number,z:number)=>boolean;

export interface ShippingCircuit {
  sector:CoastalSector;
  points:XZ[];
  chain:number[];
  length:number;
}

export interface CoastalVessel {
  circuit:ShippingCircuit;
  kind:ShippingKind;
  phase:number;
}

const mix=(a:XZ,b:XZ,t:number):XZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const distance=(a:XZ,b:XZ)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

/** Survey each coast inward from open water, then join the two clear lanes into a circuit. */
export function planCoastalShipping(bounds:Bounds,clear:WaterClear):ShippingCircuit[]{
  const {west,east,north,south}=bounds;
  const sectors=[
    {name:"south",lo:west,hi:east,reach:south-north,point:(u:number,d:number):XZ=>[u,south-d]},
    {name:"east",lo:north,hi:south,reach:east-west,point:(u:number,d:number):XZ=>[east-d,u]},
    {name:"north",lo:west,hi:east,reach:south-north,point:(u:number,d:number):XZ=>[u,north+d]},
    {name:"west",lo:north,hi:south,reach:east-west,point:(u:number,d:number):XZ=>[west+d,u]},
  ] as const;
  const routes:ShippingCircuit[]=[];
  for(const sector of sectors){
    const runs:{u:number;inset:number}[][]=[];
    let run:{u:number;inset:number}[]=[];
    const finishRun=()=>{if(run.length>=5)runs.push(run);run=[];};
    for(let u=sector.lo+480;u<=sector.hi-480;u+=195){
      let coast=0;
      for(let d=115;d<sector.reach*.58;d+=88){
        if(!clear(...sector.point(u,d))){coast=d;break;}
      }
      // The outward lane must stay between the shore lane and the open-water boundary.
      const inset=coast-310;
      const previous=run.at(-1);
      if(inset<350){finishRun();continue;}
      if(previous&&Math.abs(previous.inset-inset)>420)finishRun();
      run.push({u,inset});
    }
    finishRun();
    const candidates:ShippingCircuit[]=[];
    for(const points of runs){
      for(const clearance of [0,105,190]){
        const stations=points.map(({u,inset},i)=>{
          const relaxed=(inset+(points[i-1]?.inset??inset)+(points[i+1]?.inset??inset))/3;
          return {u,d:Math.min(inset,relaxed)-clearance};
        });
        if(stations.some(({d})=>d<275))continue;
        const inner=stations.map(({u,d})=>sector.point(u,d));
        const outer=stations.map(({u,d})=>sector.point(u,d-155)).reverse();
        let rounded=[...inner,...outer];
        // Round both turning basins and simplify the bends between survey stations.
        for(let i=0;i<2;i++)rounded=rounded.flatMap((p,j)=>{
          const next=rounded[(j+1)%rounded.length];
          return [mix(p,next,.18),mix(p,next,.82)];
        });
        const loop=[...rounded,rounded[0]],chain=[0];
        let valid=true;
        for(let i=1;i<loop.length&&valid;i++){
          const a=loop[i-1],b=loop[i],span=distance(a,b),steps=Math.max(1,Math.ceil(span/31));
          chain.push(chain.at(-1)!+span);
          const nx=(b[1]-a[1])/span,nz=(a[0]-b[0])/span;
          for(let j=0;j<=steps&&valid;j++){
            const [x,z]=mix(a,b,j/steps);
            valid=[-47,0,47].every(offset=>clear(x+offset*nx,z+offset*nz));
          }
        }
        if(valid){
          candidates.push({sector:sector.name,points:loop,chain,length:chain.at(-1)!});
          break;
        }
      }
    }
    routes.push(...candidates.sort((a,b)=>b.length-a.length).slice(0,2));
  }
  return routes;
}

export function coastalFleet(circuits:ShippingCircuit[]):CoastalVessel[]{
  return circuits.flatMap((circuit,index)=>{
    const count=Math.max(2,Math.min(5,Math.round(circuit.length/1250)));
    const kinds:ShippingKind[]=["tanker","cargoShip","touristShip","tanker","cargoShip"];
    return Array.from({length:count},(_,slot)=>({
      circuit,kind:kinds[slot],phase:(slot+.23+.14*(index%4))/count,
    }));
  });
}

function pointAt(path:ShippingCircuit,d:number):XZ{
  const {length,points,chain}=path;
  const s=((d%length)+length)%length;
  let lo=0,hi=chain.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(chain[mid]>s)hi=mid;else lo=mid;}
  return mix(points[lo],points[hi],(s-chain[lo])/(chain[hi]-chain[lo]));
}

export function coastalVesselPose(vessel:CoastalVessel,seconds:number){
  const path=vessel.circuit,d=path.length*vessel.phase+5.4*seconds;
  const [x,z]=pointAt(path,d),a=pointAt(path,d-18),b=pointAt(path,d+18);
  return {x,z,yaw:Math.atan2(b[1]-a[1],b[0]-a[0])};
}
