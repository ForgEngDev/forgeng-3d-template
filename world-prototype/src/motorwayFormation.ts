import type {Road,Earthwork,V3} from "./contracts.ts";
import { mix, smooth } from "./math.ts";

// Each direction has a median edge, two through lanes and 2.50 m of
// uninterrupted hard shoulder beyond the outside of the painted edge line.
export const motorwayHalfWidth=.80+2*3.75+.10+2.50;
export function motorwaySection(half:number){
  const median=.80,shoulderStart=half-2.50,edgeLine=shoulderStart-.10;
  const laneDivider=(median+edgeLine)/2,travelCenter=(laneDivider+edgeLine)/2;
  return {median,laneDivider,travelCenter,edgeLine,shoulderStart};
}

/** Height relative to the crest at the centre of the divided carriageway. */
export function motorwayCrossfall(offset:number) {
  return -Math.abs(offset)*.025;
}

/** Grade the roadbed, then carry the fill or cut into the existing hillside.
 * The outer reach bounds the disturbance even on an exceptionally steep bank.
 * Ground-side formations stop at the bridge abutments and tunnel portals. */
export function motorwayGround(natural:number,grade:number,distance:number,halfWidth:number,reach:number) {
  const bed=grade+motorwayCrossfall(Math.min(distance,halfWidth))-.19;
  const outside=distance-halfWidth;
  if(outside<=0)return bed;
  if(outside>=reach)return natural;

  const fill=natural<bed;
  // Round the break at the shoulder over the first two metres. Fill has a
  // 1V:4H batter, cut has a 1V:3H batter until it meets the existing ground.
  const run=outside<2?outside*outside/4:outside-1;
  const bank=fill?Math.max(natural,bed-run/4):Math.min(natural,bed+run/3);
  return mix(bank,natural,smooth((outside-reach*.75)/(reach*.25)));
}

/** Build the clearance envelope after the alignments and structure limits
 * are final. Pad by a native 4 m terrain cell diagonal so its interpolation
 * cannot pull a bank through the outside lane. Leave the rock over bores. */
export function pavementClearances(roads:Road[]){
  const works:Earthwork[]=[];
  for(const road of roads){
    if(!road.motorway&&!road.motorwayRamp)continue;
    const halfWidth=road.width/2+(road.motorway&&!road.motorwayCode?3.75:0)+Math.SQRT2*4;
    function open(first:number,last:number){
      if(last<=first)return;
      const points:V3[]=[road.points[first]];
      // The asphalt is tessellated down to centimetres on some curves.
      // Bound both the chord error and vertical error of the earthwork survey.
      let anchor=first;
      for(let i=first+2;i<=last;i++){
        const a=road.points[anchor],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2],d2=dx*dx+dz*dz;
        let split=d2>24*24||!d2;
        for(let j=anchor+1;!split&&j<i;j++){
          const p=road.points[j],t=((p[0]-a[0])*dx+(p[2]-a[2])*dz)/d2;
          split=t<=0||t>=1||Math.hypot(p[0]-a[0]-t*dx,p[2]-a[2]-t*dz)>.12||
            Math.abs(p[1]-a[1]-t*(b[1]-a[1]))>.025;
        }
        if(split){anchor=i-1;points.push(road.points[anchor]);}
      }
      points.push(road.points[last]);
      works.push({id:road.id+"-pavement",kind:"road",points,halfWidth,blend:9,motorway:true,
        cutOnly:true,pavementCeiling:true,operation:"cut-fill"});
    }
    let start=0;
    for(const [a,b] of road.tunnels??[]){open(start,a);start=b;}
    open(start,road.points.length-1);
  }
  return works;
}
