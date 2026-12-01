import type {Road,V3,World,XZ} from "./contracts.ts";
import {inDistrict} from "./districtFootprint.ts";
import {airportDevelopmentClearance} from "./islandAir.ts";
import {lakeReserveAt} from "./peninsulaLake.ts";
import {corridorDistance} from "./woodland.ts";
import {grade,inside,segment} from "./math.ts";
import type {Terrain} from "./terrain.ts";

export const peninsulaQuarters=[
  {id:"east-estuary",name:"Ušće"},
  {id:"east-uplands",name:"Gornje terase"},
  {id:"gardens-lakeside",name:"Jezerske bašte"},
  {id:"bay-lowlands",name:"Donje polje"},
  {id:"bay-south-shore",name:"Južna obala"},
  {id:"cape-inland",name:"Podgrađe"},
];
export interface StreetNode {id:string;point:V3}
export interface DistrictBlock {corners:StreetNode[];streets:Road[];center:XZ;polygon:XZ[];district:number}
export const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

function sector(x:number,z:number){
  if(z>2670)return 4;
  if(z>1870 && x<5180)return x<4060&&z<2360?0:3;
  if(x>5480&&z>1040 || x>5150&&z>1650)return 2;
  if(x<4140)return 0;
  return z<1020&&x>4940?5:1;
}
interface Obstacle {road:Road;index:number}
function roadIndex(roads:Road[]){
  const bins=new Map<string,Obstacle[]>();
  for(const road of roads)for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],pad=road.width/2+15;
    for(let x=Math.floor((Math.min(a[0],b[0])-pad)/64);x<=Math.floor((Math.max(a[0],b[0])+pad)/64);x++)
      for(let z=Math.floor((Math.min(a[2],b[2])-pad)/64);z<=Math.floor((Math.max(a[2],b[2])+pad)/64);z++){
        const key=x+","+z,bin=bins.get(key)??[];bin.push({road,index:i});bins.set(key,bin);
      }
  }
  return (x:number,z:number,margin:number,allow?:(r:Road,i:number)=>boolean)=>{
    for(const {road,index} of bins.get(Math.floor(x/64)+","+Math.floor(z/64))??[]){
      if(segment(x,z,road.points[index-1],road.points[index]).distance<road.width/2+margin && !allow?.(road,index))return false;
    }
    return true;
  };
}
export function surveyPeninsulaDistricts(world:World,t:Terrain){
  const r=world.region!,cities=r.settlements!,airports=r.airports?.airports??[];
  const roads=[...world.roads,...r.roads],clearRoad=roadIndex(roads);
  const trains=(r.islandRail?.lines??[]).map(line=>({points:line.points,width:27}));
  const reserves=corridorDistance([...trains,...(r.transit?.reaches??[]).map(k=>({points:k.track,width:24})),
    ...r.trails.map(points=>({points,width:5})),...r.rocks.map(q=>({points:[q.origin,q.origin],width:2*q.length})),
    ...r.sites.map(s=>({points:[s.origin,s.origin],width:Math.hypot(r.models[s.model].width,r.models[s.model].depth)}))],14);
  const dry=(x:number,z:number)=>t.base(x,z)>t.waterLevel(x,z)+3.4 && t.landscape.wetAt(x,z)<.105 &&
    !lakeReserveAt(r.peninsulaLake,x,z) && !airportDevelopmentClearance(airports,x,z,24) && reserves(x,z)>8;
  const nodes=new Map<string,StreetNode>(),edges=new Map<string,Road|null>();
  // The street baselines swing towards the estuary in the west and follow
  // the coast to the south. Neighbours use identical corners at sector lines.
  function node(i:number,j:number){
    const key=i+","+j,old=nodes.get(key);if(old)return old;
    const x=3060+i*76+135*Math.sin(j*.105+.42)+37*Math.sin(j*.24+i*.074);
    const z=300+j*69-145*Math.sin(i*.086+.1)+42*Math.sin(i*.215+j*.073);
    const ground=t.base(x,z);
    const approaches=(t.base(x-30,z)+t.base(x+30,z)+t.base(x,z-30)+t.base(x,z+30))/4;
    const y=ground+Math.max(-1.35,Math.min(1.35,approaches-ground));
    const n:StreetNode={id:"peninsula-node-"+i+"-"+j,point:[x,y,z]};nodes.set(key,n);return n;
  }
  function edge(a:StreetNode,b:StreetNode,width:number,district:number){
    const key=[a.id,b.id].sort().join("/");
    if(edges.has(key))return edges.get(key);
    edges.set(key,null);
    const p=a.point,q=b.point,g=grade(p,q);
    if(g>Math.min(width>=10?.08:.105,world.settings.maxRoadGrade))return;
    const steps=Math.ceil(distance(p,q)/10);
    for(let k=0;k<=steps;k++){
      const f=k/steps,x=p[0]+f*(q[0]-p[0]),z=p[2]+f*(q[2]-p[2]),y=p[1]+f*(q[1]-p[1]);
      if(!clearRoad(x,z,width/2+4.5) || !dry(x,z) || Math.abs(t.base(x,z)-y)>2.3)return;
    }
    const road:Road={id:peninsulaQuarters[district].id+"-"+key.replaceAll("peninsula-node-","").replace("/","_"),from:a.id,to:b.id,width,points:[p,q],maxGrade:g};
    edges.set(key,road);return road;
  }
  const blocks:DistrictBlock[]=[];
  function admit(corners:StreetNode[],widths:number[],district:number){
    const p=corners[0].point,q=corners[2].point;
    const center:XZ=[(p[0]+q[0])/2,(p[2]+q[2])/2];
    const streets:Road[]=[];
    for(let k=0;k<4;k++){
      const street=edge(corners[k],corners[(k+1)%4],widths[k],district);
      if(!street)return;
      streets.push(street);
    }
    for(let u=0;u<=6;u++)for(let v=0;v<=6;v++){
      const sample=(axis:number)=>((6-v)*((6-u)*p[axis]+u*corners[1].point[axis])+v*((6-u)*corners[3].point[axis]+u*q[axis]))/36;
      const sx=sample(0),sz=sample(2);
      if(!dry(sx,sz)||!clearRoad(sx,sz,9)||cities.some(c=>inDistrict(c,sx,sz,2)))return;
    }
    blocks.push({corners,streets,center,district,polygon:corners.map(n=>[n.point[0],n.point[2]])});
  }
  const eastWestWidth=(row:number)=>row%12===2?13.2:row%6===2?10.8:6.6;
  const northSouthWidth=(column:number)=>column%14===2?13.6:column%7===2?11.2:6.8;
  for(let j=0;j<54;j++)for(let i=0;i<48;i++){
    const corners=[node(i,j),node(i+1,j),node(i+1,j+1),node(i,j+1)],p=corners[0].point,q=corners[2].point;
    const center:XZ=[(p[0]+q[0])/2,(p[2]+q[2])/2];
    const [x,z]=center;
    // The ridge overlooking the northern bay and the other bank of its river
    // belong to separate landscapes. The shore and wetlands clip the remainder.
    if(x<Math.max(3100,3850-.36*(z-600))||z<425||z>3750||!dry(x,z)||
      cities.some(c=>inDistrict(c,x,z,6)))continue;
    const district=sector(x,z);
    const widths=[eastWestWidth(j),northSouthWidth(i+1),eastWestWidth(j+1),northSouthWidth(i)];
    admit(corners,widths,district);
  }
  return {blocks,dry,clearRoad};
}

interface Gate extends StreetNode {road:Road;index:number}
export interface DistrictLink {from:StreetNode;to:StreetNode;gate?:Gate;district:number;flyover?:Road}
export function connectPeninsulaDistricts(world:World,t:Terrain,survey:ReturnType<typeof surveyPeninsulaDistricts>,blocks:DistrictBlock[]){
  const r=world.region!,corners=new Map<string,DistrictBlock[]>();
  for(const b of blocks)for(const n of b.corners){const list=corners.get(n.id)??[];list.push(b);corners.set(n.id,list);}
  const seen=new Set<DistrictBlock>();
  const groups:{blocks:DistrictBlock[];outside:StreetNode[]}[]=[];
  for(const block of blocks){
    if(seen.has(block))continue;
    const queue=[block],boundary=new Map<string,StreetNode>();seen.add(block);
    for(let k=0;k<queue.length;k++)for(const n of queue[k].corners){
      const neighbors=corners.get(n.id)!;if(neighbors.length<4)boundary.set(n.id,n);
      for(const next of neighbors)if(!seen.has(next)){seen.add(next);queue.push(next);}
    }
    groups.push({blocks:queue,outside:[...boundary.values()]});
  }
  const grid=new Map<string,DistrictBlock[]>();
  for(const b of blocks){
    const xs=b.polygon.map(p=>p[0]),zs=b.polygon.map(p=>p[1]);
    for(let i=Math.floor(Math.min(...xs)/100);i<=Math.floor(Math.max(...xs)/100);i++)
      for(let j=Math.floor(Math.min(...zs)/100);j<=Math.floor(Math.max(...zs)/100);j++){
        const key=i+","+j,list=grid.get(key)??[];list.push(b);grid.set(key,list);
      }
  }
  const access:Gate[]=[];
  for(const road of r.roads){
    if(road.motorway || !(road.id.startsWith("island-link-")||/^(east|cape|bay|gardens)-/.test(road.id)))continue;
    const regional=road.id.startsWith("island-link-");
    let previous:V3|undefined;
    for(const [index,point] of road.points.entries()){
      const end=index===0||index===road.points.length-1;
      if(point[0]<2970||point[0]>7000||point[2]<160||point[2]>3720||!end&&(!regional||
        previous&&distance(point,previous)<54||[...(road.bridges??[]),...(road.tunnels??[])].some(([a,b])=>index>=a-2&&index<=b+2)))continue;
      previous=point;access.push({road,index,point,id:end?(index===0?road.from:road.to):road.id+"-urban-"+index});
    }
  }
  const links:DistrictLink[]=[],served=new Set<number>();
  function usable(a:StreetNode,b:StreetNode,gate?:Gate){
    const p=a.point,q=b.point,d=distance(p,q),steps=Math.ceil(d/6);
    if(d<17||grade(p,q)>Math.min(.09,world.settings.maxRoadGrade))return false;
    for(let i=0;i<=steps;i++){
      const f=i/steps,x=p[0]+f*(q[0]-p[0]),z=p[2]+f*(q[2]-p[2]),y=p[1]+f*(q[1]-p[1]);
      if(!survey.dry(x,z)||Math.abs(t.height(x,z)-y)>2.05)return false;
      if(!survey.clearRoad(x,z,6,(road,index)=>{
        if(gate && d*(1-f)<21 && (road===gate.road||road.from===gate.id||road.to===gate.id))return true;
        if(!road.motorway||!road.tunnels?.some(([start,end])=>index>start+2&&index<end-2))return false;
        const axis=segment(x,z,road.points[index-1],road.points[index]);
        return y-axis.height>11;
      }))return false;
      if(i&&i<steps && grid.get(Math.floor(x/100)+","+Math.floor(z/100))?.some(k=>inside([x,z],k.polygon)))return false;
      if(links.some(l=>l.from.id!==a.id&&l.to.id!==b.id&&segment(x,z,l.from.point,l.to.point).distance<10))return false;
    }
    return true;
  }
  function flyover(a:StreetNode,b:StreetNode):Road|undefined{
    const p=a.point,q=b.point,length=distance(p,q),steps=Math.ceil(length/8),ds=length/steps;
    if(length<145 || grade(p,q)>.078)return;
    const samples:V3[]=[];
    let start=steps,end=0,crown=-Infinity;
    for(let i=0;i<=steps;i++){
      const f=i/steps,x=p[0]+f*(q[0]-p[0]),z=p[2]+f*(q[2]-p[2]);
      if(!survey.dry(x,z))return;
      if(i>0&&i<steps && grid.get(Math.floor(x/100)+","+Math.floor(z/100))?.some(k=>inside([x,z],k.polygon)))return;
      if(links.some(l=>l.from.id!==a.id&&l.to.id!==b.id&&segment(x,z,l.from.point,l.to.point).distance<11))return;
      if(!survey.clearRoad(x,z,10,(road,k)=>{
        if(!road.motorway||[...road.bridges??[],...road.tunnels??[]].some(([lo,hi])=>k>=lo-1&&k<=hi+1))return false;
        const u=road.points[k-1],v=road.points[k];
        const across=Math.abs((q[0]-p[0])*(v[2]-u[2])-(q[2]-p[2])*(v[0]-u[0]))/(length*distance(u,v));
        if(across<.68)return false;
        start=Math.min(i,start);end=Math.max(end,i);crown=Math.max(crown,segment(x,z,u,v).height);
        return true;
      }))return;
      samples.push([x,t.base(x,z),z]);
    }
    if(start<4||end>steps-4||end<=start||end-start>12)return;
    // Span both shoulders in one deck and let its approaches climb from
    // natural ground. No fill or piers may occupy the motorway carriageways.
    let lo=start-2,hi=end+2;
    const minDeck=crown+7,cap=Math.min(.072,world.settings.maxRoadGrade);
    const deck=(i:number)=>minDeck-cap*ds*Math.max(0,start-i,i-end);
    while(lo>1&&deck(lo)-samples[lo][1]>2.2)lo--;
    while(hi<steps-1&&deck(hi)-samples[hi][1]>2.2)hi++;
    const min=samples.map((v,i)=>Math.max(deck(i),v[1]-(i>=lo&&i<=hi?.15:1.3)));
    // Lower envelope of permitted grades through ground controls and deck.
    for(let i=1;i<=steps;i++)min[i]=Math.max(min[i],min[i-1]-cap*ds);
    for(let i=steps-1;i>=0;i--)min[i]=Math.max(min[i],min[i+1]-cap*ds);
    if(min[0]>p[1]+.001||min[steps]>q[1]+.001)return;
    for(let i=0;i<=steps;i++){
      const h=Math.max(min[i],p[1]-cap*i*ds,q[1]-cap*(steps-i)*ds);
      if((i<=lo||i>=hi)&&Math.abs(samples[i][1]-h)>2.6)return;
      samples[i][1]=h;
    }
    samples[0]=p;samples[steps]=q;
    return {id:"island-link-peninsula-flyover-"+a.id+"-"+b.id,from:a.id,to:b.id,points:samples,width:9,
      maxGrade:Math.max(...samples.slice(1).map((v,i)=>grade(samples[i],v))),bridges:[[lo,hi]]};
  }
  // Prefer two separate exits into existing public streets for larger grids.
  // Connections are short surveyed alignments; no direct accesses onto A1.
  for(const [g,group] of groups.entries()){
    const options:{from:StreetNode;to:Gate;cost:number}[]=[];
    for(const from of group.outside)for(const to of access){
      const d=distance(from.point,to.point);
      if(d<238)options.push({from,to,cost:d+(to.road.id.startsWith("island-link-")?21:0)});
    }
    const chosen:DistrictLink[]=[];
    for(const {from,to} of options.sort((a,b)=>a.cost-b.cost)){
      if(chosen.some(link=>distance(link.from.point,from.point)<270||distance(link.to.point,to.point)<245))continue;
      if(!usable(from,to,to))continue;
      const link={from,to,gate:to,district:corners.get(from.id)![0].district};links.push(link);chosen.push(link);served.add(g);
      if(chosen.length>=Math.min(4,Math.ceil(group.blocks.length/10)))break;
    }
  }
  let more=true;
  while(more){
    more=false;
    const targets=[...served].flatMap(g=>groups[g].outside);
    for(const [g,group] of groups.entries()){
      if(served.has(g))continue;
      const options:{from:StreetNode;to:StreetNode;d:number}[]=[];
      for(const from of group.outside)for(const to of targets){
        const d=distance(from.point,to.point);if(d<350)options.push({from,to,d});
      }
      options.sort((a,b)=>a.d-b.d);
      let link=options.find(q=>usable(q.from,q.to)),bridge:Road|undefined;
      if(!link && group.blocks.length>=4)link=options.find(q=>!!(bridge=flyover(q.from,q.to)));
      if(link){links.push({...link,flyover:bridge,district:corners.get(link.from.id)![0].district});served.add(g);more=true;}
    }
  }
  return {blocks:[...served].flatMap(index=>groups[index].blocks),links};
}
