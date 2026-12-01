import type {V3,XZ} from "./contracts.ts";
import {EAST,NORTH,SOUTH,WEST,type Terrain} from "./terrain.ts";

export const horizontal=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
export const xz=(p:V3):XZ=>[p[0],p[2]];
export const lerpXZ=(a:XZ,b:XZ,t:number):XZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function unit(a:XZ,b:XZ):XZ{
  const d=horizontal(a,b)||1;
  return [(b[0]-a[0])/d,(b[1]-a[1])/d];
}
export const offset=(p:XZ,dir:XZ,along:number,lateral=0):XZ=>[p[0]+dir[0]*along-dir[1]*lateral,p[1]+dir[1]*along+dir[0]*lateral];

export function clearSegment(a:XZ,b:XZ,free:(x:number,z:number)=>boolean,step=9){
  const n=Math.max(1,Math.ceil(horizontal(a,b)/step));
  for(let i=0;i<=n;i++)if(!free(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n))return false;
  return true;
}

/** Eight-connected survey grid with virtual endpoints. The coast, high ground,
 * and changes of elevation carry costs. Active airfields and occupied lots are excluded. */
export function railRoute(a:XZ,b:XZ,terrain:Terrain,free:(x:number,z:number)=>boolean,streetGap:(x:number,z:number)=>number,departure?:XZ,arrival?:XZ){
  const step=64,margin=1200,west=Math.max(WEST+24,Math.floor((Math.min(a[0],b[0])-margin)/step)*step);
  const north=Math.max(NORTH+24,Math.floor((Math.min(a[1],b[1])-margin)/step)*step);
  const cols=Math.ceil((Math.min(EAST-24,Math.max(a[0],b[0])+margin)-west)/step)+1;
  const rows=Math.ceil((Math.min(SOUTH-24,Math.max(a[1],b[1])+margin)-north)/step)+1;
  const total=rows*cols,goal=total,start=total+1,coordinates=(k:number):XZ=>
    k===goal?b:k===start?a:[west+k%cols*step,north+Math.floor(k/cols)*step];
  const distance=new Float64Array(total+2).fill(Infinity),from=new Int32Array(total+2).fill(-1);
  const survey=new Map<string,{h:number;weight:number;open:boolean}>();
  const regional=!!departure||!!arrival,span=horizontal(a,b),startHeight=terrain.base(...a),endHeight=terrain.base(...b);
  function sample(p:XZ){
    const key=p.join(","),cached=survey.get(key);if(cached)return cached;
    const h=terrain.base(...p),depth=Math.max(0,terrain.settings.water+1-h),gap=streetGap(...p);
    // Compare alternative corridors by the amount of earthwork a gently
    // graded route would require across hills, troughs and built-up areas.
    const fraction=span?Math.max(0,Math.min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(span*span))):0;
    const earthwork=regional?Math.min(4,Math.abs(h-startHeight-(endHeight-startHeight)*fraction)/14):0;
    const v={h,open:free(...p),weight:1+Math.min(5,depth*.055)+(depth>0?.95:0)+earthwork
      +Math.max(0,h-terrain.settings.water-65)*.007+(gap<8?(regional?1.9:.7):0)};
    survey.set(key,v);return v;
  }
  type Visit={id:number;cost:number;rank:number};
  const heap:Visit[]=[];
  function offer(id:number,previous:number,cost:number){
    if(cost>=distance[id])return;
    distance[id]=cost;from[id]=previous;
    const item={id,cost,rank:cost+horizontal(coordinates(id),b)};
    let at=heap.length;heap.push(item);
    while(at>0){const parent=(at-1)>>1;if(heap[parent].rank<=item.rank)break;heap[at]=heap[parent];at=parent;}
    heap[at]=item;
  }
  function take(){
    const first=heap[0],tail=heap.pop()!;
    if(heap.length){
      let k=0;
      while(k*2+1<heap.length){let child=k*2+1;if(child+1<heap.length&&heap[child+1].rank<heap[child].rank)child++;
        if(heap[child].rank>=tail.rank)break;heap[k]=heap[child];k=child;}
      heap[k]=tail;
    }
    return first;
  }
  offer(start,-1,0);
  while(heap.length){
    const v=take();if(v.cost!==distance[v.id])continue;
    if(v.id===goal)break;
    const p=coordinates(v.id),base=sample(p);
    const connect=(id:number)=>{
      const q=coordinates(id),len=horizontal(p,q);
      if(len<.01){offer(id,v.id,v.cost);return;}
      const end=sample(q);if(!end.open)return;
      const mid=sample(lerpXZ(p,q,.5));
      const slope=2*Math.max(Math.abs(base.h-mid.h),Math.abs(end.h-mid.h))/len;
      const dir=unit(p,q);
      const turnPenalty=(tangent:XZ)=>480*(1-dir[0]*tangent[0]-dir[1]*tangent[1])**2;
      const approach=(v.id===start&&departure?turnPenalty(departure):0)+(id===goal&&arrival?turnPenalty(arrival):0);
      const incoming=regional&&from[v.id]>=0?unit(coordinates(from[v.id]),p):dir;
      const bend=regional?225*(1-dir[0]*incoming[0]-dir[1]*incoming[1]):0;
      const cost=v.cost+approach+bend+len*(.25*base.weight+.5*mid.weight+.25*end.weight+Math.min(8,32*slope*slope));
      if(cost>=distance[id]||!mid.open||!clearSegment(p,q,free))return;
      offer(id,v.id,cost);
    };
    if(horizontal(p,b)<step*2.8)connect(goal);
    const i=Math.round((p[0]-west)/step),j=Math.round((p[1]-north)/step),r=v.id===start?2:1;
    for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){
      if((!dx&&!dz&&v.id!==start)||i+dx<0||j+dz<0||i+dx>=cols||j+dz>=rows)continue;
      connect(i+dx+(j+dz)*cols);
    }
  }
  if(from[goal]<0)return [];
  const path:XZ[]=[];
  for(let k=goal;k>=0;k=from[k])path.push(coordinates(k));
  return path.reverse().filter((p,i,all)=>!i||horizontal(all[i-1],p)>.01);
}

export function stationApproach(a:XZ,b:XZ,t:Terrain,free:(x:number,z:number)=>boolean,roadGap:(x:number,z:number)=>number,departure?:XZ,arrival?:XZ){
  const direct=railRoute(a,b,t,free,roadGap,departure,arrival);
  if(direct.length<2)return direct;
  const length=(v:XZ[])=>v.slice(1).reduce((d,p,i)=>d+horizontal(v[i],p),0);
  const ha=t.surface(...a),hb=t.surface(...b),required=Math.abs(ha-hb)/.028;
  if(length(direct)>=required||required<450)return direct;
  // On a steep pair of stations, spend distance on a contour approach before
  // choosing an expensive lowland viaduct or a deep station on the ridge.
  const span=horizontal(a,b),middle=lerpXZ(a,b,.5),d=unit(a,b);
  const width=Math.sqrt(Math.max(0,required*required-span*span))/2;
  const passes=[.8,1,1.20].flatMap(f=>[-1,1].map(sign=>offset(middle,d,0,sign*width*f)))
    .filter(p=>p[0]>WEST+40&&p[0]<EAST-40&&p[1]>NORTH+40&&p[1]<SOUTH-40&&free(...p)&&t.base(...p)>t.settings.water+1)
    .sort((p,q)=>Math.abs(t.base(...p)-(ha+hb)*.5)-Math.abs(t.base(...q)-(ha+hb)*.5));
  let best=direct,error=required-length(direct);
  for(const pass of passes){
    const first=railRoute(a,pass,t,free,roadGap,departure),last=railRoute(pass,b,t,free,roadGap,undefined,arrival);
    if(!first.length||!last.length)continue;
    const joined=first.concat(last.slice(1)),dist=length(joined),short=Math.max(0,required-dist);
    const diff=short+Math.max(0,dist-required)*.08;
    // A spur that doubles back down the same survey cells cannot carry a
    // through train. Try a pass on the opposite flank instead.
    const keys=new Set(first.slice(0,-2).map(p=>p.join(",")));
    if(last.slice(2).some(p=>keys.has(p.join(","))))continue;
    if(diff<error){best=joined;error=diff;}
    if(!short)break;
  }
  return best;
}

/** Round each survey intersection with a quadratic tangent to both incoming tangents. */
export function roundedRail(raw:XZ[],free:(x:number,z:number)=>boolean):XZ[]{
  if(raw.length<2)return raw;
  const out:XZ[]=[raw[0]];
  const append=(p:XZ)=>{
    const start=out.at(-1)!,length=horizontal(start,p);if(length<.01)return;
    const steps=Math.max(1,Math.ceil(length/10));for(let j=1;j<=steps;j++)out.push(lerpXZ(start,p,j/steps));
  };
  for(let i=1;i<raw.length-1;i++){
    const a=raw[i-1],p=raw[i],b=raw[i+1],max=.45*Math.min(horizontal(a,p),horizontal(p,b));
    let rounded=false;
    for(const scale of [1,.5,.22]){
      const r=max*scale,u=offset(p,unit(p,a),r),v=offset(p,unit(p,b),r);
      const count=Math.max(2,Math.ceil(r*2/7)),curve=Array.from({length:count+1},(_,j)=>{
        const s=j/count;return lerpXZ(lerpXZ(u,p,s),lerpXZ(p,v,s),s);
      });
      if(!curve.every((q,j)=>!j||clearSegment(curve[j-1],q,free,4)))continue;
      for(const q of curve)append(q);
      rounded=true;break;
    }
    if(!rounded)append(p);
  }
  append(raw.at(-1)!);return out;
}

/** Retain the surveyed corridor, removing the 64 m grid's short alternating
 * diagonals. A chord may only replace samples if the whole chord is clear. */
export function simplifyRailSurvey(path:XZ[],free:(x:number,z:number)=>boolean):XZ[]{
  if(path.length<3)return path.slice();
  const result:XZ[]=[path[0]];
  function span(first:number,last:number){
    const a=path[first],b=path[last],dir=unit(a,b),length=horizontal(a,b);
    let largest=-1,corner=first;
    for(let i=first+1;i<last;i++){
      const p=path[i],along=Math.min(length,Math.max(0,(p[0]-a[0])*dir[0]+(p[1]-a[1])*dir[1]));
      const distance=horizontal(p,offset(a,dir,along));
      if(distance>largest){largest=distance;corner=i;}
    }
    if(last-first>1&&(largest>140||!clearSegment(a,b,free,4))){
      if(largest<1)corner=(first+last)>>1;
      span(first,corner);span(corner,last);
    }else result.push(b);
  }
  span(0,path.length-1);
  // A coarse survey may touch the corner of a single grid cell. Move each
  // tangent intersection toward its long chord while retaining a clear ROW.
  const surveyed=result.slice();
  for(let pass=0;pass<4;pass++)for(let i=1;i+1<result.length;i++){
    const a=result[i-1],c=result[i+1],old=result[i],left=horizontal(a,old),right=horizontal(old,c);
    const chord=lerpXZ(a,c,left/(left+right||1));
    for(const k of [.50,.25,.1]){
      const trial=lerpXZ(old,chord,k);
      if(horizontal(trial,surveyed[i])>155||!clearSegment(a,trial,free,4)||!clearSegment(trial,c,free,4))continue;
      result[i]=trial;break;
    }
  }
  return result;
}

/** Symmetric transition–circular–transition curves. Integrating the tangent
 * makes curvature rise from zero during entry and fall to zero on exit. */
export function mainlineAlignment(raw:XZ[],free:(x:number,z:number)=>boolean):XZ[]{
  const out:XZ[]=[raw[0]],legs=raw.slice(1).map((p,i)=>horizontal(raw[i],p));
  const bends=raw.map((p,i)=>{
    if(!i||i===raw.length-1)return {angle:0,trim:0};
    const a=unit(raw[i-1],p),b=unit(p,raw[i+1]);
    const angle=Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]);
    return {angle,trim:Math.min(legs[i-1],legs[i],1800*Math.tan(Math.abs(angle)/2)*1.22)};
  });
  for(let i=0;i<legs.length;i++){
    const a=bends[i],b=bends[i+1],total=a.trim+b.trim,available=legs[i]*.97;
    if(total>available){a.trim*=available/total;b.trim*=available/total;}
  }
  function straight(end:XZ){
    const start=out.at(-1)!,len=horizontal(start,end);if(len<.02)return;
    const count=Math.ceil(len/10);
    for(let k=1;k<=count;k++)out.push(lerpXZ(start,end,k/count));
  }
  function heading(u:number){
    const entry=.22;
    if(u<entry)return u*u/(2*entry*(1-entry));
    if(u>1-entry)return 1-(1-u)**2/(2*entry*(1-entry));
    return (u-entry/2)/(1-entry);
  }
  for(let i=1;i<raw.length-1;i++){
    const corner=raw[i],{angle,trim}=bends[i];
    if(trim<.1||Math.abs(angle)<.001){straight(corner);continue;}
    const a=unit(raw[i-1],corner),b=unit(corner,raw[i+1]),bearing=Math.atan2(a[1],a[0]);
    let fitted=false;
    for(const scale of [1,.72,.48,.30,.16,.07]){
      const reach=trim*scale,begin=offset(corner,a,-reach),end=offset(corner,b,reach);
      const n=Math.max(8,Math.ceil(2*reach/8)),arc:XZ[]=[[0,0]];
      for(let j=0;j<n;j++){
        const theta=bearing+angle*heading((j+.5)/n),prev=arc[j];
        arc.push([prev[0]+Math.cos(theta),prev[1]+Math.sin(theta)]);
      }
      const ds=horizontal(begin,end)/Math.hypot(...arc[n]);
      const samples=arc.map(([x,z]):XZ=>[begin[0]+x*ds,begin[1]+z*ds]);samples[n]=end;
      if(!samples.every((p,k)=>!k||clearSegment(samples[k-1],p,free,3)))continue;
      straight(begin);for(const p of samples.slice(1))straight(p);
      fitted=true;break;
    }
    if(!fitted)straight(corner);
  }
  straight(raw.at(-1)!);return out;
}

export function trackRadius(a:XZ,b:XZ,c:XZ){
  const ab=horizontal(a,b),bc=horizontal(b,c),cross=Math.abs((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]));
  return cross>1e-8?ab*bc*horizontal(a,c)/(2*cross):Infinity;
}

/** Replace a succession of cramped survey bends with one longer easement
 * pinned to both approach tangents. Keep the level platform tangent intact. */
export function easeMainline(path:XZ[],stations:XZ[],free:(x:number,z:number)=>boolean):XZ[]{
  const attempted=new Set<XZ>(),goal=220;
  const handles=[.16,.25,.35,.46,.65,.82];
  const controls=handles.flatMap(enter=>handles.map(exit=>[enter,exit] as const));
  for(let iteration=0;iteration<100;iteration++){
    let worst=goal,corner=0;
    for(let i=1;i+1<path.length;i++)if(!attempted.has(path[i])){
      const radius=trackRadius(path[i-1],path[i],path[i+1]);
      if(radius<worst){worst=radius;corner=i;}
    }
    if(!corner)break;
    const chain=[0];for(let i=1;i<path.length;i++)chain.push(chain[i-1]+horizontal(path[i-1],path[i]));
    const protectedStops=stations.map(p=>chain[path.reduce((best,q,i)=>horizontal(p,q)<horizontal(p,path[best])?i:best,0)]);
    const center=chain[corner],before=Math.max(0,...protectedStops.filter(s=>s<center).map(s=>s+23));
    const after=Math.min(chain.at(-1)!,...protectedStops.filter(s=>s>=center).map(s=>s-23));
    let best=worst,choice:{lo:number;hi:number;curve:XZ[]}|undefined;
    for(const span of [210,360,520,760,120,1050,1500,90,55])for(const balance of [1,.52,1.9,.26,3.8]){
      const low=Math.max(before,center-span*balance),high=Math.min(after,center+span/balance);
      let lo=corner,hi=corner;
      while(lo>1&&chain[lo-1]>=low)lo--;while(hi<path.length-2&&chain[hi+1]<=high)hi++;
      if(hi-lo<4||lo===corner||hi===corner)continue;
      const a=path[lo],b=path[hi],dist=horizontal(a,b),enter=unit(path[lo-1],a),exit=unit(b,path[hi+1]);
      // At a station one tangent can open onto fields while the opposite
      // side is hemmed in. Fit their control lengths independently inside the ROW.
      for(const [hIn,hOut] of controls){
        const u=offset(a,enter,dist*hIn),v=offset(b,exit,-dist*hOut);
        const n=Math.max(6,Math.ceil((chain[hi]-chain[lo])/9)),curve:XZ[]=[a];
        for(let j=1;j<=n;j++){
          const t=j/n,s=1-t;
          curve.push([s*s*s*a[0]+3*s*s*t*u[0]+3*s*t*t*v[0]+t*t*t*b[0],s*s*s*a[1]+3*s*s*t*u[1]+3*s*t*t*v[1]+t*t*t*b[1]]);
        }
        const checked=[path[lo-1],...curve,path[hi+1]];
        const radius=Math.min(...curve.map((_,j)=>trackRadius(checked[j],checked[j+1],checked[j+2])));
        if(radius<=best+2||!curve.every((p,i)=>!i||clearSegment(curve[i-1],p,free,4)))continue;
        choice={lo,hi,curve};best=radius;
        if(best>=goal)break;
      }
      if(best>=goal)break;
    }
    if(choice){
      path=[...path.slice(0,choice.lo),...choice.curve,...path.slice(choice.hi+1)];
    }else{
      for(let i=corner;i>0&&center-chain[i]<60;i--)attempted.add(path[i]);
      for(let i=corner;i<path.length&&chain[i]-center<60;i++)attempted.add(path[i]);
    }
  }
  return path;
}
