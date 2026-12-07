type Interval = readonly [bigint,bigint];

function unionMs(intervals:Interval[]){
  intervals.sort(([a],[b])=>a<b?-1:a>b?1:0);
  let end=0n,total=0n;
  for(const [start,stop] of intervals){
    if(stop>end){total+=stop-(start>end?start:end);end=stop;}
  }
  return Number(total)/1e6;
}

/** Reduce timestamps before the mapped GPU readback buffer is released. */
export function gpuIntervals(slot:{nextQueryIndex:number;timedPassIds:number[]},ticks:BigUint64Array,
  ids:{main:number;transparent:number}){
  const {nextQueryIndex:count,timedPassIds}=slot;
  if(!count||count>ticks.length||count!==2*timedPassIds.length)return;
  const all:Interval[]=[],main:Interval[]=[],transparent:Interval[]=[];
  let first=ticks[0],last=ticks[1];
  for(const [i,id] of timedPassIds.entries()){
    const start=ticks[i*2],end=ticks[i*2+1];
    if(!start||end<start)return;
    const pair=[start,end] as const;
    all.push(pair);
    if(id===ids.main)main.push(pair);
    if(id===ids.transparent)transparent.push(pair);
    if(start<first)first=start;
    if(end>last)last=end;
  }
  const both=main.length&&transparent.length;
  const overlapMs=both?Math.max(0,unionMs(main)+unionMs(transparent)-unionMs([...main,...transparent])):undefined;
  return {spanMs:Number(last-first)/1e6,unionMs:unionMs(all),overlapMs};
}
