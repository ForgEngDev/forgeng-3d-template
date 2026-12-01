import type { XZ } from "./contracts.ts";
import { clamp, mix, smooth, fieldNoise } from "./math.ts";

export interface RiverStation { x:number; z:number; level:number; width:number }

/** Route between two ties on a coarse corridor. Upstream climbs and high
 * divides are expensive; a widening search toward mid-reach admits bends. */
function valleyRoute(start:XZ,end:XZ,height:(x:number,z:number)=>number) {
  const dx=end[0]-start[0],dz=end[1]-start[1],length=Math.hypot(dx,dz);
  const count=Math.ceil(length/40),middle=12,lanes=2*middle+1;
  const coord=(i:number,j:number):XZ=>{
    const t=i/count,offset=(j-middle)*17;
    return [mix(start[0],end[0],t)-dz/length*offset,mix(start[1],end[1],t)+dx/length*offset];
  };
  const parent=new Int8Array((count+1)*lanes);
  let costs=new Float64Array(lanes).fill(Infinity),previous=new Float64Array(lanes);
  costs[middle]=0;previous[middle]=height(...start);
  for(let i=1;i<=count;i++){
    const next=new Float64Array(lanes).fill(Infinity),row=new Float64Array(lanes);
    for(let j=0;j<lanes;j++){
      if(i===count && j!==middle)continue;
      const [x,z]=coord(i,j);
      row[j]=height(x,z);
      // Penalise traverses partway up a valley wall: a thalweg has high
      // shoulders on both sides, not a ridge below it on the downhill side.
      const nx=-dz/length*14,nz=dx/length*14;
      const lowerFlank=Math.min(height(x+nx,z+nz),height(x-nx,z-nz));
      const sidehill=Math.max(0,row[j]-lowerFlank);
      for(let k=Math.max(0,j-3);k<=Math.min(lanes-1,j+3);k++){
        const climb=Math.max(0,row[j]-previous[k]);
        const cost=costs[k]+.40*row[j]+1.4*sidehill+climb*4+.3*climb*climb+3*(j-k)**2+.036*(j-middle)**2;
        if(cost<next[j]){next[j]=cost; parent[i*lanes+j]=k;}
      }
    }
    costs=next;previous=row;
  }
  let j=middle;
  let path:XZ[]=[];
  for(let i=count;i>=0;i--){path.push(coord(i,j));j=parent[i*lanes+j];}
  path.reverse();
  path[0]=start;path[count]=end;
  for(let pass=0;pass<3;pass++)path=path.map((p,i)=>{
    if(!i||i===count)return p;
    const a=path[i-1],b=path[i+1];
    return [(a[0]+2*p[0]+b[0])/4,(a[1]+2*p[1]+b[1])/4];
  });
  return path;
}

function sampleChannel(anchors:XZ[], seed:number) {
  const points:RiverStation[]=[];
  for(let i=0;i<anchors.length-1;i++){
    const a=anchors[Math.max(0,i-1)],b=anchors[i],c=anchors[i+1],d=anchors[Math.min(anchors.length-1,i+2)];
    const dx=c[0]-b[0],dz=c[1]-b[1],length=Math.hypot(dx,dz),count=Math.ceil(length/8);
    for(let j=0;j<count;j++){
      const t=j/count;
      const curve=(k:number)=>mix(b[k],c[k],smooth(t))+
        .5*t*(1-t)*((1-t)*(c[k]-a[k])-t*(d[k]-b[k]));
      const x=curve(0),z=curve(1);
      points.push({x,z,level:0,width:0});
    }
  }
  const [x,z]=anchors.at(-1)!;
  points.push({x,z,level:0,width:0});
  // Small headwater bends wind within the routed valley floor. Pin the
  // spring and outlet so grading and tributary ties still share endpoints.
  const original=points.map(p=>({...p}));
  let distance=0;
  for(let i=1;i+1<points.length;i++){
    const a=original[i-1],p=points[i],b=original[i+1];
    distance+=Math.hypot(p.x-a.x,p.z-a.z);
    const run=Math.hypot(b.x-a.x,b.z-a.z);
    const head=1-smooth((i/(points.length-1)-.17)/.39);
    const meander=(7*fieldNoise(distance/38,1.73,seed)+2.7*fieldNoise(distance/17,.62,seed+1))
      *head*smooth(distance/23);
    p.x-=(b.z-a.z)/run*meander;p.z+=(b.x-a.x)/run*meander;
  }
  return points;
}

/** Grade three connected reaches against the eroded ground, then cut their
 * beds into the same heightfield used by rendering and collision. */
export function carveWatershed(field:Float32Array,side:number,step:number,west:number,north:number,seed:number,bankSupport:(x:number,z:number)=>number) {
  const cell=(x:number,z:number)=>clamp(Math.round((z-north)/step),0,side-1)*side+
    clamp(Math.round((x-west)/step),0,side-1);
  const bedrock=field.slice();
  let mouth:XZ=[1630,1250];
  // The inlet shifts with the island seed. End in deep water even at low tide.
  let lowest=Infinity;
  for(let z=1160;z<=1360;z+=24)for(let x=1560;x<=1750;x+=24){
    const h=field[cell(x,z)];
    if(h<lowest){lowest=h;mouth=[x,z];}
  }
  const natural=(x:number,z:number)=>bedrock[cell(x,z)];
  const trunk=sampleChannel(valleyRoute([1775,-510],mouth,natural),seed+612);
  const sources:XZ[]=[[1260,-410],[2190,-45]];
  const junctions:RiverStation[]=[];
  const forks=sources.map((source,i)=>{
    const anchor=trunk[Math.floor(trunk.length*(i===0?.40:.62))];
    const fork=sampleChannel(valleyRoute(source,[anchor.x,anchor.z],natural),seed+620+i*2);
    // Join on first contact instead of running two water strips side by side.
    for(let j=1;j<fork.length;j++){
      const p=fork[j];
      let index=-1,closest=20;
      for(let k=0;k<trunk.length;k++){
        const q=trunk[k],d=Math.hypot(q.x-p.x,q.z-p.z);
        if(d<closest){closest=d;index=k;}
      }
      if(index<0)continue;
      // Enter the main stem in the downstream direction. A direct snap to
      // the first upstream station can fold both banks across the tributary.
      const target=Math.min(trunk.length-2,index+2),join=trunk[target];
      const incoming=fork[j-1],outgoing=trunk[target+1];
      const dx=join.x-p.x,dz=join.z-p.z,run=Math.hypot(dx,dz);
      const approach=run/Math.hypot(p.x-incoming.x,p.z-incoming.z);
      const departure=run/Math.hypot(outgoing.x-join.x,outgoing.z-join.z);
      const path=fork.slice(0,j+1),samples=Math.ceil(run/7);
      for(let k=1;k<samples;k++){
        const t=k/samples,h=smooth(t),v=t*(1-t);
        path.push({x:mix(p.x,join.x,h)+v*((1-t)*(p.x-incoming.x)*approach-t*(outgoing.x-join.x)*departure),
          z:mix(p.z,join.z,h)+v*((1-t)*(p.z-incoming.z)*approach-t*(outgoing.z-join.z)*departure),width:0,level:0});
      }
      junctions.push(join);path.push({...join});return path;
    }
    throw Error("Pritoka nema spoj sa glavnim tokom.");
  });
  function grade(points:RiverStation[],outlet:number,large:boolean){
    const end=points.length-1,remaining=new Float64Array(points.length);
    for(let i=end-1;i>=0;i--) remaining[i]=remaining[i+1]+Math.hypot(points[i+1].x-points[i].x,points[i+1].z-points[i].z);
    let ceiling=Infinity;
    for(let i=0;i<=end;i++){
      const p=points[i], progress=1-remaining[i]/remaining[0];
      const minimum=outlet+.005*remaining[i];
      const a=points[Math.max(0,i-1)],b=points[Math.min(end,i+1)];
      const run=Math.hypot(b.x-a.x,b.z-a.z),nx=(a.z-b.z)/run,nz=(b.x-a.x)/run;
      // Half-width is discharge-dependent. The source emerges as a brook;
      // tributaries add their flow as the trunk passes their confluences.
      let width=.78+(large?11:5)*progress**1.03;
      if(large)for(const join of junctions){
        const k=trunk.indexOf(join);
        width+=3.3*smooth((remaining[k]-remaining[i]+15)/110);
      }
      p.width=width;
      const headwater=smooth((remaining[i]/remaining[0]-.50)/.36);
      const bankSpan=Math.max(width*1.65,mix(large?27:22,7,headwater));
      let ground=natural(p.x,p.z);
      // Fit the grade below the low shoulder of the full ravine. Survey
      // beyond the immediate bank: cutting a bed into the side of an
      // escarpment would leave a raised channel over the valley floor.
      // At the estuary survey the immediate floodplain. Projecting a
      // mountain-width cut toward a nearby tidal inlet drains a second
      // channel across low ground beyond the bank.
      const ravine=smooth((ground-70)/22);
      for(const offset of ravine?[bankSpan,bankSpan+8*ravine,bankSpan+18*ravine]:[bankSpan]){
        ground=Math.min(ground,natural(p.x+nx*offset,p.z+nz*offset),natural(p.x-nx*offset,p.z-nz*offset));
      }
      ground-=1.4;
      ceiling=Math.max(minimum,Math.min(ground,ceiling-.005*(i?remaining[i-1]-remaining[i]:0)));
      p.level=mix(minimum,ceiling,smooth(remaining[i]/115));

    }
    // Limit grade changes through local depressions without introducing uphill steps.
    for(let i=end-1;i>=0;i--){
      const maxGrade=.20+.95*smooth((remaining[i]/remaining[0]-.46)/.38);
      points[i].level=Math.min(points[i].level,points[i+1].level+maxGrade*(remaining[i]-remaining[i+1]));
    }
    // The lower convex envelope removes knickpoints made by local pits:
    // steep headwaters can flatten downstream without leaving a perched
    // reach followed by an artificial drop at the coast.
    const graded=points.map(p=>p.level);
    const controls:number[]=[];
    for(let i=0;i<=end;i++){
      while(controls.length>=2){
        const a=controls[controls.length-2],b=controls[controls.length-1];
        const upstream=(points[a].level-points[b].level)/(remaining[a]-remaining[b]);
        const downstream=(points[b].level-points[i].level)/(remaining[b]-remaining[i]);
        if(upstream>=downstream)break;
        controls.pop();
      }
      controls.push(i);
    }
    for(let k=1;k<controls.length;k++){
      const a=controls[k-1],b=controls[k];
      for(let i=a+1;i<b;i++){
        const plainProfile=mix(graded[a],graded[b],(remaining[a]-remaining[i])/(remaining[a]-remaining[b]));
        // The floodplain eases into the sea. In the headwaters keep the local
        // grade of the rock, including cascades above gentler reaches.
        points[i].level=mix(plainProfile,graded[i],smooth((remaining[i]/remaining[0]-.40)/.38));
      }
    }
    // Average elevations by distance, preserving both endpoint ties and
    // allowing a continuous, shallow grade across the alluvial plain.
    for(let pass=0;pass<6;pass++){
      const profile=points.map(p=>p.level);
      for(let i=1;i<end;i++){
        const t=(remaining[i-1]-remaining[i])/(remaining[i-1]-remaining[i+1]);
        points[i].level=mix(profile[i],mix(profile[i-1],profile[i+1],t),.65);
      }
    }
  }
  grade(trunk,-5,true);
  // Ease the last metres of descent onto the coastal plain. This monotone
  // height transform keeps the estuary at sea level and preserves flow order.
  for(const p of trunk){
    if(p.level>0)p.level*=mix(.18,1,smooth((p.level-8)/26));
  }
  for(const join of junctions){
    // Both meshes share the stage throughout their overlap, including the
    // banks. Taper into the adjacent grades in streamwise distance.
    const tied=trunk.indexOf(join);
    for(const sign of [-1,1]){
      let station=0;
      for(let j=tied+sign;j>=0 && j<trunk.length;j+=sign){
        const a=trunk[j-sign],b=trunk[j];
        station+=Math.hypot(a.x-b.x,a.z-b.z);
        if(station>=78)break;
        b.level=mix(join.level,b.level,smooth((station-40)/38));
      }
    }
  }
  forks.forEach((fork,i)=>{
    const level=junctions[i].level;
    grade(fork,level,false);
    let station=0;
    for(let j=fork.length-2;j>=0;j--){
      const a=fork[j],b=fork[j+1];
      station+=Math.hypot(a.x-b.x,a.z-b.z);
      if(station>=78)break;
      a.level=mix(level,a.level,smooth((station-40)/38));
    }
  });
  const channels=[trunk,...forks];
  const water=new Float32Array(field.length).fill(-Infinity);
  const closest=new Float32Array(field.length).fill(Infinity);
  const moisture=new Uint8Array(field.length), bars=new Uint8Array(field.length);
  const valley=field.slice();
  const nearest=new Float32Array(field.length);
  const station=new Int32Array(field.length),fraction=new Float32Array(field.length);
  for(const points of channels){
    nearest.fill(Infinity);
    const touched:number[]=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;
      const reach=225;
      const imin=Math.max(0,Math.floor((Math.min(a.x,b.x)-reach-west)/step));
      const imax=Math.min(side-1,Math.ceil((Math.max(a.x,b.x)+reach-west)/step));
      const jmin=Math.max(0,Math.floor((Math.min(a.z,b.z)-reach-north)/step));
      const jmax=Math.min(side-1,Math.ceil((Math.max(a.z,b.z)+reach-north)/step));
      for(let j=jmin;j<=jmax;j++)for(let k=imin;k<=imax;k++){
        const rx=west+k*step-a.x,rz=north+j*step-a.z,t=clamp((rx*dx+rz*dz)/len2,0,1);
        const ox=rx-dx*t,oz=rz-dz*t,d2=ox*ox+oz*oz,index=j*side+k;
        if(d2>=reach*reach || d2>=nearest[index])continue;
        if(nearest[index]===Infinity)touched.push(index);
        nearest[index]=d2;station[index]=i;fraction[index]=t;
      }
    }
    // Compare different tributaries by elevation, but use the nearest station
    // within each reach. A lower station downstream must not cut a circular
    // notch into the valley wall upstream of a bend.
    for(const index of touched){
      const i=station[index],a=points[i-1],b=points[i],t=fraction[index];
      const w=mix(a.width,b.width,t),y=mix(a.level,b.level,t),dist=Math.sqrt(nearest[index]);
      const slope=(a.level-b.level)/Math.hypot(b.x-a.x,b.z-a.z);
      const plain=1-smooth(slope/.14),foot=Math.max(0,dist-w);
      const reach=105+82*plain+1.8*w;
      const before=points[Math.max(0,i-5)], after=points[Math.min(points.length-1,i+4)];
      const dx=b.x-a.x,dz=b.z-a.z,run=Math.hypot(dx,dz);
      const turn=((a.x-before.x)*(after.z-b.z)-(a.z-before.z)*(after.x-b.x))/
        Math.max(1,Math.hypot(a.x-before.x,a.z-before.z)*Math.hypot(after.x-b.x,after.z-b.z));
      const across=(dx*(north+Math.floor(index/side)*step-a.z)-dz*(west+index%side*step-a.x))/run;
      const insideBend=clamp(turn*Math.sign(across)*3,-1,1)*plain;
      const floodplain=y+foot*(.105+.16*(1-plain)-.065*insideBend)+Math.max(0,dist-w*(1.8+2*plain))*.29;
      const upland=smooth((y-18)/56);
      const originalBed=mix(natural(a.x,a.z),natural(b.x,b.z),t);
      const rockCut=(4+Math.max(0,originalBed-y))*Math.exp(-((foot/(w+24))**2));
      // Preserve a rising toe below the original wall. Subtracting the
      // entire incision from the downhill shoulder excavates a second
      // trench beside the river and leaves the water on a narrow ridge.
      const toe=y+foot*(.25-.08*insideBend);
      const valleySide=mix(floodplain,Math.max(toe,bedrock[index]-rockCut),upland);
      let weight=1-smooth((dist-reach*.44)/(reach*.56));
      if(i===1 && t===0){
        // A spring dies into the hillside. Do not excavate a crater uphill of it.
        weight*=1-smooth((dist-1.8*w)/36);
      }
      valley[index]=Math.min(valley[index],mix(bedrock[index],valleySide,weight));
      moisture[index]=Math.max(moisture[index],Math.round(255*(1-smooth(foot/(12+38*plain)))));
      bars[index]=Math.max(bars[index],Math.round(255*Math.max(0,insideBend)*(1-smooth(foot/(w*1.55)))));
      if(dist>w*3.6)continue;
      if(dist<w*1.4)water[index]=Math.max(water[index],y);
      if(dist/w>=closest[index])continue;
      closest[index]=dist/w;
      const depth=3.1+Math.min(3,slope*8);
      const bank=y-depth*(1-smooth((dist-w*.52)/(w*.48)))+foot*(.32-.22*insideBend);
      const naturalFloor=bedrock[index];
      field[index]=bank<=naturalFloor?bank:mix(naturalFloor,bank,
        smooth((y+3)/4)*bankSupport(west+index%side*step,north+Math.floor(index/side)*step));
    }
  }
  for(let k=0;k<field.length;k++){
    const bankWeight=1-smooth((closest[k]-1.9)/1.7);
    field[k]=mix(valley[k],field[k],bankWeight);
  }
  return watershedSamples({channels,moisture,bars,water},side,step,west,north);
}

export type WatershedSurvey={channels:RiverStation[][];moisture:Uint8Array;bars:Uint8Array;water:Float32Array};
export function watershedSamples(survey:WatershedSurvey,side:number,step:number,west:number,north:number){
  const {channels,moisture,bars,water}=survey;
  const cell=(x:number,z:number)=>clamp(Math.round((z-north)/step),0,side-1)*side+clamp(Math.round((x-west)/step),0,side-1);
  function sample(mask:Uint8Array,x:number,z:number){
    const u=clamp((x-west)/step,0,side-1),v=clamp((z-north)/step,0,side-1);
    const i=Math.min(Math.floor(u),side-2),j=Math.min(Math.floor(v),side-2),k=j*side+i;
    return mix(mix(mask[k],mask[k+1],u-i),mix(mask[k+side],mask[k+side+1],u-i),v-j)/255;
  }
  return {survey,channels,wetAt:(x:number,z:number)=>sample(moisture,x,z),
    barAt:(x:number,z:number)=>sample(bars,x,z),waterAt:(x:number,z:number)=>water[cell(x,z)]};
}
