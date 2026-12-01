import {addRoofDrainage} from './roofDetails.ts';
import {vehicleApron} from './vehicleApron.ts';
import {generateDomestic} from './domesticData.ts';
import {generateAuxiliary} from './auxiliaryData.ts';
import {wallCells,type BuildingPart,type Wall,type Vec3,type Rect} from './buildingData.ts';
import {terrainHeight,type SiteModel,type SiteSettings} from './siteData.ts';
/** Compose a real annex, cut a shared access opening, and rebuild the shared ground. */
export function generateAttachedGarage(preset:string,seed:number,settings:SiteSettings):SiteModel {
 const m=generateDomestic(preset,seed,{...settings,family:'house',form:'rectangle',roomColumns:-1,roomRows:2,attic:false});
 const g=generateAuxiliary('compact',seed,{...settings,family:'garage',floors:1,basement:false,basementFloors:0,attic:false,slope:0,clearance:350},{pitch:3000,frame:350});
 const oldW=m.width,newW=m.width+g.width+350,left=m.width+350,dx=(left+g.width/2-oldW/2)/1000,dz=(g.depth-m.depth)/2000,dy=(m.groundElevation-g.groundElevation)/1000;
 const host=m.walls.find(w=>w.axis==='z'&&w.at===oldW&&w.exterior&&w.id.startsWith('L0:')&&w.end-w.start>1800&&w.start<g.depth-1800)!;
 if(!host)throw Error('Nema prostora za vezu garaže.');
 const garageWall=g.walls.find(w=>w.id==='L0:left')!;
 const along=Math.max(host.start+250,Math.min(host.end-1400,g.depth-1600)),width=1100;
 const replace=(model:SiteModel,w:Wall,passage:boolean)=>{
  const ids=new Set(w.openings.map(o=>o.id)),solids=model.parts.filter(p=>p.kind==='wall'&&p.wallId===w.id);
  const bottom=Math.min(...solids.map(p=>p.center[1]-p.size[1]/2))*1000,top=Math.max(...solids.map(p=>p.center[1]+p.size[1]/2))*1000;
  const low=Math.min(...solids.map(p=>p.center[2]-p.size[2]/2))*1000+model.depth/2,high=Math.max(...solids.map(p=>p.center[2]+p.size[2]/2))*1000+model.depth/2;
  model.parts=model.parts.filter(p=>p.wallId!==w.id&&!(p.openingId&&ids.has(p.openingId)));
  w.exterior=false;w.openings=[{id:w.id+':garage-connection',wallId:w.id,type:passage?'passage':'door',offset:along,width,height:2200,sill:0,level:0,baseY:bottom/1000,connects:[host.rooms[0],'L0:garage:work']}];
  const add=(id:string,z0:number,z1:number,b:number,t:number,kind:BuildingPart['kind'])=>model.parts.push({id,kind,variant:0,group:'ground',level:0,wallId:kind==='wall'?w.id:undefined,openingId:kind==='frame'?w.openings[0].id:undefined,center:[(w.at-model.width/2)/1000,(b+t)/2000,((z0+z1)/2-model.depth/2)/1000],size:[w.thickness/1000,(t-b)/1000,(z1-z0)/1000]});
  wallCells(low,high,top-bottom,[{u0:along,u1:along+width,v0:0,v1:2200}]).forEach((q,i)=>add(w.id+':rebuild'+i,q.u0,q.u1,bottom+q.v0,bottom+q.v1,'wall'));
  if(!passage){add(w.id+':jamb0',along,along+50,bottom,bottom+2200,'frame');add(w.id+':jamb1',along+width-50,along+width,bottom,bottom+2200,'frame');add(w.id+':head',along+50,along+width-50,bottom+2150,bottom+2200,'frame');}
 };
 replace(m,host,false);replace(g,garageWall,true);
 // Remove the other host windows behind the annex, filling their masonry holes.
 for(const w of m.walls.filter(w=>w!==host&&w.axis==='z'&&w.at===oldW&&w.id.startsWith('L0:')&&w.start<g.depth)){
  const ids=new Set(w.openings.map(o=>o.id));
  for(const o of w.openings){if(o.type!=='window')continue;const y=m.groundElevation+o.sill;m.parts.push({id:o.id+':infill',kind:'wall',variant:0,group:'ground',level:0,wallId:w.id,size:[w.thickness/1000,o.height/1000,o.width/1000],center:[(oldW-m.width/2)/1000,(y+o.height/2)/1000,(o.offset+o.width/2-m.depth/2)/1000]});}
  m.parts=m.parts.filter(p=>!(p.openingId&&ids.has(p.openingId)));w.openings=[];
 }
 const rename=(id:string)=>id.replace(/^L0:/,'L0:garage:');
 {const limit=oldW/2000+.175;
  m.parts=m.parts.flatMap(p=>{if(!((m.floorCount===1&&p.group==='roof')||p.id==='entry:canopy')||p.shape||p.yaw||p.center[0]+p.size[0]/2<=limit)return [p];const leftEdge=p.center[0]-p.size[0]/2;if(leftEdge>=limit)return [];const x=(leftEdge+limit)/2;return [{...p,size:[limit-leftEdge,p.size[1],p.size[2]] as Vec3,center:[x,p.center[1]+(p.shearYx??0)*(x-p.center[0]),p.center[2]] as Vec3}];});
 }
 g.parts=g.parts.filter(p=>!p.id.startsWith('vehicle:approach'));g.parts.push(...vehicleApron({x0:0,x1:g.width,z0:-8000,z1:-175},g.width,g.depth,g.groundElevation,x=>terrainHeight(x+left,oldW,settings.slope)-dy*1000));
 const annexParts=g.parts.filter(p=>p.kind!=='terrain').map(p=>({...p,id:'annex:'+p.id,wallId:p.wallId?rename(p.wallId):undefined,openingId:p.openingId?rename(p.openingId):undefined,level:p.level,center:[p.center[0]+dx,p.center[1]+dy,p.center[2]+dz] as Vec3}));
 const annexRooms=g.rooms.map(r=>({...r,id:rename(r.id),name:'Garaža',x0:r.x0+left,x1:r.x1+left,clear:{...r.clear,x0:r.clear.x0+left,x1:r.clear.x1+left}}));
 const annexWalls=g.walls.map(w=>({...w,id:rename(w.id),at:w.at+(w.axis==='z'?left:0),start:w.start+(w.axis==='x'?left:0),end:w.end+(w.axis==='x'?left:0),rooms:w.rooms.map(rename),openings:w.openings.map(o=>({...o,id:rename(o.id),wallId:rename(o.wallId),offset:o.offset+(w.axis==='x'?left:0),baseY:o.baseY!+dy,connects:o.id.includes('garage-connection')?[host.rooms[0],'L0:garage:work']:o.connects.map(id=>id==='outside'?id:rename(id))}))}));
 const zone={x0:oldW+175,x1:newW+1800,z0:-8000,z1:g.depth+175};
 m.parts=m.parts.filter(p=>p.kind!=='terrain').flatMap(p=>{
  if(p.group!=='yard')return [p];
  if(p.yaw||p.shape||p.shearYx)return [p];
  const x0=p.center[0]*1000+oldW/2-p.size[0]*500,x1=x0+p.size[0]*1000,z0=p.center[2]*1000+m.depth/2-p.size[2]*500,z1=z0+p.size[2]*1000;
  return wallCells(x0,x1,z1-z0,[{u0:zone.x0,u1:zone.x1,v0:zone.z0-z0,v1:zone.z1-z0}]).map((q,i)=>({...p,id:p.id+':clip'+i,size:[(q.u1-q.u0)/1000,p.size[1],(q.v1-q.v0)/1000] as Vec3,center:[((q.u0+q.u1)/2-oldW/2)/1000,p.center[1],(z0+(q.v0+q.v1)/2-m.depth/2)/1000] as Vec3}));
 });
 m.parts=m.parts.filter(p=>!p.id.startsWith('rain:')&&!p.id.startsWith('roof-fascia:'));
 m.parts.push(...annexParts);m.rooms.push(...annexRooms);m.walls.push(...annexWalls);m.openings=m.walls.flatMap(w=>w.openings);m.circulation.push(...m.openings.filter(o=>o.type!=='window'&&o.connects.length===2).map(o=>o.connects as [string,string]));
 addRoofDrainage(m,m.floorCount===1?[1]:[]);
 // Preserve all authored room coordinates while recentering the wider model.
 const shift=(newW-oldW)/2000;m.parts.forEach(p=>p.center[0]-=shift);m.width=newW;m.massing??=[{rect:{x0:0,x1:oldW,z0:0,z1:m.depth},bottom:m.groundElevation,top:m.height}];m.massing.push({rect:{x0:left,x1:newW,z0:0,z1:g.depth},bottom:m.groundElevation,top:m.groundElevation+3000});m.axesX.push(newW);m.family='attachedGarage';m.settings={...settings,attic:false,form:'rectangle'};m.footprint.x1=newW+175;
 const cuts:Rect[]=[{x0:-175,x1:oldW+175,z0:-175,z1:m.depth+175},{x0:left-175,x1:newW+175,z0:-8000,z1:g.depth+175},...m.parts.filter(p=>p.group==='yard').map(p=>({x0:p.center[0]*1000+newW/2-p.size[0]*500,x1:p.center[0]*1000+newW/2+p.size[0]*500,z0:p.center[2]*1000+m.depth/2-p.size[2]*500,z1:p.center[2]*1000+m.depth/2+p.size[2]*500}))];
 const bounds={x0:-3000,x1:newW+3000,z0:-10000,z1:m.depth+5000};
 wallCells(bounds.x0,bounds.x1,bounds.z1-bounds.z0,cuts.map(r=>({u0:r.x0,u1:r.x1,v0:r.z0-bounds.z0,v1:r.z1-bounds.z0}))).forEach((q,i)=>{
  const x=(q.u0+q.u1)/2,z=bounds.z0+(q.v0+q.v1)/2,y=terrainHeight(x,oldW,settings.slope);
  m.parts.push({id:'annex:terrain'+i,kind:'terrain',variant:0,group:'terrain',size:[(q.u1-q.u0)/1000,2.5,(q.v1-q.v0)/1000],center:[(x-newW/2)/1000,y/1000-1.25,(z-m.depth/2)/1000],shearYx:-settings.slope/100});
 });
 for(const st of m.storeys){const level=st.elevation/3000;st.model={...st.model,width:newW,rooms:m.rooms.filter(r=>level===0?r.id.startsWith('L0:'):level<0?r.id.startsWith('B:'):r.id.startsWith('L'+level+':')),walls:m.walls.filter(w=>w.openings.some(o=>(o.level??0)===level)),parts:m.parts.filter(p=>p.level===level)};st.model.openings=st.model.walls.flatMap(w=>w.openings);}
 return m;
}
