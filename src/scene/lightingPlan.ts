import {partSolids,heightAt} from './physics.ts';
import type {SiteModel} from './siteData.ts';
import type {Vec3,PartGroup} from './buildingData.ts';
import {isDomestic,isUrban,isAuxiliary,isYTower} from './families.ts';

export const EXTERIOR_LIGHT_LIMIT=12;
export interface ExteriorLamp {
 id:string;type:'spot'|'point';position:Vec3;direction:Vec3;level:number;group:PartGroup;
 range:number;intensity:number;shadow:boolean;cutawayHidden:boolean;axis?:'x'|'z';baseY:number;
}
/** Fixtures are derived from real exterior doors and paving, not from the camera. */
export function exteriorLampPlan(model:SiteModel):ExteriorLamp[]{
 if(isYTower(model))return (model.customJoinery?.openings??[]).filter(d=>d.id.startsWith('entry:')).map(d=>{
  const leaf=d.leaves[0],position=leaf.pivot.map((_,i)=>d.leaves.reduce((sum,l)=>sum+l.pivot[i]+l.along[i]*l.width/2,0)/d.leaves.length
   -leaf.outward[i]*.22+(i===1?leaf.height+.2:0)) as Vec3;
  return {id:'exterior:'+d.id,type:'spot' as const,position,direction:[0,-1,0] as Vec3,level:0,group:'ground' as const,range:8,intensity:6,shadow:d.id==='entry:0',baseY:leaf.pivot[1],cutawayHidden:false};
 });
 if(model.family!=='supertall'&&!isDomestic(model.family??'')&&!isUrban(model.family??'')&&!isAuxiliary(model.family??''))return [];
 const lamps:ExteriorLamp[]=[];
 const walls=new Map(model.walls.map(w=>[w.id,w]));
 const doors=model.openings.filter(o=>o.type==='door'&&(o.level??0)>=0&&walls.get(o.wallId)?.exterior)
  .sort((a,b)=>(a.level??0)-(b.level??0)||Number(!!a.glazed)-Number(!!b.glazed)||a.id.localeCompare(b.id)).slice(0,isUrban(model.family??'')?200:8);
 for(const o of doors){
  const w=walls.get(o.wallId),r=model.rooms.find(r=>w?.rooms.includes(r.id));if(!w?.exterior||!r)continue;
  const sign=(w.axis==='x'?(r.z0+r.z1)/2:(r.x0+r.x1)/2)>w.at?-1:1;
  const along=o.offset+o.width/2,across=w.at+sign*(w.thickness/2+170);
  const baseY=o.baseY??model.groundElevation/1000+(o.level??0)*(model.profile?.pitch??3000)/1000;
  const position:Vec3=[((w.axis==='x'?along:across)-model.width/2)/1000,baseY+Math.min(o.height/1000+.12,2.43),((w.axis==='x'?across:along)-model.depth/2)/1000];
  lamps.push({id:'exterior:'+o.id,type:'spot',position,direction:w.axis==='x'?[0,-1,sign*.18]:[sign*.18,-1,0],level:o.level??0,group:(o.level??0)===0?'ground':'upper',range:5.5,intensity:4,shadow:lamps.length===0,axis:w.axis,baseY,cutawayHidden:!!model.parts.find(p=>p.wallId===w.id)?.cutawayHidden});
 }
 const slabs=model.parts.filter(p=>p.group==='yard'&&p.kind==='paving'&&(p.shape==='triFloor'||p.size[0]>.5&&p.size[2]>.5));
 if(slabs.length){
  const candidates=slabs.flatMap(p=>p.shape==='triFloor'?partSolids(p).flatMap(s=>s.points.map(([x,z])=>{const dx=p.center[0]-x,dz=p.center[2]-z,len=Math.hypot(dx,dz),px=x+dx/len*.22,pz=z+dz/len*.22,y=heightAt(s,px,pz);return {position:[px,y+.82,pz] as Vec3,baseY:y};})):[-1,1].flatMap(x=>[-1,1].map(z=>({position:[p.center[0]+x*(p.size[0]/2-.22),p.center[1]+p.size[1]/2+.82,p.center[2]+z*(p.size[2]/2-.22)] as Vec3,baseY:p.center[1]+p.size[1]/2}))));
  const xs=candidates.map(p=>p.position[0]),zs=candidates.map(p=>p.position[2]);
  for(const x of [Math.min(...xs),Math.max(...xs)])for(const z of [Math.min(...zs),Math.max(...zs)]){
   const best=[...candidates].sort((a,b)=>Math.hypot(a.position[0]-x,a.position[2]-z)-Math.hypot(b.position[0]-x,b.position[2]-z))
    .find(c=>lamps.filter(l=>l.type==='point').every(l=>Math.hypot(l.position[0]-c.position[0],l.position[2]-c.position[2])>1.5));
   if(best)lamps.push({id:'path:'+lamps.filter(l=>l.type==='point').length,type:'point',...best,direction:[0,-1,0],level:0,group:'yard',range:4.2,intensity:3,shadow:!lamps.some(l=>l.type==='point'),cutawayHidden:false});
  }
 }
 return lamps;
}
