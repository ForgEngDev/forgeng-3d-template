import {signedArea,subtractPolygon,type Point2} from './polygonData.ts';
import {wallCells,type BuildingPart,type PartKind,type PartGroup,type Room,type Rect,type Vec3} from './buildingData.ts';
import {familyProfile,institutionStyle} from './families.ts';
import type {SiteModel,SiteSettings} from './siteData.ts';
import type {JoineryData,OperableOpening,HingedLeaf} from './joineryData.ts';

const lerp=(a:Point2,b:Point2,t:number):Point2=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const rectPoly=(r:Rect):Point2[]=>[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]];
/** Convex intersection, retaining the same millimetre coordinates as the floor plan. */
function intersection(subject:Point2[],clip:Point2[]):Point2[] {
 let p=subject;
 for(let i=0;i<clip.length&&p.length;i++) {
  const a=clip[i],b=clip[(i+1)%clip.length],side=(v:Point2)=>(b[0]-a[0])*(v[1]-a[1])-(b[1]-a[1])*(v[0]-a[0]),next:Point2[]=[];
  for(let j=0;j<p.length;j++){const u=p[j],v=p[(j+1)%p.length],su=side(u),sv=side(v);if(su>=-1e-7)next.push(u);if(su*sv<0)next.push(lerp(u,v,su/(su-sv)));}p=next;
 }return p;
}

/** A real curved floor plan: occupied perimeter rooms, central hall, two/four entrances,
 * and a stair/lift core. No rectangular building is hidden inside an oval wrapper. */
export function generateOvalInstitution(preset:string,seed:number,settings:SiteSettings):SiteModel {
 const f=familyProfile(settings.family!),scale=['compact','family','large'].indexOf(preset),floors=settings.floors??f.floors;
 const c=f.frame,pitch=f.pitch,slab=f.slab,t=200,N=48,step=2*Math.PI/N,offset=-Math.PI/2-1.5*step;
 const rx=22000+scale*3000+(seed%3)*600,rz=settings.form==='rotunda'?rx:rx*(.7+(seed%3)*.035),width=rx*2,depth=rz*2;
 const ix=rx*.58,iz=rz*.58,pad=settings.yard?2200:800;
 const style=institutionStyle(f.id,seed,settings.institutionStyle),slope=settings.slope/100;
 const ground=(rx+pad)*Math.abs(slope)+settings.clearance,first=-(settings.basementFloors??0),minY=Math.min(ground+first*pitch-c-700,-(rx+pad)*Math.abs(slope)-800);
 const ellipse=(x:number,z:number):Point2[]=>Array.from({length:N},(_,i)=>[rx+x*Math.cos(offset+i*step),rz+z*Math.sin(offset+i*step)]);
 const outer=ellipse(rx,rz),outerInside=ellipse(rx-c,rz-c),hallOutside=ellipse(ix+t/2,iz+t/2),hallInside=ellipse(ix-t/2,iz-t/2),plaza=ellipse(rx+pad,rz+pad);
 const band=(outside:Point2[],inside:Point2[],i:number):Point2[]=>[outside[i],outside[(i+1)%N],inside[(i+1)%N],inside[i]];
 const stone=['#dcd5c4','#e4ded0','#d5cfbd'][seed%3],trim='#f0e8d7',metal=['#577a70','#667b88','#797360'][seed%3];
 const parts:BuildingPart[]=[],rooms:Room[]=[],storeys:SiteModel['storeys']=[],circulation:[string,string][]=[];
 const joinery:JoineryData={openings:[],pieces:[]};
 const group=(n:number):PartGroup=>n<0?'basement':n===floors?'roof':n?'upper':'ground';
 let level=first;
 const add=(id:string,kind:PartKind,size:Vec3,center:Vec3,extra:Partial<BuildingPart>={})=>{
  const p:BuildingPart={id,kind,variant:0,group:group(level),level,tint:kind==='wall'||kind==='column'?stone:trim,size:size.map(v=>v/1000) as Vec3,center:[(center[0]-rx)/1000,center[1]/1000,(center[2]-rz)/1000],...extra};parts.push(p);return p;
 };
 const box=(id:string,kind:PartKind,r:Rect,b:number,top:number,extra:Partial<BuildingPart>={})=>add(id,kind,[r.x1-r.x0,top-b,r.z1-r.z0],[(r.x0+r.x1)/2,(b+top)/2,(r.z0+r.z1)/2],extra);
 const prism=(id:string,kind:PartKind,polygon:Point2[],bottom:number,top:number,extra:Partial<BuildingPart>={})=>{
  if(polygon.length<3||top-bottom<.001)return;
  const poly=signedArea(polygon)<0?[...polygon].reverse():polygon;
  for(let i=1;i<poly.length-1;i++) {
   const [a,b,d]=[poly[0],poly[i],poly[i+1]];if(Math.abs(signedArea([a,b,d]))<.01)continue;
   add(id+':'+i,kind,[1,top-bottom,1],[(a[0]+b[0]+d[0])/3,(bottom+top)/2,(a[1]+b[1]+d[1])/3],{shape:'triFloor',basis:[(b[0]-a[0])/1000,(b[1]-a[1])/1000,(d[0]-a[0])/1000,(d[1]-a[1])/1000],...extra});
  }
 };
 const split=(polys:Point2[][],cuts:Point2[][])=>cuts.reduce((ps,cut)=>ps.flatMap(p=>subtractPolygon(p,cut)),polys);
 const radial:Point2[][]=[];
 for(let i=0;i<N;i+=3) {
  const a=offset+i*step,len=Math.hypot(rx*Math.cos(a),rz*Math.sin(a)),dir:[number,number]=[rx*Math.cos(a)/len,rz*Math.sin(a)/len],n:[number,number]=[-dir[1],dir[0]],L=Math.max(rx,rz)*1.5;
  const strip:Point2[]=[[rx+n[0]*t/2,rz+n[1]*t/2],[rx-n[0]*t/2,rz-n[1]*t/2],[rx+dir[0]*L-n[0]*t/2,rz+dir[1]*L-n[1]*t/2],[rx+dir[0]*L+n[0]*t/2,rz+dir[1]*L+n[1]*t/2]];
  radial.push(...subtractPolygon(intersection(strip,outerInside),hallOutside));
 }
 const structure=[...Array.from({length:N},(_,i)=>band(outer,outerInside,i)),...Array.from({length:N},(_,i)=>band(hallOutside,hallInside,i)),...radial];
 const steps=Math.ceil(pitch/170/2),run=(steps-1)*280,landing=1100,flight=1100;
 const hole={x0:rx-(run+landing)/2,x1:rx+(run+landing)/2,z0:rz+3500,z1:rz+5850};
 const shaft={x0:rx-7100,x1:rx-4700,z0:rz+3100,z1:rz+5500};
 const room=(id:string,name:string,polygon:Point2[],corridor=false)=>{
  const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]),r={x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
  const result:Room={...r,id,name,polygon,clear:r,corridor,color:corridor?'#d7b56d':'#adc6b5',area:Math.abs(signedArea(polygon))/1e6};rooms.push(result);return result;
 };
 const entrySegments=seed%2?[1,25]:[1,13,25,37];
 const entryPolys:Point2[][]=[];
 const opening=(id:string,a:Point2,b:Point2,u0:number,u1:number,bottom:number,top:number,door:boolean,exterior:boolean,connects:string[],thickness:number,q:Point2[])=>{
  const L=Math.hypot(b[0]-a[0],b[1]-a[1]),dir:Point2=[(b[0]-a[0])/L,(b[1]-a[1])/L],out:Point2=[dir[1],-dir[0]],normal:Point2=door?[-out[0],-out[1]]:out;
  const center=lerp(a,b,(u0+u1)/(2*L)),w=u1-u0;
  const frame=(suffix:string,lo:number,hi:number,bottom:number,top:number)=>prism(id+suffix,'frame',[lerp(q[0],q[1],lo/L),lerp(q[0],q[1],hi/L),lerp(q[3],q[2],hi/L),lerp(q[3],q[2],lo/L)],bottom,top,{openingId:id});
  frame(':jamb0',u0,u0+50,bottom,top);frame(':jamb1',u1-50,u1,bottom,top);
  frame(':head',u0+50,u1-50,top-50,top);if(!door)frame(':sill',u0+50,u1-50,bottom,bottom+50);
  const count=door&&w>1600?2:1,gap=4,leafWidth=(w-100-gap*(count+1))/count,height=top-bottom-(door?50:100)-12;
  const d:OperableOpening={id,type:door?'door':'window',label:`${level<0?'Podrum':level===0?'Prizemlje':level+'. sprat'} · ${door?'Vrata':'Prozor'} · ${exterior?'Obod':'Centralni hol'}`,group:group(level),level,cutawayHidden:exterior&&center[1]>rz,fixed:!door,maxAngle:door?Math.PI/2:0,duration:.85,exterior,connects,leaves:[]};
  for(let k=0;k<count;k++) {
   const reverse=k===1,start=u0+50+(reverse?w-100-gap:gap),p=lerp(a,b,start/L),depthOffset=door?thickness/2+25:0;
   const leaf:HingedLeaf={id:id+':leaf'+k,pivot:[(p[0]+normal[0]*depthOffset-rx)/1000,(bottom+(door?8:58))/1000,(p[1]+normal[1]*depthOffset-rz)/1000],along:[dir[0]*(reverse?-1:1),0,dir[1]*(reverse?-1:1)],outward:[normal[0],0,normal[1]],width:leafWidth/1000,height:height/1000,thickness:.04};d.leaves.push(leaf);
   const piece=(suffix:string,kind:'glass'|'sash',size:Vec3,local:Vec3)=>joinery.pieces.push({id:leaf.id+':'+suffix,openingId:id,leafId:leaf.id,kind,size,local});
   const lw=leaf.width,h=leaf.height,s=.045;
   piece('left','sash',[s,h,.04],[s/2,h/2,0]);piece('right','sash',[s,h,.04],[lw-s/2,h/2,0]);piece('top','sash',[lw-2*s,s,.04],[lw/2,h-s/2,0]);piece('bottom','sash',[lw-2*s,s,.04],[lw/2,s/2,0]);piece('glass','glass',[lw-2*s,h-2*s,.006],[lw/2,h/2,0]);
  }joinery.openings.push(d);if(door)circulation.push(connects as [string,string]);
 };
 for(level=first;level<=floors;level++) {
  const y=ground+level*pitch,prefix=`oval:L${level}:`,floorCuts=[...(level>first&&level<floors?[rectPoly(hole)]:[]),...(level<floors?[rectPoly(shaft)]:[])];
  // Shared decks are a partition: frame bands and infill never occupy the same volume.
  structure.forEach((p,i)=>{
   if(i>=N*2){prism(prefix+'deck:beam'+i,'beam',p,y-c,y);return;}
   const section=(a:number,b:number)=>[lerp(p[0],p[1],a),lerp(p[0],p[1],b),lerp(p[3],p[2],b),lerp(p[3],p[2],a)];
   prism(prefix+'deck:joint'+i+'a','joint',section(0,.1),y-c,y);
   prism(prefix+'deck:beam'+i,'beam',section(.1,.9),y-c,y);
   prism(prefix+'deck:joint'+i+'b','joint',section(.9,1),y-c,y);
  });
  [...(level===floors&&style==='courtyard'?[]:split([hallInside],floorCuts)),...split(Array.from({length:N},(_,i)=>band(outerInside,hallOutside,i)),radial)].forEach((p,i)=>prism(prefix+'deck:panel'+i,level===floors?'roofing':'floor',p,y-slab,y,{cutawayHidden:level===floors}));
  if(level===floors)break;
  const hall=room(`L${level}:hall`,'Centralni hol / rotunda',hallInside,true);
  hall.area-=(shaft.x1-shaft.x0)*(shaft.z1-shaft.z0)/1e6+(level>first?(hole.x1-hole.x0)*(hole.z1-hole.z0)/1e6:0);
  for(let r=0;r<N/3;r++) {
   const start=r*3,poly=[...Array.from({length:4},(_,k)=>outerInside[(start+k)%N]),...Array.from({length:4},(_,k)=>hallOutside[(start+3-k)%N])];
   const names=f.id==='university'?['Predavaonica','Biblioteka / čitaonica','Seminarska sala']:f.id==='palace'?['Svečani salon','Galerija','Prijemna sala']:['Sala / galerija','Foaje','Prateća sala'];
   const entry=entrySegments.some(i=>Math.floor(i/3)===r),rr=room(`L${level}:sector${r}`,level<0?'Tehnička prostorija':entry?'Ulazni foaje':names[(r+seed)%names.length],poly,entry);
   // Remove radial partition strips from the reported net area.
   rr.area=split([poly],radial).reduce((sum,p)=>sum+Math.abs(signedArea(p)),0)/1e6;
  }
  for(const [ring,outside,inside,thick] of [['outer',outer,outerInside,c],['inner',hallOutside,hallInside,t]] as const)for(let i=0;i<N;i++) {
   const q=band(outside,inside,i),a=lerp(q[0],q[3],.5),b=lerp(q[1],q[2],.5),L=Math.hypot(b[0]-a[0],b[1]-a[1]),id=prefix+ring+i,exterior=ring==='outer';
   const door=exterior?level===0&&entrySegments.includes(i):i%3===1;
   const hasOpening=door||exterior&&level>=0,ow=door?Math.min(exterior?2400:1100,L-700):Math.min(1450,L-700),sill=door?0:1000,oh=door?2600:Math.min(2600,pitch-c-1400),u0=(L-ow)/2,u1=u0+ow;
   const section=(lo:number,hi:number)=>[lerp(q[0],q[1],lo),lerp(q[0],q[1],hi),lerp(q[3],q[2],hi),lerp(q[3],q[2],lo)];
   const node=exterior?Math.min(.12,180/L):.06;
   prism(id+':column-a','column',section(0,node),y,y+pitch-c,{cutawayHidden:exterior&&a[1]>rz});
   prism(id+':column-b','column',section(1-node,1),y,y+pitch-c,{cutawayHidden:exterior&&a[1]>rz});
   wallCells(node,1-node,pitch-c,hasOpening?[{u0:u0/L,u1:u1/L,v0:sill,v1:sill+oh}]:[]).forEach((cell,k)=>prism(id+':wall'+k,'wall',section(cell.u0,cell.u1),y+cell.v0,y+cell.v1,{cutawayHidden:exterior&&a[1]>rz}));
   if(hasOpening)opening(id+':opening',a,b,u0,u1,y+sill,y+sill+oh,door,exterior,[`L${level}:sector${Math.floor(i/3)}`,exterior?'outside':hall.id],thick,q);
  }
  radial.forEach((p,i)=>prism(prefix+'partition'+i,'wall',p,y,y+pitch-c));
  // Open U stair sits along the rear of the hall, with an unobstructed front approach.
  if(level<floors-1) {
   for(let s=0;s<steps-1;s++)for(const leg of [0,1]) {
    const x=leg?hole.x0+landing+s*280:hole.x1-(s+1)*280,top=y+pitch*(s+1+leg*steps)/(2*steps);
    box(prefix+`stair:${leg}:${s}`,'stairs',{x0:x,x1:x+280,z0:leg?hole.z1-flight:hole.z0,z1:leg?hole.z1:hole.z0+flight},top-70,top);
   }box(prefix+'stair:landing','stairs',{...hole,x1:hole.x0+landing},y+pitch/2-150,y+pitch/2);
   circulation.push([hall.id,`L${level+1}:hall`]);
  }
  if(level>first) {
   box(prefix+'guard:side','railing',{x0:hole.x0,x1:hole.x1,z0:hole.z0-50,z1:hole.z0},y,y+1100);
   box(prefix+'guard:end','railing',{x0:hole.x0-50,x1:hole.x0,z0:hole.z0-50,z1:hole.z1},y,y+1100);
  }
  box(`L${level}:lift0:left`,'wall',{...shaft,x1:shaft.x0+150},y,y+pitch-c);
  box(`L${level}:lift0:right`,'wall',{...shaft,x0:shaft.x1-150},y,y+pitch-c);
  box(`L${level}:lift0:back`,'wall',{...shaft,x0:shaft.x0+150,x1:shaft.x1-150,z0:shaft.z1-150},y,y+pitch-c);
  const sx=(shaft.x0+shaft.x1)/2;
  wallCells(shaft.x0+150,shaft.x1-150,pitch-c,[{u0:sx-550,u1:sx+550,v0:0,v1:2200}]).forEach((r,i)=>box(`L${level}:lift0:front${i}`,'wall',{x0:r.u0,x1:r.u1,z0:shaft.z0,z1:shaft.z0+150},y+r.v0,y+r.v1));
  box(`L${level}:lift0:door-left`,'frame',{x0:sx-535,x1:sx-5,z0:shaft.z0+45,z1:shaft.z0+105},y,y+2190);
  box(`L${level}:lift0:door-right`,'frame',{x0:sx+5,x1:sx+535,z0:shaft.z0+45,z1:shaft.z0+105},y,y+2190);
  // Continuous exterior bands follow the ellipse instead of crossing its interior.
  if(level>=0)for(let i=0;i<N;i++) {
   if(!(level===0&&entrySegments.includes(i)))prism(prefix+'plinth'+i,'wall',band(ellipse(rx+100,rz+100),outer,i),y+300,y+500);
   prism(prefix+'cornice'+i,'beam',band(ellipse(rx+300,rz+300),outer,i),y+pitch-220,y+pitch-40);
  }
 }
 level=floors;const roof=ground+floors*pitch;
 for(let i=0;i<N;i++)prism('oval:roof:parapet'+i,'wall',band(outer,ellipse(rx-250,rz-250),i),roof,roof+850,{group:'roof'});
 const domeHeight=style==='campus'?6500:style==='palatial'?3500:4500+(seed%3)*500;
 const roofAdd=(id:string,shape:BuildingPart['shape'],sx:number,sy:number,sz:number,x:number,y:number,z:number)=>add('oval:roof:'+id,shape==='roundColumn'?'column':'roofing',[sx,sy,sz],[x,y+sy/2,z],{shape,group:'roof',tint:metal,cutawayHidden:true});
 if(style==='expressive') {
  for(let i=0;i<3;i++)roofAdd('shell'+i,'vault',ix*.65,4500+i*1000,iz*1.5,rx+(i-1)*ix*.7,roof,rz);
 } else if(style!=='courtyard') {
  roofAdd('drum','roundColumn',ix*1.5,800,iz*1.5,rx,roof,rz);
  roofAdd('dome','dome',ix*1.5,domeHeight,iz*1.5,rx,roof+800,rz);
  if(style==='palatial')for(let i=0;i<4;i++){
   const a=i*Math.PI/2,x=rx+rx*.78*Math.cos(a),z=rz+rz*.78*Math.sin(a);
   roofAdd('turret'+i,'roundColumn',2300,1100,2300,x,roof,z);roofAdd('turret-cap'+i,'dome',2500,1800,2500,x,roof+1100,z);
  }
 }
 if(style==='fortress')for(let i=0;i<N;i++){
  const p=lerp(outer[i],outer[(i+1)%N],.5),q=lerp(outerInside[i],outerInside[(i+1)%N],.5),center=lerp(p,q,.25),a=Math.atan2(outer[(i+1)%N][1]-outer[i][1],outer[(i+1)%N][0]-outer[i][0]);
  add('oval:roof:merlon'+i,'wall',[500,650,200],[center[0],roof+1175,center[1]],{yaw:a,group:'roof'});
 }
 if(settings.yard&&!['expressive','fortress','courtyard'].includes(style)) {
  for(let i=0;i<N;i+=3){
   const a=offset+i*step,n0=Math.cos(a)/rx,n1=Math.sin(a)/rz,len=Math.hypot(n0,n1),x=outer[i][0]+700*n0/len,z=outer[i][1]+700*n1/len,yaw=Math.atan2(n0,-n1);
   add('oval:colonnade:base'+i,'joint',[650,350,650],[x,ground+175,z],{yaw,group:'ground',level:0});
   add('oval:colonnade:shaft'+i,'column',[440,roof-ground-700,440],[x,(ground+roof)/2,z],{shape:'roundColumn',group:'ground',level:undefined});
   add('oval:colonnade:capital'+i,'joint',[650,350,650],[x,roof-175,z],{yaw,group:'roof'});
  }
  for(let i=0;i<N;i++)prism('oval:roof:colonnade-cornice'+i,'beam',band(ellipse(rx+1100,rz+1100),outer,i),roof,roof+250,{group:'roof'});
 }
 // The foundation follows the ellipse, leaving the basement interior empty.
 level=first;
 prism('oval:foundation:slab','foundation',outer,minY,ground+first*pitch-c,{group:'foundation',level:undefined});
 for(let i=0;i<N;i++) {
  prism('oval:yard:root'+i,'foundation',band(plaza,outer,i),minY,ground-180,{group:'yard',level:undefined});
  prism('oval:yard:paving'+i,'paving',band(plaza,outer,i),ground-180,ground,{group:'yard',level:undefined,tint:'#b7b1a1'});
 }
 for(const i of entrySegments) {
  const a=plaza[i],b=plaza[(i+1)%N],mid=lerp(a,b,.5),L=Math.hypot(b[0]-a[0],b[1]-a[1]),along:Point2=[(b[0]-a[0])/L,(b[1]-a[1])/L],out:Point2=[along[1],-along[0]],count=Math.max(2,Math.ceil((ground+slope*(mid[0]-rx))/(170-slope*out[0]*300))),end:Point2=[mid[0]+out[0]*count*300,mid[1]+out[1]*count*300],rise=(ground+slope*(end[0]-rx))/count;
  for(let s=0;s<count;s++) {
   const r:Point2[]=[[-1400,s*300],[1400,s*300],[1400,(s+1)*300],[-1400,(s+1)*300]].map(([u,v])=>[mid[0]+along[0]*u+out[0]*v,mid[1]+along[1]*u+out[1]*v]);
   entryPolys.push(r);prism(`oval:entrance:${i}:${s}`,'stairs',r,minY,ground-(s+1)*rise,{group:'yard',level:undefined});
  }
 }
 const site={x0:-pad-8000,x1:width+pad+8000,z0:-pad-8000,z1:depth+pad+8000};
 // Soil triangles retain a planar sloping top even after polygon subtraction.
 split([rectPoly(site)],[plaza,...entryPolys]).forEach((poly,i)=>{
  const before=parts.length;prism('oval:terrain'+i,'terrain',poly,-5000,-20,{group:'terrain',level:undefined,tint:'#607c52'});
  for(const p of parts.slice(before)){p.center[1]+=-slope*p.center[0];p.terrainSlope=slope;p.soilSectionHidden=p.center[0]>0&&p.center[2]>0;}
 });
 const m:SiteModel={family:f.id,floorCount:floors,profile:{pitch,frame:c,slab,partition:t},presetId:preset,seed,width,depth,axesX:[0,rx,width],axesZ:[0,rz,depth],rooms,walls:[],openings:[],parts,storeys,circulation,customJoinery:joinery,curvedFootprint:outer,height:Math.max(...parts.filter(p=>p.kind!=='terrain').map(p=>(p.center[1]+p.size[1]/2)*1000)),minY,groundElevation:ground,terrainMin:-(rx+pad)*Math.abs(slope),terrainMax:(rx+pad)*Math.abs(slope),footprint:{x0:0,x1:width,z0:0,z1:depth},stairOpening:hole,stairOpenings:[hole],shafts:[shaft],terrace:{x0:0,x1:0,z0:0,z1:0},settings:{...settings,attic:false,institutionStyle:style}};
 for(let n=first;n<floors;n++) {
  const y=ground+n*pitch;storeys.push({name:n<0?`Podrum ${-n}`:n===0?'Prizemlje':`${n}. sprat`,elevation:n*pitch,model:{presetId:preset,seed,width,depth,axesX:m.axesX,axesZ:m.axesZ,rooms:rooms.filter(r=>r.id.startsWith(`L${n}:`)),walls:[],openings:[],parts:parts.filter(p=>p.level===n).map(p=>({...p,center:[p.center[0],p.center[1]-y/1000+.35,p.center[2]] as Vec3}))}});
 }return m;
}
