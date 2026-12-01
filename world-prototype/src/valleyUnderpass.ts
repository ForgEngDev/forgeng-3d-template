import type {Road,V3} from "./contracts.ts";
import {grade,segment} from "./math.ts";
import type {Terrain} from "./terrain.ts";

/** Lower one rural profile below the metro, keeping both surveyed junctions
 * and the dry ground above the bore. Station distances bound each approach. */
export function metroUnderpass(points:V3[],track:V3[][],terrain:Terrain,limit:number):Pick<Road,"points"|"maxGrade"|"tunnels">|undefined{
  const chain=[0],ground:number[]=[],levels:number[]=[],crossings:number[]=[];
  const slope=Math.min(.068,limit*.91);
  for(let i=0;i<points.length;i++){
    const [x,y,z]=points[i],soil=terrain.height(x,z);
    if(i)chain.push(chain[i-1]+Math.hypot(x-points[i-1][0],z-points[i-1][2]));
    let cap=Infinity;
    for(const line of track)for(let j=1;j<line.length;j++){
      const a=line[j-1],b=line[j];
      if(x<Math.min(a[0],b[0])-14||x>Math.max(a[0],b[0])+14||
        z<Math.min(a[2],b[2])-14||z>Math.max(a[2],b[2])+14)continue;
      const cross=segment(x,z,a,b);
      if(cross.distance>14)continue;
      // The metro's deck may run high above an existing open road.
      if(cross.height-y>9.6)continue;
      cap=Math.min(cap,cross.height-10.3,soil-9.2);
      crossings.push(i);
    }
    ground.push(soil);levels.push(cap);
  }
  if(!crossings.length)return;
  for(let i=1;i<points.length;i++)levels[i]=Math.min(levels[i],levels[i-1]+slope*(chain[i]-chain[i-1]));
  for(let i=points.length-2;i>=0;i--)levels[i]=Math.min(levels[i],levels[i+1]+slope*(chain[i+1]-chain[i]));
  for(let i=0;i<points.length;i++)levels[i]=Math.min(levels[i],points[i][1]);
  // Leave space for a level T junction at either end.
  const last=levels.length-1;
  if(points.slice(0,4).some((p,i)=>levels[i]<p[1]-.01)||
    points.slice(-4).some((p,i)=>levels[last-3+i]<p[1]-.01))return;
  const profile:V3[]=points.map(([x,h,z],i)=>{
    if(i<3||i>last-3)return points[i];
    const y=(levels[i-2]+2*levels[i-1]+3*levels[i]+2*levels[i+1]+levels[i+2])/9;
    return [x,Math.min(h,y),z];
  });
  let a=crossings[0],b=crossings.at(-1)!;
  while(a>0&&ground[a]-profile[a][1]>4.4)a--;
  while(b<last&&ground[b]-profile[b][1]>4.4)b++;
  if(a<3||b>last-3||chain[b]-chain[a]<25)return;
  let maxGrade=0;
  for(let i=0;i<profile.length;i++){
    const [x,y,z]=profile[i];
    if(y<terrain.waterLevel(x,z)+1||i>a&&i<b&&ground[i]-y<4.3||
       (i<a||i>b)&&Math.abs(ground[i]-y)>5.5)return;
    if(i)maxGrade=Math.max(maxGrade,grade(profile[i-1],profile[i]));
  }
  if(maxGrade>Math.min(limit,.073001))return;
  return {points:profile,maxGrade,tunnels:[[a,b]]};
}
