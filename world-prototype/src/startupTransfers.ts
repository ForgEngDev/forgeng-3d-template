export interface StartupTransfers {
  expectedFiles:number;
  measuredFiles:number;
  cachedFiles:number;
  networkBytes:number;
  cachedBytes:number;
  encodedBytes:number;
}

type TransferEntry=Pick<PerformanceResourceTiming,"name"|"startTime"|"transferSize"|"encodedBodySize">
  & {deliveryType?:string;responseStatus?:number};

export function startupTransfers(files:Iterable<string>,since:number,
  entries:readonly TransferEntry[]=performance.getEntriesByType("resource") as PerformanceResourceTiming[]):StartupTransfers {
  const expected=new Set(files);
  let networkBytes=0;
  const completed=new Map<string,{encodedBytes:number;fromCache:boolean}>();
  for(const entry of entries){
    if(entry.startTime<since || !expected.has(entry.name) || entry.encodedBodySize<=0)continue;
    const fromCache=entry.transferSize===0 || entry.deliveryType==="cache" || entry.responseStatus===304 ||
      entry.transferSize<entry.encodedBodySize;
    if(!fromCache)networkBytes+=entry.encodedBodySize;
    if((entry.responseStatus??0)<400)completed.set(entry.name,{encodedBytes:entry.encodedBodySize,fromCache});
  }
  let cachedFiles=0,cachedBytes=0,encodedBytes=0;
  for(const file of completed.values()){
    encodedBytes+=file.encodedBytes;
    if(file.fromCache){cachedFiles++;cachedBytes+=file.encodedBytes;}
  }
  return {expectedFiles:expected.size,measuredFiles:completed.size,cachedFiles,networkBytes,cachedBytes,encodedBytes};
}
