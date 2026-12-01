import type {V3} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {Junction,StreetBlock} from "./urbanBlocks.ts";

export function onPeninsula(id:string){
  return id==="cape" || id==="east" || id==="gardens" || id==="bay";
}

const pair=(a:Junction,b:Junction)=>[a.id,b.id].sort().join("_");
const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);

/** Work in the existing shore-facing survey frame. A cross street fans gently
 * towards the centre of the developable strip where the headland narrows.
 * Within that frame slide an intersection towards the contour between its
 * neighbours. Boundary ties, platform edges and landmark parcels stay fixed. */
export function peninsulaSurvey(cells:{i:number;j:number}[],cols:number,rows:number,spacing:number,
  at:(u:number,v:number)=>V3,t:Terrain,clear:(x:number,z:number)=>boolean){
  const extents=new Map<number,{first:number;last:number}>();
  for(const {i,j} of cells){
    const row=extents.get(j)??{first:i,last:i+1};
    row.first=Math.min(row.first,i);row.last=Math.max(row.last,i+1);extents.set(j,row);
  }
  const height=(p:V3)=>t.base(p[0],p[2]);
  return (i:number,j:number):V3=>{
    let sum=0,weight=0;
    for(let k=-3;k<=2;k++){
      const row=extents.get(j+k);
      if(!row)continue;
      const w=3.5-Math.abs(k+.5);
      sum+=w*((row.first+row.last)/2-cols/2);weight+=w;
    }
    const offset=Math.tanh(sum/(weight||1)/2)*.37;
    const u=(i-cols/2+offset)*spacing,v=(j-rows/2)*spacing;
    const west=height(at(u-spacing,v)),east=height(at(u+spacing,v));
    const north=height(at(u,v-spacing)),south=height(at(u,v+spacing));
    let result=at(u,v),best=Infinity;
    for(const du of [-.13,0,.13])for(const dv of [-.22,-.11,0,.11,.22]){
      const p=at(u+du*spacing,v+dv*spacing),h=height(p);
      if(h<t.waterLevel(p[0],p[2])+2 || t.landscape.wetAt(p[0],p[2])>.10 || !clear(p[0],p[2]))continue;
      // The long streets along the waterfront get the gentler profile.
      const cost=Math.abs(h-(west+east)/2)*1.6+Math.abs(h-(north+south)/2)*.45+spacing*(du*du+dv*dv)*.65;
      if(cost<best){best=cost;result=p;}
    }
    return best===Infinity?at((i-cols/2)*spacing,v):result;
  };
}

interface Arc {to:Junction; key:string; cost:number}
interface Step {node:Junction; incoming?:Arc; previous?:Step; cost:number}

/** Lay out continuous rights of way on the surveyed blocks, from the regional
 * entrance to the station and the harbour. District collectors feed this
 * network rather than arbitrarily widening every fourth row of streets. */
export function peninsulaStreetWidths(id:string,blocks:StreetBlock[],gate:Junction,
  transit:{row:number;first:number;last:number}|undefined,t:Terrain){
  const widths=new Map<string,number>(),links=new Map<Junction,Arc[]>(),counts=new Map<string,number>();
  const central=id==="cape",primary=central?17.6:12.4,secondary=central?12.4:10.4;
  function link(from:Junction,to:Junction,key:string,cost:number){
    const connections=links.get(from)??[];
    connections.push({to,key,cost});links.set(from,connections);
  }
  for(const {corners} of blocks)for(let i=0;i<corners.length;i++){
    const a=corners[i],b=corners[(i+1)%corners.length],key=pair(a,b);
    counts.set(key,(counts.get(key)??0)+1);
    if(counts.get(key)!==1)continue;
    const length=run(a.point,b.point);
    const ha=t.base(a.point[0],a.point[2]),hb=t.base(b.point[0],b.point[2]);
    const hm=t.base((a.point[0]+b.point[0])/2,(a.point[2]+b.point[2])/2);
    const climb=Math.abs(ha-hm)+Math.abs(hm-hb),cost=length+climb*6;
    link(a,b,key,cost);link(b,a,key,cost);
  }
  const nodes=[...links.keys()];
  const perimeter=nodes.filter(n=>links.get(n)!.some(r=>counts.get(r.key)===1));
  if(!perimeter.length || !links.has(gate))return widths;
  function best(candidates:Junction[],score:(n:Junction)=>number){
    let selected=candidates[0],low=Infinity;
    for(const n of candidates){const value=score(n);if(value<low){low=value;selected=n;}}
    return selected;
  }
  function route(start:Junction,end:Junction,width:number){
    if(start===end)return;
    const open:Step[]=[{node:start,cost:0}],visited=new Set<string>();
    while(open.length){
      open.sort((a,b)=>b.cost-a.cost);
      const step=open.pop()!,node=step.node;
      if(node===end){
        for(let p:Step|undefined=step;p?.incoming;p=p.previous){
          const key=p.incoming.key;widths.set(key,Math.max(width,widths.get(key)??0));
        }
        return;
      }
      const state=node.id+"|"+(step.incoming?.key??"");
      if(visited.has(state))continue;
      visited.add(state);
      for(const edge of links.get(node)!){
        if(edge.key===step.incoming?.key)continue;
        const p=node.point,to=edge.to.point,from=step.previous?.node.point;
        const turn=from?1-((p[0]-from[0])*(to[0]-p[0])+(p[2]-from[2])*(to[2]-p[2]))/(run(p,from)*run(p,to)):0;
        open.push({node:edge.to,incoming:edge,previous:step,cost:step.cost+edge.cost+Math.max(0,turn)*78});
      }
    }
  }
  const mean=(key:"i"|"j")=>nodes.reduce((sum,n)=>sum+n[key],0)/nodes.length;
  const stationI=transit?(transit.first+transit.last+1)/2:mean("i");
  const stationJ=transit?transit.row+1:mean("j");
  const station=best(nodes,n=>Math.hypot(n.i-stationI,n.j-stationJ));
  // j increases inland in the shore-facing district frame. Anchor the last
  // street at a dry seaward frontage with a moderate natural grade.
  const seaward=best(perimeter,n=>n.j+.36*Math.abs(n.i-station.i)+.012*t.base(n.point[0],n.point[2]));
  route(gate,station,primary);
  route(station,seaward,primary);
  for(const side of [-1,1]){
    const edge=best(perimeter,n=>side*n.i+.62*Math.abs(n.j-station.j));
    route(station,edge,secondary);
  }
  if(central){
    // Feed outlying neighbourhoods only when the existing distributor is
    // beyond an ordinary walk. Tie every new branch to an existing junction.
    for(let branch=0;branch<4;branch++){
      const served=nodes.filter(n=>links.get(n)!.some(e=>widths.has(e.key)));
      if(!served.length)break;
      const gap=(n:Junction)=>Math.min(...served.map(other=>run(n.point,other.point)));
      const outlying=best(perimeter,n=>-gap(n));
      if(gap(outlying)<310)break;
      route(outlying,best(served,n=>run(n.point,outlying.point)),10.4);
    }
  }
  return widths;
}
