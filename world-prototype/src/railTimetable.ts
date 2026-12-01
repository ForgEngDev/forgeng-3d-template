import type {IslandRailLine} from "./islandRail.ts";

/** A passenger service can reach 250 km/h on open track. Actual speed is set
 * by the surveyed curves, the distance to the next restriction and the stops. */
export function railTimetable(line:IslandRailLine,chain:number[]){
  const regional=line.kind==="regional",cruise=regional?(line.speedKph??250)/3.6:16,acceleration=regional?.72:1.05;
  const dwell=line.singleTrack?22:regional?14:9;
  const n=line.points.length,curveLimits=chain.map(()=>cruise);
  for(let i=1;regional&&i<n-1;i++){
    const a=line.points[i-1],b=line.points[i],c=line.points[i+1];
    const ab=chain[i]-chain[i-1],bc=chain[i+1]-chain[i];
    const chord=Math.hypot(c[0]-a[0],c[2]-a[2]);
    const cross=Math.abs((b[0]-a[0])*(c[2]-b[2])-(b[2]-a[2])*(c[0]-b[0]));
    if(cross>1e-7){
      const radius=ab*bc*chord/(2*cross);
      curveLimits[i]=Math.min(cruise,Math.sqrt(radius*1.15));
    }
    if(ab>0&&bc>0){
      const gradeChange=Math.abs((c[1]-b[1])/bc-(b[1]-a[1])/ab);
      if(gradeChange>1e-8){
        const verticalRadius=(ab+bc)/(2*gradeChange);
        curveLimits[i]=Math.min(curveLimits[i],Math.sqrt(.35*verticalRadius));
      }
    }
  }
  const speeds=curveLimits.slice();
  for(const stop of line.stops)speeds[stop]=0;
  // v² = u² + 2as. The reverse pass gives enough room to brake before
  // a bend or platform, including when travelling towards decreasing chainage.
  for(let i=1;i<n;i++)
    speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i-1]**2+2*acceleration*(chain[i]-chain[i-1])));
  for(let i=n-2;i>=0;i--)
    speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i+1]**2+2*acceleration*(chain[i+1]-chain[i])));

  const distances=[chain[0]],velocity=[speeds[0]],times=[0],arrival=[0];
  function waypoint(m:number,v:number){
    const d=m-distances.at(-1)!;
    if(d<=1e-8)return;
    times.push(times.at(-1)!+2*d/(v+velocity.at(-1)!));
    distances.push(m);velocity.push(v);
  }
  for(let i=1;i<n;i++){
    // A long straight segment can include acceleration, cruise and braking.
    const d=chain[i]-chain[i-1],u=speeds[i-1],v=speeds[i];
    const peak=Math.min(Math.max(curveLimits[i-1],curveLimits[i]),Math.sqrt(acceleration*d+(u*u+v*v)/2));
    const rising=(peak*peak-u*u)/(2*acceleration),falling=(peak*peak-v*v)/(2*acceleration);
    waypoint(chain[i-1]+rising,peak);
    waypoint(chain[i]-falling,peak);
    waypoint(chain[i],v);
    arrival.push(times.at(-1)!);
  }
  const visits=line.stops.concat(line.stops.slice(1,-1).reverse());
  const cape=Math.max(0,line.stations.indexOf("cape")),rotation=visits.slice(cape).concat(visits.slice(0,cape));
  const legs=rotation.map((a,i)=>{
    const b=rotation[(i+1)%rotation.length];
    return {a,b,duration:dwell+Math.abs(arrival[b]-arrival[a])};
  });
  const period=legs.reduce((total,leg)=>total+leg.duration,0);
  function motion(seconds:number){
    let t=((seconds%period)+period)%period;
    for(const {a,b,duration} of legs){
      if(t>=duration){t-=duration;continue;}
      const increasing=b>a;
      if(t<=dwell)return {metres:chain[a],increasing,stop:line.stations[line.stops.indexOf(a)]};
      const clock=arrival[a]+(increasing?1:-1)*(t-dwell);
      let lo=0,hi=times.length-1;
      while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]>clock)hi=mid;else lo=mid;}
      const dt=clock-times[lo],slope=(velocity[hi]-velocity[lo])/(times[hi]-times[lo]);
      return {metres:distances[lo]+dt*(velocity[lo]+slope*dt/2),increasing};
    }
    return {metres:chain[rotation[0]],increasing:rotation[1]>rotation[0]};
  }
  /** First return trip past a scenic camera. Used once when starting the scene there. */
  function passingTime(metres:number){
    let start=0;
    for(const {a,b,duration} of legs){
      if(b<a&&metres>=chain[b]&&metres<=chain[a]){
        let lo=start+dwell,hi=start+duration;
        for(let i=0;i<28;i++){
          const mid=(lo+hi)/2;
          if(motion(mid).metres>metres)lo=mid;else hi=mid;
        }
        return (lo+hi)/2;
      }
      start+=duration;
    }
    return 0;
  }
  function nextStop(seconds:number,id:string,side?:(increasing:boolean,metres:number)=>boolean){
    const stop=line.stops[line.stations.indexOf(id)];
    let from=0,wait=Infinity;
    for(const {a,b,duration} of legs){
      if(a===stop&&(!side||side(b>a,chain[a])))wait=Math.min(wait,((from-seconds)%period+period)%period);
      from+=duration;
    }
    return wait;
  }
  return {motion,period,passingTime,nextStop};
}
