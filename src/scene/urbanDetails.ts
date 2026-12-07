import type {SiteModel} from './siteData.ts';
import type {BuildingPart,Vec3} from './buildingData.ts';

/** Details shared by rectangular apartment, office and tower models. */
export function finishUrbanDetails(m:SiteModel){
 const add=(p:BuildingPart)=>m.parts.push(p);
 // Replace solid guard panels with the same metal post/rail language as houses.
 m.parts=m.parts.flatMap(p=>{
  if(p.kind!=='railing'||p.shape||p.size[1]<1||p.size[1]>1.2)return [p];
  const axis=p.size[0]>p.size[2]?0:2,length=p.size[axis],count=Math.max(1,Math.ceil(length/1.1));
  if(length<.2)return [p];
  const floor=p.center[1]-p.size[1]/2,out:BuildingPart[]=[];
  for(let i=0;i<=count;i++){
   const center=[...p.center] as Vec3;center[axis]+=(length-.045)*(i/count-.5);
   out.push({...p,id:p.id+':post'+i,size:[.045,p.size[1],.045],center});
  }
  for(const y of [.45,p.size[1]-.025])for(let i=0;i<count;i++){const size:Vec3=[.035,.035,.035],center:Vec3=[p.center[0],floor+y,p.center[2]];size[axis]=(length-.045)/count-.045;center[axis]+=(length-.045)*((i+.5)/count-.5);if(size[axis]>0)out.push({...p,id:p.id+':rail'+y+':'+i,size,center});}
  return out;
 });
 const flights=new Map<string,BuildingPart[]>();
 for(const p of m.parts){const match=p.id.match(/^(L-?\d+:stair\d+:)(out|back)\d+$/);if(match){const key=match[1]+match[2];if(!flights.has(key))flights.set(key,[]);flights.get(key)!.push(p);}}
 for(const [id,steps] of flights){
  steps.sort((a,b)=>a.center[0]-b.center[0]);const a=steps[0],b=steps.at(-1)!;
  const xa=a.center[0],xb=b.center[0],ya=a.center[1]+a.size[1]/2,yb=b.center[1]+b.size[1]/2;
  const slope=(yb-ya)/(xb-xa),x0=xa-a.size[0]/2,x1=xb+b.size[0]/2;
  for(const side of [-1,1]){
   const z=a.center[2]+side*(a.size[2]/2-.04);
   add({id:id+':handrail'+side,kind:'railing',group:a.group,level:a.level,variant:0,size:[x1-x0,.045,.045],center:[(x0+x1)/2,(ya+yb)/2+.95,z],shearYx:slope});
   for(const [i,p] of [a,b].entries()){const height=.95-.0225-Math.abs(slope)*.02-.001;add({id:id+':post'+side+':'+i,kind:'railing',group:a.group,level:a.level,variant:0,size:[.04,height,.04],center:[p.center[0],p.center[1]+p.size[1]/2+height/2,z]});}
  }
 }
 // Modern mid/high-rise buildings and commercial centers route stormwater internally;
 // keep exterior downspouts only on low-rise suburban/town residential buildings.
 if((m.floorCount??0)<=3&&m.family==='residential')addRoofDrainage(m);
}

function addRoofDrainage(m:SiteModel){
 const floors=m.floorCount!,frame=m.profile!.frame/1000;
 const base=m.groundElevation/1000,roof=base+floors*m.profile!.pitch/1000;
 const rooms=new Map(m.rooms.map(room=>[room.id,room]));
 const reaches=new Map<string,Map<number,typeof m.walls>>();
 for(const wall of m.walls){
  const level=Number(/^L(-?\d+):/.exec(wall.id)?.[1]);
  const room=rooms.get(wall.rooms[0]);
  if(!wall.exterior || !room || !(level>=0 && level<floors))continue;
  const middle=wall.axis==='x'?(room.z0+room.z1)/2:(room.x0+room.x1)/2;
  const side=wall.at<middle?-1:1;
  const key=[wall.axis,wall.at,side].join(':');
  const storeys=reaches.get(key)??new Map<number,typeof m.walls>();
  const run=storeys.get(level)??[];
  run.push(wall);
  storeys.set(level,run);
  reaches.set(key,storeys);
 }
 const parapets=m.parts.filter(p=>p.kind==='wall'&&p.id.startsWith(`parapet:${floors}:`));
 const candidates:{side:number;axis:number;plane:number;along:number;parapet:BuildingPart}[]=[];
 // A roof outlet needs a solid jamb at its exact position all the way down.
 // Checking each storey rules out blind corners left behind by a setback.
 for(const [key,storeys] of reaches){
  if(storeys.size!==floors)continue;
  const [wallAxis,at,sign]=key.split(':'),axis=wallAxis==='z'?0:2,side=Number(sign);
  const plane=(Number(at)-(axis===0?m.width:m.depth)/2)/1000;
  const length=axis===0?m.depth:m.width;
  const runs=[...storeys.values()].map(run=>run.sort((a,b)=>a.start-b.start));
  const inset=m.profile!.frame/2+115;
  const positions=new Set(storeys.get(floors-1)!.flatMap(w=>w.end-w.start>=inset*2?
    [w.start,w.start+inset,w.end-inset,w.end]:[w.start,w.end]));
  for(const u of positions){
    if(!runs.every(run=>{
     const left=run.find(w=>w.start<=u-80 && w.end>=u);
     const right=run.find(w=>w.start<=u && w.end>=u+80);
     return left && right && [left,right].every(w=>w.openings.every(o=>u+130<=o.offset || u-130>=o.offset+o.width));
    }))continue;
    const along=(u-length/2)/1000;
    const parapet=parapets.find(p=>Math.abs(p.center[axis]-plane)<1e-6 && p.size[axis]===frame &&
      Math.abs(along-p.center[2-axis])+.075<p.size[2-axis]/2);
    if(parapet)candidates.push({side,axis,plane,along,parapet});
  }
 }
 // Favor the side facade and space the two outlets apart along it.
 candidates.sort((a,b)=>Number(!(a.axis===0&&a.side===-1))-Number(!(b.axis===0&&b.side===-1)) ||
   b.along*b.along-a.along*a.along);
 const first=candidates[0];
 if(!first)return;
 const second=candidates.find(p=>p.axis===first.axis && p.plane===first.plane &&
   p.side===first.side && Math.abs(p.along-first.along)>=3);
 for(const [i,{side,axis,plane,along,parapet}] of (second?[first,second]:[first]).entries()){
  const point=(normal:number,y:number,tangent=along):Vec3=>axis===0?[normal,y,tangent]:[tangent,y,normal];
  const wallFace=plane+side*frame/2,pipe=wallFace+side*.11;
  const sleeveIn=plane-side*(frame/2+.12),sleeveOut=pipe-side*.051;
  const drainY=roof+.065;
  const common={kind:'railing' as const,group:'roof' as const,variant:0,tint:'#68777d'};
  m.parts.push({...common,id:'urban-rain:pipe'+i,shape:'roundColumn',
    size:[.1,drainY-base,.1],center:point(pipe,(drainY+base)/2)});
  // Cut a real outlet through the parapet before placing its short sleeve.
  const lo=point(Math.min(sleeveIn,sleeveOut),roof,along-.07);
  const hi=point(Math.max(sleeveIn,sleeveOut),drainY+.065,along+.07);
  m.parts=m.parts.flatMap(p=>{
   if(p.id!==parapet.id&&!p.id.startsWith(parapet.id+':drain'))return [p];
   const a=p.center.map((v,k)=>v-p.size[k]/2),b=p.center.map((v,k)=>v+p.size[k]/2);
   const low=a.map((v,k)=>Math.max(v,lo[k])),high=b.map((v,k)=>Math.min(v,hi[k]));
   if(low.some((v,k)=>high[k]-v<=1e-8))return [p];
   const out:BuildingPart[]=[];
   const emit=(min:number[],max:number[])=>{if(min.some((v,k)=>max[k]-v<=1e-8))return;out.push({...p,id:p.id+':drain'+i+'-'+out.length,center:min.map((v,k)=>(v+max[k])/2) as Vec3,size:min.map((v,k)=>max[k]-v) as Vec3});};
   for(let k=0;k<3;k++){const left=[...b];left[k]=low[k];emit(a,left);const right=[...a];right[k]=high[k];emit(right,b);a[k]=low[k];b[k]=high[k];}
   return out;
  });
  m.parts.push({...common,id:'urban-rain:scupper'+i,shape:'pipeHorizontal',yaw:axis===2?Math.PI/2:undefined,
    size:[Math.abs(sleeveOut-sleeveIn),.12,.12],center:point((sleeveIn+sleeveOut)/2,drainY)});
  for(let y=base+.5,k=0;y<roof;y+=2,k++)m.parts.push({...common,id:'urban-rain:clip'+i+':'+k,
    size:axis===0?[.058,.035,.035]:[.035,.035,.058],center:point(wallFace+side*.03,y)});
 }
}
