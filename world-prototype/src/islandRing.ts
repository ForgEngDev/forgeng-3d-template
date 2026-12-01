import type {Earthwork,Road,V3,World} from "./contracts.ts";
import {Terrain} from "./terrain.ts";
import {coastalAlignment,distance,ringSurvey} from "./islandRingAlignment.ts";
import {islandRoad} from "./islandRoads.ts";
import {motorwayDesign,motorwayProfile} from "./motorwayProfile.ts";
import {motorwayHalfWidth} from "./motorwayFormation.ts";

type Span=[number,number];
interface Crossing {station:number;road:Road;index:number;angle:number;height:number}

export function roadCrossings(points:V3[],roads:Road[],closed=true){
  const result:Crossing[]=[],cells=new Map<number,number[]>();
  function cellKeys(a:V3,b:V3){
    const keys:number[]=[];
    for(let j=Math.floor(Math.min(a[2],b[2])/96);j<=Math.floor(Math.max(a[2],b[2])/96);j++)
      for(let i=Math.floor(Math.min(a[0],b[0])/96);i<=Math.floor(Math.max(a[0],b[0])/96);i++)keys.push(i+128*j);
    return keys;
  }
  for(let j=0;j<points.length-(closed?0:1);j++)for(const key of cellKeys(points[j],points[(j+1)%points.length])){
    const indices=cells.get(key)??[];indices.push(j);cells.set(key,indices);
  }
  for(const road of roads){
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[2]-a[2];
      const candidates=new Set(cellKeys(a,b).flatMap(key=>cells.get(key)??[]));
      for(const j of candidates){
        const p=points[j],q=points[(j+1)%points.length];
        if(Math.min(a[0],b[0])>Math.max(p[0],q[0]) || Math.max(a[0],b[0])<Math.min(p[0],q[0]) ||
          Math.min(a[2],b[2])>Math.max(p[2],q[2]) || Math.max(a[2],b[2])<Math.min(p[2],q[2]))continue;
        const vx=q[0]-p[0],vz=q[2]-p[2],cross=dx*vz-dz*vx;
        if(Math.abs(cross)<.001)continue;
        const px=p[0]-a[0],pz=p[2]-a[2],u=(px*vz-pz*vx)/cross,v=(px*dz-pz*dx)/cross;
        if(u<0||u>1||v<0||v>1)continue;
        result.push({station:(j+Number(v>.5))%points.length,road,index:i,height:a[1]+u*(b[1]-a[1]),angle:Math.abs(cross)/(distance(a,b)*distance(p,q))});
      }
    }
  }
  return result;
}

export function spans(flags:boolean[],type:number[],kind:number,min:number):Span[]{
  const out:Span[]=[];
  for(let i=1;i<flags.length-1;i++){
    if(!flags[i])continue;
    const start=i;while(i+1<flags.length-1 && flags[i+1])i++;
    if(i-start+1<min)continue;
    const a=start-1,b=i+1;out.push([a,b]);
    for(let j=a;j<b;j++)type[j]=kind;
  }
  return out;
}
export function formations(r:Road):Earthwork[]{
  const elevated=[...(r.bridges??[]),...(r.tunnels??[])].sort((a,b)=>a[0]-b[0]);
  const edits:Earthwork[]=[];let from=0;
  const ground=(a:number,b:number)=>{
    if(b>a)edits.push({id:r.id,kind:"road",points:r.points.slice(a,b+1),motorway:r.motorway,
      halfWidth:r.width/2+(r.motorway?8:3),blend:r.motorway?44:12,operation:"cut-fill"});
  };
  for(const [a,b] of elevated){ground(from,a);from=b;}
  ground(from,r.points.length-1);
  if(r.motorway)for(const [a,b] of r.bridges??[]) {
    // A point sampled on the centreline can miss a projecting bank at the
    // outside of a deck. Excavate its clearance without filling the span.
    edits.push({id:r.id+"-deck-clearance",kind:"road",motorway:true,cutOnly:true,
      points:r.points.slice(a,b+1),halfWidth:r.width/2+6,blend:24,operation:"cut-fill"});
  }
  return edits;
}
export function split(r:Road,nodes:Map<number,string>):Road[]{
  const ends=[...new Set([0,...nodes.keys(),r.points.length-1])].sort((a,b)=>a-b);
  return ends.slice(1).map((b,k)=>{
    const a=ends[k],filter=(spans:Span[]|undefined)=>spans?.filter(([lo,hi])=>lo>=a && hi<=b).map(([lo,hi]):Span=>[lo-a,hi-a]);
    return {...r,id:k?r.id+"-section-"+k:r.id,from:nodes.get(a)??r.from,to:nodes.get(b)??r.to,points:r.points.slice(a,b+1),
      bridges:filter(r.bridges),tunnels:filter(r.tunnels)};
  });
}
const covered=(road:Road,i:number)=>[...(road.bridges??[]),...(road.tunnels??[])].some(([a,b])=>i>=a && i<=b);

export function addIslandRing(world:World){
  const region=world.region!,t=new Terrain(world.settings,world.earthworks,true).enableCache(),clear=ringSurvey(world,t);
  const xz=coastalAlignment(t,clear),n=xz.length;if(!n){world.warnings.push("Nema neprekinute trase za ostrvsku obilaznicu.");return;}
  const points:V3[]=xz.map(([x,z])=>[x,t.height(x,z),z]);
  const ground=points.map(p=>p[1]),floor=points.map(([x,y,z])=>{const water=t.waterLevel(x,z);return water+(y<water+1.3?6.8:1.45);});
  const links=region.roads.filter(r=>r.id.startsWith("island-link-"));
  const crossings=roadCrossings(points,links),overpass=new Uint8Array(n);
  for(const cross of crossings){
    const h=cross.road.points[cross.index][1]+7.0;
    const half=Math.min(12,Math.ceil((cross.road.width/2+16)/(Math.max(.08,cross.angle)*15))+1);
    for(let k=-half;k<=half;k++){const i=(cross.station+k+n)%n;floor[i]=Math.max(floor[i],h);overpass[i]=1;}
  }
  const grade=Math.min(motorwayDesign.maxGrade,world.settings.maxRoadGrade);
  const profile=motorwayProfile(points,floor,grade);
  // Ordinary dips get an embankment, and hillsides a cutting. Reserve land
  // viaducts for deeper valleys and bores for hills above the 7 m tunnel crown.
  const bridge=points.map(([x,,z],i)=>!!overpass[i] || ground[i]<t.waterLevel(x,z)+1.3 || profile[i]-ground[i]>9);
  const tunnel=ground.map((h,i)=>!bridge[i] && h-profile[i]>10);
  // Place the loop seam between structures, on a dry section of the alignment.
  let seam=bridge.findIndex((b,i)=>!b&&!tunnel[i] && !bridge[(i+1)%n]&&!tunnel[(i+1)%n] &&
    !bridge[(i+n-1)%n]&&!tunnel[(i+n-1)%n]);
  if(seam<0)seam=0;
  const rotate=<T>(list:T[])=>[...list.slice(seam),...list.slice(0,seam),list[seam]];
  for(let i=0;i<n;i++)points[i][1]=profile[i];
  const route=rotate(points),types=Array(n).fill(0);
  const bridges=spans(rotate(bridge),types,1,1);
  const underground=rotate(tunnel).map((yes,i)=>yes && !types[i]&&!types[i-1]&&!types[i+1]);
  const tunnels=spans(underground,types,2,3);
  const trunk:Road={id:"ring-coastal",from:"ring-km0",to:"ring-km0",motorway:true,points:route,width:2*motorwayHalfWidth,maxGrade:grade,bridges,tunnels};
  const ringNodes=new Map<number,string>(),linkNodes=new Map<Road,Map<number,string>>(),ramps:Road[]=[];
  function node(r:Road,i:number){
    const nodes=r===trunk?ringNodes:(linkNodes.get(r)??new Map<number,string>());
    if(r!==trunk)linkNodes.set(r,nodes);
    const name=i===0?r.from:i===r.points.length-1?r.to:r.id+"-exit-"+i;nodes.set(i,name);return name;
  }
  // Paired ramps in opposite quadrants give a two-way feeder access to both
  // sides of the grade separation. Preserve the original intersected road below.
  const used:number[]=[];
  for(const c of crossings.sort((a,b)=>b.angle-a.angle)){
    const j=(c.station-seam+n)%n;
    if(c.angle<.45 || used.some(k=>Math.min(Math.abs(j-k),n-Math.abs(j-k))*16<700))continue;
    let count=0;
    for(const sign of [-1,1]){
      let k=j+sign*9,l=c.index+sign*9;
      while(k>0&&k<n&&covered(trunk,k)&&Math.abs(k-j)<34)k+=sign;
      if(k<=0||k>=n||covered(trunk,k)||l<1||l>=c.road.points.length-1||covered(c.road,l))continue;
      const a=route[k],b=c.road.points[l],mid=route[j],len=distance(a,b);
      if(len<50 || Math.abs(b[1]-a[1])>len*.069)continue;
      const list:V3[]=[],steps=Math.ceil(len/12);
      // A quadratic inside the interchange quadrant leaves and joins along each route.
      for(let s=0;s<=steps;s++){
        const f=s/steps,u=1-f;
        list.push([u*u*a[0]+2*u*f*mid[0]+f*f*b[0],0,u*u*a[2]+2*u*f*mid[2]+f*f*b[2]]);
      }
      const dist=[0];for(let i=1;i<list.length;i++)dist.push(dist[i-1]+distance(list[i],list[i-1]));
      for(let i=0;i<list.length;i++)list[i][1]=a[1]+(b[1]-a[1])*dist[i]/dist.at(-1)!;
      if(list.some(([x,y,z])=>!clear(x,z)||y<=t.waterLevel(x,z)+1||Math.abs(y-t.height(x,z))>7.3))continue;
      const g=Math.abs(b[1]-a[1])/dist.at(-1)!;if(g>world.settings.maxRoadGrade)continue;
      ramps.push({id:"ring-ramp-"+ramps.length,from:node(trunk,k),to:node(c.road,l),width:6.4,points:list,maxGrade:g});count++;
    }
    if(count)used.push(j);
  }

  // A coastline can pass between settlements without crossing any feeder.
  // In that case connect the nearest dry stations by the ordinary rural planner.
  if(used.length<3){
    const pairs:{road:Road;i:number;j:number;len:number}[]=[];
    for(const road of links)for(let i=4;i<road.points.length-4;i+=8){
      if(covered(road,i))continue;
      let closest=Infinity,j=-1;
      for(let k=3;k<n-2;k+=4){
        if(covered(trunk,k))continue;
        const len=distance(road.points[i],route[k]);
        if(len<closest && len>35){closest=len;j=k;}
      }
      if(j>=0)pairs.push({road,i,j,len:closest});
    }
    let attempts=0;
    const connected=new Set(linkNodes.keys());
    for(const {road,i,j,len} of pairs.sort((a,b)=>a.len-b.len)){
      if(connected.has(road) || used.some(k=>Math.min(Math.abs(j-k),n-Math.abs(j-k))*16<2800))continue;
      if(attempts++>=36 || (used.length && len>1600))break;
      const a=road.points[i],b=route[j];
      const link=islandRoad("ring-ramp-feeder-"+used.length,[{point:a,id:"feeder"}],{point:b,id:"mainline"},t,clear);
      if(!link)continue;
      link.from=node(road,i);link.to=node(trunk,j);ramps.push(link);
      connected.add(road);used.push(j);if(used.length>=3)break;
    }
  }
  if(!ramps.length){world.warnings.push("Nije nadjen prilaz obalnoj obilaznici.");return;}
  for(const [road,nodes] of linkNodes)region.roads.splice(region.roads.indexOf(road),1,...split(road,nodes));
  region.roads.push(...split(trunk,ringNodes),...ramps);
  world.earthworks.push(...formations(trunk),...ramps.flatMap(formations));
}

