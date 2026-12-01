import type {V3, XZ} from "./contracts.ts";
import {clamp, distance, grade, mix} from "./math.ts";
import {EAST, NORTH, SOUTH, WEST} from "./terrain.ts";

type Height = (x:number,z:number)=>number;
interface Tie { point:V3; direction:XZ }
interface AlignmentOptions {
  start:Tie; end:Tie; ground:Height; water:number; limit:number;
  allowed?:(x:number,z:number)=>boolean;
}

/** Search several cross-slope corridors. Keeping the previous lateral step in
 * the state makes a reverse bend cost more than continuing along a contour. */
export function ruralAlignment({start,end,ground,water,limit,allowed}:AlignmentOptions) {
  const offset=(tie:Tie, metres:number):XZ=>[tie.point[0]+tie.direction[0]*metres,tie.point[2]+tie.direction[1]*metres];
  const first=offset(start,0), last=offset(end,0);
  const lead=Math.min(24,distance(first,last)/9);
  const a=offset(start,lead), b=offset(end,-lead), length=distance(a,b);
  const ux=(b[0]-a[0])/length, uz=(b[1]-a[1])/length;
  const stations=Math.max(2,Math.round(length/44)), span=length/stations;
  const side=18, lanes=17, directions=5, middle=(lanes-1)/2;
  type Cell={point:XZ; height:number; cross:number};
  const grid: (Cell|undefined)[][]=[];
  const permitted=(x:number,z:number)=>x>WEST+10 && x<EAST-10 && z>=NORTH-.001 && z<=SOUTH+.001 && (!allowed || allowed(x,z));
  for(let i=0;i<=stations;i++){
    const row:(Cell|undefined)[]=[];
    for(let j=0;j<lanes;j++){
      const shift=(j-middle)*side, x=a[0]+ux*i*span-uz*shift,z=a[1]+uz*i*span+ux*shift;
      if((i===0 || i===stations) && j!==middle || !permitted(x,z))continue;
      const height=ground(x,z);
      if(height<water+.85)continue;
      const cross=(ground(x-uz*6,z+ux*6)-ground(x+uz*6,z-ux*6))/12;
      row[j]={point:[x,z],height,cross};
    }
    grid.push(row);
  }
  const startKey=middle*directions+2, size=lanes*directions;
  let costs=new Float64Array(size).fill(Infinity);
  costs[startKey]=0;
  const back:Int16Array[]=[];
  for(let i=1;i<=stations;i++){
    const next=new Float64Array(size).fill(Infinity), parents=new Int16Array(size).fill(-1);
    for(let j=0;j<lanes;j++){
      const to=grid[i][j];
      if(!to)continue;
      for(let step=-2;step<=2;step++){
        const from=grid[i-1][j-step];
        if(!from)continue;
        const mid:XZ=[(from.point[0]+to.point[0])/2,(from.point[1]+to.point[1])/2];
        const h=ground(...mid);
        if(h<water+.85 || !permitted(...mid))continue;
        const run=Math.hypot(span,step*side);
        const slope=Math.max(Math.abs(to.height-h),Math.abs(h-from.height))*2/run;
        const cost=run*(1+3*slope*slope+65*Math.max(0,slope-limit*.82)**2+.9*to.cross**2)
          +1.8*Math.abs(h-(to.height+from.height)/2);
        const key=j*directions+step+2;
        for(let d=0;d<directions;d++){
          const previous=(j-step)*directions+d;
          const total=costs[previous]+cost+8*(step-(d-2))**2;
          if(total<next[key]){ next[key]=total;parents[key]=previous; }
        }
      }
    }
    back.push(parents);costs=next;
  }
  let key=startKey;
  for(let d=0;d<directions;d++)if(costs[middle*directions+d]<costs[key])key=middle*directions+d;
  if(!Number.isFinite(costs[key]))return;
  const knots:XZ[]=[last];
  for(let i=stations;i>=0;i--){
    knots.push(grid[i][Math.floor(key/directions)]!.point);
    if(i)key=back[i-1][key];
  }
  knots.push(first);knots.reverse();
  // Tangent-continuous quadratic bends between adjacent control-point midpoints.
  const center:XZ[]=[first];
  let left=first;
  for(let i=1;i<knots.length-1;i++){
    const p=knots[i],q=knots[i+1];
    const right:XZ=i===knots.length-2?last:[(p[0]+q[0])/2,(p[1]+q[1])/2];
    const n=Math.max(2,Math.ceil((distance(left,p)+distance(p,right))/4));
    for(let j=1;j<=n;j++){
      const t=j/n, s=1-t;
      center.push([s*s*left[0]+2*s*t*p[0]+t*t*right[0],s*s*left[1]+2*s*t*p[1]+t*t*right[1]]);
    }
    left=right;
  }
  const chain=[0];
  for(let i=1;i<center.length;i++)chain.push(chain[i-1]+distance(center[i-1],center[i]));
  const total=chain.at(-1)!, count=Math.ceil(total/4), ds=total/count;
  const cap=Math.min(.073,limit*.86), shoulder=Math.min(5,Math.floor(count/8));
  const y0=start.point[1],y1=end.point[1];
  if(Math.abs(y1-y0)>(count-2*shoulder)*ds*cap)return;
  const points:V3[]=[],natural:number[]=[],levels:number[]=[];
  let seg=1;
  for(let i=0;i<=count;i++){
    const station=i*ds;
    while(seg<chain.length-1 && chain[seg]<station)seg++;
    const f=clamp((station-chain[seg-1])/(chain[seg]-chain[seg-1]),0,1);
    const x=mix(center[seg-1][0],center[seg][0],f),z=mix(center[seg-1][1],center[seg][1],f);
    const h=ground(x,z);
    if(h<water+.65 || !permitted(x,z))return;
    points.push([x,h,z]);natural.push(h);
    const reach=Math.max(0,count-shoulder-i)*ds*cap;
    const fromStart=Math.max(0,i-shoulder)*ds*cap;
    levels.push(clamp(h,Math.max(y0-fromStart,y1-reach),Math.min(y0+fromStart,y1+reach)));

  }
  // Bound from both directions so a crest starts a cut before the summit and a
  // hollow starts a fill before the bottom, independently of travel direction.
  const low=levels.slice(),high=levels.slice();
  for(const direction of [1,-1]){
    for(let k=1;k<=count;k++){
      const i=direction===1?k:count-k,previous=i-direction;
      low[i]=Math.min(low[i],low[previous]+ds*cap);
      high[i]=Math.max(high[i],high[previous]-ds*cap);
    }
  }
  for(let i=0;i<=count;i++)levels[i]=(low[i]+high[i])/2;
  // Smooth the bounded profile by station distance, keeping both junctions level.
  let earthwork=0,maxGrade=0;
  for(let i=0;i<=count;i++){
    let sum=0;
    for(let j=-shoulder;j<=shoulder;j++)sum+=levels[clamp(i+j,0,count)];
    points[i][1]=sum/(2*shoulder+1);
    earthwork+=(points[i][1]-natural[i])**2*ds;
  }
  points[0]=start.point;points[count]=end.point;
  for(let i=1;i<=count;i++)maxGrade=Math.max(maxGrade,grade(points[i-1],points[i]));
  if(maxGrade>Math.min(limit,.081))return;
  return {points,maxGrade,cost:total+earthwork*.65};
}
