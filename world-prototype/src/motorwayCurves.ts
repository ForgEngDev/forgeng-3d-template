import type {Road,V3,XZ} from "./contracts.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import {motorwayDesign} from "./motorwayProfile.ts";

const run=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const midpoint=(a:XZ,b:XZ):XZ=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const maxBend=1.1*Math.PI/180;

/** Tessellate the cubic's control polygon in plan. The two tests bound both
 * heading change at a join and displacement of a stripe from the true arc. */
function sampleCubic(a:XZ,b:XZ,c:XZ,d:XZ,points:V3[],maxRun:number,depth=0){
  const dx=d[0]-a[0],dz=d[1]-a[1],length=Math.hypot(dx,dz);
  const angle=(x:number,z:number)=>Math.atan2(Math.abs(dx*z-dz*x),dx*x+dz*z);
  const spread=angle(b[0]-a[0],b[1]-a[1])+angle(c[0]-b[0],c[1]-b[1])+angle(d[0]-c[0],d[1]-c[1]);
  const error=Math.max(Math.abs(dx*(b[1]-a[1])-dz*(b[0]-a[0])),Math.abs(dx*(c[1]-a[1])-dz*(c[0]-a[0])))/(length||1);
  if(depth>=12 || (spread<=maxBend && error<=.01 && length<=maxRun)){
    points.push([d[0],0,d[1]]);return;
  }
  const ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d);
  const left=midpoint(ab,bc),right=midpoint(bc,cd),middle=midpoint(left,right);
  sampleCubic(a,ab,left,middle,points,maxRun,depth+1);
  sampleCubic(middle,right,cd,d,points,maxRun,depth+1);
}

/** Reconstruct the surveyed grade at the midpoints of its original chords.
 * Linear grade between those stations integrates to a parabolic vertical
 * curve. It retains the grade/curvature limits when plan chords are subdivided.
 * Remove the tiny integration drift around the closed loop before sampling. */
function gradeLine(source:V3[],stations:number[]){
  const n=source.length-1,length=stations[n];
  const mids=stations.slice(0,-1).map((s,i)=>(s+stations[i+1])/2);
  const slopes=mids.map((_,i)=>(source[i+1][1]-source[i][1])/(stations[i+1]-stations[i]));
  const span=(i:number)=>i+1<n?mids[i+1]-mids[i]:length+mids[0]-mids[i];
  // Curved replacement chords have slightly different lengths than the survey.
  // Limit slope on its true chainage, including at a tie between two surveys.
  const low=slopes.slice(),high=slopes.slice(),curvature=.01/motorwayDesign.minVerticalK;
  for(const dir of [-1,1]){
    for(let j=0;j<2*n;j++){
      const i=(j*dir+2*n)%n,previous=(i-dir+n)%n;
      const change=curvature*span(dir===1?previous:i);
      low[i]=Math.min(low[i],low[previous]+change);
      high[i]=Math.max(high[i],high[previous]-change);
    }
  }
  for(let i=0;i<n;i++)slopes[i]=(low[i]+high[i])/2;
  const drift=slopes.reduce((sum,s,i)=>sum+(s+slopes[(i+1)%n])*span(i)/2,0)/length;
  const limit=Math.max(...slopes.map(Math.abs)),scale=limit?limit/(limit+Math.abs(drift)):1;
  const grades=slopes.map(s=>(s-drift)*scale);
  const height=[(source[0][1]+source[1][1])/2];
  for(let i=1;i<n;i++)height.push(height[i-1]+(grades[i-1]+grades[i])*span(i-1)/2);
  function sample(s:number){
    let lo=0,hi=n;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(mids[mid]<=s)lo=mid;else hi=mid;
    }
    if(s<mids[0]){lo=n-1;s+=length;}
    const d=s-mids[lo];
    return height[lo]+d*(grades[lo]+(grades[(lo+1)%n]-grades[lo])*d/(2*span(lo)));
  }
  const offset=source[0][1]-sample(0);
  return (s:number)=>sample(s)+offset;
}

/** Run once after graph planning. Remap every bridge and tunnel to the same
 * physical vertices used by asphalt, paint, guardrails, collision and wheels. */
export function refineMotorwayCurves(roads:Road[]){
  const route=motorwayRoute(roads);if(!route)return;
  const {points:source,stations,exits,length}=route,n=source.length-1;
  const refined:V3[]=[[...source[0]]],indices=[0],distances=[0],knots=[0];
  for(let i=0;i<n;i++){
    const a=source[i],b=source[i+1],d=stations[i+1]-stations[i];
    const t0=route.frame(stations[i]),t1=route.frame(stations[i+1]);
    // Evaluate the curved widening at exit mouths even on a straight mainline.
    const centre=(stations[i]+stations[i+1])/2;
    const taper=exits.some(e=>{const gap=Math.abs(e.station-centre);return Math.min(gap,length-gap)<185+d/2;});
    sampleCubic([a[0],a[2]],[a[0]+t0.dx*d/3,a[2]+t0.dz*d/3],
      [b[0]-t1.dx*d/3,b[2]-t1.dz*d/3],[b[0],b[2]],refined,taper?5:24);
    for(let k=distances.length;k<refined.length;k++)distances.push(distances[k-1]+run(refined[k-1],refined[k]));
    indices.push(refined.length-1);knots.push(distances.at(-1)!);
  }
  const elevation=gradeLine(source,knots);
  for(let i=0;i<refined.length;i++)refined[i][1]=elevation(distances[i]);
  refined[refined.length-1]=refined[0];

  const junctions=new Map<string,number>();
  let first=0;
  for(const road of route.offsets.keys()){
    const last=first+road.points.length-1,base=indices[first];
    const local=(index:number)=>indices[first+index]-base;
    const remap=([a,b]:[number,number]):[number,number]=>[local(a),local(b)];
    road.bridges=road.bridges?.map(remap);road.tunnels=road.tunnels?.map(remap);
    road.points=refined.slice(base,indices[last]+1);
    junctions.set(road.from,road.points[0][1]);first=last;
  }
  // A rounded grade can move a junction by millimetres. Tie its feeder to the
  // same deck and fade that correction along the first 24 m of the ramp.
  for(const road of roads){
    if(road.motorway)continue;
    for(const end of [false,true]){
      const h=junctions.get(end?road.to:road.from);if(h===undefined)continue;
      const points=end?road.points.slice().reverse():road.points,delta=h-points[0][1];
      let s=0;
      for(let i=0;i<points.length;i++){
        if(i)s+=run(points[i-1],points[i]);
        if(s>=24)break;
        points[i][1]+=delta*(1-s/24);
      }
    }
  }
}

/** Independently station an open motorway. Keep its surveyed structures and
 * endpoint tangents while removing visible corners in the lane markings. */
export function refineOpenMotorway(road:Road){
  const ps=road.points,indices=[0],refined:V3[]=[ps[0]];
  const tangent=ps.map((p,i)=>{
    const a=ps[Math.max(0,i-1)],b=ps[Math.min(i+1,ps.length-1)],d=run(a,b);
    return [(b[0]-a[0])/d,(b[2]-a[2])/d];
  });
  for(let i=1;i<ps.length;i++){
    const a=ps[i-1],b=ps[i],d=run(a,b),v=tangent[i-1],w=tangent[i],start=refined.length;
    sampleCubic([a[0],a[2]],[a[0]+v[0]*d/3,a[2]+v[1]*d/3],[b[0]-w[0]*d/3,b[2]-w[1]*d/3],[b[0],b[2]],refined,10);
    let length=0;
    const distances=refined.slice(start).map((p,j)=>(length+=run(refined[start+j-1],p)));
    for(let j=0;j<distances.length;j++)refined[start+j][1]=a[1]+(b[1]-a[1])*distances[j]/length;
    indices.push(refined.length-1);
  }
  road.points=refined;
  const remap=([a,b]:[number,number]):[number,number]=>[indices[a],indices[b]];
  road.bridges=road.bridges?.map(remap);road.tunnels=road.tunnels?.map(remap);
}
