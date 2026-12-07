import type {Axis,BuildingPart,Vec3} from './buildingData.ts';
import {CURTAIN_WALL} from './curtainWall.ts';
import {generateJoinery,type HingedLeaf} from './joineryData.ts';
import type {SiteModel} from './siteData.ts';

interface FacadeRun {axis:Axis;at:number;start:number;end:number;side:number}

function orthogonalFacadeRuns(model:SiteModel):FacadeRun[]{
 const floor=model.storeys.find(s=>s.elevation===model.profile!.pitch)!.model;
 const rooms=new Map(floor.rooms.map(r=>[r.id,r]));
 const groups=new Map<string,FacadeRun[]>();
 for(const w of floor.walls){
  if(!w.exterior)continue;
  const room=rooms.get(w.rooms[0])!;
  const side=w.at>(w.axis==='x'?room.z0:room.x0)?1:-1;
  const key=[w.axis,w.at,side].join(':');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push({axis:w.axis,at:w.at,start:w.start,end:w.end,side});
 }
 const runs=[...groups.values()].flatMap(runs=>{
  const merged:FacadeRun[]=[];
  for(const run of runs.sort((a,b)=>a.start-b.start)){
   const last=merged.at(-1);
   if(last&&run.start<=last.end)last.end=Math.max(last.end,run.end);
   else merged.push(run);
  }
  return merged;
 });
 const depth=model.profile!.frame/2+65;
 const corner=(w:FacadeRun,u:number)=>runs.find(v=>v.axis!==w.axis&&v.at===u&&(v.start===w.at||v.end===w.at));
 return runs.map(w=>({...w,at:w.at+w.side*depth,start:w.start+(corner(w,w.start)?.side??0)*depth,end:w.end+(corner(w,w.end)?.side??0)*depth}));
}

const point=(model:SiteModel,axis:Axis,u:number,y:number,v:number):Vec3=>
 [((axis==='x'?u:v)-model.width/2)/1000,y/1000,((axis==='x'?v:u)-model.depth/2)/1000];

export function orthogonalFacadePanels(model:SiteModel,detail:1|2):BuildingPart[]{
 const {pitch}=model.profile!,ground=model.groundElevation,top=ground+model.floorCount!*pitch;
 return orthogonalFacadeRuns(model).map<BuildingPart>((w,i)=>{
  const span=(w.end-w.start)/1000;
  return {id:'lod:curtain:'+i,kind:'wall',variant:0,tint:CURTAIN_WALL.glass,
   size:w.axis==='x'?[span,(top-ground)/1000,.08]:[.08,(top-ground)/1000,span],
   center:point(model,w.axis,(w.start+w.end)/2,(ground+top)/2,w.at)};
 }).concat(model.parts.filter(p=>p.group==='roof'||(p.id.startsWith('curtain:orthogonal:')&&p.level!==undefined&&p.level%detail===0)));
}

export function dressOrthogonalSupertall(model:SiteModel):void{
 const {pitch,frame}=model.profile!,floors=model.floorCount!,ground=model.groundElevation;
 const joinery=generateJoinery(model);
 for(const p of model.parts)if(p.group==='roof'&&p.kind==='roofing'){
  p.roofFinish='membrane';
  p.tint='#707c80';
 }
 for(const [i,w] of orthogonalFacadeRuns(model).entries()){
  const {start,end,at:plane}=w,span=end-start,alongX=w.axis==='x';
  const cutawayHidden=w.side>0;
  const add=(id:string,u:number,bottom:number,top:number,len:number,thickness:number,tint:string,level?:number)=>{
   model.parts.push({id:'curtain:orthogonal:'+i+':'+id,kind:'frame',variant:0,tint,cutawayHidden,level,group:'upper',
    center:point(model,w.axis,u,(top+bottom)/2,plane),size:alongX?[len/1000,(top-bottom)/1000,thickness/1000]:[thickness/1000,(top-bottom)/1000,len/1000]});
  };
  for(let n=1;n<floors;n++){
   const y=ground+(n+1)*pitch;
   add('spandrel:'+n,(start+end)/2,y-frame,y,span,45,CURTAIN_WALL.spandrel,n);
  }
  const bays=Math.ceil(span/2900);
  for(let from=1;from<floors;from+=4){
   const to=Math.min(from+4,floors),bottom=ground+from*pitch,top=ground+to*pitch;
   const id=`orthogonal-glass:${i}:${from}`;
   const leaf:HingedLeaf={id:id+':leaf',pivot:point(model,w.axis,start,bottom+30,plane),
    along:alongX?[1,0,0]:[0,0,1],outward:alongX?[0,0,w.side]:[w.side,0,0],
    width:span/1000,height:(top-bottom-60)/1000,thickness:.02};
   joinery.openings.push({id,type:'window',label:'Curtain glazing',group:'upper',fixed:true,glazing:'curtain',
    levelRange:[from,to-1],floorBase:ground/1000,pitch:pitch/1000,cutawayHidden,exterior:true,maxAngle:0,duration:.85,connects:[],leaves:[leaf]});
   joinery.pieces.push({id:id+':panel',openingId:id,leafId:leaf.id,kind:'glass',
    size:[leaf.width,leaf.height,leaf.thickness],local:[leaf.width/2,leaf.height/2,0]});
   for(let bay=0;bay<=bays;bay++)add('mullion:'+from+':'+bay,start+bay*span/bays,bottom,top,70,100,CURTAIN_WALL.metal);
  }
 }
 model.customJoinery=joinery;

 const roof=ground+floors*pitch,x=model.axesX,z=model.axesZ;
 const crown=(id:string,x0:number,x1:number,z0:number,z1:number,bottom:number,top:number,tint:string)=>{
  model.parts.push({id:'crown:orthogonal:'+id,kind:'roofing',variant:0,group:'roof',cutawayHidden:true,tint,roofFinish:'flashing',
   center:point(model,'x',(x0+x1)/2,roof+(bottom+top)/2,(z0+z1)/2),
   size:[(x1-x0)/1000,(top-bottom)/1000,(z1-z0)/1000]});
  model.height=Math.max(model.height,roof+top);
 };
 if(model.settings.form==='cross'){
  const cx=model.width/2,cz=model.depth/2;
  crown('base',x[1]+900,x[4]-900,z[1]+900,z[4]-900,0,4800,CURTAIN_WALL.spandrel);
  crown('lantern',cx-4900,cx+4900,cz-4200,cz+4200,4800,11400,CURTAIN_WALL.metal);
  crown('cap',cx-3900,cx+3900,cz-3200,cz+3200,11400,13900,'#adc6ce');
  crown('mast',cx-230,cx+230,cz-230,cz+230,13900,26900,'#adc6ce');
 }else{
  for(const [i,[x0,x1]] of [[1800,x[1]-1400],[x[4]+1400,model.width-1800]].entries()){
   crown('wing'+i,x0,x1,z[1],z[4],0,5300,CURTAIN_WALL.spandrel);
   crown('wing-cap'+i,x0+700,x1-700,z[1]+900,z[4]-900,5300,7850,CURTAIN_WALL.metal);
  }
 }
}
