import type {V3,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import {noise} from "./math.ts";
import {onPeninsula,peninsulaSurvey} from "./peninsulaStreets.ts";

export interface Junction {i:number;j:number;id:string;point:V3}
export interface StreetBlock {i:number;j:number;corners:Junction[];landmark:boolean; area:number}
interface GridBlock {i:number;j:number}

/** Keep the surveyed developable land, then group it into actual street blocks.
 * Staggered breaks in parallel streets create three-way junctions. Beach and
 * hillside streets move toward the nearest low-cut, dry alignment. */
export function urbanBlocks(id:string,cols:number,rows:number,spacing:number,
  surveyed:GridBlock[],gate:readonly [number,number],seed:number,
  at:(u:number,v:number)=>V3,t:Terrain,clear:(x:number,z:number)=>boolean, transit?:{row:number;first:number;last:number}){
  const cells=new Set(surveyed.map(b=>b.i+","+b.j)),done=new Set<string>();
  const cache=new Map<string,Junction>(),blocks:StreetBlock[]=[],mid=Math.floor(cols/2);
  const phase=(seed>>>0)%573/80;
  const has=(i:number,j:number)=>cells.has(i+","+j);
  const surveyedJunction=onPeninsula(id)?peninsulaSurvey(surveyed,cols,rows,spacing,at,t,clear):undefined;
  // A large tower needs a broad, naturally level parcel. Survey complete
  // two-block squares away from the reserved canal and rank the foundation relief.
  let landmark:GridBlock|undefined,bestGround=Infinity;
  if(id==="cape")for(const cell of surveyed){
    const {i,j}=cell;
    if(!has(i+1,j)||!has(i,j+1)||!has(i+1,j+1)||
      transit && j<=transit.row && j+1>=transit.row && i<=transit.last && i+1>=transit.first)continue;
    const u=(i+1-cols/2)*spacing,v=(j+1-rows/2)*spacing;
    let low=Infinity,high=-Infinity;
    for(const du of [-55,0,55])for(const dv of [-55,0,55]){
      const p=at(u+du,v+dv),h=t.base(p[0],p[2]);
      low=Math.min(low,h);high=Math.max(high,h);
    }
    const score=high-low+.001*Math.hypot(u,v);
    if(score<bestGround){bestGround=score;landmark=cell;}
  }
  function node(i:number,j:number):Junction{
    const key=i+","+j,existing=cache.get(key);if(existing)return existing;
    const u=(i-cols/2)*spacing,v=(j-rows/2)*spacing;
    const interior=has(i-1,j-1)&&has(i,j-1)&&has(i-1,j)&&has(i,j);
    const alongside=transit && i>=transit.first && i<=transit.last+1 && (j===transit.row||j===transit.row+1);
    const plazaEdge=landmark && i>=landmark.i && i<=landmark.i+2 && j>=landmark.j && j<=landmark.j+2;
    if(plazaEdge){
      const point=at(u,v),result={i,j,id:id+"-"+i+"-"+j,point};cache.set(key,result);return result;
    }
    if(surveyedJunction && interior && !alongside && (i!==gate[0] || j!==gate[1])){
      const point=surveyedJunction(i,j),result={i,j,id:id+"-"+i+"-"+j,point};cache.set(key,result);return result;
    }
    const metropolitan=id==="cape"||id.startsWith("terraces");
    const shift=alongside?.18:interior?1:.52;
    // A bend carries through several intersections. The side streets change
    // block length without making every avenue zigzag from corner to corner.
    const shear=spacing*shift*(metropolitan&&interior?
      .63*Math.sin(j*.34+phase)+.18*Math.sin(i*.71+phase*.53):.43*Math.sin(j*.88+phase)+.15*Math.sin(i*.84+phase*.53));
    const bend=spacing*shift*(metropolitan&&interior?
      .59*Math.sin(i*.32+phase*.7)+.20*Math.sin(j*.64+i*.19+phase):.33*Math.sin(i*.97+phase*.7)+.17*Math.sin(j*.93+i*.48+phase));
    let best=Infinity,p=at(u,v);
    if(i!==gate[0]||j!==gate[1])for(const x of [-.12,0,.12])for(const z of [-.12,0,.12]){
      const q=at(u+shear+spacing*x,v+bend+spacing*z),h=t.base(q[0],q[2]);
      if(h<t.waterLevel(q[0],q[2])+2 || t.landscape.wetAt(q[0],q[2])>.1 || !clear(q[0],q[2]))continue;
      const cut=Math.abs(h-q[1]),cost=cut+(metropolitan&&interior?112:35)*(x*x+z*z);
      if(cost<best){best=cost;p=q;}
    }
    const result={i,j,id:id+"-"+i+"-"+j,point:p};cache.set(key,result);return result;
  }
  function add(i:number,j:number,width:number,depth:number,landmark=false){
    const corners:Junction[]=[];
    for(let a=0;a<width;a++)corners.push(node(i+a,j));
    for(let b=0;b<depth;b++)corners.push(node(i+width,j+b));
    for(let a=width;a>0;a--)corners.push(node(i+a,j+depth));
    for(let b=depth;b>0;b--)corners.push(node(i,j+b));
    for(let b=0;b<depth;b++)for(let a=0;a<width;a++)done.add((i+a)+","+(j+b));
    blocks.push({i,j,corners,landmark,area:width*depth});
  }
  if(landmark)add(landmark.i,landmark.j,2,2,true);
  for(const {i,j} of surveyed){
    if(done.has(i+","+j))continue;
    const reserved=(a:number,b:number)=>transit?.row===b && a>=transit.first && a<=transit.last;
    if(reserved(i,j)){add(i,j,1,1);continue;}
    const available=(a:number,b:number)=>has(a,b)&&!done.has(a+","+b)&&!reserved(a,b);
    if(surveyedJunction){
      // Short blocks feed the station from both sides. Away from its pedestrian
      // catchment, omit alternating cross streets where they would climb the
      // steepest face, retaining a through route along the contour.
      const nearStation=transit && Math.hypot((transit.first+transit.last)/2-i,transit.row-j)<2.8;
      const a=node(i,j).point,b=node(i+1,j).point,c=node(i,j+1).point;
      const h=t.base(a[0],a[2]),along=Math.abs(t.base(b[0],b[2])-h),across=Math.abs(t.base(c[0],c[2])-h);
      if(!nearStation && (i+j)%2===0 && across>=along && i+1!==mid && available(i+1,j))add(i,j,2,1);
      else if(!nearStation && (i-j)%3===0 && across<along && available(i,j+1))add(i,j,1,2);
      else add(i,j,1,1);
      continue;
    }
    const n=noise(i*.71,j*.89,seed);
    if(i+1!==mid && available(i+1,j) && ((i+j)&1)===0 && n>.20)add(i,j,2,1);
    else if(j+1!==Math.floor(rows*.44) && available(i,j+1) && ((i-j)&1)===0 && n<.12)add(i,j,1,2);
    else add(i,j,1,1);
  }
  return {blocks,gate:node(...gate)};
}

export function blockCenter(corners:Junction[]):XZ{
  return corners.reduce<XZ>((p,q)=>[p[0]+q.point[0]/corners.length,p[1]+q.point[2]/corners.length],[0,0]);
}

