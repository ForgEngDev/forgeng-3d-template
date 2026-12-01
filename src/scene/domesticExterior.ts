import {type BuildingPart,type Vec3} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

export function finishDomesticExterior(m:SiteModel){
 const add=(id:string,kind:BuildingPart['kind'],size:Vec3,center:Vec3,extra:Partial<BuildingPart>={})=>m.parts.push({id,kind,size,center,variant:0,...extra});
 const wingRoofs=m.parts.filter(p=>/^wing:.*:roof$/.test(p.id));
 const roots=wingRoofs.map(p=>m.parts.find(q=>q.id===p.id.replace(/roof$/,'root'))!);
 for(const [i,p] of wingRoofs.entries()){
  p.kind='ceiling';
  const r=roots[i],w=r.size[0],d=r.size[2],x=r.center[0],z=r.center[2],base=p.center[1]+p.size[1]/2;
  const prefix=p.id,fall=.02*d,bed=.15-fall,front=z-d/2,back=z+d/2,top=base+.175;
  const extra:Partial<BuildingPart>={group:'ground',level:0,roofFinish:'membrane',tint:'#555f61'};
  add(prefix+':bed','roofing',[w,bed,d],[x,base+bed/2,z],extra);
  add(prefix+':fall','roofing',[d,fall,w],[x,base+bed+fall/2,z],{...extra,shape:'ramp',yaw:Math.PI/2});
  add(prefix+':membrane','roofing',[d,.025,w],[x,top-fall/2-.0125,z],{...extra,shearYx:.02,yaw:Math.PI/2});
  // Upstand and apron at the house wall; the roof falls away from this joint.
  add(prefix+':wall-flashing','railing',[w,.18,.012],[x,top+.102,back-.008],{group:'ground',level:0,tint:'#637276'});
  add(prefix+':apron','railing',[.10,.010,w],[x,top-.001+.005,back-.05],{group:'ground',level:0,shearYx:.02,yaw:Math.PI/2,tint:'#637276'});
  add(prefix+':front-drip','railing',[w,.07,.012],[x,top-fall-.035,front-.006],{group:'ground',level:0,tint:'#637276'});
  for(const side of [-1,1]){
   const edge=x+side*w/2;
   if(roots.some((q,j)=>j!==i&&Math.abs((q.center[0]-side*q.size[0]/2)-edge)<.001))continue;
   add(prefix+':edge'+side,'railing',[d,.07,.012],[edge+side*.006,top-fall/2-.035,z],{group:'ground',level:0,yaw:Math.PI/2,shearYx:.02,tint:'#637276'});
  }
  // Visible inlet; concealed pipe is assumed to join the storm sewer below.
  add(prefix+':drain','railing',[.12,.006,.12],[x-w/2+.15,top-fall+.02*.15+.005,front+.15],{group:'ground',level:0,shape:'roundColumn',tint:'#263438'});
 }
 // Modular ridge cover: two folded sides follow the exact roof pitches.
 const skins=m.parts.filter(p=>p.kind==='roofing'&&p.group==='roof'&&p.shearYx&&!p.shape&&!p.roofFinish);
 for(const sign of [-1,1]){
  const panels=skins.filter(p=>Math.sign(p.shearYx!)===sign);if(!panels.length)continue;
  const p=panels[0],ridge=p.center[0]+sign*p.size[0]/2,peak=p.center[1]+p.size[1]/2+p.shearYx!*(ridge-p.center[0]);
  const z0=Math.min(...panels.map(p=>p.center[2]-p.size[2]/2)),z1=Math.max(...panels.map(p=>p.center[2]+p.size[2]/2)),n=Math.ceil((z1-z0)/.45),step=(z1-z0)/n;
  for(let j=0;j<n;j++)add(`ridge:${sign}:${j}`,'roofing',[.18,.025,step-.003],[ridge-sign*.09,peak-Math.abs(p.shearYx!)*.09+.0125,z0+(j+.5)*step],{group:'roof',level:p.level,shearYx:p.shearYx,cutawayHidden:p.cutawayHidden});
 }
 for(const wall of m.walls.filter(w=>w.exterior)){
  const room=m.rooms.find(r=>wall.rooms.includes(r.id));if(!room)continue;
  const normal=wall.at<((wall.axis==='x'?room.z0+room.z1:room.x0+room.x1)/2)?-1:1;
  const face=wall.at/1000+normal*wall.thickness/2000,axis=wall.axis;
  const point=(along:number,out:number,y:number):Vec3=>axis==='x'?[along-m.width/2000,y,out-m.depth/2000]:[out-m.width/2000,y,along-m.depth/2000];
  for(const o of wall.openings){
   if(o.type==='window'){
    const base=o.baseY??(m.groundElevation+(o.level??0)*3000)/1000,along=(o.offset+o.width/2)/1000,width=o.width/1000+.08;
    const extras:Partial<BuildingPart>={group:o.level===m.floorCount&&m.settings.attic?'attic':(o.level??0)>0?'upper':'ground',level:o.level,openingId:o.id,tint:'#bdb7a8',yaw:axis==='x'?Math.PI/2:0};
    add('sill:'+o.id,'paving',[.14,.035,width],point(along,face+normal*.07,base+o.sill/1000-.026),{...extras,shearYx:-normal*.08});
    add('sill-drip:'+o.id,'paving',[.012,.009,width],point(along,face+normal*.134,base+o.sill/1000-.054),extras);
   }
   if(o.type==='door'&&!o.glazed&&o.connects.includes('outside')&&(o.level??0)===0){
    const along=(o.offset+o.width/2)/1000,base=m.groundElevation/1000,y=base+o.height/1000+.18;
    const extra:Partial<BuildingPart>={group:'ground',level:0,roofFinish:'membrane',tint:'#4e6065',yaw:axis==='x'?Math.PI/2:0};
    const trim:Partial<BuildingPart>={group:'ground',level:0,openingId:o.id,wallId:wall.id,cutawayHidden:axis==='x'?wall.at===m.depth:wall.at===m.width,yaw:extra.yaw};
    for(const side of [-1,1])add('entry:portal-jamb'+side,'frame',[.06,o.height/1000-.02,.16],point(along+side*(o.width/2000+.08),face+normal*.03,base+.01+o.height/2000),trim);
    add('entry:portal-head','frame',[.06,.10,o.width/1000+.32],point(along,face+normal*.03,base+o.height/1000+.05),trim);
    add('entry:canopy','roofing',[1.15,.085,o.width/1000+.8],point(along,face+normal*.575,y),extra);
    for(const side of [-1,1])add('entry:bracket'+side,'railing',[.24,.12,.06],point(along+side*(o.width/2000+.28),face+normal*.12,y-.1025),{group:'ground',level:0,yaw:extra.yaw,tint:'#4e6065'});
   }
  }
 }
}
