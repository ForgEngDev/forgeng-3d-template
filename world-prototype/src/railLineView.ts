import type {IslandRailLine} from "./islandRail.ts";

/** Look along the longest continuous stretch of open formation. The scenic
 * camera and the passing train must agree on the same point on the railway. */
export function railLineView(line:IslandRailLine|undefined){
  if(!line?.structures)return;
  let chain=0,start=0,end=0,begin=0,bestLength=0;
  const cumulative=[0];
  for(let i=0;i<line.structures.length;i++){
    const a=line.points[i],b=line.points[i+1];
    chain+=Math.hypot(b[0]-a[0],b[2]-a[2]);cumulative.push(chain);
    if(line.structures[i]!=="formation"){start=i+1;continue;}
    const length=chain-cumulative[start];
    if(length>bestLength){bestLength=length;begin=start;end=i+1;}
  }
  if(!bestLength)return;
  const middle=(cumulative[begin]+cumulative[end])/2;
  let index=begin;
  while(index+1<end&&cumulative[index+1]<=middle)index++;
  return {point:line.points[index],ahead:line.points[index+1],chain:cumulative[index]};
}
