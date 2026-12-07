import {isAuxiliary,isYTower} from './families.ts';
import {orthogonalFacadePanels} from './orthogonalSupertallFacade.ts';
import {generateJoinery} from './joineryData.ts';
import type {SiteModel} from './siteData.ts';
import type {BuildingPart,Vec3} from './buildingData.ts';
import {generateCatalog} from './catalogData.ts';
import {CURTAIN_WALL} from './curtainWall.ts';
import {isArchitecturalFamily} from './architecturalFamilies.ts';

export function buildingLodForView(m:SiteModel,eye:Vec3,current:0|1|2,mode:string,canSimplify:boolean):0|1|2 {
 if(!canSimplify||mode==='full')return 0;
 if(mode==='shell')return 1;
 const width=m.width/1000,depth=m.depth/1000,extent=Math.max(width,depth);
 const distance=Math.hypot(
  Math.max(0,Math.abs(eye[0])-width/2),
  Math.max(0,m.minY/1000-eye[1],eye[1]-m.height/1000),
  Math.max(0,Math.abs(eye[2])-depth/2),
 );
 const near=(m.floorCount??2)<30?Math.max(250,extent*10):Math.max(120,extent*6);
 const far=Math.max(300,extent*25);
 if(distance<=near*(current===0?1.12:1))return 0;
 return distance>far*(current===2?1:1.12)?2:1;
}

export function proxyParts(m:SiteModel,detail:1|2=1):BuildingPart[]{
 if(isArchitecturalFamily(m.family??''))return m.parts.filter(p=>p.kind!=='terrain'&&!p.id.startsWith('preview-')&&
  (detail===1||p.kind!=='frame'||Math.min(...p.size)>.08));
 const out:BuildingPart[]=[],ground=m.groundElevation/1000,height=(m.floorCount??2)*(m.profile?.pitch??3000)/1000+(m.settings.attic?2.1:0);
 const add=(id:string,size:Vec3,center:Vec3,yaw=0,shape?:BuildingPart['shape'],kind:BuildingPart['kind']='wall',tint='#7599ae')=>out.push({id:'lod:'+id,size,center,yaw,shape,kind,tint,variant:0});
 if(isAuxiliary(m.family??'')&&m.family!=='attachedGarage'){
  // These small service models keep their open passages and actual ramps at distance.
  // A solid box proxy would seal a carport and erase the parking circulation.
  out.push(...m.parts.filter(p=>p.kind!=='terrain'&&p.kind!=='foundation'&&!p.id.startsWith('joinery-stop:')&&(detail===1||p.kind!=='railing'||p.id.includes('handrail')||p.id.includes('landing-end'))));
  for(const d of generateJoinery(m).openings)for(const l of d.leaves)out.push({id:'lod:'+l.id,kind:'frame',variant:0,size:[l.width,l.height,l.thickness],center:[l.pivot[0]+l.along[0]*l.width/2,l.pivot[1]+l.height/2,l.pivot[2]+l.along[2]*l.width/2],yaw:Math.atan2(l.along[2],l.along[0]),tint:d.type==='door'?'#e1dfd5':'#6b92a6'});
  return out;
 }
 if(m.curvedFootprint){
  const p=m.curvedFootprint;for(let i=1;i<p.length-1;i++){const [a,b,c]=[p[0],p[i],p[i+1]];out.push({id:'lod:oval'+i,kind:'wall',variant:0,shape:'triFloor',tint:'#dcd5c4',size:[.001,height,.001],center:[((a[0]+b[0]+c[0])/3-m.width/2)/1000,ground+height/2,((a[1]+b[1]+c[1])/3-m.depth/2)/1000],basis:[(b[0]-a[0])/1000,(b[1]-a[1])/1000,(c[0]-a[0])/1000,(c[1]-a[1])/1000]});}
  out.push(...m.parts.filter(p=>p.id.startsWith('oval:roof:')||p.id.startsWith('oval:colonnade:')));return out;
 }else if(isYTower(m)){
  const radius=11+['compact','family','large'].indexOf(m.presetId),ap=radius*Math.sqrt(3)/2,tiers=m.tiers!;
  add('hub',[radius*2+.18,height,radius*2+.18],[0,ground+height/2,0],0,'hexSolid','wall',CURTAIN_WALL.glass);
  for(let wing=0;wing<3;wing++){const a=wing*Math.PI*2/3;
   for(let i=0;i<tiers.length;i++){const t=tiers[i],next=tiers[i+1]?.level??m.floorCount!,h=(next-t.level)*4,L=t.lengths[wing]/1000,r=ap+(L+.09)/2;add('wing'+wing+':'+i,[L+.09,h,radius+.18],[Math.cos(a)*r,ground+t.level*4+h/2,Math.sin(a)*r],a,undefined,'wall',CURTAIN_WALL.glass);}
  }
  // Exterior detail is shared with LOD 0, not an unrelated plain blue mass.
  // The far silhouette keeps floor rhythm; intermediate LOD also keeps mullions.
  out.push(...m.parts.filter(p=>p.id.startsWith('curtain:')&&(detail===1||p.id.includes(':spandrel:')&&(p.level??0)%2===0)));
  out.push(...m.parts.filter(p=>p.id.startsWith('crown:')||p.id==='spire-tip'));
 }else if(m.family==='supertall'){
  out.push(...orthogonalFacadePanels(m,detail));
 }else{
  if(m.massing)for(const [i,b] of m.massing.entries()) {
    const r=b.rect,sx=(r.x1-r.x0)/1000,sz=(r.z1-r.z0)/1000,x=(r.x0+r.x1-m.width)/2000,z=(r.z0+r.z1-m.depth)/2000;
    add('body'+i,[sx,(b.top-b.bottom)/1000,sz],[x,(b.top+b.bottom)/2000,z]);
    if(detail===1)for(const side of [-1,1]) {
      add('band-x'+i+':'+side,[sx,.12,.06],[x,b.top/1000-.06,z+side*(sz/2+.03)],0,undefined,'frame','#c2c9c6');
      add('band-z'+i+':'+side,[.06,.12,sz],[x+side*(sx/2+.03),b.top/1000-.06,z],0,undefined,'frame','#c2c9c6');
    }
  }
  else add('body',[m.width/1000,height,m.depth/1000],[0,ground+height/2,0]);
  if(detail===1&&!m.massing)for(let n=0;n<(m.floorCount??2);n++)for(const side of [-1,1])add('windows'+n+':'+side,[m.width/1000*.9,1.3,.05],[0,ground+n*(m.profile?.pitch??3000)/1000+1.7,side*(m.depth/2000+.03)],0,undefined,'frame','#597f92');
  out.push(...m.parts.filter(p=>(p.group==='roof'||p.id.startsWith('institution:portico:'))&&(p.kind==='roofing'||p.shape==='gable'||p.id.startsWith('civic-roof:')||p.id.startsWith('institution:')||p.id.startsWith('rain:')||p.id.startsWith('roof-fascia:'))));
  if(detail===1)out.push(...m.parts.filter(p=>p.id.startsWith('storefront:')&&!p.id.startsWith('storefront:prop:')&&(p.id.includes(':fascia-board')||p.id.includes(':aw-step')||p.id.includes(':aw-valance'))));
  if(detail===1)out.push(...m.parts.filter(p=>(p.id.startsWith('curtain-tower:')&&p.id.endsWith(':spandrel'))||(p.id.startsWith('urban-facade:')&&p.id.endsWith(':cornice'))));
  for(const b of m.balconies??[]) {
   const deck=m.parts.find(p=>p.id===`balcony:L${b.level}:deck`),thickness=deck?.size[1]??.25;
   add('balcony'+b.level+':'+b.rect.x0,[(b.rect.x1-b.rect.x0)/1000,thickness,(b.rect.z1-b.rect.z0)/1000],[(b.rect.x0+b.rect.x1-m.width)/2000,deck?.center[1]??ground+b.level*(m.profile?.pitch??3000)/1000-thickness/2,(b.rect.z0+b.rect.z1-m.depth)/2000],0,undefined,'floor','#c5c2b7');
  }
 }
 add('podium',[m.width/1000+2,.5,m.depth/1000+2],[0,ground-.25,0],0,undefined,'paving','#a9aaa2');return out;
}
export interface CityBlock {id:string;position:Vec3;parts:BuildingPart[];family:string}
export function cityBlocks(active:SiteModel):CityBlock[]{
 const specs=[['house',2],['residential',4],['office',6],['tower',20],['industrial',1]] as const;
 const prototypes=specs.map(([family,floors],i)=>({family,parts:proxyParts(generateCatalog(i%2?'compact':'family',i,{family,floors,basement:false,slope:0,clearance:350,attic:family==='house',yard:true}),2)}));
 const blocks:CityBlock[]=[],spacing=Math.max(100,active.width/1000+30),datum=active.groundElevation/1000-.35;
 for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){if(!x&&!z)continue;const p=prototypes[((x+3)*7+z+3+active.seed)%prototypes.length],scale=.8+((x+z+8)%4)*.12,position:Vec3=[x*spacing,datum,z*spacing];
  const ground:BuildingPart={id:`block:${x}:${z}:ground`,kind:'paving',size:[spacing,.3,spacing],center:[position[0],datum-.3,position[2]],variant:0,tint:'#525f64'};
  blocks.push({id:`block:${x}:${z}`,family:p.family,position,parts:[ground,...p.parts.map(q=>({...q,id:`block:${x}:${z}:`+q.id,shearYx:q.shearYx===undefined?undefined:q.shearYx*scale,center:[q.center[0]+position[0],(q.center[1]-.35)*scale+.35+datum,q.center[2]+position[2]] as Vec3,size:[q.size[0],q.size[1]*scale,q.size[2]] as Vec3}))]});
 }return blocks;
}
export function visibleCity(blocks:CityBlock[],camera:Vec3,target:Vec3):BuildingPart[]{
 const forward=target.map((v,i)=>v-camera[i]),length=Math.hypot(...forward)||1;
 return blocks.filter(b=>{const dx=b.position[0]-camera[0],dz=b.position[2]-camera[2],dist=Math.hypot(dx,dz);return dist<2400&&(dist<250||(dx*forward[0]+dz*forward[2])/(Math.max(1,dist)*length)>-.25);}).flatMap(b=>b.parts);
}
