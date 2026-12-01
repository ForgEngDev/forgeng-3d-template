import type {V3} from "./contracts.ts";

// Vertical K is the horizontal distance in metres for a 1 percentage point
// change in grade. Apply the same conservative bound at crests and in sags.
export const motorwayDesign = {maxGrade:.04, minVerticalK:60} as const;

/** Fit a new carriageway between two built tangent grades. Clamp a bounded
 * reference profile inside both approach envelopes before rounding the grade
 * breaks. Averaging a tangent reproduces its exact height and slope, so the
 * final stations meet both older road surfaces without a short vertical kink. */
export function motorwayConnection(survey:V3[],minimum:number[],distance:number[],limit:number,
    start:{height:number;grade:number},end:{height:number;grade:number}){
  const n=survey.length,length=distance[n-1],grade=Math.min(limit,motorwayDesign.maxGrade);
  const width=Math.max(120,2*grade*motorwayDesign.minVerticalK*100),tangent=width/2+24;
  const reflected=survey.concat(survey.slice(1,-1).reverse());
  const floor=minimum.concat(minimum.slice(1,-1).reverse());
  const reference=motorwayProfile(reflected,floor,grade).slice(0,n)
    .map((y,i)=>Math.max(y,minimum[i]+grade*width/4));
  for(let i=1;i<n;i++)reference[i]=Math.max(reference[i],reference[i-1]-grade*(distance[i]-distance[i-1]));
  for(let i=n-2;i>=0;i--)reference[i]=Math.max(reference[i],reference[i+1]-grade*(distance[i+1]-distance[i]));
  for(let i=0;i<n;i++){
    const s=distance[i],toEnd=length-s;
    const from=start.height+start.grade*Math.min(tangent,s),to=end.height-end.grade*Math.min(tangent,toEnd);
    const startRange=grade*Math.max(0,s-tangent),endRange=grade*Math.max(0,toEnd-tangent);
    reference[i]=Math.max(from-startRange,to-endRange,Math.min(from+startRange,to+endRange,reference[i]));
  }
  const apron=width;
  const stations=[0,...distance.map(s=>s+apron),length+2*apron,length+3*apron];
  const heights=[start.height-start.grade*apron,...reference,end.height+end.grade*apron];
  return movingAverage(stations,heights,width).slice(1,-1);
}

/** Average a piecewise-linear, periodic elevation over a distance in metres.
 * Integrating each surveyed segment keeps narrow and wide station intervals
 * from carrying the same weight. A window crossing km 0 uses the same curve. */
function movingAverage(stations:number[],height:number[],width:number){
  const n=height.length,length=stations[n],area=[0];
  for(let i=0;i<n;i++){
    area.push(area[i]+(stations[i+1]-stations[i])*(height[i]+height[(i+1)%n])/2);
  }
  function integral(s:number){
    const lap=Math.floor(s/length),at=s-lap*length;
    let lo=0,hi=n;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(stations[mid]<=at)lo=mid;else hi=mid;
    }
    const d=at-stations[lo],grade=(height[(lo+1)%n]-height[lo])/(stations[lo+1]-stations[lo]);
    return lap*area[n]+area[lo]+d*(height[lo]+grade*d/2);
  }
  return height.map((_,i)=>(integral(stations[i]+width/2)-integral(stations[i]-width/2))/width);
}

/** Two full sweeps propagate the limiting tangent around every wraparound
 * edge, including when the governing cut or clearance lies at the loop seam. */
function limitTangents(heights:number[],stations:number[],grade:number,lift:boolean){
  const n=heights.length;
  for(const direction of [1,-1]){
    for(let j=0;j<2*n;j++){
      const i=(direction*j+2*n)%n,previous=(i-direction+n)%n;
      const edge=direction===1?previous:i,delta=grade*(stations[edge+1]-stations[edge]);
      heights[i]=lift?Math.max(heights[i],heights[previous]-delta):Math.min(heights[i],heights[previous]+delta);
    }
  }
}

export function motorwayProfile(survey:V3[],floor:number[],gradeLimit:number){
  const stations=[0],n=survey.length,grade=Math.min(gradeLimit,motorwayDesign.maxGrade);
  for(let i=0;i<n;i++){
    const a=survey[i],b=survey[(i+1)%n];
    stations.push(stations[i]+Math.hypot(b[0]-a[0],b[2]-a[2]));
  }
  const reference=movingAverage(stations,survey.map(([,y])=>y),240).map((y,i)=>Math.max(y,floor[i]));
  limitTangents(reference,stations,grade,false);
  for(let i=0;i<n;i++)reference[i]=Math.max(reference[i],floor[i]);
  limitTangents(reference,stations,grade,true);

  // A box average of a straight grade stays straight. At a grade break it
  // produces a parabolic transition. For bounds ±g the curvature anywhere
  // is at most 2g / width, including where multiple transitions overlap.
  const width=Math.max(120,2*grade*motorwayDesign.minVerticalK*100);
  let profile=movingAverage(stations,reference,width);
  // Rounding a summit can lower a constrained overpass. Raise only the
  // reference stations that need more clearance, then rebuild the transitions.
  // The mean drop below any anchor is bounded by g times mean distance W/4.
  const allowance=grade*width/4;
  for(let pass=0;pass<4;pass++){
    let changed=false;
    for(let i=0;i<n;i++){
      const deficit=floor[i]-profile[i];
      if(deficit<=1e-7)continue;
      reference[i]=Math.min(floor[i]+allowance,reference[i]+(pass===3?allowance:2*deficit));
      changed=true;
    }
    if(!changed)break;
    limitTangents(reference,stations,grade,true);
    profile=movingAverage(stations,reference,width);
  }
  return profile;
}
