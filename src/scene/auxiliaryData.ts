import {vehicleApron} from './vehicleApron.ts';
import {familyProfile} from './families.ts';
import {wallCells,type BuildingPart,type PartKind,type PartGroup,type Rect,type Room,type Wall,type Opening,type Vec3} from './buildingData.ts';
import {terrainHeight,type SiteModel,type SiteSettings} from './siteData.ts';
import type {Storey} from './houseData.ts';
import {seatDomesticJoinery} from './joineryMount.ts';

export interface ParkingSpace {id:string;level:number;rect:Rect}
export interface VehicleRamp {id:string;from:number;to:number;rect:Rect;startY:number;endY:number;forward:boolean}
const mid=(a:number,b:number)=>(a+b)/2;
/** Independent service-building plans. Authoring is in mm, instances in metres.
 * Ramps occupy alternating lanes, so successive storeys cannot intersect. */
export function generateAuxiliary(preset:string,seed:number,settings:SiteSettings,profileOverride?:{pitch:number;frame:number}):SiteModel {
 const f={...familyProfile(settings.family!),...profileOverride},scale=['compact','family','large'].indexOf(preset);
 if(scale<0||!Number.isInteger(seed)||seed<0||seed>999999)throw Error('Neispravan gabarit ili varijanta.');
 if(!Number.isFinite(settings.slope)||Math.abs(settings.slope)>20||!Number.isFinite(settings.clearance)||settings.clearance<350||settings.clearance>1000)throw Error('Neispravan teren.');
 const family=f.id,parking=family==='parkingGarage'||family==='undergroundGarage',underground=family==='undergroundGarage',row=family==='garageRow',open=family==='carport';
 const bays=row?4+scale*2+seed%3:family==='garage'||open?1+scale+(seed%2):1;
 const dims:Record<string,[number,number]>={garage:[bays*3300,6200+seed%3*300],garageRow:[bays*3300,6500],carport:[bays*3000,5800],shed:[3200+scale*1000,3500+seed%3*400],workshop:[8500+scale*2000,9000],warehouse:[18000+scale*6000,24000+seed%3*3000],hangar:[24000+scale*9000,30000+seed%3*6000],gatehouse:[3500+scale*600,3500],utility:[4500+scale*1500,5000],farm:[11000+scale*4000,18000+seed%3*3000]};
 const [width,depth]=parking?[27000+scale*3000,36000+seed%3*2600]:(dims[family]??[6000,7000]);
 const c=f.frame,pitch=f.pitch,floors=settings.floors??f.floors,below=settings.basementFloors??0,first=-below;
 const core=parking?6000:0,coreRect={x0:width-core,x1:width,z0:0,z1:depth};
 const rampX=-14500,rampZ0=4000,rampZ1=depth-4000;
 const stair={x0:width-1800,x1:width-400,z0:1800,z1:1800+Math.ceil(pitch/170)*280};
 const shaft={x0:width-5300,x1:width-2900,z0:1800,z1:4200};
 const extent={x0:parking?rampX-1200:-1800,x1:width+1800,z0:-9000,z1:depth+5000};
 const terrainMax=Math.max(terrainHeight(extent.x0,width,settings.slope),terrainHeight(extent.x1,width,settings.slope));
 const terrainMin=Math.min(terrainHeight(extent.x0,width,settings.slope),terrainHeight(extent.x1,width,settings.slope));
 const ground=terrainMax+settings.clearance,minY=Math.min(ground+first*pitch-c-600,terrainMin-800);
 const parts:BuildingPart[]=[],rooms:Room[]=[],walls:Wall[]=[],storeys:Storey[]=[],circulation:[string,string][]=[],spaces:ParkingSpace[]=[],ramps:VehicleRamp[]=[];
 let level=0;
 const group=():PartGroup=>level<0?'basement':level===0?'ground':'upper';
 const add=(id:string,kind:PartKind,r:Rect,bottom:number,top:number,extra:Partial<BuildingPart>={})=>{
  if(top<=bottom||r.x1<=r.x0||r.z1<=r.z0)return;
  const p:BuildingPart={id,kind,variant:0,level,group:group(),center:[(mid(r.x0,r.x1)-width/2)/1000,mid(bottom,top)/1000,(mid(r.z0,r.z1)-depth/2)/1000],size:[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000],...extra};parts.push(p);return p;
 };
 const room=(id:string,name:string,r:Rect,corridor=false)=>{const clear={x0:r.x0+c/2,x1:r.x1-c/2,z0:r.z0+c/2,z1:r.z1-c/2};const v:Room={...r,id:`L${level}:`+id,name,corridor,color:corridor?'#b4bdbc':'#d3c7a8',clear,area:(clear.x1-clear.x0)*(clear.z1-clear.z0)/1e6};rooms.push(v);return v;};
 const wall=(id:string,axis:'x'|'z',at:number,start:number,end:number,rs:Room[],exterior=true)=>{const w:Wall={id:`L${level}:`+id,axis,at,start,end,thickness:exterior?c:150,exterior,onFrame:exterior,rooms:rs.map(r=>r.id),openings:[]};walls.push(w);return w;};
 const opening=(w:Wall,type:Opening['type'],offset:number,ow:number,height:number,sill=0,connects?:string[],glazed=false)=>{
  const o:Opening={id:w.id+':opening'+w.openings.length,wallId:w.id,type,offset,width:ow,height,sill,connects:connects??[w.rooms[0],'outside'],level,baseY:(ground+level*pitch)/1000,glazed};w.openings.push(o);if(type!=='window')circulation.push(o.connects as [string,string]);return o;
 };
 const buildWall=(w:Wall,y:number)=>{
  const h=pitch-c,th=w.thickness;
  const rect=(a:number,b:number):Rect=>w.axis==='x'?{x0:a,x1:b,z0:w.at-th/2,z1:w.at+th/2}:{x0:w.at-th/2,x1:w.at+th/2,z0:a,z1:b};
  wallCells(w.start,w.end,h,w.openings.map(o=>({u0:o.offset,u1:o.offset+o.width,v0:o.sill,v1:o.sill+o.height}))).forEach((q,i)=>add(w.id+':solid'+i,'wall',rect(q.u0,q.u1),y+q.v0,y+q.v1,{wallId:w.id,cutawayHidden:w.exterior&&(w.axis==='x'?w.at===depth:w.at===width)}));
  for(const o of w.openings){if(o.type==='passage')continue;
   const lo=y+o.sill,hi=lo+o.height;
   for(const [k,a,b,bottom,top] of [['left',o.offset,o.offset+50,lo,hi],['right',o.offset+o.width-50,o.offset+o.width,lo,hi],['head',o.offset+50,o.offset+o.width-50,hi-50,hi],...(o.type==='window'?[['sill',o.offset+50,o.offset+o.width-50,lo,lo+50]]:[])] as [string,number,number,number,number][])
    add(o.id+':'+k,'frame',rect(a,b),bottom,top,{openingId:o.id,cutawayHidden:w.exterior&&(w.axis==='x'?w.at===depth:w.at===width)});
  }
 };
 const slab=(id:string,r:Rect,y:number,cuts:Rect[],roof=false)=>{
  const corners=[[r.x0,r.z0],[r.x0,r.z1],[r.x1,r.z0],[r.x1,r.z1]];
  for(const [i,[x,z]] of corners.entries())add(id+':node'+i,'joint',{x0:x-c/2,x1:x+c/2,z0:z-c/2,z1:z+c/2},y-c,y,{group:roof?'roof':group()});
  for(const [i,z] of [r.z0,r.z1].entries())add(id+':beam-x'+i,'beam',{x0:r.x0+c/2,x1:r.x1-c/2,z0:z-c/2,z1:z+c/2},y-c,y,{group:roof?'roof':group()});
  for(const [i,x] of [r.x0,r.x1].entries())add(id+':beam-z'+i,'beam',{x0:x-c/2,x1:x+c/2,z0:r.z0+c/2,z1:r.z1-c/2},y-c,y,{group:roof?'roof':group()});
  const x0=r.x0+c/2,x1=r.x1-c/2,z0=r.z0+c/2,z1=r.z1-c/2;
  wallCells(x0,x1,z1-z0,cuts.map(h=>({u0:h.x0,u1:h.x1,v0:h.z0-z0,v1:h.z1-z0}))).forEach((q,i)=>add(id+':panel'+i,roof?'roofing':'floor',{x0:q.u0,x1:q.u1,z0:z0+q.v0,z1:z0+q.v1},y-c,y,roof?{group:'roof',cutawayHidden:true,roofFinish:'membrane',tint:'#6a7476'}:{}));
 };
 const full={x0:0,x1:width,z0:0,z1:depth},pavilion={x0:width-core,x1:width,z0:0,z1:11000};
 for(level=first;level<floors;level++){
  const y=ground+level*pitch,groundPavilion=underground&&level===0,r=groundPavilion?pavilion:full,start=parts.length,roomStart=rooms.length,wallStart=walls.length;
  const cuts=parking?[...(level>first?[stair]:[]),shaft]:[];
  slab(`L${level}:deck`,r,y,cuts);
  // Buried garage roof doubles as the surface plaza, except the exit pavilion.
  if(groundPavilion){for(const [i,q] of [{x0:0,x1:pavilion.x0-c/2,z0:0,z1:depth},{x0:pavilion.x0-c/2,x1:width,z0:pavilion.z1+c/2,z1:depth}].entries())add('surface-plaza:'+i,'paving',q,y-c,y,{group:'yard'});}
  let primary:Room,service:Room|undefined;
  if(parking){
   service=room('hall','Parking · pešački hol, stepenice i lift',groundPavilion?r:coreRect,true);
   primary=groundPavilion?service:room('parking','Parking', {x0:0,x1:width-core,z0:0,z1:depth});
   if(!groundPavilion){const w=wall('core-wall','z',width-core,c/2,depth-c/2,[primary,service],false);for(const z of [700,depth-2200])opening(w,'door',z,1200,2300,0,[primary.id,service.id]);}
  }else if(row){primary=room('bay0','Garažni boks 1',{x0:0,x1:3300,z0:0,z1:depth});for(let i=1;i<bays;i++){const prev=rooms.at(-1)!,next=room('bay'+i,'Garažni boks '+(i+1),{x0:i*3300,x1:(i+1)*3300,z0:0,z1:depth});wall('partition'+i,'z',i*3300,c/2,depth-c/2,[prev,next],false);}}
  else if(['workshop','warehouse','farm'].includes(family)){
   const band=family==='workshop'?3000:4000,split=family==='workshop'?3500:6000;
   primary=room('work',family==='farm'?'Spremište / poljoprivredni radni prostor':'Radni / skladišni prostor',{x0:0,x1:width-band,z0:0,z1:depth});
   service=room('office','Kancelarija / servis',{x0:width-band,x1:width,z0:0,z1:split});
   const storage=room('storage','Ostava',{x0:width-band,x1:width,z0:split,z1:depth});
   const w0=wall('service-front','z',width-band,c/2,split,[primary,service],false);opening(w0,'door',1000,1000,2200,0,[primary.id,service.id]);
   const w1=wall('service-back','z',width-band,split,depth-c/2,[primary,storage],false);opening(w1,'door',split+700,1200,2200,0,[primary.id,storage.id]);
   wall('service-divider','x',split,width-band+75,width-c/2,[service,storage],false);
  }else {primary=room('work',f.name,r,open);}
  const levelRooms=rooms.slice(roomStart);
  for(const [name,axis,at,start,end] of [['front','x',r.z0,r.x0+c/2,r.x1-c/2],['back','x',r.z1,r.x0+c/2,r.x1-c/2],['left','z',r.x0,r.z0+c/2,r.z1-c/2],['right','z',r.x1,r.z0+c/2,r.z1-c/2]] as [string,'x'|'z',number,number,number][]){
   const w=wall(name,axis,at,start,end,levelRooms.filter(q=>axis==='x'?at===q.z0||at===q.z1:at===q.x0||at===q.x1));
   if(!w.rooms.length)w.rooms=[primary.id];
   if(open&&name!=='back'){opening(w,'passage',start,end-start,pitch-c);continue;}
   if(name==='front'){
    if(groundPavilion)opening(w,'door',width-core+700,1400,2300,0,[service!.id,'outside'],true);
    else if(row)for(let i=0;i<bays;i++)opening(w,'door',i*3300+300,2700,2500,0,[levelRooms[i].id,'outside']);
    else if(parking){if(level===0)opening(w,'door',7500,6000,2500,0,[primary.id,'outside']);else if(level>0)opening(w,'passage',800,Math.min(18000,end-start-1200),pitch-c-1200,1100);}
    else {const wide=family==='hangar'?Math.min(width-3000,14000):family==='warehouse'?6000:family==='farm'?4400:family==='garage'?Math.min(width-600,5200):family==='workshop'?3400:1200;
     opening(w,'door',mid(primary.x0,primary.x1)-Math.min(wide,primary.x1-primary.x0-600)/2,Math.min(wide,primary.x1-primary.x0-600),Math.min(pitch-c-160,family==='hangar'?7500:family==='warehouse'?4500:family==='farm'?3600:2500),0,[primary.id,'outside'],family==='gatehouse');}
   }
   if(name==='left'&&parking&&!groundPavilion){for(const z of [300,depth-3700])opening(w,'passage',z,3400,2600,0,[primary.id,'outside']);}
   if(name==='right'&&!open&&(!parking||level===0)){opening(w,'door',parking?9000:1200,1100,Math.min(2300,pitch-c-100),0,[w.rooms[0],'outside']);}
   if(family==='utility'&&name==='back')opening(w,'passage',width/2-600,1200,400,1800);
   if(!parking&&!row&&!open&&['back','left','right'].includes(name)&&family!=='utility'){
    const occupiedEnd=Math.max(start,...w.openings.map(o=>o.offset+o.width+250));
    const freeStart=name==='right'?occupiedEnd:start;
    if(end-freeStart<1000)continue;
    const ww=Math.min(family==='gatehouse'?1500:1800,(end-freeStart)-200),offset=(freeStart+end-ww)/2;
    opening(w,'window',offset,ww,Math.min(1100,pitch-c-1500),1200,[],family==='gatehouse');
   }
  }
  const levelWalls=walls.slice(wallStart);
  for(const r of levelRooms){
   const half=(axis:'x'|'z',at:number)=>Math.max(0,...levelWalls.filter(w=>w.axis===axis&&w.at===at&&w.rooms.includes(r.id)).map(w=>w.thickness/2));
   r.clear={x0:r.x0+half('z',r.x0),x1:r.x1-half('z',r.x1),z0:r.z0+half('x',r.z0),z1:r.z1-half('x',r.z1)};
   const q=r.clear;r.area=wallCells(q.x0,q.x1,q.z1-q.z0,cuts.map(h=>({u0:h.x0,u1:h.x1,v0:h.z0-q.z0,v1:h.z1-q.z0}))).reduce((sum,v)=>sum+(v.u1-v.u0)*(v.v1-v.v0)/1e6,0);
  }
  levelWalls.forEach(w=>buildWall(w,y));
  if(family==='utility')for(let i=0;i<5;i++)add(`L${level}:vent${i}`,'railing',{x0:width/2-600,x1:width/2+600,z0:depth-c/2,z1:depth+c/2},y+1800+i*80,y+1835+i*80,{tint:'#647071'});
  for(const [i,[x,z]] of [[r.x0,r.z0],[r.x0,r.z1],[r.x1,r.z0],[r.x1,r.z1]].entries())add(`L${level}:column${i}`,'column',{x0:x-c/2,x1:x+c/2,z0:z-c/2,z1:z+c/2},y,y+pitch-c);
  if(parking){
   if(level<floors-1){const n=Math.ceil(pitch/170),run=280,step=pitch/n;
    for(let i=0;i<n;i++)add(`L${level}:stair${i}`,'stairs',{x0:stair.x0+50,x1:stair.x1-50,z0:stair.z0+i*run,z1:stair.z0+(i+1)*run},Math.max(y,y+i*step-120),y+(i+1)*step,{group:group()});
    add(`L${level}:landing`,'floor',{x0:stair.x0,x1:stair.x1,z0:stair.z0+n*run,z1:stair.z1},y+pitch-c,y+pitch,{level:level+1,group:level+1===0?'ground':'upper'});
    circulation.push([service!.id,`L${level+1}:hall`]);
   }
   for(const [name,q] of [['back',{x0:shaft.x0,x1:shaft.x1,z0:shaft.z1-150,z1:shaft.z1}],['left',{x0:shaft.x0,x1:shaft.x0+150,z0:shaft.z0,z1:shaft.z1-150}],['right',{x0:shaft.x1-150,x1:shaft.x1,z0:shaft.z0,z1:shaft.z1-150}],['front-left',{x0:shaft.x0+150,x1:mid(shaft.x0,shaft.x1)-540,z0:shaft.z0,z1:shaft.z0+150}],['front-right',{x0:mid(shaft.x0,shaft.x1)+540,x1:shaft.x1-150,z0:shaft.z0,z1:shaft.z0+150}]] as [string,Rect][])add(`L${level}:lift0:`+name,'wall',q,y,y+pitch-c);
   add(`L${level}:lift0:header`,'wall',{x0:mid(shaft.x0,shaft.x1)-540,x1:mid(shaft.x0,shaft.x1)+540,z0:shaft.z0,z1:shaft.z0+150},y+2200,y+pitch-c);
   // Guard the stair void; the lower start and upper landing stay open.
   for(const x of [stair.x0,stair.x1]){
    const run=stair.z1-stair.z0;
    if(level<floors-1){
     parts.push({id:`L${level}:stairrail${x}`,kind:'railing',variant:0,level,group:group(),size:[run/1000,.05,.05],center:[(x-width/2)/1000,(y+pitch/2+1000)/1000,(mid(stair.z0,stair.z1)-depth/2)/1000],yaw:Math.PI/2,shearYx:pitch/run});
     for(let j=0;j<=Math.ceil(run/900);j++){const z=stair.z0+run*j/Math.ceil(run/900),h=y+(z-stair.z0)/run*pitch;add(`L${level}:stairpost${x}-${j}`,'railing',{x0:x-25,x1:x+25,z0:z-17,z1:z+17},h,h+1025);}
    }
    if(level>first){add(`L${level}:voidrail${x}`,'railing',{x0:x-25,x1:x+25,z0:stair.z0,z1:stair.z1},y+1025,y+1075);for(let j=0;j<=Math.ceil(run/900);j++){const z=stair.z0+run*j/Math.ceil(run/900);add(`L${level}:voidpost${x}-${j}`,'railing',{x0:x-25,x1:x+25,z0:z-17,z1:z+17},y,y+1025);}}
   }
   if(!groundPavilion)for(const side of [0,1])for(let i=0;i<Math.floor((depth-6000)/2700);i++){
    const q={x0:side?16000:700,x1:side?21000:5700,z0:3500+i*2700,z1:3500+(i+1)*2700};spaces.push({id:`L${level}:parking:${side}-${i}`,level,rect:q});
    for(const z of (i===0?[q.z0,q.z1]:[q.z1]))add(`L${level}:mark:${side}-${i}-${z}`,'paving',{x0:q.x0,x1:q.x1,z0:z-22,z1:z+22},y+.002,y+.004,{tint:'#e6e5d8'});
   }
  }
  if(level===floors-1)slab(`L${level}:roof`,r,y+pitch,[],true);
  storeys.push({name:level<0?'Podrum '+(-level):level===0?'Prizemlje':level+'. sprat',elevation:level*pitch,model:{presetId:preset,seed,width,depth,axesX:[r.x0,r.x1],axesZ:[r.z0,r.z1],rooms:rooms.slice(roomStart),walls:walls.slice(wallStart),openings:walls.slice(wallStart).flatMap(w=>w.openings),parts:parts.slice(start)}});
 }
 // External drive ramps join every parking floor. Consecutive ramps use separate lanes.
 if(parking){
  level=first;add('ramp:excavation-bed','floor',{x0:rampX,x1:-c/2,z0:rampZ0,z1:rampZ1},ground+first*pitch-500,ground+first*pitch-250);
  for(let from=first;from<floors-1;from++){
   level=from;const forward=(from-first)%2===0,x0=forward?rampX:rampX+6500,x1=x0+6000,y0=ground+from*pitch,y1=y0+pitch;
   const rect={x0,x1,z0:rampZ0,z1:rampZ1};ramps.push({id:`ramp:${from}`,from,to:from+1,rect,startY:y0,endY:y1,forward});
   // Rotate an X-sheared slab so its slope runs along world Z.
   const run=rampZ1-rampZ0;
   parts.push({id:`ramp:${from}`,kind:'floor',variant:0,level:from,group:group(),size:[run/1000,.25,6],center:[(mid(x0,x1)-width/2)/1000,mid(y0,y1)/1000-.125,(mid(rampZ0,rampZ1)-depth/2)/1000],yaw:Math.PI/2,shearYx:(forward?1:-1)*pitch/run,tint:'#929b99'});
   for(const x of [x0,x1])parts.push({id:`ramp:${from}:handrail${x}`,kind:'railing',variant:0,level:from,group:group(),size:[run/1000,.065,.065],center:[(x-width/2)/1000,mid(y0,y1)/1000+1.05,(mid(rampZ0,rampZ1)-depth/2)/1000],yaw:Math.PI/2,shearYx:(forward?1:-1)*pitch/run});
   for(const x of [x0,x1])for(let i=0;i<=Math.ceil(run/1400);i++){const z=rampZ0+run*i/Math.ceil(run/1400),y=y0+(forward?(z-rampZ0)/run:1-(z-rampZ0)/run)*pitch;add(`ramp:${from}:post${x}-${i}`,'railing',{x0:x-35,x1:x+35,z0:z-35,z1:z+35},y,y+1100);}
  }
  for(level=first;level<floors;level++)for(const [i,z0,z1] of [[0,0,rampZ0],[1,rampZ1,depth]]){
   const y=ground+level*pitch;add(`ramp:landing${level}-${i}`,'floor',{x0:rampX,x1:-c/2,z0,z1},y-250,y);
   add(`ramp:landing-guard${level}-${i}`,'railing',{x0:rampX-70,x1:rampX,z0,z1},y,y+1100);
   if(level!==0||i===1)add(`ramp:landing-end${level}-${i}`,'railing',{x0:rampX,x1:-c/2,z0:i===0?-70:depth,z1:i===0?0:depth+70},y,y+1100);
  }
  if(first<0){level=first;add('ramp:retaining','wall',{x0:rampX-250,x1:rampX-70,z0:0,z1:depth},ground+first*pitch-250,ground,{level:undefined,group:'foundation'});}
 }
 level=0;
 // A vehicle apron descends continuously to the actual sloped ground; no entry steps.
 const drive={x0:parking?rampX:0,x1:width,z0:-8000,z1:-c/2};
 parts.push(...vehicleApron(drive,width,depth,ground,x=>terrainHeight(x,width,settings.slope)));
 // A buried foundation beneath occupied floors, never a filled basement volume.
 add('aux:foundation','foundation',{x0:-c/2,x1:width+c/2,z0:-c/2,z1:depth+c/2},ground+first*pitch-c-500,ground+first*pitch-c,{group:'foundation',level:undefined});
 const excavation={x0:parking?rampX-250:-c/2,x1:width+c/2,z0:drive.z0,z1:depth+c/2};
 wallCells(extent.x0,extent.x1,extent.z1-extent.z0,[{u0:excavation.x0,u1:excavation.x1,v0:excavation.z0-extent.z0,v1:excavation.z1-extent.z0}]).forEach((q,i)=>{
  const r={x0:q.u0,x1:q.u1,z0:extent.z0+q.v0,z1:extent.z0+q.v1},y=terrainHeight(mid(r.x0,r.x1),width,settings.slope);
  add('aux:terrain'+i,'terrain',r,y-2500,y,{group:'terrain',level:undefined,shearYx:-settings.slope/100,soilSectionHidden:i%2===0});
 });
 const m:SiteModel={family,presetId:preset,seed,width,depth,axesX:[0,width],axesZ:[0,depth],rooms,walls,openings:walls.flatMap(w=>w.openings),parts,storeys,circulation,settings:{...settings,attic:false},floorCount:floors,profile:{pitch,frame:c,slab:c,partition:150},height:ground+floors*pitch,minY,groundElevation:ground,terrainMin,terrainMax,footprint:full,stairOpening:parking?stair:{x0:0,x1:0,z0:0,z1:0},stairOpenings:parking?[stair]:[],shafts:parking?[shaft]:[],terrace:{x0:0,x1:0,z0:0,z1:0},parkingSpaces:spaces,vehicleRamps:ramps};
 seatDomesticJoinery(m);return m;
}

