import type {V3,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {IslandRailLine,RailStructure,RailSurvey} from "./islandRail.ts";
import {horizontal,offset,unit} from "./islandRailAlignment.ts";

/** Arc-length average with constant endpoint extension. Integrating the
 * piecewise-linear survey makes the result independent of mesh tessellation. */
function averaged(chain:number[],values:number[],radius:number){
  const end=chain.length-1,areas=[0];
  for(let i=1;i<=end;i++)areas.push(areas[i-1]+(chain[i]-chain[i-1])*(values[i]+values[i-1])/2);
  function area(s:number){
    if(s<=0)return s*values[0];
    if(s>=chain[end])return areas[end]+(s-chain[end])*values[end];
    let lo=0,hi=end;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(chain[mid]<=s)lo=mid;else hi=mid;}
    const run=s-chain[lo],slope=(values[hi]-values[lo])/(chain[hi]-chain[lo]);
    return areas[lo]+run*(values[lo]+run*slope/2);
  }
  return chain.map(s=>(area(s+radius)-area(s-radius))/(2*radius));
}

/** Design the R1 vertical alignment in metres of chainage. Station platforms
 * have a level tangent and a progressive transition to the running gradient.
 * A grade envelope reserves headroom at crossings before rounding crests/sags. */
function regionalProfile(route:XZ[],stops:number[],chain:number[],ground:number[],water:number[],road:number[],track:number[],platforms:{access:number;metro:boolean}[]){
  const grade=.030;
  const stopDistances=stops.map(i=>chain[i]),domain=[0];
  for(let i=1;i<chain.length;i++){
    const mid=(chain[i]+chain[i-1])/2;
    const nearest=Math.min(...stopDistances.map(s=>Math.abs(mid-s)));
    const f=Math.min(1,Math.max(0,(nearest-25)/145));
    domain.push(domain[i-1]+(chain[i]-chain[i-1])*f*f*(3-2*f));
  }
  const envelope=(values:number[],floor:boolean)=>{
    const choose=floor?Math.max:Math.min,signed=grade*(floor?-1:1);
    for(let i=1;i<values.length;i++)values[i]=choose(values[i],values[i-1]+signed*(domain[i]-domain[i-1]));
    for(let i=values.length-2;i>=0;i--)values[i]=choose(values[i],values[i+1]+signed*(domain[i+1]-domain[i]));
    return values;
  };
  const target=averaged(chain,ground.map(h=>h+.50),160);
  const forward=target.slice(),backward=target.slice();
  for(let i=1;i<target.length;i++){
    const d=grade*(domain[i]-domain[i-1]);
    forward[i]=Math.min(forward[i-1]+d,Math.max(forward[i-1]-d,forward[i]));
  }
  for(let i=target.length-2;i>=0;i--){
    const d=grade*(domain[i+1]-domain[i]);
    backward[i]=Math.min(backward[i+1]+d,Math.max(backward[i+1]-d,backward[i]));
  }
  const design=target.map((_,i)=>(forward[i]+backward[i])/2);
  type Band=[number,number];
  // Propagate all vertically reachable intervals first. A local choice to run
  // below a metro viaduct can otherwise leave no clearance over its avenue.
  function fit(radius:number,stationSlack:number){
    const margin=grade*radius/2+.04;
    const floors=water.map(y=>y+margin),ceilings=ground.map(()=>Infinity);
    for(const [j,i] of stops.entries()){
      const station=platforms[j];
      floors[i]=Math.max(floors[i],station.access-5.7+margin-stationSlack);
      ceilings[i]=station.access+(station.metro?21.7:14.7)-margin+stationSlack;
    }
    const bands:Band[][]=[];
    for(let i=0;i<ground.length;i++){
      const allowance=i?grade*(domain[i]-domain[i-1]):0;
      const previous=i?bands[i-1]:[[-Infinity,Infinity]];
      let current:Band[]=[];
      for(const [bottom,top] of previous){
        const lo=Math.max(floors[i],bottom-allowance),hi=Math.min(ceilings[i],top+allowance);
        if(lo>hi)continue;
        const last=current.at(-1);
        if(last&&lo<=last[1])last[1]=Math.max(last[1],hi);else current.push([lo,hi]);
      }
      for(const levels of [road,track])if(Number.isFinite(levels[i])){
        const obstacle=levels[i];
        const next:Band[]=[];
        for(const [lo,hi] of current){
          const below=obstacle-6.85-margin,above=obstacle+(levels===road?6.35:7.45)+margin;
          if(lo<=below)next.push([lo,Math.min(hi,below)]);
          if(hi>=above)next.push([Math.max(lo,above),hi]);
        }
        current=next;
      }
      if(!current.length)return;
      bands.push(current);
    }
    let next=design.at(-1)!;
    for(let i=ground.length-1;i>=0;i--){
      const allowance=i<ground.length-1?grade*(domain[i+1]-domain[i])+1e-8:Infinity;
      let preferred=next,cost=Infinity;
      for(const [bottom,top] of bands[i]){
        const lo=Math.max(next-allowance,bottom),hi=Math.min(next+allowance,top);
        if(lo>hi+1e-7)continue;
        const sample=Math.min(hi,Math.max(lo,design[i])),error=Math.abs(sample-design[i]);
        if(error<cost){cost=error;preferred=sample;}
      }
      for(const levels of [road,track])if(Number.isFinite(levels[i])){
        const level=levels[i];
        if(preferred>level)floors[i]=Math.max(floors[i],level+(levels===road?6.35:7.45)+margin);
        else ceilings[i]=Math.min(ceilings[i],level-6.85-margin);
      }
      next=preferred;
    }
    envelope(floors,true);envelope(ceilings,false);
    const unrounded=design.map((h,i)=>Math.max(floors[i],Math.min(ceilings[i],h)));
    return averaged(domain,unrounded,radius);
  }
  // Compact island interchanges may require shorter vertical curves. Above
  // either deck is always feasible if a non-default seed shifts a station.
  const heights=fit(155,0)??fit(95,0)??fit(60,0)??fit(35,0)??fit(15,0)??fit(155,Infinity)!;
  // A short smoothing window can leave a local crest between two close
  // crossings. Fair just those samples, retaining the platform tangents and
  // the previously selected over/under clearance on both sides of the track.
  const curvature=.00048,minimum=water.slice(),maximum=water.map(()=>Infinity);
  for(let i=0;i<heights.length;i++){
    for(const levels of [road,track])if(Number.isFinite(levels[i])){
      if(heights[i]>levels[i])minimum[i]=Math.max(minimum[i],levels[i]+(levels===road?6.35:7.45));
      else maximum[i]=Math.min(maximum[i],levels[i]-6.85);
    }
    if(stopDistances.some(d=>Math.abs(chain[i]-d)<25))minimum[i]=maximum[i]=heights[i];
  }
  for(let pass=0;pass<240;pass++){
    let adjusted=0;
    for(let j=1;j+1<heights.length;j++){
      const i=pass%2?heights.length-1-j:j,ab=chain[i]-chain[i-1],bc=chain[i+1]-chain[i];
      const a=heights[i-1],b=heights[i],c=heights[i+1],chord=(a*bc+c*ab)/(ab+bc);
      const offset=curvature*ab*bc/2,aim=Math.max(chord-offset,Math.min(chord+offset,b));
      const low=Math.max(minimum[i],a-grade*ab,c-grade*bc),high=Math.min(maximum[i],a+grade*ab,c+grade*bc);
      if(low<=high){heights[i]=Math.max(low,Math.min(high,aim));adjusted=Math.max(adjusted,Math.abs(heights[i]-b));}
    }
    if(adjusted<1e-6)break;
  }
  const forcedBridge=ground.map(()=>false),forcedBore=ground.map(()=>false);
  for(const levels of [track,road])for(let i=0;i<levels.length;i++)if(Number.isFinite(levels[i])){
    if(heights[i]>levels[i]&&levels[i]>ground[i]-3)forcedBridge[i]=true;
    if(heights[i]<levels[i]&&levels[i]<ground[i]+3)forcedBore[i]=true;
  }
  const structures:RailStructure[]=route.slice(1).map((_,k)=>{
    const fill=(heights[k]-ground[k]+heights[k+1]-ground[k+1])/2;
    if(forcedBridge[k]||forcedBridge[k+1]||Number.isFinite(water[k])||Number.isFinite(water[k+1])||fill>15)return "viaduct";
    if(forcedBore[k]||forcedBore[k+1]||fill < -6.5)return "tunnel";
    return fill<-.45?"cut":"formation";
  });
  for(let i=1;i<structures.length-1;i++){
    const enclosing=structures[i-1],start=i;
    if((enclosing!=="viaduct"&&enclosing!=="tunnel")||structures[i]===enclosing)continue;
    while(i+1<structures.length&&structures[i+1]!==enclosing&&chain[i+1]-chain[start]<85)i++;
    if(structures[i+1]!==enclosing||chain[i+1]-chain[start]>85)continue;
    let close=true;
    for(let k=start;k<=i+1;k++){
      const fill=heights[k]-ground[k];
      if(enclosing==="viaduct"?fill<3.5:fill>-5.6||stops.includes(k)){close=false;break;}
    }
    if(close)structures.fill(enclosing,start,i+1);
  }
  return {heights,structures};
}

/** A bounded longitudinal grade with required navigable water clearance.
 * Select an overpass or bore for the full width of each intersecting roadway. */
export function railProfile(kind:IslandRailLine["kind"],route:XZ[],stops:number[],t:Terrain,s:RailSurvey,avenueEnd=-1,platforms:{access:number;metro:boolean}[]=[]){
  const ground:number[]=[],leftFoot:number[]=[],rightFoot:number[]=[],heights:number[]=[],piers:boolean[]=[],chain=[0],overRoad:number[]=[],otherTrack:number[]=[],wetFloor:number[]=[];
  for(let i=0;i<route.length;i++){
    const p=route[i],d=unit(route[Math.max(0,i-1)],route[Math.min(route.length-1,i+1)]);
    const surveyWidth=kind==="regional"?5.55:4;
    const left=t.surface(...offset(p,d,0,-surveyWidth)),right=t.surface(...offset(p,d,0,surveyWidth)),h=t.surface(...p);
    const gap=s.roadGap(...p),support=Math.max(left,right,h);
    const water=t.waterLevel(...p),deck=s.deck(...p);
    ground.push(h);leftFoot.push(left);rightFoot.push(right);
    const track=s.otherTrack(...p);otherTrack.push(track);
    overRoad.push(kind==="regional"?s.roadLevel(...p):(gap<5?Math.max(deck,support):-Infinity));wetFloor.push(h<water+.35?water+6.2:-Infinity);
    let rail=Math.max(support+.48,water+4,deck+7.7);
    if(gap<5||i<=avenueEnd)rail=Math.max(rail,support+(i<=avenueEnd?8.2:7.7));
    heights.push(rail);piers.push((i<=avenueEnd||gap>4.3)&&!Number.isFinite(track));
    if(i)chain.push(chain[i-1]+horizontal(route[i-1],p));
  }
  if(kind==="regional"){
    const {heights,structures}=regionalProfile(route,stops,chain,ground,wetFloor,overRoad,otherTrack,platforms);
    return {points:route.map(([x,z],i):V3=>[x,heights[i],z]),ground,leftFoot,rightFoot,piers,structures};
  }
  const limit=.048;
  function envelope(values:number[],floor:boolean){
    const pick=floor?Math.max:Math.min,sign=floor?-1:1;
    for(let i=1;i<route.length;i++)values[i]=pick(values[i],values[i-1]+sign*limit*(chain[i]-chain[i-1]));
    for(let i=route.length-2;i>=0;i--)values[i]=pick(values[i],values[i+1]+sign*limit*(chain[i+1]-chain[i]));
    return values;
  }
  if(avenueEnd===route.length-1)envelope(heights,true);
  else {
    const urbanDeck=heights.slice(0,avenueEnd+1);
    const lower=envelope(heights.slice(),false),upper=envelope(heights.slice(),true);
    const ceiling=envelope(ground.map(y=>Math.max(t.settings.water,y)+6),false),water=envelope(wetFloor.slice(),true);
    for(let i=0;i<heights.length;i++)heights[i]=Math.max(water[i],Math.min(ceiling[i],lower[i]*.68+upper[i]*.32));
    const stationLimit=ground.map(()=>Infinity);
    for(const k of stops)stationLimit[k]=ground[k]+8;
    envelope(stationLimit,false);
    const crossings:{lo:number;hi:number;levels:number[];over:boolean}[]=[];
    for(const levels of [overRoad,otherTrack])for(let i=0;i<heights.length;i++){
      if(!Number.isFinite(levels[i]))continue;
      const lo=i;while(i+1<heights.length&&Number.isFinite(levels[i+1]))i++;
      const k=(lo+i)>>1;
      crossings.push({lo,hi:i,levels,over:heights[k]>levels[k]-.8&&levels[k]+7.7<stationLimit[k]||water[k]>levels[k]-6.7});
    }
    const floors=wetFloor.slice();
    for(let i=0;i<urbanDeck.length;i++)floors[i]=Math.max(floors[i],urbanDeck[i]);
    for(const k of stops)floors[k]=Math.max(floors[k],ground[k]-3.4);
    for(let attempt=0;attempt<=crossings.length;attempt++){
      for(const c of crossings)if(c.over)for(let i=c.lo;i<=c.hi;i++)floors[i]=Math.max(floors[i],c.levels[i]+7.7);
      envelope(floors,true);
      let changed=false;
      for(const c of crossings)if(!c.over){
        for(let i=c.lo;i<=c.hi;i++)if(floors[i]>c.levels[i]-6.7){c.over=true;changed=true;break;}
      }
      if(!changed)break;
    }
    for(const c of crossings)if(!c.over)for(let i=c.lo;i<=c.hi;i++)heights[i]=Math.min(heights[i],c.levels[i]-6.7);
    envelope(heights,false);
    for(let i=0;i<heights.length;i++)heights[i]=Math.max(heights[i],floors[i]);
  }
  for(const k of stops){
    let lo=k,hi=k;while(lo>0&&chain[k]-chain[lo-1]<22)lo--;while(hi+1<route.length&&chain[hi+1]-chain[k]<22)hi++;
    const top=Math.max(...heights.slice(lo,hi+1));for(let i=lo;i<=hi;i++)heights[i]=top;
  }
  envelope(heights,true);
  return {points:route.map(([x,z],i):V3=>[x,heights[i],z]),ground,leftFoot,rightFoot,piers};
}
