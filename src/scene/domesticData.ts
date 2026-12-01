import {generateSite,type SiteModel,type SiteSettings} from './siteData.ts';
import {addHouseTerraces} from './houseTerraces.ts';
import {addRoofDrainage} from './roofDetails.ts';
import {finishDomesticExterior} from './domesticExterior.ts';
import {seatDomesticJoinery} from './joineryMount.ts';
import {addExteriorThresholds} from './thresholds.ts';
import {familyProfile} from './families.ts';
import {wallCells,type BuildingPart,type Vec3,type Wall,type Room} from './buildingData.ts';

/** Change the number of occupied floors while preserving the shared deck and stairs. */
export function generateDomestic(preset:string,seed:number,settings:SiteSettings):SiteModel {
  const family=settings.family??'house',f=familyProfile(family),floors=settings.floors??f.floors;
  if(family==='house'&&settings.roomColumns!==-1) {
    const columns=settings.roomColumns||[2,3,4,6][seed%4],rows=settings.roomRows||[2,4][Math.floor(seed/4)%2];
    if(!Number.isInteger(columns)||columns<2||columns>6||![2,4].includes(rows))throw new Error('Osnova kuće koristi 2–6 kolona i 2 ili 4 reda prostorija.');
    settings={...settings,roomColumns:columns,roomRows:rows};
  }
  const m=generateSite(family==='hut'?'compact':preset,seed,settings),pitch=3000,delta=(floors-2)*pitch/1000;
  const upper=m.storeys.find(s=>s.elevation===pitch)!;
  const topGroups=['roof','attic','atticDeck','atticStairs'];
  const move=(p:BuildingPart,dy:number,id=p.id):BuildingPart=>({...p,id,center:[p.center[0],p.center[1]+dy,p.center[2]]});
  const original=[...m.parts];
  if(floors===1) {
    m.parts=m.parts.filter(p=>!['upper','middle','terrace','stairs'].includes(p.group??''));
    m.rooms=m.rooms.filter(r=>!r.id.startsWith('L1:'));m.walls=m.walls.filter(w=>!w.id.startsWith('L1:'));
    m.storeys=m.storeys.filter(s=>s.elevation!==pitch);
    m.circulation=m.circulation.filter(pair=>!pair.includes('L0:foyer')||pair.includes('B:foyer')).map(pair=>pair.map(id=>id==='L1:foyer'?'L0:foyer':id) as [string,string]);
  }
  if(floors===3) {
    const rename=(id:string)=>id.replace(/^L1:/,'L2:');
    m.parts.push(...original.filter(p=>['upper','middle','stairs','terrace'].includes(p.group??'')).map(p=>({...move(p,3,'extra:'+p.id),wallId:p.wallId?rename(p.wallId):undefined,openingId:p.openingId?rename(p.openingId):undefined,group:p.group==='middle'?'upper':p.group})));
    m.rooms.push(...m.rooms.filter(r=>r.id.startsWith('L1:')).map(r=>({...r,id:rename(r.id),name:r.name.replace('S ·','2 ·')})));
    m.walls.push(...m.walls.filter(w=>w.id.startsWith('L1:')).map(w=>({...w,id:rename(w.id),rooms:w.rooms.map(rename),openings:w.openings.map(o=>({...o,id:rename(o.id),wallId:rename(o.wallId),connects:o.connects.map(rename)}))})));
    m.storeys.push({...upper,name:'2. sprat',elevation:6000});
    m.circulation=m.circulation.map(pair=>pair.map(id=>id==='L1:foyer'&&pair.includes('A:loft')?'L2:foyer':id) as [string,string]);
    m.circulation.push(['L1:foyer','L2:foyer']);
    // A continuous stair has no guard across its outgoing flight.
    m.parts=m.parts.filter(p=>!p.id.startsWith('stair-guard-end'));
  }
  m.parts=m.parts.map(p=>topGroups.includes(p.group??'')?move(p,delta):p);
  const attic=m.storeys.find(s=>s.name==='Potkrovlje');if(attic)attic.elevation=floors*pitch;
  m.height+=delta*1000;
  m.family=family;m.floorCount=floors;m.profile={pitch,frame:f.frame,slab:f.slab,partition:f.partition};
  for(const p of m.parts) {
    if(['terrain','foundation','yard'].includes(p.group??''))continue;
    p.level=p.group==='basement'?-1:topGroups.includes(p.group??'')?floors:Math.max(0,Math.min(floors-1,Math.floor((p.center[1]*1000-m.groundElevation+f.frame/2)/pitch)));
  }
  for(const w of m.walls)for(const o of w.openings) {
    const level=w.id.startsWith('A:')?floors:w.id.startsWith('B:')?-1:Number(w.id.match(/^L(\d):/)?.[1]??0);
    o.level=level;o.baseY=(m.groundElevation+level*pitch)/1000;
  }
  // A roof remains when the habitable loft is disabled.
  if(!settings.attic)addLowRoof(m,family==='rural'?500:900);
  const form=settings.form==='auto'?(['rectangle','l','u','wide'] as const)[seed%4]:(settings.form??'rectangle');
  m.settings={...settings,form};
  if(form!=='rectangle') {
    addWing(m,0,m.axesX[1],3400,'west');
    if(form==='u'||form==='wide')addWing(m,m.axesX[1],m.width,form==='wide'?3400:2400,'east');
  }
  if(family==='house')addHouseTerraces(m);
  if(family!=='house') {
    dressRural(m,family);
  }
  addRoofDrainage(m);
  finishDomesticExterior(m);
  m.openings=m.walls.flatMap(w=>w.openings);
  seatDomesticJoinery(m);
  addExteriorThresholds(m);
  m.storeys.sort((a,b)=>a.elevation-b.elevation);
  return m;
}

function box(m:SiteModel,id:string,kind:BuildingPart['kind'],size:Vec3,center:Vec3,extra:Partial<BuildingPart>={}) {
  const p:BuildingPart={id,kind,size:size.map(v=>v/1000) as Vec3,center:[(center[0]-m.width/2)/1000,center[1]/1000,(center[2]-m.depth/2)/1000],variant:0,group:'ground',level:0,...extra};m.parts.push(p);return p;
}
function addLowRoof(m:SiteModel,rise:number) {
  const c=350,y=m.groundElevation+m.floorCount!*3000,slope=rise/((m.width+c)/2);
  for(const [i,z] of [0,m.depth].entries())box(m,'low-roof:gable'+i,'wall',[m.width+c,rise,c],[m.width/2,y+rise/2,z],{shape:'gable',group:'roof',level:m.floorCount});
  for(const [i,a,b] of [[0,-625,m.width/2],[1,m.width/2,m.width+625]]) {
    const x=(a+b)/2,under=y+rise-Math.abs(x-m.width/2)*slope;
    // Eaves are raised above the top deck even at their lowest tip.
    box(m,'low-roof:skin'+i,'roofing',[b-a,120,m.depth+1250],[x,under+180+60,m.depth/2],{shearYx:i?-slope:slope,group:'roof',level:m.floorCount});
    const count=Math.ceil((m.depth+1150)/900);
    for(let j=0;j<=count;j++)box(m,`low-roof:rafter-${i}-${j}`,'beam',[b-a,180,100],[x,under+90,-575+j*(m.depth+1150)/count],{shearYx:i?-slope:slope,group:'roof',level:m.floorCount,tint:'#8b7051'});
  }
  m.height=y+rise+300;
}

/** An occupied low wing, connected through a facade opening, with its own root. */
function addWing(m:SiteModel,x0:number,x1:number,length:number,label:string) {
  const c=350,y=m.groundElevation,h=2400,z0=-length,id='wing:'+label;
  // Keep a structural seam between adjacent wings, owned by the first wing.
  const left=label==='east'?x0+c/2:x0-c/2,right=x1+c/2;
  const footprint={x0:left,x1:right,z0:z0-c/2,z1:-c/2};
  // Remove paving and terrain inside the actual new occupied footprint.
  m.parts=m.parts.flatMap(p=>{
    if(!['yard','terrain'].includes(p.group??''))return [p];
    const r={x0:p.center[0]*1000+m.width/2-p.size[0]*500,x1:p.center[0]*1000+m.width/2+p.size[0]*500,z0:p.center[2]*1000+m.depth/2-p.size[2]*500,z1:p.center[2]*1000+m.depth/2+p.size[2]*500};
    return wallCells(r.x0,r.x1,r.z1-r.z0,[{u0:footprint.x0,u1:footprint.x1,v0:footprint.z0-r.z0,v1:footprint.z1-r.z0}]).map((cell,i)=>{
      const x=(cell.u0+cell.u1)/2,dx=(x-(r.x0+r.x1)/2)/1000;
      return {...p,id:p.id+':clip'+label+i,size:[(cell.u1-cell.u0)/1000,p.size[1],(cell.v1-cell.v0)/1000] as Vec3,center:[(x-m.width/2)/1000,p.center[1]+(p.shearYx??0)*dx,(r.z0+(cell.v0+cell.v1)/2-m.depth/2)/1000] as Vec3};
    });
  });
  const room:Room={id:id+':room',name:'Bočno krilo / dnevna soba',x0,x1,z0,z1:0,clear:{x0:x0+c/2,x1:x1-c/2,z0:z0+c/2,z1:-c/2},area:(x1-x0-c)*(length-c)/1e6,color:'#c9b292',corridor:false};
  m.rooms.push(room);
  const ground=m.storeys.find(s=>s.elevation===0)!;ground.model={...ground.model,rooms:[...ground.model.rooms,room],walls:[...ground.model.walls]};
  const source=m.walls.find(w=>w.id.startsWith('L0:')&&w.axis==='x'&&w.at===0&&w.openings.some(o=>o.offset>x0+c/2&&o.offset+o.width<x1-c/2));
  if(!source)throw new Error('Krilo nema slobodan pristup iz kuće.');
  const o=source.openings.find(o=>o.offset>x0+c/2&&o.offset+o.width<x1-c/2)!;
  // Rebuild just the source wall after turning its window into a real doorway.
  const cut={x0:o.offset,x1:o.offset+o.width,z0:-c/2,z1:c/2};
  m.parts=m.parts.flatMap(p=>{
    if(p.openingId===o.id)return [];
    if(p.wallId!==source.id||p.kind!=='wall')return [p];
    const a=p.center[0]*1000+m.width/2-p.size[0]*500,b=a+p.size[0]*1000,base=p.center[1]*1000-p.size[1]*500;
    return wallCells(a,b,p.size[1]*1000,[{u0:cut.x0,u1:cut.x1,v0:y-base,v1:y+2200-base}]).map((r,i)=>({...p,id:p.id+':door'+i,size:[(r.u1-r.u0)/1000,(r.v1-r.v0)/1000,p.size[2]] as Vec3,center:[((r.u0+r.u1)/2-m.width/2)/1000,(base+(r.v0+r.v1)/2)/1000,p.center[2]] as Vec3}));
  });
  o.type='passage';o.sill=0;o.height=2200;o.connects=[source.rooms[0],room.id];source.exterior=false;source.rooms.push(room.id);
  const add=(suffix:string,kind:BuildingPart['kind'],size:Vec3,center:Vec3,extra:Partial<BuildingPart>={})=>box(m,id+':'+suffix,kind,size,center,extra);
  add('root','foundation',[right-left,y-c-m.minY,length],[(left+right)/2,(y-c+m.minY)/2,-(length+c)/2],{group:'foundation',level:undefined});
  for(const x of (label==='east'?[x1]:[x0,x1])) {
    add('column'+x,'column',[c,h-c,c],[x,y+(h-c)/2,z0]);
    for(const top of [0,h])add(`node${x}:${top}`,'joint',[c,c,c],[x,y+top-c/2,z0]);
    for(const top of [0,h])add(`side-beam${x}:${top}`,'beam',[c,c,length-c],[x,y+top-c/2,-length/2]);
    const sideId=id+':side'+x;
    add('side'+x,'wall',[c,h-c,length-c],[x,y+(h-c)/2,-length/2],{wallId:sideId});
    m.walls.push({id:sideId,axis:'z',at:x,start:z0,end:0,thickness:c,onFrame:true,exterior:true,rooms:[room.id],openings:[]});
  }
  for(const top of [0,h])add('front-beam'+top,'beam',[x1-x0-c,c,c],[(x0+x1)/2,y+top-c/2,z0]);
  add('floor','floor',[x1-x0-c,c,length-c],[(x0+x1)/2,y-c/2,-length/2]);
  add('roof','roofing',[x1-x0-c,c,length-c],[(x0+x1)/2,y+h-c/2,-length/2]);
  const w:Wall={id:id+':front',axis:'x',at:z0,start:x0,end:x1,thickness:c,onFrame:true,exterior:true,rooms:[room.id],openings:[]};
  const ow=Math.min(1800,x1-x0-c-200),offset=(x0+x1-ow)/2;
  w.openings.push({id:w.id+':window',wallId:w.id,type:'window',offset,width:ow,height:1000,sill:850,connects:[],level:0,baseY:y/1000});
  wallCells(x0+c/2,x1-c/2,h-c,[{u0:offset,u1:offset+ow,v0:850,v1:1850}]).forEach((r,i)=>add('front'+i,'wall',[r.u1-r.u0,r.v1-r.v0,c],[(r.u0+r.u1)/2,y+(r.v0+r.v1)/2,z0],{wallId:w.id}));
  for(const [n,x,yy,sx,sy] of [[0,offset+25,1350,50,1000],[1,offset+ow-25,1350,50,1000],[2,offset+ow/2,875,ow-100,50],[3,offset+ow/2,1825,ow-100,50]])add('window-frame'+n,'frame',[sx,sy,c],[x,y+yy,z0],{openingId:w.openings[0].id});
  m.walls.push(w);ground.model.rooms=m.rooms.filter(r=>r.id.startsWith("L0:")||r.id.startsWith("wing:"));ground.model.walls=m.walls.filter(w=>w.id.startsWith("L0:")||w.id.startsWith("wing:"));ground.model.openings=ground.model.walls.flatMap(w=>w.openings);
  m.massing??=[{rect:{x0:0,x1:m.width,z0:0,z1:m.depth},bottom:y,top:y+m.floorCount!*3000+(m.settings.attic?2100:0)}];
  m.massing.push({rect:{x0,x1,z0,z1:0},bottom:y,top:y+h});
  m.footprint={...m.footprint,z0:Math.min(m.footprint.z0,footprint.z0)};
}

function dressRural(m:SiteModel,family:string) {
  const wood=family==='logCabin',hut=family==='hut';
  // Subdivide the wall solids themselves; no coincident decorative overlay.
  m.parts=m.parts.flatMap(p=>{
    if(['wall','column','beam','joint'].includes(p.kind)&&p.group!=='basement') {
      const tint=wood?(p.kind==='wall'?'#8e6542':'#61452e'):hut?'#9b8c70':p.kind==='wall'?'#c9c0a5':'#8b978f';
      if(p.kind==='wall'&&!p.shape) {
        const n=Math.ceil(p.size[1]/(wood?.22:.32)),dy=p.size[1]/n;
        return Array.from({length:n},(_,i)=>({...p,id:p.id+':board'+i,tint:i%2===0?tint:wood?'#9d7550':hut?'#a79a80':'#d1c8b1',size:[p.size[0],dy-Math.min(.002,dy*.02),p.size[2]] as Vec3,center:[p.center[0],p.center[1]-p.size[1]/2+(i+.5)*dy,p.center[2]] as Vec3}));
      }
      return [{...p,tint}];
    }
    return [{...p,...(p.kind==='roofing'?{tint:wood?'#514e45':hut?'#77766a':'#a28d76'}:{})}];
  });
}
