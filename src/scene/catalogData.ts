import {generateAttachedGarage} from './attachedGarage.ts';
import {generateAuxiliary} from './auxiliaryData.ts';
import {isAuxiliary} from './families.ts';
import {fitJoineryFrames} from './joineryFit.ts';
import {generateJoinery} from './joineryData.ts';
import {seatDomesticJoinery} from './joineryMount.ts';
import {addExteriorThresholds} from './thresholds.ts';
import {finishUrbanDetails} from './urbanDetails.ts';
import {dressStorefronts} from './storefrontData.ts';
import {dressUrbanFacade} from './urbanFacadeData.ts';
import {generateOvalInstitution} from "./ovalInstitution.ts";
import {dressInstitution} from "./institutionData.ts";
import {generateSuperTall} from "./superTallData.ts";
import {dressOrthogonalSupertall} from "./orthogonalSupertallFacade.ts";
import {generateArchitecturalSite} from "./architecturalData.ts";
import {isArchitecturalFamily} from "./architecturalFamilies.ts";
import {wallCells,type BuildingModel,type BuildingPart,type PartKind,type PartGroup,type Rect,type Room,type Wall,type Vec3} from "./buildingData.ts";
import {generateSite,terrainHeight,type SiteModel,type SiteSettings} from "./siteData.ts";
import {generateDomestic} from "./domesticData.ts";
import {familyProfile,isDomestic,isCivic,isUrban,isCrossOrRingForm,institutionStyle,FORMS} from "./families.ts";
import type {Storey} from "./houseData.ts";

const overlap=(a:number,b:number,c:number,d:number)=>Math.min(b,d)-Math.max(a,c)>0.01;
const axis=(spans:number[])=>spans.reduce<number[]>((a,v)=>[...a,a[a.length-1]+v],[0]);
const mid=(a:number,b:number)=>(a+b)/2;
type LayoutRoom=Room&{unit:string;role:string};

/** Independent floor plans, shared structural decks and continuous circulation.
 * All authoring dimensions are mm; rendered part positions/scales are metres. */
export function generateCatalog(preset="family",seed=1,settings:SiteSettings):SiteModel {
 const model=generateCatalogModel(preset,seed,settings);fitJoineryFrames(model,generateJoinery(model));return model;
}
function generateCatalogModel(preset:string,seed:number,settings:SiteSettings):SiteModel {
  const f=familyProfile(settings.family??"house");
  const below=settings.basementFloors??(settings.basement?1:0);
  if(!Number.isInteger(below)||below<f.belowMin||below>f.belowMax)throw new Error(`Ova grupa koristi ${f.belowMin}–${f.belowMax} podzemnih etaža.`);
  if(!FORMS.some(v=>v.id===(settings.form??"rectangle")))throw new Error("Nepoznat oblik osnove.");
  if(["oval","rotunda"].includes(settings.form??"")&&!isCivic(f.id))throw new Error("Ovalna i kružna osnova su dostupne institucionalnim zgradama.");
  const crossOrRing=isCrossOrRingForm(settings.form),orthogonalSupertall=f.id==="supertall"&&crossOrRing;
  if(crossOrRing&&f.id!=="tower"&&f.id!=="supertall")throw new Error("Osnove + i O su dostupne za nebodere i supervisoke tornjeve.");
  const floors=settings.floors??f.floors;
  const maxFloors=f.id==="tower"&&settings.urbanGrid==="6x4"?56:f.max;
  if(!Number.isInteger(floors)||floors<f.min||floors>maxFloors)throw new Error(`Ova grupa koristi ${f.min}–${maxFloors} nadzemnih etaža.`);
  settings={...settings,basement:below>0,basementFloors:below,floors};
  if(isArchitecturalFamily(f.id))return generateArchitecturalSite(f.id,preset,seed,settings);
  if(f.id==="attachedGarage")return generateAttachedGarage(preset,seed,settings);
  if(isAuxiliary(f.id))return generateAuxiliary(preset,seed,settings);
  if(f.id==="supertall"&&!orthogonalSupertall)return generateSuperTall(preset,seed,settings);
  if(isDomestic(f.id))return generateDomestic(preset,seed,settings);
  if(!Number.isInteger(seed)||seed<0||seed>999999)throw new Error("Varijanta mora biti ceo broj 0–999999.");
  const size=["compact","family","large"].indexOf(preset);
  if(size<0)throw new Error("Nepoznat gabarit.");
  if(!Number.isFinite(settings.slope)||Math.abs(settings.slope)>20||!Number.isFinite(settings.clearance)||settings.clearance<350||settings.clearance>1000)
    throw new Error("Neispravan nagib ili izdizanje poda.");
  const industrial=f.id==="industrial",tower=f.id==="tower"||orthogonalSupertall,residential=f.id==="residential"||f.id==="hotel",civic=isCivic(f.id);
  const urban=isUrban(f.id)||orthogonalSupertall;
  const curved=civic&&(settings.form==="oval"||settings.form==="rotunda"?settings.form:settings.form==="auto"&&seed%6>=4?(seed%6===4?"oval":"rotunda"):null);
  if(curved)return generateOvalInstitution(preset,seed,{...settings,form:curved});
  if(industrial&&settings.basement)throw new Error("Profil hale koristi temelj bez podruma.");
  const c=f.frame,pitch=f.pitch,clear=pitch-c;
  const style=civic?institutionStyle(f.id,seed,settings.institutionStyle):"";
  const form=civic&&(!settings.form||settings.form==="auto")?(["courtyard","campus"].includes(style)?"u":"rectangle"):settings.form==="auto"?(["rectangle","l","u","wide","stepped"] as const)[seed%5]:(settings.form??"rectangle");
  const shaped=isCrossOrRingForm(form);
  const deep=!shaped&&(tower||f.id==="office")&&settings.urbanGrid==="6x4";
  const multiHall=deep||shaped;
  const streetLobby=settings.streetEntrance&&(urban||f.id==="hotel");
  const courtDoor=settings.courtyardEntrance&&form==="u"&&urban;
  const outerBay=(orthogonalSupertall?14300:8600)+size*700,innerBay=(orthogonalSupertall?6200:4600)+seed%3*200;
  const spans=shaped?[outerBay,innerBay,orthogonalSupertall?5400:4000,innerBay,outerBay]:deep?[6000,5800,5200,2800,5200,5800,6000]:industrial?[6000,...Array(3+size).fill(6000+((seed%3)-1)*300)]:civic?[...Array(2+size).fill(7800+(seed%3)*300),12000+size*1500,...Array(2+size).fill(7800+(seed%3)*300)]:form==="stepped"?[6600,6600,5400,5400,5400]:[6600,4800+size*600,5400+((seed%3)-1)*300,...(tower?[6600]:size===2?[5400]:[])];
  if(!deep&&form==="wide"&&!industrial){if(civic)spans.unshift(7800);spans.push(civic?7800:6600);if(!civic)spans.push(6600);}
  const xs=axis(spans),width=xs.at(-1)!;
  const row=civic?12000+size*600:6000+size*300;
  const ys=shaped?axis(orthogonalSupertall
    ?[11000+size*700,4000,form==="ring"?16500+size*800:7000,4000,11000+size*700]
    :[row,3000,form==="ring"?10000+size*800:5600,3000,row])
    :deep?[0,5800,8500,13600,18700,21400,27200]:industrial?[0,18000+size*3000]:[0,row,row+2400,row*2+2400],depth=ys.at(-1)!;
  const footprint={x0:-c/2,x1:width+c/2,z0:-c/2,z1:depth+c/2};
  const pad=settings.yard?(civic?4200:1400):0;
  const bounds={x0:footprint.x0-pad,x1:footprint.x1+pad,z0:footprint.z0-pad,z1:footprint.z1+pad};
  const terrainMin=Math.min(...[bounds.x0,bounds.x1].map(x=>terrainHeight(x,width,settings.slope)));
  const terrainMax=Math.max(...[bounds.x0,bounds.x1].map(x=>terrainHeight(x,width,settings.slope)));
  const groundElevation=terrainMax+settings.clearance;
  const first=-below;
  // Basement is an actual continuation of the frame, never a filled solid box.
  const baseY=groundElevation+first*pitch;
  const minY=Math.min(baseY-c-600,terrainMin-600)-400;
  const parts:BuildingPart[]=[],rooms:Room[]=[],walls:Wall[]=[],storeys:Storey[]=[],circulation:[string,string][]=[];
  const balconies:{level:number;rect:Rect}[]=[];
  let local:BuildingPart[]|null=null,currentLevel:number|undefined;
  const groupFor=(level:number):PartGroup=>level<0?"basement":level===0?"ground":"upper";
  const add=(id:string,kind:PartKind,r:Rect,bottom:number,top:number,group:PartGroup,extra:Partial<BuildingPart>={})=>{
    if(top-bottom<=.01||r.x1-r.x0<=.01||r.z1-r.z0<=.01)throw new Error("Neispravan element "+id);
    const p:BuildingPart={id,kind,group,variant:0,level:currentLevel,
      size:[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000],
      center:[(mid(r.x0,r.x1)-width/2)/1000,mid(bottom,top)/1000,(mid(r.z0,r.z1)-depth/2)/1000],...extra};
    parts.push(p);local?.push(p);return p;
  };
  const cube=(id:string,kind:PartKind,x:number,z:number,sx:number,sz:number,b:number,t:number,g:PartGroup,extra:Partial<BuildingPart>={})=>
    add(id,kind,{x0:x-sx/2,x1:x+sx/2,z0:z-sz/2,z1:z+sz/2},b,t,g,extra);
  const centerBay=Math.floor((xs.length-1)/2);
  const streetBay=form==="l"?0:centerBay;
  const coreIndices=industrial?[]:deep||civic?[0,xs.length-2]:tower?(form==="stepped"?[0,1]:[0,xs.length-2]):[0];
  const cols=xs.length-1,rows=ys.length-1;
  const countAt=(level:number)=>!deep&&form==="stepped"&&!civic&&level>=0?cols-Math.min(cols-2,Math.floor(level/Math.max(2,Math.ceil(floors/(cols-1))))):cols;
  const setback=Math.max(2,Math.ceil(floors*.42)),upperSetback=Math.ceil(floors*.72);
  const active=(level:number,i:number,j:number):boolean=>{
    if(i<0||j<0||i>=cols||j>=rows)return false;
    if(form==="cross")return (i>0&&i<cols-1)||(j>0&&j<rows-1);
    if(form==="ring")return j!==2||i===0||i===cols-1;
    if(level<0)return true;
    if(deep){
      // Keep the full street-facing base and both cores. Shape the upper
      // mass by opening one frontage row or stepping back both roof edges.
      if(level<setback)return true;
      if(form==="stepped")return j!==0&&(j!==5||level<upperSetback);
      if(form==="u")return j!==0||i<2||i>=cols-2;
      if(form==="l")return j!==0||i<3;
      return true;
    }
    if(i>=countAt(level))return false;
    if(industrial||j===1||j===2&&coreIndices.includes(i))return true;
    if(civic&&j===0&&i===centerBay)return true;
    if(civic&&form==="u"&&j===2&&i>0&&i<cols-1)return false;
    if(form==="l"&&j===0)return i===0;
    if(form==="u"&&j===0&&!civic)return i===0||i===cols-1;
    return true;
  };
  const deckActive=(level:number,i:number,j:number)=>active(Math.min(level,floors-1),i,j)||level>first&&active(level-1,i,j);
  const positions=(level:number,deck=false)=>xs.flatMap((x,i)=>ys.filter((z,j)=>[[-1,-1],[-1,0],[0,-1],[0,0]].some(([di,dj])=>(deck?deckActive:active)(level,i+di,j+dj))).map(z=>[x,z] as const));
  const massing:NonNullable<SiteModel["massing"]>=[];
  for(let level=0;level<floors;level++)for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)if(active(level,i,j))massing.push({rect:{x0:xs[i],x1:xs[i+1],z0:ys[j],z1:ys[j+1]},bottom:groundElevation+level*pitch,top:groundElevation+(level+1)*pitch});
  const steps=Math.ceil(pitch/170/2),going=280,flight=1100,landing=1100,well=150,run=(steps-1)*going;
  const courtCorridor=orthogonalSupertall?4000:2800;
  const coreBounds=coreIndices.map(i=>({
    x0:xs[i]+(form==="ring"&&i===cols-1?courtCorridor:0),
    x1:xs[i+1]-(form==="ring"&&i===0?courtCorridor:0),
    z0:ys[2],z1:multiHall?ys[3]:depth,
  }));
  const holes:Rect[]=coreBounds.map(r=>({x0:r.x0+c/2+120,x1:r.x0+c/2+120+landing+run,z0:r.z1-c/2-2*flight-well-120,z1:r.z1-c/2-120}));
  const coreShafts=coreBounds.map(r=>(orthogonalSupertall?[0,2800]:[0]).map(offset=>({
    x0:r.x1-c/2-2520-offset,x1:r.x1-c/2-120-offset,z0:r.z0+c/2+200,z1:r.z0+c/2+(multiHall?2000:2600),
  })));
  const shafts=coreShafts.flat();
  const deckCuts=(level:number)=>[...(level>first&&level<floors?holes:[]),...(level<floors?shafts:[])];
  const columnPositions=xs.flatMap(x=>ys.map(z=>[x,z] as const));
  const rail=(id:string,r:Rect,y:number,g:PartGroup)=>add(id,"railing",r,y,y+1100,g);
  // Shared beam/node lattice: each horizontal plane is generated once.
  for(let level=first;level<=floors;level++) {
    currentLevel=level;const y=groundElevation+level*pitch,g=level===floors?"roof":groupFor(level);
    for(const [i,[x,z]] of positions(level,true).entries())cube(`deck${level}:node${i}`,"joint",x,z,c,c,y-c,y,g);
    for(const [j,z] of ys.entries())for(let i=0;i<xs.length-1;i++)
      if(deckActive(level,i,j-1)||deckActive(level,i,j))add(`deck${level}:x${i}-${j}`,"beam",{x0:xs[i]+c/2,x1:xs[i+1]-c/2,z0:z-c/2,z1:z+c/2},y-c,y,g);
    for(const [i,x] of xs.entries())for(let j=0;j<ys.length-1;j++)
      if(deckActive(level,i-1,j)||deckActive(level,i,j))add(`deck${level}:z${i}-${j}`,"beam",{x0:x-c/2,x1:x+c/2,z0:ys[j]+c/2,z1:ys[j+1]-c/2},y-c,y,g);
    for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
      if(!deckActive(level,i,j))continue;
      const r={x0:xs[i]+c/2,x1:xs[i+1]-c/2,z0:ys[j]+c/2,z1:ys[j+1]-c/2};
      wallCells(r.x0,r.x1,r.z1-r.z0,deckCuts(level).map(h=>({u0:h.x0,u1:h.x1,v0:h.z0-r.z0,v1:h.z1-r.z0}))).forEach((cell,k)=>
        add(`deck${level}:panel${i}-${j}-${k}`,level===floors?"roofing":"floor",{x0:cell.u0,x1:cell.u1,z0:r.z0+cell.v0,z1:r.z0+cell.v1},y-f.slab,y,g,{cutawayHidden:level===floors}));
    }
  }
  for(let level=first;level<floors;level++){
    currentLevel=level;local=[];const y=groundElevation+level*pitch,g=groupFor(level),prefix=`L${level}:`;
    const lr:LayoutRoom[]=[],lw:Wall[]=[],columnPositions=positions(level);
    const curtainFloor=orthogonalSupertall&&level>0;
    const levelWidth=xs[countAt(level)];
    const room=(id:string,name:string,r:Rect,role:string,unit=id)=>{
      const clearRect={x0:r.x0+c/2,x1:r.x1-c/2,z0:r.z0+c/2,z1:r.z1-c/2};
      lr.push({...r,id:prefix+id,name,role,unit,corridor:role==="hall"||role==="core",color:role==="hall"?"#d7b56d":role==="bath"?"#73adb9":"#adc6b5",clear:clearRect,area:(clearRect.x1-clearRect.x0)*(clearRect.z1-clearRect.z0)/1e6});
    };
    if(industrial){
      room("workshop",level<0?"Skladište":"Proizvodnja / skladište",{x0:6000,x1:width,z0:0,z1:depth},"work");
      room("office","Uprava",{x0:0,x1:6000,z0:0,z1:6000},"office");
      room("service","Sanitarije / garderoba",{x0:0,x1:6000,z0:6000,z1:12000},"bath");
      room("hall","Ulazni hol",{x0:0,x1:6000,z0:12000,z1:depth},"hall");
    }else if(shaped){
      for(const j of [1,3])room("hall-"+j,"Glavni hodnik",{x0:0,x1:width,z0:ys[j],z1:ys[j+1]},"hall");
      for(const j of [0,2,4])for(let i=0;i<cols;i++){
        if(!active(level,i,j))continue;
        const r={x0:xs[i],x1:xs[i+1],z0:ys[j],z1:ys[j+1]};
        const core=coreIndices.indexOf(i);
        if(j===2&&core>=0){
          const bounds=coreBounds[core];
          room("core"+i,"Stepenišni hol + lift",bounds,"core");
          if(form==="ring")room("court-hall-"+i,"Galerija uz dvorište",
            i===0?{...r,x0:bounds.x1}:{...r,x1:bounds.x0},"hall");
        }else if(i===centerBay){
          room("cross-"+j,level===0&&j===0?"Ulazni hol":"Poprečni hodnik",r,"hall");
        }else{
          room("space"+j+"-"+i,level<0?"Tehnička prostorija":"Sala / radni prostor",r,"office");
        }
      }
    }else if(deep){
      const bay=centerBay;
      for(const j of [1,4])room("hall-"+j,"Glavni hodnik",{x0:0,x1:width,z0:ys[j],z1:ys[j+1]},"hall");
      for(const [from,to] of [[0,1],[2,4],[5,6]])if(active(level,bay,from))
        room("cross-"+from,level===0&&from!==2?"Ulazni hol":"Poprečni hodnik",
          {x0:xs[bay],x1:xs[bay+1],z0:ys[from],z1:ys[to]},"hall");
      for(const j of [0,2,3,5])for(let i=0;i<cols;i++){
        if(i===bay||!active(level,i,j))continue;
        const r={x0:xs[i],x1:xs[i+1],z0:ys[j],z1:ys[j+1]};
        if(j===2&&coreIndices.includes(i))room("core"+i,"Stepenišni hol + lift",r,"core");
        else room("space"+j+"-"+i,
          level<0?"Tehnička prostorija":j===0||j===5?"Kancelarija":"Sala / tehnički prostor",r,"office");
      }
    }else{
      room("hall",level===0?"Ulazni hol i hodnik":"Zajednički hodnik",{x0:0,x1:levelWidth,z0:ys[1],z1:ys[2]},"hall");
      for(let side=0;side<2;side++)for(let i=0;i<xs.length-1;i++){
        if(!active(level,i,side?2:0))continue;
        const r={x0:xs[i],x1:xs[i+1],z0:side?ys[2]:0,z1:side?depth:ys[1]},id=`${side}-${i}`;
        if(side&&coreIndices.includes(i)){room("core"+i,"Stepenišni hol + lift",r,"core");continue;}
        if(streetLobby&&level===0&&!side&&i===streetBay){
          room("space"+id,f.id==="hotel"?"Recepcija":"Ulazni hol",r,"office");continue;
        }
        if(residential&&level>=0){
          const entranceDepth=1900+((seed+level+i)%3)*100;
          const split=side?r.z0+entranceDepth:r.z1-entranceDepth,cut=r.x0+2100+((seed+i)%2)*100,unit="stan"+id;
          const edge={...r,z0:side?r.z0:split,z1:side?split:r.z1};
          room(unit+":main",`${f.id==="hotel"?"Apartman":"Stan"} ${side*(xs.length-1)+i+1} · dnevna / spavaća`,{...r,z0:side?split:r.z0,z1:side?r.z1:split},"main",unit);
          room(unit+":bath",`${f.id==="hotel"?"Apartman":"Stan"} ${side*(xs.length-1)+i+1} · kupatilo`,{...edge,x1:cut},"bath",unit);
          room(unit+":entry",`${f.id==="hotel"?"Apartman":"Stan"} ${side*(xs.length-1)+i+1} · ulaz / kuhinja`,{...edge,x0:cut},"entry",unit);
        }else room("space"+id,level<0?`Tehnička prostorija ${id}`:civic&&!side&&i===centerBay?(f.id==="assembly"?"Plenarna sala":f.id==="university"?"Aula / amfiteatar":f.id==="palace"?"Svečana sala":"Gledalište i scena"):civic?`Foaje / prateća sala ${id}`:i%2?`Kancelarije ${id}`:`Sala / radni prostor ${id}`,r,"office");
      }
    }
    // Unique wall graph from rectangular room boundaries, split at all junctions.
    for(const a of ["x","z"] as const){
      const along=a==="x",ats=[...new Set(lr.flatMap(r=>along?[r.z0,r.z1]:[r.x0,r.x1]))].sort((a,b)=>a-b);
      for(const at of ats){
        const touching=lr.filter(r=>along?r.z0===at||r.z1===at:r.x0===at||r.x1===at);
        const cuts=[...new Set(touching.flatMap(r=>along?[r.x0,r.x1]:[r.z0,r.z1]))].sort((a,b)=>a-b);
        for(let k=0;k<cuts.length-1;k++){
          const start=cuts[k],end=cuts[k+1],u=mid(start,end),adj=touching.filter(r=>along?u>r.x0&&u<r.x1:u>r.z0&&u<r.z1);
          if(!adj.length)continue;
          const exterior=adj.length===1,frame=exterior||(along?ys:xs).includes(at);
          const w:Wall={id:prefix+`w${lw.length}`,axis:a,at,start,end,thickness:frame?c:f.partition,exterior,onFrame:frame,rooms:adj.map(r=>r.id),openings:[]};
          if(curtainFloor&&exterior)w.curtain=true;
          const structuralCuts=columnPositions.filter(([x,z])=>Math.abs((along?z:x)-at)<c/2+w.thickness/2-.1).map(([x,z])=>({u0:(along?x:z)-c/2,u1:(along?x:z)+c/2,v0:0,v1:1}));
          const segments=wallCells(start+w.thickness/2+80,end-w.thickness/2-80,1,structuralCuts).sort((a,b)=>(b.u1-b.u0)-(a.u1-a.u0));
          const free=segments[0];
          const linked=adj.length===2&&(industrial||adj.some(r=>r.role==="core")&&(!multiHall||adj.some(r=>r.role==="hall"))||
            (adj.some(r=>r.role==="hall")&&adj.some(r=>["entry","office"].includes(r.role)))||
            (multiHall&&adj.every(r=>r.role==="hall"))||
            (adj[0].unit===adj[1].unit&&adj.some(r=>r.role==="entry")));
          const balconyDoor=residential&&level>0&&exterior&&a==="x"&&at===depth&&adj[0].role==="main";
          const courtEntry=courtDoor&&level===0&&a==="x"&&at===ys[1]&&
            start<=xs[centerBay]&&end>=xs[centerBay+1];
          const shapedEntrance=shaped&&level===0&&(
            along&&at===0&&adj[0].id===prefix+"cross-0"||
            !along&&(at===0||at===levelWidth)&&adj[0].id===prefix+"hall-1"||
            form==="ring"&&along&&(at===ys[2]||at===ys[3])&&start<=xs[centerBay]&&end>=xs[centerBay+1]);
          const entrance=(civic||streetLobby)&&exterior&&a==="x"&&at===0&&
            adj[0].id===prefix+`space0-${civic?centerBay:streetBay}`&&level===0||
            exterior&&adj[0].role==="hall"&&(shaped?shapedEntrance:courtEntry||deep&&level===0&&a==="x"&&(at===0||at===depth)||a==="z"&&(at===levelWidth||at===0)&&
              (level===0||form==="stepped"&&at===levelWidth&&countAt(level)<countAt(level-1)));
          if(free){
            const available=free.u1-free.u0;
            const passage=linked&&(adj.some(r=>r.role==="core")||multiHall&&adj.every(r=>r.role==="hall")),door=linked||entrance||balconyDoor;
            const gate=industrial&&exterior&&a==="z"&&at===width&&level===0;
            const glazing=exterior&&!curtainFloor&&level>=0&&(adj[0].role!=="core"||tower)&&adj[0].role!=="bath";
            const head=urban?(residential?2300:Math.min(2800,clear-150)):0;
            const ow=gate?Math.min(4200,available):door?(passage?available:balconyDoor&&urban?Math.min(2400,available):entrance&&urban?Math.min(orthogonalSupertall?2400:1800,available):civic&&entrance?Math.min(2600,available):1100):Math.min(civic?1800:industrial?3000:residential?1800:available-100,available);
            if((door||glazing||gate)&&ow>=900){
              const height=gate?4200:door?(passage?clear:urban&&exterior?head:civic&&entrance?2800:2200):civic?2600:industrial?1500:residential?1400:urban?head-150:clear-300;
              const sill=door||gate?0:civic?1000:industrial?3500:residential?900:150;
              const o={id:w.id+":opening",wallId:w.id,type:(passage||gate?"passage":door?"door":"window") as "door"|"window"|"passage",offset:mid(free.u0,free.u1)-ow/2,width:ow,height,sill,connects:exterior?[adj[0].id,balconyDoor?prefix+"balcony"+start:"outside"]:adj.map(r=>r.id),glazed:balconyDoor||urban&&entrance&&f.id!=="residential",fixed:!door&&!residential,baseY:y/1000,level};
              w.openings.push(shaped&&o.type==="window"?{...o,maxPaneWidth:3200}:o);
              if(civic&&exterior&&level>=0&&o.type==="window") {
                const count=Math.max(1,Math.floor(available/3000)),spacing=available/count,ww=Math.min(1800,spacing-700);
                w.openings=Array.from({length:count},(_,i)=>({...o,id:o.id+":"+i,width:ww,offset:free.u0+(i+.5)*spacing-ww/2}));
              }
            }
          }
          lw.push(w);
        }
      }
    }
    for(const r of lr){
      const edge=(axis:"x"|"z",at:number,start:number,end:number)=>Math.max(0,...lw.filter(w=>w.axis===axis&&w.at===at&&overlap(w.start,w.end,start,end)).map(w=>w.thickness/2));
      r.clear={x0:r.x0+edge("z",r.x0,r.z0,r.z1),x1:r.x1-edge("z",r.x1,r.z0,r.z1),z0:r.z0+edge("x",r.z0,r.x0,r.x1),z1:r.z1-edge("x",r.z1,r.x0,r.x1)};
      r.area=(r.clear.x1-r.clear.x0)*(r.clear.z1-r.clear.z0)/1e6;
      for(const [x,z] of columnPositions)r.area-=Math.max(0,Math.min(r.clear.x1,x+c/2)-Math.max(r.clear.x0,x-c/2))*Math.max(0,Math.min(r.clear.z1,z+c/2)-Math.max(r.clear.z0,z-c/2))/1e6;
    }
    for(const [i,[x,z]] of columnPositions.entries())cube(prefix+"column"+i,"column",x,z,c,c,y,y+clear,g);
    for(const w of lw){
      if(curtainFloor&&w.exterior)continue;
      const along=w.axis==="x";
      const cuts=w.openings.map(o=>({u0:o.offset,u1:o.offset+o.width,v0:o.sill,v1:o.sill+o.height}));
      for(const [x,z] of columnPositions)if(Math.abs((along?z:x)-w.at)<c/2+w.thickness/2-.1)cuts.push({u0:(along?x:z)-c/2,u1:(along?x:z)+c/2,v0:0,v1:clear});
      // The exterior shell owns a T-junction with an interior partition.
      // Otherwise a short partition end replaces half of the facade thickness,
      // exposing its white end cap and leaving an illuminated vertical recess.
      // X wins only between walls of the same exterior/interior class.
      const a=w.start,b=w.end;
      for(const v of lw.filter(v=>v.axis!==w.axis&&w.at>=v.start&&w.at<=v.end&&
        (v.exterior&&!w.exterior||v.exterior===w.exterior&&v.axis==="x")))
        cuts.push({u0:v.at-v.thickness/2,u1:v.at+v.thickness/2,v0:0,v1:clear});
      if(b<=a)continue;
      const hidden=w.exterior&&(along?w.at===depth:w.at===width);
      const rect=(u0:number,u1:number):Rect=>along?{x0:u0,x1:u1,z0:w.at-w.thickness/2,z1:w.at+w.thickness/2}:{x0:w.at-w.thickness/2,x1:w.at+w.thickness/2,z0:u0,z1:u1};
      wallCells(a,b,clear,cuts).forEach((cell,j)=>add(w.id+":solid"+j,"wall",rect(cell.u0,cell.u1),y+cell.v0,y+cell.v1,g,{wallId:w.id,cutawayHidden:hidden,variant:level%2===0?0:1}));
      for(const o of w.openings){
        if(o.type==="passage")continue;
        for(const [j,u] of [o.offset,o.offset+o.width-50].entries())add(o.id+":jamb"+j,"frame",rect(u,u+50),y+o.sill,y+o.sill+o.height,g,{openingId:o.id,cutawayHidden:hidden});
        add(o.id+":head","frame",rect(o.offset+50,o.offset+o.width-50),y+o.sill+o.height-50,y+o.sill+o.height,g,{openingId:o.id,cutawayHidden:hidden});
        if(o.type==="window")add(o.id+":sill","frame",rect(o.offset+50,o.offset+o.width-50),y+o.sill,y+o.sill+50,g,{openingId:o.id,cutawayHidden:hidden});
      }
    }
    const emitLift=(i:number,shaft:Rect)=>{
      // Shaft perimeter with an actual landing doorway on the corridor face.
      const t=150;
      add(prefix+`lift${i}:left`,"wall",{...shaft,x1:shaft.x0+t},y,y+clear,g);
      add(prefix+`lift${i}:right`,"wall",{...shaft,x0:shaft.x1-t},y,y+clear,g);
      add(prefix+`lift${i}:back`,"wall",{...shaft,x0:shaft.x0+t,x1:shaft.x1-t,z0:shaft.z1-t},y,y+clear,g);
      const doorX=mid(shaft.x0,shaft.x1),front={x0:shaft.x0+t,x1:shaft.x1-t,z0:shaft.z0,z1:shaft.z0+t};
      wallCells(front.x0,front.x1,clear,[{u0:doorX-550,u1:doorX+550,v0:0,v1:2200}]).forEach((cell,j)=>add(prefix+`lift${i}:front${j}`,"wall",{...front,x0:cell.u0,x1:cell.u1},y+cell.v0,y+cell.v1,g));
      cube(prefix+`lift${i}:door-left`,"frame",doorX-270,shaft.z0+75,530,60,y,y+2190,g);
      cube(prefix+`lift${i}:door-right`,"frame",doorX+270,shaft.z0+75,530,60,y,y+2190,g);
      if(level===0)add(prefix+`lift${i}:cabin-floor`,"floor",{x0:shaft.x0+t,x1:shaft.x1-t,z0:shaft.z0+t,z1:shaft.z1-t},y-120,y,g);
    };
    for(const [i,h] of holes.entries()){
      coreShafts[i].forEach((shaft,j)=>emitLift(orthogonalSupertall?i*2+j:i,shaft));
      if(level<floors-1){
        for(let step=0;step<steps-1;step++){
          const h1=pitch*(step+1)/(2*steps),h2=pitch*(steps+step+1)/(2*steps);
          add(prefix+`stair${i}:out${step}`,"stairs",{x0:h.x1-(step+1)*going,x1:h.x1-step*going,z0:h.z0,z1:h.z0+flight},y+h1-70,y+h1,g);
          add(prefix+`stair${i}:back${step}`,"stairs",{x0:h.x0+landing+step*going,x1:h.x0+landing+(step+1)*going,z0:h.z1-flight,z1:h.z1},y+h2-70,y+h2,g);
        }
        add(prefix+`stair${i}:landing`,"stairs",{...h,x1:h.x0+landing},y+pitch/2-150,y+pitch/2,g);
        circulation.push([prefix+"core"+coreIndices[i],`L${level+1}:core${coreIndices[i]}`]);
      }
      if(level>first){
        rail(prefix+`guard${i}:near`,{x0:h.x0,x1:h.x1,z0:h.z0-50,z1:h.z0},y,g);
        rail(prefix+`guard${i}:end`,{x0:h.x0-50,x1:h.x0,z0:h.z0-50,z1:h.z1},y,g);
        if(level===floors-1)rail(prefix+`guard${i}:lower`,{x0:h.x1,x1:h.x1+50,z0:h.z0-50,z1:h.z0+flight},y,g);
      }
      const core=lr.find(r=>r.id===prefix+"core"+coreIndices[i])!;
      const shaftArea=coreShafts[i].reduce((area,s)=>area+(s.x1-s.x0)*(s.z1-s.z0),0);
      core.area-=(shaftArea+(level>first?(h.x1-h.x0)*(h.z1-h.z0):0))/1e6;
    }
    if(residential&&level>0)for(let i=1;i<xs.length-1;i++){
      if(!active(level,i,2))continue;
      const r={x0:xs[i]+c/2,x1:xs[i+1]-c/2,z0:depth+c/2,z1:depth+c/2+(isUrban(f.id)?Math.min(1800,Math.max(1400,(xs[i+1]-xs[i]-c)*.32)):2000-c/2)};
      const id=prefix+"balcony"+i;
      add(id+":slab","floor",r,y-(isUrban(f.id)?180:f.slab),y,isUrban(f.id)?"terrace":g);
      rail(id+":outer",{...r,z0:r.z1-50},y,g);
      rail(id+":left",{...r,x1:r.x0+50,z1:r.z1-50},y,g);
      rail(id+":right",{...r,x0:r.x1-50,z1:r.z1-50},y,g);
      balconies.push({level,rect:r});
    }
    if(civic&&level>=0) {
      const auditorium=lr.find(r=>r.id===prefix+`space0-${centerBay}`);
      if(auditorium) {
        const r=auditorium.clear,stageDepth=3300;
        add(prefix+"auditorium:stage","floor",{x0:r.x0+1000,x1:r.x1-1000,z0:r.z1-stageDepth,z1:r.z1-1500},y,y+500,g,{tint:"#7d5041"});
        for(let step=0;step<3;step++)add(prefix+`auditorium:step${step}`,"stairs",{x0:mid(r.x0,r.x1)-600,x1:mid(r.x0,r.x1)+600,z0:r.z1-stageDepth-900+step*300,z1:r.z1-stageDepth-600+step*300},y+(step+1)*500/3-70,y+(step+1)*500/3,g);
        for(let rowIndex=0,z=r.z0+2500;z<r.z1-stageDepth-1800;z+=1000,rowIndex++)for(let col=0,x=r.x0+1500;x<r.x1-1500;x+=750,col++) {
          if(Math.abs(x-mid(r.x0,r.x1))<1000)continue;
          const seat={x0:x-250,x1:x+250,z0:z-250,z1:z+250},tint=f.id==="assembly"?"#587d7c":f.id==="opera"?"#9c4251":"#a2684c";
          add(prefix+`seat:${rowIndex}:${col}:base`,"floor",seat,y+350,y+470,g,{tint});
          add(prefix+`seat:${rowIndex}:${col}:back`,"wall",{...seat,z1:seat.z0+80},y+470,y+1000,g,{tint});
        }
      }
    }
    if(f.id==="hotel"&&level===0)cube(prefix+"reception","wall",levelWidth/2,ys[1]+c/2+300,2800,500,y,y+1050,g,{tint:"#93765a"});
    const floorParts=parts.filter(p=>p.level===level&&(p.kind==="floor"||p.kind==="beam"||p.kind==="joint"));
    const model:BuildingModel={presetId:preset,seed,width,depth,axesX:xs,axesZ:ys,rooms:lr,walls:lw,openings:lw.flatMap(w=>w.openings),
      parts:[...local,...floorParts].map(p=>({...p,center:[p.center[0],p.center[1]-y/1000+.35,p.center[2]] as Vec3}))};
    storeys.push({name:level<0?`Podrum ${-level}`:level===0?"Prizemlje":`${level}. sprat`,elevation:level*pitch,model});
    rooms.push(...lr);walls.push(...lw);local=null;
  }
  // Roof cap/parapet, root and site share the same finished-floor datum.
  currentLevel=undefined;const roofY=groundElevation+floors*pitch;
  if(!industrial)for(let level=1;level<=floors;level++) {
    const y=groundElevation+level*pitch,roof=level===floors;
    const exposed=(i:number,j:number)=>deckActive(level,i,j)&&(roof||!active(level,i,j));
    const edges:{a:number[];b:number[]}[]=[];
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)if(exposed(i,j)) {
      if(!deckActive(level,i,j-1))edges.push({a:[xs[i],ys[j]],b:[xs[i+1],ys[j]]});
      if(!deckActive(level,i,j+1))edges.push({a:[xs[i],ys[j+1]],b:[xs[i+1],ys[j+1]]});
      if(!deckActive(level,i-1,j))edges.push({a:[xs[i],ys[j]],b:[xs[i],ys[j+1]]});
      if(!deckActive(level,i+1,j))edges.push({a:[xs[i+1],ys[j]],b:[xs[i+1],ys[j+1]]});
      if(!roof)balconies.push({level,rect:{x0:xs[i]+c/2,x1:xs[i+1]-c/2,z0:ys[j]+c/2,z1:ys[j+1]-c/2}});
    }
    const nodes=new Map(edges.flatMap(e=>[e.a,e.b]).map(p=>[p.join(":"),p]));
    const t=roof?c:60,g:PartGroup=roof?"roof":"upper",kind:PartKind=roof?"wall":"railing";
    currentLevel=roof?undefined:level;
    const occupied=(p:number[])=>!roof&&positions(level).some(([x,z])=>x===p[0]&&z===p[1]);
    for(const [key,[x,z]] of nodes)if(!occupied([x,z]))cube(`parapet:${level}:node:${key}`,kind,x,z,t,t,y,y+1000,g);
    edges.forEach(({a,b},i)=>{const ta=occupied(a)?c:t,tb=occupied(b)?c:t;add(`parapet:${level}:edge:${i}`,kind,{x0:Math.min(a[0],b[0])+(a[0]===b[0]?-t/2:ta/2),x1:Math.max(a[0],b[0])+(a[0]===b[0]?t/2:-tb/2),z0:Math.min(a[1],b[1])+(a[1]===b[1]?-t/2:ta/2),z1:Math.max(a[1],b[1])+(a[1]===b[1]?t/2:-tb/2)},y,y+1000,g);});
  }
  currentLevel=undefined;
  let crownHeight=0;
  if(civic) {
    const a=xs[centerBay]+c/2,b=xs[centerBay+1]-c/2,z0=1000,z1=ys[1]-1000;
    if(f.id==="opera") {
      crownHeight=2600;const rise=2500,slope=rise/((b-a)/2);
      for(const [i,z] of [z0,z1].entries())cube("civic-roof:gable"+i,"wall",mid(a,b),z,b-a,200,roofY,roofY+rise,"roof",{shape:"gable",tint:"#b2c3bb"});
      for(const [i,x0,x1] of [[0,a,mid(a,b)],[1,mid(a,b),b]])add("civic-roof:fold"+i,"roofing",{x0,x1,z0:z0-100,z1:z1+100},roofY+rise/2,roofY+rise/2+100,"roof",{shearYx:i?-slope:slope,tint:"#77958e"});
    } else if(f.id==="theater") {
      crownHeight=3000;
      add("civic-roof:fly-tower","wall",{x0:a+1000,x1:b-1000,z0:ys[1]-4200,z1:ys[1]-800},roofY,roofY+2800,"roof",{tint:"#b88e73"});
      add("civic-roof:fly-cap","roofing",{x0:a+1000,x1:b-1000,z0:ys[1]-4200,z1:ys[1]-800},roofY+2800,roofY+3000,"roof");
    } else {
      crownHeight=4200;
      cube("civic-roof:cupola","wall",mid(a,b),ys[1]/2,7200,7200,roofY,roofY+4000,"roof",{shape:"hexTaper",tint:"#93a89d"});
      cube("civic-roof:cap","roofing",mid(a,b),ys[1]/2,3200,3200,roofY+4000,roofY+4200,"roof",{shape:"hexSolid",tint:"#738e83"});
    }
  }
  if(civic) {
    const a=xs[centerBay]+c/2,b=xs[centerBay+1]-c/2,cy=groundElevation+pitch-600;
    if(!settings.yard){add("portico:root","foundation",{x0:a-100,x1:b+100,z0:-3550,z1:-c/2},minY,groundElevation-180,"foundation");add("portico:paving","paving",{x0:a-100,x1:b+100,z0:-3550,z1:-c/2},groundElevation-180,groundElevation,"yard");}
    for(let i=0;i<6;i++){const x=a+300+i*(b-a-600)/5;cube("portico:column"+i,"column",x,-1000,350,350,groundElevation,cy,"ground",{level:0,tint:"#d7cfb9"});}
    add("portico:beam","beam",{x0:a,x1:b,z0:-1250,z1:-750},cy,cy+350,"ground",{level:0});
    add("portico:canopy","roofing",{x0:a-100,x1:b+100,z0:-3550,z1:-c/2},cy+350,cy+500,"ground",{level:0,tint:f.id==="opera"?"#77958e":"#b8ac95"});
  }
  add("foundation:raft","foundation",footprint,minY,minY+400,"foundation");
  for(const z of [0,depth])cube("foundation:x"+z,"foundation",width/2,z,width+c,c,minY+400,baseY-c,"foundation");
  for(const x of [0,width])cube("foundation:z"+x,"foundation",x,depth/2,c,depth-c,minY+400,baseY-c,"foundation");
  for(const [i,[x,z]] of columnPositions.entries())if(x>0&&x<width&&z>0&&z<depth)cube("foundation:pier"+i,"foundation",x,z,c,c,minY+400,baseY-c,"foundation");
  const apron:Rect[]=settings.yard?[
    {...bounds,z1:footprint.z0},{...bounds,z0:footprint.z1},
    {x0:bounds.x0,x1:footprint.x0,z0:footprint.z0,z1:footprint.z1},
    {x0:footprint.x1,x1:bounds.x1,z0:footprint.z0,z1:footprint.z1}]:[];
  const yardBase=Math.min(minY,terrainMin-300);
  apron.forEach((r,i)=>{add("yard:base"+i,"foundation",r,yardBase,groundElevation-180,"yard");add("yard:slab"+i,"paving",r,groundElevation-180,groundElevation,"yard");});
  if(form==="ring"){
    const r={x0:xs[1]+c/2,x1:xs[cols-1]-c/2,z0:ys[2]+c/2,z1:ys[3]-c/2};
    add("courtyard:base","foundation",r,minY+400,groundElevation-180,"foundation");
    add("courtyard:slab","paving",r,groundElevation-180,groundElevation,"yard");
  }else if(form==="cross"){
    const sides=[[footprint.x0,xs[1]-c/2],[xs[cols-1]+c/2,footprint.x1]];
    const ends=[[footprint.z0,ys[1]-c/2],[ys[rows-1]+c/2,footprint.z1]];
    let court=0;
    for(const [x0,x1] of sides)for(const [z0,z1] of ends){
      add("forecourt:slab"+court++,"paving",{x0,x1,z0,z1},groundElevation-180,groundElevation,"yard");
    }
  }
  // External entrance stair meets the actual grade, on the corridor's right end.
  const entranceZ=industrial?mid(12000,depth):mid(ys[1],ys[2]);
  const siteCuts=[footprint,...apron,...(civic&&!settings.yard?[{x0:xs[centerBay]+c/2-100,x1:xs[centerBay+1]-c/2+100,z0:-3550,z1:-c/2}]:[])],ends:number[]=[];
  for(const direction of (industrial?[-1]:[-1,1])) {
    const edge=direction<0?(settings.yard?bounds.x0:footprint.x0):(settings.yard?bounds.x1:footprint.x1);
    const count=Math.max(1,Math.ceil((groundElevation-terrainHeight(edge,width,settings.slope))/(170-direction*settings.slope/100*300)));
    const end=edge+direction*count*300,rise=(groundElevation-terrainHeight(end,width,settings.slope))/count;ends.push(end);
    for(let i=0;i<count;i++){
      const r={x0:Math.min(edge+direction*i*300,edge+direction*(i+1)*300),x1:Math.max(edge+direction*i*300,edge+direction*(i+1)*300),z0:entranceZ-650,z1:entranceZ+650};siteCuts.push(r);
      add(`entrance:${direction}:step${i}`,"stairs",r,Math.min(yardBase,terrainHeight(end,width,settings.slope)-300),groundElevation-(i+1)*rise,"yard");
    }
    if(settings.yard)for(const [i,z0,z1] of [[0,bounds.z0+30,entranceZ-700],[1,entranceZ+700,bounds.z1-30]])rail(`yard:guard-open${direction}:${i}`,{x0:edge-30,x1:edge+30,z0,z1},groundElevation,"yard");
  }
  const frontEntrance=civic||shaped,frontX=mid(xs[centerBay],xs[centerBay+1]),frontHalf=civic?2400:1300;
  if(frontEntrance) {
    const edge=settings.yard?bounds.z0:civic?-3550:footprint.z0,count=Math.max(1,Math.ceil((groundElevation-terrainHeight(frontX,width,settings.slope))/170)),rise=(groundElevation-terrainHeight(frontX,width,settings.slope))/count;
    for(let i=0;i<count;i++) {
      const r={x0:frontX-frontHalf,x1:frontX+frontHalf,z0:edge-(i+1)*300,z1:edge-i*300};siteCuts.push(r);
      add(`entrance:front:${i}`,"stairs",r,Math.min(yardBase,terrainHeight(frontX,width,settings.slope)-300),groundElevation-(i+1)*rise,"yard");
    }
  }
  if(settings.yard)for(const z of [bounds.z0,bounds.z1]) {
    const segments=frontEntrance&&z===bounds.z0?[[bounds.x0,frontX-frontHalf-50],[frontX+frontHalf+50,bounds.x1]]:[[bounds.x0,bounds.x1]];
    segments.forEach(([x0,x1],i)=>rail(`yard:guard-x${z}:${i}`,{x0,x1,z0:z-30,z1:z+30},groundElevation,"yard"));
  }
  const tx=[Math.min(bounds.x0,...ends)-2500,...new Set(siteCuts.flatMap(r=>[r.x0,r.x1])),Math.max(bounds.x1,...ends)+2500].sort((a,b)=>a-b);
  let tile=0;
  for(let i=0;i<tx.length-1;i++){
    const z0=Math.min(bounds.z0,...siteCuts.map(r=>r.z0))-2500,z1=bounds.z1+2500;
    wallCells(tx[i],tx[i+1],z1-z0,siteCuts.map(r=>({u0:r.x0,u1:r.x1,v0:r.z0-z0,v1:r.z1-z0}))).forEach(cell=>{
      const r={x0:cell.u0,x1:cell.u1,z0:z0+cell.v0,z1:z0+cell.v1},top=terrainHeight(mid(r.x0,r.x1),width,settings.slope),hidden=mid(r.x0,r.x1)>width/2&&mid(r.z0,r.z1)>depth/2;
      add("terrain:soil"+tile,"terrain",r,top-4500,top-20,"terrain",{shearYx:-settings.slope/100,soilSectionHidden:hidden});
      add("terrain:surface"+tile++,"terrain",r,top-20,top,"terrain",{variant:1,shearYx:-settings.slope/100,soilSectionHidden:hidden});
    });
  }
  const model:SiteModel={presetId:preset,seed,width,depth,axesX:xs,axesZ:ys,rooms,walls,openings:walls.flatMap(w=>w.openings),parts,storeys,
    height:roofY+Math.max(crownHeight,industrial?0:1000),minY,groundElevation,terrainMin,terrainMax,footprint,apron,
    stairOpening:holes[0]??{x0:0,x1:0,z0:0,z1:0},stairOpenings:holes,shafts,balconies,massing,
    terrace:{x0:0,x1:0,z0:0,z1:0},circulation,family:f.id,floorCount:floors,profile:{pitch,frame:c,slab:f.slab,partition:f.partition},
    settings:{...settings,family:f.id,floors,form,institutionStyle:civic?style:undefined,attic:false}};
  if(orthogonalSupertall){
    seatDomesticJoinery(model);addExteriorThresholds(model);dressOrthogonalSupertall(model);
  }else if(isUrban(f.id)){seatDomesticJoinery(model);addExteriorThresholds(model);finishUrbanDetails(model);}
  if((isUrban(f.id)||f.id==="hotel")&&(settings.storefronts??f.id==="tower"))dressStorefronts(model);
  if(isUrban(f.id)||f.id==="hotel")dressUrbanFacade(model);
  return civic?dressInstitution(model):model;
}
