import plan from "../civic-cape-block-plan.json" with {type:"json"};
import type {Earthwork,Road,V3,World,XZ} from "./contracts.ts";
import {capeParking,capeStationAvenueYaw} from "./capeStationParking.ts";
import {CAPE_WALK_LIFT} from "./cityPavement.ts";
import {grade,inside} from "./math.ts";

const carriageway=7.2,sidewalk=3.6,buildingLine=carriageway/2+sidewalk;
const avenueWidth=18.6,parkingWidth=8.2;
const avenueMedian=3.0;
const avenueBuildingLine=avenueWidth/2+sidewalk;
export const capeCoreYaw=capeStationAvenueYaw;
const c=Math.cos(capeCoreYaw),s=Math.sin(capeCoreYaw);
const [gateX,,gateZ]=capeParking.avenue.gate;
export const capeCoreShift=(gateZ-308)*c-(gateX-5806)*s;
export const capeCoreOrigin:V3=[5806-s*capeCoreShift,52.2,308+c*capeCoreShift];
const station=(i:number,j:number)=>`cape-core-grid-${i}-${j}`;
const columns=[-106-(avenueWidth-carriageway)/2,0,106,203,300];
const setback=(avenueWidth-parkingWidth)/2;
const rows=[-258,-172,-86,0,86,172,258].map(v=>v+Math.sign(v)*setback);
const sideAvenueRow=(j:number)=>j===0||j===rows.length-1;
const sideAvenueInset=(j:number)=>sideAvenueRow(j)?avenueBuildingLine:buildingLine;
// Surveyed streets after translating the grid onto the parking entrance axis.
const survey=[
  [39.3,30.2,20.0,6.8,3.0],
  [41.5,35.2,29.9,21.4,15.0],
  [50.0,45.1,41.0,35.0,27.8],
  [52.7,52.2,48.3,39.2,27.4],
  [56.1,56.9,54.5,42.8,30.7],
  [54.2,56.0,53.2,42.8,28.0],
  [55.4,56.6,55.5,43.1,21.4],
];
function interval(axis:number[],value:number){
  const k=axis.findIndex((limit,i)=>i>0&&value<=limit);
  const i=k>0?k-1:axis.length-2;
  return {i,t:(value-axis[i])/(axis[i+1]-axis[i])};
}
export function capeCoreHeight(u:number,v:number){
  const {i,t}=interval(columns,u),{i:j,t:f}=interval(rows,v);
  const a=survey[j][i]+t*(survey[j][i+1]-survey[j][i]);
  const b=survey[j+1][i]+t*(survey[j+1][i+1]-survey[j+1][i]);
  return a+f*(b-a);
}
export function capeCorePoint(u:number,v:number,y=capeCoreHeight(u,v)):V3{
  return [capeCoreOrigin[0]+c*u-s*v,y,capeCoreOrigin[2]+s*u+c*v];
}
export function capeCoreLocal([x,z]:XZ):XZ{
  const dx=x-capeCoreOrigin[0],dz=z-capeCoreOrigin[2];
  return [c*dx+s*dz,-s*dx+c*dz];
}
function grid(i:number,j:number){
  return capeCorePoint(columns[i],rows[j+2],survey[j+2][i]);
}
const xz=([x,,z]:V3):XZ=>[x,z];
const districts=[
  {name:"Core",blocks:[["C",0,0],["D",1,0],["G",0,1],["E",1,1]]},
  {name:"North",blocks:[["H",0,-2],["I",1,-2],["J",0,-1],["K",1,-1]]},
  {name:"East",blocks:[["L",2,0],["M",3,0],["N",2,1],["O",3,1]]},
  {name:"South",blocks:[["P",0,2],["Q",1,2],["R",0,3],["S",1,3]]},
] as const;
export const capeCoreBlocks=districts.flatMap(({name,blocks})=>blocks.map(([id,i,j])=>{
  const westInset=i===0?avenueWidth/2+sidewalk:buildingLine;
  const west=columns[i]+westInset,east=columns[i+1]-buildingLine;
  const northInset=j===1?avenueBuildingLine:sideAvenueInset(j+2);
  const southInset=j+1===1?avenueBuildingLine:sideAvenueInset(j+3);
  const north=rows[j+2]+northInset,south=rows[j+3]-southInset;
  const u=(west+east)/2,v=(north+south)/2;
  return {id,i,j,u,v,west,east,north,south,westInset,northInset,southInset,district:name,level:capeCoreHeight(u,v)+CAPE_WALK_LIFT};
}));
export const capeCoreIds=new Set<string>(capeCoreBlocks.map(({id})=>id));
const oldCoreIds=new Set<string>(districts[0].blocks.map(([id])=>id));
const edgeKey=(i:number,j:number,k:number,l:number)=>`${i}-${j}_${k}-${l}`;
const edges=new Map<string,{road:Road;owner:typeof capeCoreBlocks[number];shared:boolean}>();
for(const block of capeCoreBlocks){
  const {i,j}=block;
  for(const [a,b,d,e] of [[i,j,i+1,j],[i,j,i,j+1],[i+1,j,i+1,j+1],[i,j+1,i+1,j+1]]){
    const key=edgeKey(a,b,d,e),existing=edges.get(key);
    if(existing){existing.shared=true;continue;}
    const points:[V3,V3]=[grid(a,b),grid(d,e)];
    const boulevard=(b===e&&(b===1||sideAvenueRow(b+2)))||(a===0&&d===0)?{medianWidth:avenueMedian}:undefined;
    edges.set(key,{owner:block,shared:false,road:{id:"cape-core-"+key,from:station(a,b),to:station(d,e),points,
      width:boulevard?avenueWidth:carriageway,sidewalkWidth:sidewalk,maxGrade:grade(...points),
      markCentreLine:true,surveyedSidewalk:true,boulevard}});
  }
}
const streets=[...edges.values()].map(e=>e.road);
// Cape Crown shares the existing avenue junctions. Only the landmark square
// stays undivided. All eight surrounding parcels have a two-way local street.
const crownColumns=[columns[0]-390,columns[0]-260,columns[0]-130,columns[0]];
const crownRows=rows;
const crownAxisU=(crownColumns[1]+crownColumns[2])/2;
const crownAxisRow=3;
const crownCrossings=new Map<Road,Road>();
const crownAxisNode=(v:number)=>`cape-crown-axis-${v}`;
const crownLevels=[
  [50.6,48.1,42.1,survey[0][0]],
  [57.2,50.9,46.35,survey[1][0]],
  [63.8,53.7,50.6,survey[2][0]],
  [60.1,53.3,52.05,survey[3][0]],
  [56.4,52.9,53.5,survey[4][0]],
  [49.65,49.75,54.55,survey[5][0]],
  [42.9,46.6,55.6,survey[6][0]],
];
const crownPoint=(i:number,j:number)=>capeCorePoint(crownColumns[i],crownRows[j],crownLevels[j][i]);
const crownNode=(i:number,j:number)=>i===3?station(0,j-2):`cape-crown-${i}-${j}`;
const surveyedCapeStreet=(id:string,from:string,to:string,points:[V3,V3],avenue=false):Road=>{
  const road={id:"cape-core-"+id,from,to,points,width:avenue?avenueWidth:carriageway,sidewalkWidth:sidewalk,
    maxGrade:grade(...points),markCentreLine:true,surveyedSidewalk:true,boulevard:avenue?{medianWidth:avenueMedian}:undefined};
  streets.push(road);
  return road;
};
function splitCrownCrossing(road:Road,v:number):V3{
  const [a,b]=road.points;
  const point=capeCorePoint(crownAxisU,v,(a[1]+b[1])/2);
  const node=crownAxisNode(v);
  const east={...road,id:road.id+"-east",from:node,points:[point,b]};
  road.points=[a,point];
  road.to=node;
  streets.push(east);
  crownCrossings.set(road,east);
  return point;
}
const crownLink=(id:string,i:number,j:number,a:number,b:number):Road=>{
  const points:[V3,V3]=[crownPoint(i,j),crownPoint(a,b)];
  const avenue=(i===0&&a===0)||(j===b&&(sideAvenueRow(j)||j===crownAxisRow));
  return surveyedCapeStreet("crown-"+id,crownNode(i,j),crownNode(a,b),points,avenue);
};
const crownCrossStreets=crownRows.map((_,j)=>crownColumns.slice(0,-1).map((_,i)=>
  i===1&&j===3?undefined:crownLink(`cross-${i}-${j}`,i,j,i+1,j)));
const crownLongitudinal=crownColumns.slice(0,-1).map((_,i)=>
  crownRows.slice(0,-1).map((_,j)=>crownLink(`street-${i}-${j}`,i,j,i,j+1)));
const crownAxisPoints=crownCrossStreets.map((cross,j)=>cross[1]?splitCrownCrossing(cross[1],crownRows[j]):undefined);
for(const j of [0,1,4,5]){
  const [a,b]=[crownAxisPoints[j]!,crownAxisPoints[j+1]!];
  surveyedCapeStreet(`crown-axis-${j}`,crownAxisNode(crownRows[j]),crownAxisNode(crownRows[j+1]),[a,b],true);
}
const crownAvenue=new Set(crownRows.slice(0,-1).map((_,j)=>edges.get(edgeKey(0,j-2,0,j-1))!.road));
export function capeCrownHeight(u:number,v:number){
  const {i,t}=interval(crownColumns,u),{i:j,t:f}=interval(crownRows,v);
  const a=crownLevels[j][i]+t*(crownLevels[j][i+1]-crownLevels[j][i]);
  const b=crownLevels[j+1][i]+t*(crownLevels[j+1][i+1]-crownLevels[j+1][i]);
  return a+f*(b-a);
}
export const capeCrownSquare={
  u:crownAxisU,v:0,west:crownColumns[1]+buildingLine,east:crownColumns[2]-buildingLine,
  north:crownRows[2]+buildingLine,south:crownRows[4]-buildingLine,front:crownLongitudinal[2].slice(2,4),
};
const crownNames=[["Northwest","North","Northeast"],["West","","East"],["Southwest","South","Southeast"]];
const crownRowInset=(j:number)=>j===crownAxisRow?avenueBuildingLine:sideAvenueInset(j);
export const capeCrownBlocks=crownRows.slice(0,-1).flatMap((v0,j)=>crownColumns.slice(0,-1).flatMap((u0,i)=>{
  if(i===1&&(j===2||j===3))return [];
  const v1=crownRows[j+1],u1=crownColumns[i+1];
  const eastInset=i===2?avenueWidth/2+sidewalk:buildingLine;
  const northInset=crownRowInset(j),southInset=crownRowInset(j+1);
  const west=u0+buildingLine,east=u1-eastInset,north=v0+northInset,south=v1-southInset;
  return [{id:`Crown ${crownNames[Math.floor(j/2)][i]} ${j%2===0?"A":"B"}`,u:(west+east)/2,v:(north+south)/2,
    west,east,north,south,westInset:buildingLine,eastInset,northInset,southInset,
    front:crownCrossStreets[j][i]!,rear:crownCrossStreets[j+1][i]!,westAvenue:i===0?crownLongitudinal[0][j]:undefined}];
}));

const westAxis=crownColumns[0]-112;
const westLevels=[38,44.5,51,57.5,59,50.5,46.4];
const westPoint=(j:number)=>capeCorePoint(westAxis,rows[j],westLevels[j]);
const westNode=(j:number)=>"cape-west-grid-"+j;
const westOuterAxis=westAxis-108;
const westOuterLevels=[23,29.5,39,48.8,57.9,53.5,49.8];
const westOuterPoint=(j:number)=>capeCorePoint(westOuterAxis,rows[j],westOuterLevels[j]);
const westOuterNode=(j:number)=>"cape-west-outer-"+j;
const westStreet=(id:string,from:string,to:string,points:[V3,V3],avenue=false)=>
  surveyedCapeStreet("west-"+id,from,to,points,avenue);
const westCross=rows.map((_,j)=>westStreet("cross-"+j,westNode(j),crownNode(0,j),[westPoint(j),crownPoint(0,j)],crownRowInset(j)===avenueBuildingLine));
rows.slice(0,-1).forEach((_,j)=>westStreet("perimeter-"+j,westNode(j),westNode(j+1),[westPoint(j),westPoint(j+1)]));
const westOuterCross=rows.map((_,j)=>westStreet("outer-cross-"+j,westOuterNode(j),westNode(j),[westOuterPoint(j),westPoint(j)],crownRowInset(j)===avenueBuildingLine));
const westPerimeter=rows.slice(0,-1).map((_,j)=>
  westStreet("outer-perimeter-"+j,westOuterNode(j),westOuterNode(j+1),[westOuterPoint(j),westOuterPoint(j+1)]));
export function capeWestHeight(u:number,v:number){
  const {i,t}=interval(rows,v);
  const inner=westLevels[i]+t*(westLevels[i+1]-westLevels[i]);
  if(u<westAxis){
    const outer=westOuterLevels[i]+t*(westOuterLevels[i+1]-westOuterLevels[i]);
    return outer+(inner-outer)*(u-westOuterAxis)/(westAxis-westOuterAxis);
  }
  const alongAvenue=capeCrownHeight(crownColumns[0],v);
  return inner+(alongAvenue-inner)*(u-westAxis)/(crownColumns[0]-westAxis);
}
const westColumns=[
  {from:westAxis,to:crownColumns[0],eastInset:avenueBuildingLine,cross:westCross},
  {from:westOuterAxis,to:westAxis,eastInset:buildingLine,cross:westOuterCross},
];
export const capeWestBlocks=westColumns.flatMap(({from,to,eastInset,cross},column)=>rows.slice(0,-1).map((v,j)=>{
  const west=from+buildingLine,east=to-eastInset;
  const northInset=crownRowInset(j),southInset=crownRowInset(j+1);
  const north=v+northInset,south=rows[j+1]-southInset;
  return {id:"West Quarter "+(column*(rows.length-1)+j+1)+"-",west,east,north,south,u:(west+east)/2,v:(north+south)/2,
    westInset:buildingLine,eastInset,northInset,southInset,front:cross[j],rear:cross[j+1]};
}));
export const capeWestOutline=[westOuterPoint(0),crownPoint(0,0),crownPoint(0,6),westOuterPoint(6)].map(xz);
export const capeWestOverview=capeCorePoint((westOuterAxis+crownColumns[0])/2,0,80);

const sideColumns=[westOuterAxis,westAxis,...crownColumns,...columns.slice(1,3)];
const sideNodes=[
  {point:westOuterPoint,node:westOuterNode},
  {point:westPoint,node:westNode},
  ...crownColumns.map((_,i)=>({point:(j:number)=>crownPoint(i,j),node:(j:number)=>crownNode(i,j)})),
  ...[1,2].map(i=>({point:(j:number)=>grid(i,j-2),node:(j:number)=>station(i,j-2)})),
];
const sideAvenueSegments=(j:number)=>[
  westOuterCross[j],westCross[j],...crownCrossStreets[j] as Road[],
  ...[0,1].map(i=>edges.get(edgeKey(i,j-2,i+1,j-2))!.road),
];
export const capeSideDistricts=[
  {id:"cape-north-avenue",label:"Cape North Avenue",j:0,direction:-1,yaw:2.58,
    levels:[[18,33,43,40.3,39.6,31.4,27.8,14.7],[18,31,34,32,35,27.6,24,12.6]],westLevels:[17,12]},
  {id:"cape-south-avenue",label:"Cape South Avenue",j:rows.length-1,direction:1,yaw:-.56,
    levels:[[39,36.8,36.8,43.4,51.3,58.5,57.7,51],[36.9,33.2,33.2,40.2,51.5,56.7,52.9,46.7]],westLevels:[53,46]},
].map(({id,label,j,direction,yaw,levels,westLevels})=>{
  const streetId=id.slice("cape-".length);
  const rowDepth=100,innerV=rows[j];
  const inner=sideNodes.map(({point})=>point(j));
  const points=[inner,...levels.map((profile,row)=>
    sideColumns.map((u,i)=>capeCorePoint(u,innerV+rowDepth*(row+1)*direction,profile[i])))];
  const outer=points.at(-1)!;
  const node=(row:number,i:number)=>row===0?sideNodes[i].node(j):`${id}-${row===1?"grid":"extension"}-${i}`;
  const crossInset=sideColumns.map(u=>u===crownColumns[0]||u===crownColumns.at(-1)?avenueBuildingLine:buildingLine);
  const cross:Road[][]=[],parallel:Road[][]=[sideAvenueSegments(j)];
  let axisPoint=crownAxisPoints[j]!;
  for(let row=1;row<points.length;row++){
    const prefix=streetId+(row===1?"":"-extension");
    cross.push(sideColumns.map((_,i)=>surveyedCapeStreet(`${prefix}-cross-${i}`,
      node(row-1,i),node(row,i),[points[row-1][i],points[row][i]],crossInset[i]===avenueBuildingLine)));
    const outerStreets=points[row].slice(0,-1).map((p,i)=>surveyedCapeStreet(`${prefix}-outer-${i}`,
      node(row,i),node(row,i+1),[p,points[row][i+1]]));
    const v=innerV+rowDepth*row*direction;
    const next=splitCrownCrossing(outerStreets[3],v);
    surveyedCapeStreet(`${prefix}-crown-axis`,crownAxisNode(innerV+rowDepth*(row-1)*direction),
      crownAxisNode(v),[axisPoint,next],true);
    axisPoint=next;
    parallel.push(outerStreets);
  }
  const westU=sideColumns[0]-62;
  const westReturn=westLevels.map((y,row)=>capeCorePoint(westU,innerV+rowDepth*row*direction,y));
  const westAvenueNode=id+"-west-avenue",westLocalNode=id+"-west-local";
  surveyedCapeStreet(streetId+"-west-approach",westAvenueNode,node(0,0),[westReturn[0],inner[0]],true);
  const westConnector=surveyedCapeStreet(streetId+"-west-connector",westAvenueNode,westLocalNode,westReturn as [V3,V3]);
  const westLocal=surveyedCapeStreet(streetId+"-west-return",westLocalNode,node(1,0),[westReturn[1],points[1][0]]);
  const blocks=parallel.slice(1).flatMap((outerStreets,row)=>{
    const innerStreets=parallel[row],nearV=innerV+rowDepth*row*direction,farV=nearV+rowDepth*direction;
    const innerInset=row===0?avenueBuildingLine:buildingLine;
    const northInset=direction<0?buildingLine:innerInset,southInset=direction<0?innerInset:buildingLine;
    const north=Math.min(nearV,farV)+northInset,south=Math.max(nearV,farV)-southInset;
    return outerStreets.map((road,i)=>{
      const westInset=crossInset[i],eastInset=crossInset[i+1];
      const west=sideColumns[i]+westInset,east=sideColumns[i+1]-eastInset;
      return {id:`${label} ${row*outerStreets.length+i+1}-`,west,east,north,south,u:(west+east)/2,v:(north+south)/2,
        westInset,eastInset,northInset,southInset,front:direction<0?road:innerStreets[i],rear:direction<0?innerStreets[i]:road};
    });
  });
  const heightAt=(u:number,v:number)=>{
    const {i,t}=interval(sideColumns,u);
    const depth=(v-innerV)*direction/rowDepth,row=Math.min(levels.length-1,Math.max(0,Math.floor(depth))),f=depth-row;
    const [near,far]=points.slice(row,row+2);
    const a=near[i][1]+t*(near[i+1][1]-near[i][1]);
    const b=far[i][1]+t*(far[i+1][1]-far[i][1]);
    return a+f*(b-a);
  };
  const outline=[inner[0],inner.at(-1)!,outer.at(-1)!,outer[0]].map(xz);
  const boundary=parallel.at(-1)!.flatMap(road=>[road,...(crownCrossings.has(road)?[crownCrossings.get(road)!]:[])]);
  const perimeter=[...boundary.map(road=>({road,outward:[-s*direction,c*direction] as XZ})),
    ...cross.slice(1).map(streets=>({road:streets[0],outward:[-c,-s] as XZ})),
    ...cross.map(streets=>({road:streets.at(-1)!,outward:[c,s] as XZ})),
    {road:westConnector,outward:[-c,-s] as XZ},{road:westLocal,outward:[-s*direction,c*direction] as XZ}];
  const overview=capeCorePoint((sideColumns[0]+sideColumns.at(-1)!)/2,innerV+rowDepth*direction,70);
  return {id,label,blocks,heightAt,outline,perimeter,overview,yaw};
});
const sideAvenues=new Set([0,rows.length-1].flatMap(sideAvenueSegments));
const start=grid(4,1),end=capeParking.avenue.end;
const [endU]=capeCoreLocal([end[0],end[2]]),run=endU-columns[4];
const easing=15,flat=run-easing;
const finishGrade=capeParking.avenue.grade;
const approachGrade=(end[1]-start[1]-finishGrade*easing/2)/(run-easing/2);
const stationProfile=(at:number)=>{
  const eased=Math.max(0,at-flat);
  return start[1]+at*approachGrade+(finishGrade-approachGrade)*eased*eased/(2*easing);
};
const approach=[start,...[flat,flat+5,flat+10].map(at=>capeCorePoint(columns[4]+at,0,stationProfile(at))),end];
for(let i=0;i<approach.length-1;i++){
  const points:[V3,V3]=[approach[i],approach[i+1]];
  streets.push({id:"cape-core-station-avenue-"+i,from:i?"cape-avenue-"+i:station(4,1),to:"cape-avenue-"+(i+1),points,
    width:i===0?avenueWidth:parkingWidth,sidewalkWidth:sidewalk,maxGrade:grade(...points),markCentreLine:true,surveyedSidewalk:true,
    boulevard:i===0?{medianWidth:avenueMedian,taper:{start:20,end:flat-7,endWidth:parkingWidth}}:undefined});
}
export const capeCoreStreets=streets;
const corePerimeter=[...edges.values()].flatMap(({road,owner,shared})=>{
  if(shared||crownAvenue.has(road)||sideAvenues.has(road))return [];
  const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
  const [x,,z]=capeCorePoint(owner.u,owner.v),nx=-dz/run,nz=dx/run,d=(a[0]-x)*nx+(a[2]-z)*nz;
  return [{road,outward:[nx*Math.sign(d),nz*Math.sign(d)] as XZ}];
});
export const capeCorePerimeter=[...corePerimeter,
  ...westPerimeter.map(road=>({road,outward:[-c,-s] as XZ})),
  ...capeSideDistricts.flatMap(district=>district.perimeter),
];
const coverage=capeCoreBlocks.map(({i,j})=>[grid(i,j),grid(i+1,j),grid(i+1,j+1),grid(i,j+1)].map(xz));
export const capeCrownOutline=[crownPoint(0,0),crownPoint(3,0),crownPoint(3,6),crownPoint(0,6)].map(xz);
export const capeCrownOverview=capeCorePoint((crownColumns[0]+crownColumns[3])/2,0,200);
export const capeCoreOverview=coverage.flat();
export const capeQuarterViews=new Map([
  ["cape-core-north","North"],["cape-core-east","East"],["cape-core-south","South"],
] as const);
export const capeCoreOverviewTarget=capeCorePoint(110,4,90);
export const capeCoreOverviewYaw=Math.PI/2-capeCoreYaw;
export const capeCivicStreets=[...plan.streets,...streets.map(road=>({
  id:road.id,centreXYZ:road.points,carriagewayM:road.width,sidewalkEachSideM:sidewalk,
}))];
const crossHalf=2.8;
type StreetBlock={
  id:string;u:number;v:number;west:number;east:number;north:number;south:number;
  westInset:number;eastInset:number;northInset:number;southInset:number;front:Road;rear:Road;
};
const crownFrontage=(road:Road,right:boolean)=>right?crownCrossings.get(road)??road:road;
export function capeBlockApronParts<T extends StreetBlock>(block:T){
  if(!crownCrossings.has(block.front))return [block];
  const west=crownAxisU-avenueBuildingLine,east=crownAxisU+avenueBuildingLine;
  return [
    {...block,id:block.id+"West",east:west,u:(block.west+west)/2,eastInset:avenueBuildingLine},
    {...block,id:block.id+"East",west:east,u:(east+block.east)/2,westInset:avenueBuildingLine},
  ];
}
function capeStreetPlots<T extends {u:number;v:number;west:number;east:number;north:number;south:number}>(
  block:T,frontage:(lower:boolean,right:boolean)=>Road,shift:number,offset:number,aisle=crossHalf,
){
  const {u,v,west,east,north,south}=block;
  return Array.from({length:4},(_,n)=>{
    const right=n%2===1,lower=n>=2;
    const x0=right?u+aisle:west,x1=right?east:u-aisle;
    const z0=lower?v+crossHalf:north,z1=lower?south:v-crossHalf;
    return {block,u:(x0+x1)/2+(right?-shift:shift),v:(z0+z1)/2+(lower?-offset:offset),
      lower,road:frontage(lower,right),corners:[[x0,z0],[x1,z0],[x1,z1],[x0,z1]] as XZ[]};
  });
}
export const capeCorePlots=new Map(capeCoreBlocks.flatMap(block=>{
  const {id,i,j}=block;
  const frontage=(lower:boolean)=>{
    const row=lower?j+1:j;
    return edges.get(edgeKey(i,row,i+1,row))!.road;
  };
  return capeStreetPlots(block,frontage,block.district==="East"?0:.8,block.district==="Core"?2.2:1)
    .map((plot,n)=>[id+(n+1),plot] as const);
}));
export const capeCrownBuildingPlots=new Map(capeCrownBlocks.flatMap(block=>{
  const northShift=block.northInset-buildingLine,southShift=buildingLine-block.southInset;
  const centerShift=(northShift+southShift)/2;
  const divided=crownCrossings.has(block.front);
  const frontage=(lower:boolean,right:boolean)=>crownFrontage(lower?block.rear:block.front,right);
  return capeStreetPlots(block,frontage,.8,1,divided?avenueBuildingLine:crossHalf).map((plot,n)=>{
    const frontageShift=plot.lower?southShift:northShift;
    // Zoning follows the original block grid even when avenue setbacks move a building.
    const zoningV=plot.v-(centerShift+frontageShift)/2;
    const zoningU=divided?plot.u+(avenueBuildingLine-crossHalf)/2*(n%2===0?1:-1):plot.u;
    return [block.id+(n+1),{...plot,zoningU,zoningV}] as const;
  });
}));
export const capeWestBuildingPlots=new Map(capeWestBlocks.flatMap(block=>
  capeStreetPlots(block,lower=>lower?block.rear:block.front,.8,1)
    .map((plot,n)=>[block.id+(n+1),plot] as const)));
export const capeSideBuildingPlots=new Map(capeSideDistricts.flatMap(({blocks})=>blocks.flatMap(block=>
  capeStreetPlots(block,(lower,right)=>crownFrontage(lower?block.rear:block.front,right),.8,1,
    crownCrossings.has(block.front)?avenueBuildingLine:crossHalf)
    .map((plot,n)=>[block.id+(n+1),plot] as const))));
export function capeCoreCurb(u:number,v:number,lower:boolean,inset=buildingLine){
  const axis=v+(lower?inset:-inset);
  return capeCorePoint(u,v,capeCoreHeight(u,axis)+CAPE_WALK_LIFT);
}
export const capeCivicParcels=[
  ...plan.parcels.filter(parcel=>!capeCoreIds.has(parcel.id[0])),
  ...Array.from(capeCorePlots,([id,{block,u,lower,road,corners}])=>{
    const sample=plan.parcels.find(parcel=>parcel.id[0]===block.id)??plan.parcels.find(parcel=>parcel.id==="D1")!;
    const footprint=corners.map(([x,z])=>xz(capeCorePoint(x,z,block.level)));
    const outer=lower?block.south:block.north,inner=lower?block.north:block.south;
    const door=capeCorePoint(u,outer+(lower?-5:5),block.level);
    const rear=capeCorePoint(u,inner+(lower?5:-5),block.level);
    return {...sample,id,parcelXZ:footprint,footprintXZ:footprint,
      frontEdgeXZ:lower?footprint.slice(2):footprint.slice(0,2),frontageRoad:road.id,
      publicDoorXYZ:door,frontPathXYZ:[capeCoreCurb(u,outer,lower,lower?block.southInset:block.northInset),door],
      rearDoorXYZ:rear,deliveryPathXYZ:[capeCoreCurb(u,inner,!lower,lower?block.northInset:block.southInset),rear],loadingBayXZ:[],
      groundAtFootprintCornersM:corners.map(([x,z])=>capeCoreHeight(x,z)),
      entryFloorM:block.level,rearServiceLandingM:block.level,material:"Untextured generator finish"};
  }),
];

export const capeCoreOpenSpaces=capeCoreBlocks.map(({id,u,v,west,east,north,south,southInset,level})=>{
  const path=(x:number,z:number)=>capeCorePoint(x,z,level);
  return {id,passages:[
    [path(u-crossHalf,north+5),path(u+crossHalf,north+5),path(u+crossHalf,south-5),path(u-crossHalf,south-5)],
    [path(west+4,v-crossHalf),path(west+4,v+crossHalf),path(east-4,v+crossHalf),path(east-4,v-crossHalf)],
  ],rearSidewalk:[
    capeCoreCurb(west,south,true,southInset),capeCoreCurb(east,south,true,southInset),
    capeCorePoint(east,south+sidewalk,capeCoreCurb(east,south,true,southInset)[1]),
    capeCorePoint(west,south+sidewalk,capeCoreCurb(west,south,true,southInset)[1]),
  ]};
});

const formerBlocks=plan.blocks.filter(block=>oldCoreIds.has(block.id));
const keepWest="cape-9-12_cape-9-13";
export const replacedCoreRoads=new Set(formerBlocks.flatMap(block=>block.perimeterRoads).filter(id=>id!==keepWest));
const formerBounds=formerBlocks.map(block=>block.boundaryXZ as XZ[]);
const insideFormer=(p:XZ)=>formerBounds.some(b=>inside(p,b));
export const insideCapeCore=(p:XZ)=>coverage.some(polygon=>inside(p,polygon))||inside(p,capeCrownOutline)||
  inside(p,capeWestOutline)||capeSideDistricts.some(({outline})=>inside(p,outline));
const inWorkArea=(p:XZ)=>insideFormer(p)||insideCapeCore(p);

export function layOutCapeCore(world:World){
  const region=world.region!;
  const previous=region.roads.find(road=>road.id===streets[0].id);
  if(previous){
    const installed=new Set(region.roads.map(road=>road.id));
    if(streets.every(road=>installed.has(road.id))&&
      Math.hypot(previous.points[0][0]-streets[0].points[0][0],previous.points[0][2]-streets[0].points[0][2])<.01)return false;
  }
  if(!previous&&!region.roads.some(road=>replacedCoreRoads.has(road.id)))return false;
  const obsolete=(id:string)=>replacedCoreRoads.has(id)||id.startsWith("cape-core-");
  region.roads=region.roads.filter(road=>!obsolete(road.id));
  const roadGrades=streets.map((road):Earthwork=>{
    const avenue=road.boulevard||road.id.startsWith("cape-core-station-avenue-");
    const half=road.width/2;
    // Sample beyond the asphalt edge so a terrain cell straddling the kerb
    // cannot lift the outside lane with a nearby landscaping pad.
    return {id:road.id,kind:"road",points:road.points,
      pavementPriority:half+(avenue?1.75:0),pavementHalfWidth:half+(avenue?1.25:0),
      surfaceStep:road.boulevard?.taper?1:undefined,
      halfWidth:half+road.sidewalkWidth!+(road.pullout?.width??0)+.10,blend:4,operation:"cut-fill"};
  });
  world.earthworks=world.earthworks.filter(edit=>!obsolete(edit.id)&&
    !((edit.id.startsWith("urban-block-grade-")||edit.id.startsWith("terrace-cape-"))&&inWorkArea(xz(edit.points[0]))));
  world.earthworks.push(...roadGrades);
  region.roads.push(...streets.map(road=>({...road,points:road.points.map(p=>[...p] as V3)})));
  region.furniture=region.furniture.filter(part=>!part.id.startsWith("cape-core-service-")&&!inWorkArea(xz(part.center)));
  region.trees=region.trees.filter(p=>!inWorkArea(p));
  region.gardens=region.gardens.filter(p=>!inWorkArea(p[0]));
  region.markings=region.markings?.filter(p=>!p.some(inWorkArea))??[];
  world.retainingWalls=world.retainingWalls?.filter(wall=>!inWorkArea(wall.start)&&!inWorkArea(wall.end))??[];
  if(region.streetFixtures){
    region.streetFixtures.stops=region.streetFixtures.stops.filter(stop=>!obsolete(stop.roadId));
    region.streetFixtures.signals=region.streetFixtures.signals.filter(signal=>!obsolete(signal.roadId));
  }
  return true;
}

export function capeStreetTrees(){
  const entrances=Array.from(capeCorePlots.values(),({u,block,lower})=>capeCoreCurb(
    u,lower?block.south:block.north,lower,lower?block.southInset:block.northInset));
  for(const {block,u,lower} of [...capeCrownBuildingPlots.values(),...capeWestBuildingPlots.values(),...capeSideBuildingPlots.values()])
    entrances.push(capeCorePoint(u,(lower?block.south:block.north)+(lower?1:-1)*2.5,0));
  entrances.push(capeCorePoint(capeCrownSquare.east-2.5,capeCrownSquare.v,0));
  const crossEntries=[...capeCoreBlocks,...capeSideDistricts.flatMap(({blocks})=>blocks)].flatMap(({u,v,west,east,north,south})=>[
    capeCorePoint(u,north),capeCorePoint(u,south),capeCorePoint(west,v),capeCorePoint(east,v),
  ]);
  const clearances=[...entrances,...crossEntries];
  return streets.flatMap(road=>{
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    const taper=road.boulevard?.taper;
    const trees:XZ[]=[];
    for(const side of [-1,1])for(let u=14;u<length-13;u+=9.5){
      if(taper&&u>=taper.start-2)continue;
      const kerb=road.width/2+1.10;
      const point:XZ=[a[0]+(dx*u-dz*side*kerb)/length,a[2]+(dz*u+dx*side*kerb)/length];
      if(clearances.some(([x,,z])=>Math.hypot(point[0]-x,point[1]-z)<4.8))continue;
      trees.push(point);
    }
    return trees;
  });
}
