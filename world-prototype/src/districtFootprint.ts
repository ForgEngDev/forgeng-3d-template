import type {V3} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";

export interface BlockRun {row:number; first:number; last:number}
export interface DistrictFootprint {runs:BlockRun[]; spacing:number; cols:number; rows:number; boundary?:[number,number,number,number][]}

type Boundary=NonNullable<DistrictFootprint["boundary"]>;
const boundaryRows=new WeakMap<Boundary,{length:number;rows:Map<number,Boundary>}>();
// A horizontal containment ray and its clearance circle can only touch edges
// in this northing band. Survey phases replace boundaries or append new rings.
function edgesAt(boundary:Boundary,z:number,margin:number){
  const band=100,padding=32;
  if(boundary.length<64 || margin>padding)return boundary;
  let index=boundaryRows.get(boundary);
  if(!index || index.length!==boundary.length){
    const rows=new Map<number,Boundary>();
    for(const edge of boundary){
      const first=Math.floor((Math.min(edge[1],edge[3])-padding)/band);
      const last=Math.floor((Math.max(edge[1],edge[3])+padding)/band);
      for(let row=first;row<=last;row++){
        const edges=rows.get(row);
        if(edges)edges.push(edge);else rows.set(row,[edge]);
      }
    }
    index={length:boundary.length,rows};boundaryRows.set(boundary,index);
  }
  return index.rows.get(Math.floor(z/band))??[];
}

export function inDistrict(city:DistrictFootprint & {center:V3;yaw:number;halfWidth:number;halfDepth:number},x:number,z:number,margin:number){
  const dx=x-city.center[0],dz=z-city.center[2];
  if(Math.abs(dx)>city.halfWidth+city.halfDepth+margin*2 || Math.abs(dz)>city.halfWidth+city.halfDepth+margin*2)return false;
  if(city.boundary){
    let inside=false;
    for(const [ax,az,bx,bz] of edgesAt(city.boundary,z,margin)){
      if((az>z)!==(bz>z) && x<ax+(bx-ax)*(z-az)/(bz-az))inside=!inside;
      if(x<Math.min(ax,bx)-margin||x>Math.max(ax,bx)+margin||z<Math.min(az,bz)-margin||z>Math.max(az,bz)+margin)continue;
      const ux=bx-ax,uz=bz-az,f=Math.max(0,Math.min(1,((x-ax)*ux+(z-az)*uz)/(ux*ux+uz*uz||1)));
      if((x-ax-ux*f)**2+(z-az-uz*f)**2<=margin*margin)return true;
    }
    return inside;
  }
  const c=Math.cos(city.yaw),s=Math.sin(city.yaw),u=dx*c+dz*s+city.cols*city.spacing/2,v=dz*c-dx*s+city.rows*city.spacing/2;
  return city.runs.some(r=>v>=r.row*city.spacing-margin && v<=(r.row+1)*city.spacing+margin &&
    u>=r.first*city.spacing-margin && u<=(r.last+1)*city.spacing+margin);
}

/** Grow a connected street network into the cheapest buildable neighbouring lots.
 * Sample beyond the curb so the earthworks leave a strip of natural bank. */
export function growDistrict(cols:number,rows:number,spacing:number,capital:boolean,at:(u:number,v:number)=>V3,t:Terrain,clear:(x:number,z:number)=>boolean,minimumFraction=capital?.42:.70){
  type Block={i:number;j:number;cost:number};
  const middle=Math.floor(cols/2),coreRow=capital?2:Math.floor(rows/2);
  const seen=new Map<string,Block|null>(),fringe=new Set<Block>(),built=new Set<Block>();
  function survey(i:number,j:number){
    const key=i+","+j;
    if(seen.has(key))return seen.get(key);
    seen.set(key,null);
    if(i< -3||i>=cols+3||j< -3||j>=rows+3)return;
    const u=(i+.5-cols/2)*spacing,v=(j+.5-rows/2)*spacing;
    let low=Infinity,high=-Infinity,cut=0;
    const heights:number[]=[];
    for(const a of [-.66,0,.66])for(const b of [-.66,0,.66]){
      const [x,y,z]=at(u+a*spacing,v+b*spacing),h=t.base(x,z),water=t.waterLevel(x,z);
      if(h<water+1.65 || y<water+1.1 || t.landscape.wetAt(x,z)>.12 || !clear(x,z))return;
      // Keep cross-slope streets off steep shoulders at the edge of the cape.
      const k=heights.length;
      if(capital && (k%3!==0 && Math.abs(h-heights[k-1])>spacing*.66*.18 ||
        k>=3 && Math.abs(h-heights[k-3])>spacing*.66*.18))return;
      heights.push(h);
      low=Math.min(low,h); high=Math.max(high,h);cut=Math.max(cut,Math.abs(h-y));
    }
    if(high-low>spacing*.32 || cut>(capital?35:16))return;
    const cost=Math.hypot((i-middle)*1.15,(j-rows*.45)*.84)+(high-low)*.21+cut*.19;
    const block={i,j,cost};seen.set(key,block);return block;
  }
  function occupy(b:Block){
    built.add(b);fringe.delete(b);
    for(const [di,dj] of [[0,-1],[1,0],[0,1],[-1,0]]){
      const n=survey(b.i+di,b.j+dj);if(n&&!built.has(n))fringe.add(n);
    }
  }
  for(let j=coreRow;j<=coreRow+Number(capital);j++)for(let i=middle;i<=middle+Number(capital);i++){
    const b=survey(i,j);if(!b)return;occupy(b);
  }
  const budget=cols*rows-(cols>3?4:0);
  while(built.size<budget && fringe.size){
    let next:Block|undefined;
    for(const b of fringe)if(!next||b.cost<next.cost)next=b;
    occupy(next!);
  }
  if(built.size<Math.ceil(budget*minimumFraction))return;
  const blocks=[...built].sort((a,b)=>a.j-b.j||a.i-b.i);
  const runs:BlockRun[]=[];
  for(const {i,j} of blocks){
    const last=runs.at(-1);
    if(last?.row===j&&last.last===i-1)last.last=i;
    else runs.push({row:j,first:i,last:i});
  }
  // Join the island road at an exposed junction on the inland edge.
  const back=blocks.at(-1)!.j,gate=blocks.filter(b=>b.j===back).sort((a,b)=>Math.abs(a.i-middle)-Math.abs(b.i-middle))[0];
  return {blocks,runs,gate:[gate.i,back+1] as const};
}
