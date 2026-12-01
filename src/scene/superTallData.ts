import {subtractPolygon,signedArea,type Point2} from "./polygonData.ts";
import {wallCells,type BuildingPart,type BuildingModel,type PartKind,type PartGroup,type Rect,type Room,type Vec3} from "./buildingData.ts";
import type {SiteModel,SiteSettings} from "./siteData.ts";
import type {Storey} from "./houseData.ts";
import type {JoineryData,OperableOpening,HingedLeaf} from "./joineryData.ts";
import {CURTAIN_WALL} from './curtainWall.ts';

const PITCH=4000,RING=.42,C=800,SLAB=C,ROOT=7200;
const TAU=Math.PI*2;
const tint:Partial<Record<PartKind,string>>={wall:"#a4b8c5",beam:"#8caabf",column:"#b0c4d0",floor:"#879ca9",roofing:"#a9bcc8",frame:"#b9ceda"};
export function towerLengths(floors:number,level:number,base:number,seed:number):number[]{
  const stage=Math.max(0,Math.min(27,Math.floor(Math.max(0,level)/floors*28)));
  return [0,1,2].map(i=>base-(base-10800)*Math.min(9,Math.floor((stage+(i+seed%3)%3)/3))/9);
}

/** Stylized supertall: continuous hexagonal hub, three 120-degree wings,
 * staggered setbacks, shared decks and a non-occupied tapered crown. */
export function generateSuperTall(preset:string,seed:number,settings:SiteSettings):SiteModel {
  const scale=["compact","family","large"].indexOf(preset),floors=settings.floors??160;
  if(scale<0||!Number.isInteger(seed)||seed<0||seed>999999||!Number.isInteger(floors)||floors<80||floors>180)throw new Error("Y toranj: 80–180 etaža i varijanta 0–999999.");
  if(!Number.isFinite(settings.slope)||Math.abs(settings.slope)>20||!Number.isFinite(settings.clearance)||settings.clearance<350||settings.clearance>1000)throw new Error("Neispravan nagib ili kota prizemlja.");
  const radius=11000+scale*1000,apothem=radius*Math.sqrt(3)/2,w=radius,base=36000+scale*4800;
  const extent=apothem+base+10000,width=extent*2,depth=width;
  const ground=extent*Math.abs(settings.slope)/100+settings.clearance;
  const first=-(settings.basementFloors??(settings.basement?1:0)),minY=Math.min(ground+first*PITCH-3000,-extent*Math.abs(settings.slope)/100-2000);
  const parts:BuildingPart[]=[],rooms:Room[]=[],storeys:Storey[]=[],circulation:[string,string][]=[];
  const joinery:JoineryData={openings:[],pieces:[]},tiers:{level:number;lengths:number[]}[]=[];
  let level=0,local:BuildingPart[]|null=null;
  const group=(n:number):PartGroup=>n<0?"basement":n===0?"ground":"upper";
  const world=(u:number,v:number,a:number):[number,number]=>[u*Math.cos(a)-v*Math.sin(a),u*Math.sin(a)+v*Math.cos(a)];
  const poly=(r:Rect,a:number,origin=apothem):[number,number][]=>[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]].map(([u,v])=>{const[x,z]=world(origin+u,v,a);return[x+width/2,z+depth/2];});
  const add=(id:string,kind:PartKind,size:Vec3,center:Vec3,yaw=0,extra:Partial<BuildingPart>={})=>{
    if(size.some(v=>!Number.isFinite(v)||v<=0))throw new Error("Neispravan deo: "+id);
    const p:BuildingPart={id,kind,size:size.map(v=>v/1000) as Vec3,center:center.map(v=>v/1000) as Vec3,yaw,level,group:group(level),variant:0,tint:tint[kind],...extra};parts.push(p);local?.push(p);return p;
  };
  const box=(id:string,kind:PartKind,r:Rect,b:number,t:number,a:number,extra:Partial<BuildingPart>={},origin=apothem)=>{
    const[x,z]=world(origin+(r.x0+r.x1)/2,(r.z0+r.z1)/2,a);
    return add(id,kind,[r.x1-r.x0,t-b,r.z1-r.z0],[x,(t+b)/2,z],a,extra);
  };
  const polygonWall=(id:string,points:Point2[],bottom:number,top:number,a:number)=>{
    const p=points.map(([u,v])=>world(apothem+u,v,a));
    if(signedArea(p)<0)p.reverse();
    for(let i=1;i<p.length-1;i++){
      const [v0,v1,v2]=[p[0],p[i],p[i+1]];
      add(id+":"+i,"wall",[1,top-bottom,1],[(v0[0]+v1[0]+v2[0])/3,(bottom+top)/2,(v0[1]+v1[1]+v2[1])/3],0,{shape:"triFloor",basis:[(v1[0]-v0[0])/1000,(v1[1]-v0[1])/1000,(v2[0]-v0[0])/1000,(v2[1]-v0[1])/1000]});
    }
  };
  const opening=(id:string,name:string,from:number,to:number,u:number,v:number,a:number,length:number,bottom:number,top:number,alongRadial:boolean,fixed:boolean,connects:string[])=>{
    const direction=alongRadial?[Math.cos(a),Math.sin(a)]:[-Math.sin(a),Math.cos(a)];
    const[x,z]=world(apothem+u,v,a),normal:[number,number]=[-direction[1],direction[0]];
    const leaf:HingedLeaf={id:id+":leaf",pivot:[x/1000,bottom/1000,z/1000],along:[direction[0],0,direction[1]],outward:[normal[0],0,normal[1]],width:length/1000,height:(top-bottom)/1000,thickness:fixed?.02:.045};
    const d:OperableOpening={id,type:fixed?"window":"door",fixed,glazing:fixed?'curtain':undefined,level:fixed?undefined:from,levelRange:fixed?[from,to]:undefined,floorBase:ground/1000,pitch:PITCH/1000,label:name,group:group(from),cutawayHidden:Math.cos(a)>.1,exterior:fixed,maxAngle:fixed?0:Math.PI/2,duration:.85,connects,leaves:[leaf]};
    joinery.openings.push(d);joinery.pieces.push({id:id+":panel",openingId:id,leafId:leaf.id,kind:fixed?"glass":"door",size:[leaf.width,leaf.height,leaf.thickness],local:[leaf.width/2,leaf.height/2,0]});
  };
  const rootHole={x0:1000,x1:1000+1200+11*280,z0:-w/2+1050,z1:-w/2+3450};
  const room=(id:string,name:string,r:Rect,a:number,corridor:boolean,area?:number):Room=>({
    ...r,id,name,corridor,clear:{...r},color:corridor?"#d7b56d":"#8eb5c8",area:area??(r.x1-r.x0)*(r.z1-r.z0)/1e6,polygon:poly(r,a)});
  const deck=(n:number,lengths:number[],holes:boolean)=>{
    level=n;const y=ground+n*PITCH,g=n===floors?"roof":group(n);
    add(`L${n}:hub-deck`,n===floors?"roofing":"floor",[radius*2,SLAB,radius*2],[0,y-SLAB/2,0],0,{shape:n===floors?"hexSolid":"hexRing",group:g,cutawayHidden:n===floors});
    for(let wing=0;wing<3;wing++){
      const a=wing*TAU/3,L=lengths[wing],id=`L${n}:W${wing}:deck`;
      const us=[C/2,ROOT,...Array.from({length:Math.max(0,Math.ceil((L-ROOT)/6000)-1)},(_,i)=>ROOT+(i+1)*6000).filter(u=>u<L-2*C),L-C/2];
      const vs=[-w/2+C/2,-1500,1500,w/2-C/2];
      for(let i=0;i<us.length;i++)for(let j=0;j<vs.length;j++)box(id+`:node${i}-${j}`,"joint",{x0:us[i]-C/2,x1:us[i]+C/2,z0:vs[j]-C/2,z1:vs[j]+C/2},y-C,y,a,{group:g});
      for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length;j++)box(id+`:radial${i}-${j}`,"beam",{x0:us[i]+C/2,x1:us[i+1]-C/2,z0:vs[j]-C/2,z1:vs[j]+C/2},y-C,y,a,{group:g});
      for(let i=0;i<us.length;i++)for(let j=0;j<vs.length-1;j++)box(id+`:cross${i}-${j}`,"beam",{x0:us[i]-C/2,x1:us[i]+C/2,z0:vs[j]+C/2,z1:vs[j+1]-C/2},y-C,y,a,{group:g});
      for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length-1;j++){
        const r={x0:us[i]+C/2,x1:us[i+1]-C/2,z0:vs[j]+C/2,z1:vs[j+1]-C/2};
        wallCells(r.x0,r.x1,r.z1-r.z0,holes?[{u0:rootHole.x0,u1:rootHole.x1,v0:rootHole.z0-r.z0,v1:rootHole.z1-r.z0}]:[]).forEach((cell,k)=>box(id+`:panel${i}-${j}-${k}`,n===floors?"roofing":"floor",{x0:cell.u0,x1:cell.u1,z0:r.z0+cell.v0,z1:r.z0+cell.v1},y-SLAB,y,a,{group:g,cutawayHidden:n===floors}));
      }
    }
  };
  for(level=first;level<floors;level++){
    const n=level,y=ground+n*PITCH,lengths=towerLengths(floors,n,base,seed),previous=towerLengths(floors,n-1,base,seed),prefix=`L${n}:`;
    if(n===0||lengths.some((v,i)=>v!==previous[i]))tiers.push({level:n,lengths});
    local=[];deck(n,lengths,n>first);
    const lr:Room[]=[],technical=n>0&&n%24===0;
    const corePoly:[number,number][]=Array.from({length:6},(_,i)=>[width/2+radius*Math.cos(Math.PI/6+i*Math.PI/3),depth/2+radius*Math.sin(Math.PI/6+i*Math.PI/3)]);
    lr.push({id:prefix+"hub",name:technical?"Tehnička etaža · jezgro":"Centralni hol · liftovi",corridor:true,color:"#d7b56d",x0:width/2-radius,x1:width/2+radius,z0:depth/2-radius,z1:depth/2+radius,clear:{x0:0,x1:radius*2,z0:0,z1:radius*2},area:3*Math.sqrt(3)/2*radius*radius*(1-RING*RING)/1e6,polygon:corePoly});
    // Continuous six-sided lift bank. Doors are modeled, not simulated elevators.
    for(let side=0;side<6;side++){
      const a=side*Math.PI/3,u=apothem*RING-apothem-300,half=radius*RING/2;
      const id=prefix+"shaft"+side;
      const innerHalf=half-600/Math.sqrt(3);
      polygonWall(id+":left",[[u+300,-half],[u+300,-600],[u-300,-600],[u-300,-innerHalf]],y,y+PITCH,a);
      polygonWall(id+":right",[[u+300,600],[u+300,half],[u-300,innerHalf],[u-300,600]],y,y+PITCH,a);
      box(id+":head","wall",{x0:u-300,x1:u+300,z0:-600,z1:600},y+2300,y+PITCH,a);
      box(id+":doors","frame",{x0:u+260,x1:u+280,z0:-590,z1:590},y,y+2280,a);
    }
    for(let wing=0;wing<3;wing++){
      const a=wing*TAU/3,L=lengths[wing],id=prefix+"W"+wing,foyer=id+":foyer",hall=id+":hall";
      lr.push(room(foyer,`Krilo ${wing+1} · stepenišni hol`,{x0:0,x1:ROOT,z0:-w/2+C,z1:w/2-C},a,true));
      lr.push(room(hall,`Krilo ${wing+1} · hodnik`,{x0:ROOT,x1:L-C,z0:-1100,z1:1100},a,true));
      circulation.push([prefix+"hub",foyer],[foyer,hall]);
      if(n===0)circulation.push([foyer,"outside"]);
      if(n<floors-1)circulation.push([foyer,`L${n+1}:W${wing}:foyer`]);
      for(const sign of [-1,1]){
        const r={x0:ROOT+100,x1:L-C,z0:sign<0?-w/2+C:1900,z1:sign<0?-1900:w/2-C},rid=id+":room"+sign;
        lr.push(room(rid,technical?`Instalacije · ${wing+1}/${sign<0?"A":"B"}`:`Krilo ${wing+1} · ${sign<0?"apartmani":"kancelarije"}`,r,a,false));
        circulation.push([hall,rid]);
        // Side partitions and cross wall terminate at structural faces.
        box(rid+":cross","wall",{x0:ROOT+C/2,x1:ROOT+C/2+200,z0:r.z0,z1:r.z1},y,y+PITCH-C,a);
        const doorStart=ROOT+C/2+500;
        const columnCuts=Array.from({length:Math.max(0,Math.ceil((L-ROOT)/6000)-1)},(_,i)=>ROOT+(i+1)*6000).filter(u=>u<L-2*C).map(u=>({u0:u-C/2,u1:u+C/2,v0:0,v1:PITCH-C}));
        wallCells(ROOT+C/2,L-C,PITCH-C,[{u0:doorStart,u1:doorStart+1100,v0:0,v1:2200},...columnCuts]).forEach((cell,j)=>box(rid+":wall"+j,"wall",{x0:cell.u0,x1:cell.u1,z0:sign*1500-C/2,z1:sign*1500+C/2},y+cell.v0,y+cell.v1,a));
        opening(rid+":door",`${n<0?"Po":n===0?"P":n+". sprat"} · Krilo ${wing+1} · vrata ${sign<0?"A":"B"}`,n,n,sign>0?doorStart+10:doorStart+1090,sign*1925,a+(sign<0?Math.PI:0),1080,y+8,y+2188,true,false,[hall,rid]);
        // Correct opposite hinge basis without rotating the world-space pivot.
        if(sign<0){const leaf=joinery.openings.at(-1)!.leaves[0];const[x,z]=world(apothem+doorStart+1090,-1925,a);leaf.pivot=[x/1000,(y+8)/1000,z/1000];}
      }
      // Furnishable rooms inside each wing zone: living/entry, bedroom/office and bathroom.
      for(const sign of [-1,1]){
        const rid=id+":room"+sign,existing=lr.find(r=>r.id===rid)!;
        const bounds={x0:ROOT+C/2+200,x1:L-C,z0:sign<0?-w/2+C:1900,z1:sign<0?-1900:w/2-C};
        const length=bounds.x1-bounds.x0,midV=(bounds.z0+bounds.z1)/2,split=length>=6000?bounds.x0+Math.max(3000,length*.55):null;
        const label=technical||n<0?"Tehnička soba":sign<0?"Dnevna / kuhinja":"Ulaz / radni prostor";
        const replace=(r:Rect)=>{Object.assign(existing,room(rid,label,r,a,false));};
        const partition=(pid:string,axis:"u"|"v",at:number,lo:number,hi:number,door:number,connects:string[])=>{
          wallCells(lo,hi,PITCH-C,[{u0:door,u1:door+850,v0:0,v1:2200}]).forEach((cell,j)=>box(pid+":"+j,"wall",axis==="u"?{x0:at-75,x1:at+75,z0:cell.u0,z1:cell.u1}:{x0:cell.u0,x1:cell.u1,z0:at-75,z1:at+75},y+cell.v0,y+cell.v1,a));
          opening(pid+":door",`${n<0?"Po":n===0?"P":n+". sprat"} · ${connects[1].endsWith("bath")?"Kupatilo":"Soba"} · krilo ${wing+1}`,n,n,axis==="u"?at-105:door+10,axis==="u"?door+10:at+105,a,830,y+8,y+2188,axis==="v",false,connects);
          circulation.push([connects[0],connects[1]]);
        };
        if(split!==null){
          let cut=split;
          for(let u=ROOT+6000;u<L-C;u+=6000)if(Math.abs(cut-u)<600)cut=u+650;
          if(cut>bounds.x1-1800)cut=bounds.x1-1800;
          replace({...bounds,x1:cut-75});
          const b={...bounds,x0:cut+75,z1:midV-75},c={...bounds,x0:cut+75,z0:midV+75};
          lr.push(room(rid+":bed",technical?"Instalacije":sign<0?"Spavaća soba":"Kancelarija",b,a,false),room(rid+":bath","Kupatilo / sanitarije",c,a,false));
          partition(rid+":cross-a","u",cut,bounds.z0,midV, bounds.z0+(midV-bounds.z0-850)/2,[rid,rid+":bed"]);
          partition(rid+":cross-b","u",cut,midV,bounds.z1,midV+(bounds.z1-midV-850)/2,[rid,rid+":bath"]);
          box(rid+":wet-wall","wall",{x0:cut+75,x1:bounds.x1,z0:midV-75,z1:midV+75},y,y+PITCH-C,a);
        }else{
          const cut=sign<0?bounds.z0+1300:bounds.z1-1300;
          replace({...bounds,z0:sign<0?cut+75:bounds.z0,z1:sign<0?bounds.z1:cut-75});
          lr.push(room(rid+":bath","Kupatilo",{...bounds,z0:sign<0?bounds.z0:cut+75,z1:sign<0?cut-75:bounds.z1},a,false));
          partition(rid+":wet-wall","v",cut,bounds.x0,bounds.x1,bounds.x0+(length-850)/2,[rid,rid+":bath"]);
        }
      }
      const columnUs=[C/2,ROOT,...Array.from({length:Math.max(0,Math.ceil((L-ROOT)/6000)-1)},(_,i)=>ROOT+(i+1)*6000).filter(u=>u<L-2*C),L-C/2];
      for(const [i,u] of columnUs.entries())for(const [j,v] of [-w/2+C/2,-1500,1500,w/2-C/2].entries())box(id+`:column${i}-${j}`,"column",{x0:u-C/2,x1:u+C/2,z0:v-C/2,z1:v+C/2},y,y+PITCH-C,a);
      // Open U stair, entirely within the persistent root of every wing.
      const h=rootHole,flight=1125,run=11*280;
      if(n<floors-1){
        for(let step=0;step<11;step++)for(const leg of [0,1]){
          const top=y+PITCH*(step+1+leg*12)/24,u=leg?h.x0+1200+step*280:h.x1-(step+1)*280;
          box(id+`:stair${leg}-${step}`,"stairs",{x0:u,x1:u+280,z0:leg?h.z1-flight:h.z0,z1:leg?h.z1:h.z0+flight},top-70,top,a);
        }
        box(id+":landing","stairs",{...h,x1:h.x0+1200},y+PITCH/2-150,y+PITCH/2,a);
      }
      if(n>first){
        box(id+":guard-side","railing",{x0:h.x0,x1:h.x1,z0:h.z0-50,z1:h.z0},y,y+1100,a);
        box(id+":guard-end","railing",{x0:h.x0-50,x1:h.x0,z0:h.z0-50,z1:h.z1},y,y+1100,a);
        lr.find(r=>r.id===foyer)!.area-=(h.x1-h.x0)*(h.z1-h.z0)/1e6;
      }
      // Every setback exposes the previous wing's deck as a roof terrace.
      if(previous[wing]>L){
        box(id+":setback-deck","roofing",{x0:L,x1:previous[wing],z0:-w/2,z1:w/2},y-SLAB,y,a);
        box(id+":setback-guard","railing",{x0:previous[wing]-60,x1:previous[wing],z0:-w/2,z1:w/2},y,y+1100,a);
        for(const sign of [-1,1])box(id+":setback-side"+sign,"railing",{x0:L,x1:previous[wing]-60,z0:sign<0?-w/2:w/2-60,z1:sign<0?-w/2+60:w/2},y,y+1100,a);
      }
      // Facade rails occupy a separate outer skin, outside the frame and slabs.
      if(n>=0){
        // Opaque insulated spandrels cover the whole slab edge, never the room's
        // vision area. Shared verbatim with the exterior LOD representation.
        const extra={tint:CURTAIN_WALL.spandrel,cutawayHidden:Math.cos(a)>.1};
        for(const sign of [-1,1])box(`curtain:W${wing}:spandrel:${n}:${sign}`,"frame",{x0:0,x1:L,z0:sign*(w/2+95)-35,z1:sign*(w/2+95)+35},y+PITCH-C-40,y+PITCH,a,extra);
        box(`curtain:W${wing}:spandrel:${n}:tip`,"frame",{x0:L+60,x1:L+130,z0:-w/2-60,z1:w/2+60},y+PITCH-C-40,y+PITCH,a,extra);
      }
      for(const sign of [-1,1])box(id+":facade-rail"+sign,"frame",{x0:0,x1:L,z0:sign*(w/2+220)-35,z1:sign*(w/2+220)+35},y+40,y+130,a);
      for(const [i,z0,z1] of (n===0?[[0,-w/2,-600],[1,600,w/2]]:[[0,-w/2,w/2]]))box(id+":tip-rail"+i,"frame",{x0:L+185,x1:L+255,z0,z1},y+40,y+130,a);
      if(n<0){
        for(const sign of [-1,1])box(id+":retaining"+sign,"wall",{x0:0,x1:L,z0:sign<0?-w/2-600:w/2,z1:sign<0?-w/2:w/2+600},y,y+PITCH,a);
        box(id+":retaining-tip","wall",{x0:L,x1:L+600,z0:-w/2-600,z1:w/2+600},y,y+PITCH,a);
      }
    }
    const floorModel:BuildingModel={presetId:preset,seed,width,depth,axesX:[0,width/2,width],axesZ:[0,depth/2,depth],rooms:lr,walls:[],openings:[],parts:local.map(p=>({...p,center:[p.center[0],p.center[1]-y/1000+.35,p.center[2]] as Vec3}))};
    storeys.push({name:n<0?`Podrum ${-n}`:n===0?"Prizemlje":`${n}. sprat${technical?" · tehnički":""}`,elevation:n*PITCH,model:floorModel});rooms.push(...lr);local=null;
  }
  deck(floors,towerLengths(floors,floors-1,base,seed),false);
  // Bound transparent sorting to four storeys instead of one pane spanning
  // a complete setback tier or the entire 640 m core.
  for(let wing=0;wing<3;wing++){
    const a=wing*TAU/3;
    for(let from=0;from<floors;){
      const L=towerLengths(floors,from,base,seed)[wing];let to=from+1;
      while(to<floors&&to-from<4&&towerLengths(floors,to,base,seed)[wing]===L)to++;
      for(const sign of [-1,1]){
        opening(`glass:W${wing}:${from}:${sign}`,"Fiksna fasada",from,to-1,0,sign*(w/2+90),a,L+90,ground+from*PITCH+30,ground+to*PITCH-30,true,true,[]);
        const count=Math.ceil(L/1800);level=from;
        for(let i=0;i<=count;i++)box(`curtain:W${wing}:mullion:${from}:${sign}:${i}`,"frame",{x0:i*(L+90)/count-35,x1:i*(L+90)/count+35,z0:sign*w/2+sign*130-40,z1:sign*w/2+sign*130+40},ground+from*PITCH,ground+to*PITCH,a,{level:undefined,tint:CURTAIN_WALL.metal,cutawayHidden:Math.cos(a)>.1});
      }
      opening(`glass:W${wing}:${from}:tip`,"Fiksna fasada",from,to-1,L+90,-w/2-90,a,w+180,ground+from*PITCH+30,ground+to*PITCH-30,false,true,[]);
      const tipCount=Math.ceil(w/1800);level=from;
      for(let i=0;i<=tipCount;i++){const v=-w/2+i*w/tipCount;box(`curtain:W${wing}:mullion:${from}:tip:${i}`,"frame",{x0:L+90,x1:L+170,z0:v-35,z1:v+35},ground+from*PITCH,ground+to*PITCH,a,{level:undefined,tint:CURTAIN_WALL.metal,cutawayHidden:Math.cos(a)>.1});}
      from=to;
    }
  }
  for(const side of [1,3,5]){
    const a=side*Math.PI/3;
    for(let from=0;from<floors;from+=4){const to=Math.min(floors,from+4);level=from;
      opening(`glass:hub${side}:${from}`,"Zastakljeno jezgro",from,to-1,90,-w/2,a,w,ground+from*PITCH+30,ground+to*PITCH-30,false,true,[]);
      const count=Math.ceil(w/1800);for(let i=0;i<=count;i++){const v=-w/2+i*w/count;box(`curtain:hub${side}:mullion:${from}:${i}`,"frame",{x0:140,x1:200,z0:v-35,z1:v+35},ground+from*PITCH,ground+to*PITCH,a,{level:undefined,tint:CURTAIN_WALL.metal,cutawayHidden:Math.cos(a)>.1});}
    }
    for(let n=0;n<floors;n++){level=n;box(`curtain:hub${side}:spandrel:${n}`,"frame",{x0:60,x1:130,z0:-w/2,z1:w/2},ground+(n+1)*PITCH-C-40,ground+(n+1)*PITCH,a,{tint:CURTAIN_WALL.spandrel,cutawayHidden:Math.cos(a)>.1});}
    for(let n=0;n<floors;n++){level=n;box(`hub-rail${side}:${n}`,"frame",{x0:20,x1:70,z0:-w/2,z1:w/2},ground+n*PITCH+40,ground+n*PITCH+130,a);}
  }
  // Non-occupied crown and mast above the top floor.
  const roofY=ground+floors*PITCH,spireHeight=110000+floors*250;let crownY=roofY,crownRadius=radius;
  for(let i=0;i<8;i++){
    const h=spireHeight*(i<4?.14:.11);level=floors;
    add("crown:"+i,"wall",[crownRadius*2,h,crownRadius*2],[0,crownY+h/2,0],0,{shape:"hexTaper",group:"roof",tint:"#a7c6d8",cutawayHidden:true});
    crownY+=h;crownRadius*=.65;
  }
  add("spire-tip","column",[350,9000,350],[0,crownY+4500,0],0,{group:"roof",tint:"#d3e2ec"});
  // Foundation follows the Y footprint. The plaza is an excavated square pad
  // around it; the surrounding sloped soil never crosses basement rooms.
  level=first;const rootY=ground+first*PITCH;
  add("root:hub","foundation",[radius*2,rootY-SLAB-minY,radius*2],[0,(minY+rootY-SLAB)/2,0],0,{shape:"hexSolid",group:"foundation"});
  for(let wing=0;wing<3;wing++)box("root:wing"+wing,"foundation",{x0:0,x1:base,z0:-w/2,z1:w/2},minY,rootY-C,wing*TAU/3,{group:"foundation"});
  if(!settings.basement)for(let wing=0;wing<3;wing++){
    const a=wing*TAU/3;
    for(const sign of [-1,1])box(`root:edge${wing}:${sign}`,"foundation",{x0:0,x1:base,z0:sign<0?-w/2-600:w/2,z1:sign<0?-w/2:w/2+600},minY,ground,a,{group:"foundation"});
    box(`root:edge-tip${wing}`,"foundation",{x0:base,x1:base+600,z0:-w/2-600,z1:w/2+600},minY,ground,a,{group:"foundation"});
  }
  // A flat podium apron spans the excavated site; the basement volume remains open.
  const outer=extent-4000;
  const coreCut:Point2[]=Array.from({length:6},(_,i)=>[radius*Math.cos(Math.PI/6+i*Math.PI/3),radius*Math.sin(Math.PI/6+i*Math.PI/3)]);
  let plaza:Point2[][]=[[[-outer,-outer],[outer,-outer],[outer,outer],[-outer,outer]]];
  const wingCuts=[0,1,2].map(wing=>poly({x0:0,x1:base+600,z0:-w/2-600,z1:w/2+600},wing*TAU/3).map(([x,z])=>[x-width/2,z-depth/2] as Point2));
  for(const cut of [coreCut,...wingCuts])plaza=plaza.flatMap(p=>subtractPolygon(p,cut));
  let tile=0;
  for(const p of plaza)for(let i=1;i<p.length-1;i++){
    const t=[p[0],p[i],p[i+1]];if(Math.abs(signedArea(t))<1)continue;if(signedArea(t)<0)t.reverse();
    const [a,b,c]=t,center:Vec3=[(a[0]+b[0]+c[0])/3,0,(a[1]+b[1]+c[1])/3];
    const basis:[number,number,number,number]=[(b[0]-a[0])/1000,(b[1]-a[1])/1000,(c[0]-a[0])/1000,(c[1]-a[1])/1000];
    const height=ground-SLAB-minY;
    add("plaza-root:"+tile,"foundation",[1,height,1],[center[0],minY+height/2,center[2]],0,{shape:"triFloor",basis,group:"foundation",level:undefined});
    if(settings.yard)add("plaza-deck:"+tile,"paving",[1,SLAB,1],[center[0],ground-SLAB/2,center[2]],0,{shape:"triFloor",basis,group:"yard",level:undefined,tint:"#a9b6b4"});
    tile++;
  }
  // Entry landings at the end of all three ground-floor corridors.
  for(let wing=0;wing<3;wing++){
    level=0;const a=wing*TAU/3,L=towerLengths(floors,0,base,seed)[wing];
    opening("entry:"+wing,`P · Ulaz krila ${wing+1}`,0,0,L+145,-550,a,1100,ground+8,ground+2208,false,false,[`L0:W${wing}:hall`,"outside"]);
    joinery.openings.at(-1)!.exterior=true;
    if(!settings.yard)box("entry:landing"+wing,"paving",{x0:L+200,x1:L+3000,z0:-2200,z1:2200},ground-300,ground,a,{group:"yard"});
    // The glazing band leaves a real 1.2 m entry gap only on the ground storey.
    const band=joinery.openings.find(o=>o.id===`glass:W${wing}:0:tip`)!;
    band.leaves[0].pivot[1]+=PITCH/1000;band.leaves[0].height-=PITCH/1000;
    const pane=joinery.pieces.find(p=>p.openingId===band.id)!;pane.size[1]=band.leaves[0].height;pane.local[1]=pane.size[1]/2;band.levelRange![0]=1;
    opening(`entryglass:${wing}:head`,"Ulazno nadsvetlo",0,0,L+90,-600,a,1200,ground+2250,ground+PITCH-30,false,true,[]);
    for(const [i,v,len] of [[0,-w/2,w/2-600],[1,600,w/2-600]])opening(`entryglass:${wing}:${i}`,"Ulazno zastakljenje",0,0,L+90,v,a,len,ground+30,ground+PITCH-30,false,true,[]);
  }
  const terrainTop=(x:number)=>-settings.slope/100*x;
  // The uphill approach stays short even when the flat podium is on a slope.
  level=0;
  const approachSign=settings.slope>=0?-1:1,delta=ground-terrainTop(approachSign*outer);
  const approachSteps=Math.max(1,Math.ceil(delta/(170+280*Math.abs(settings.slope)/100))),rise=(delta-approachSteps*280*Math.abs(settings.slope)/100)/approachSteps;
  for(let i=0;i<approachSteps;i++){
    const x=approachSign*(outer+(i+.5)*280),top=ground-(i+1)*rise;
    add("plaza:approach"+i,"stairs",[280,70,3000],[x,top-35,0],0,{group:"yard"});
  }
  for(const [i,r] of [{x0:-extent,x1:-outer,z0:-extent,z1:extent},{x0:outer,x1:extent,z0:-extent,z1:extent},{x0:-outer,x1:outer,z0:-extent,z1:-outer},{x0:-outer,x1:outer,z0:outer,z1:extent}].entries()){
    const x=(r.x0+r.x1)/2,z=(r.z0+r.z1)/2,top=terrainTop(x);level=0;
    add("terrain:"+i,"terrain",[r.x1-r.x0,5000,r.z1-r.z0],[x,top-2500,z],0,{group:"terrain",level:undefined,shearYx:-settings.slope/100,tint:"#718971",soilSectionHidden:x>0&&z>0});
  }
  return {family:"supertall",floorCount:floors,profile:{pitch:PITCH,frame:C,slab:SLAB,partition:200},presetId:preset,seed,width,depth,axesX:[0,width/2,width],axesZ:[0,depth/2,depth],rooms,walls:[],openings:[],parts,storeys,circulation,tiers,customJoinery:joinery,height:crownY+9000,minY,groundElevation:ground,terrainMin:-extent*Math.abs(settings.slope)/100,terrainMax:extent*Math.abs(settings.slope)/100,footprint:{x0:0,x1:width,z0:0,z1:depth},stairOpening:{x0:0,x1:0,z0:0,z1:0},stairOpenings:[],terrace:{x0:0,x1:0,z0:0,z1:0},settings:{...settings,family:"supertall",floors,attic:false}};
}
