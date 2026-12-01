import {PROFILE,type BuildingPart,type Vec3} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

/** Open rectangular metal gutters and downpipes mounted beside facade corners.
 * Geometry follows the generated eaves, not a fixed house size. Units: metres.
 */
export function addRoofDrainage(m:SiteModel,blockedSides:number[]=[]){
 const runs=new Map<string,{x:number;y:number;z0:number;z1:number;side:number;level?:number}>();
 for(const p of m.parts.filter(p=>p.kind==='roofing'&&!p.id.startsWith('ridge:')&&p.shearYx&&!p.shape&&!p.roofFinish)){
  const side=p.shearYx!>0?-1:1,x=p.center[0]+side*p.size[0]/2;
  const y=p.center[1]+p.shearYx!*(x-p.center[0])-p.size[1]/2;
  const key=[x,y].map(v=>v.toFixed(4)).join(':');
  const r=runs.get(key)??{x,y,z0:Infinity,z1:-Infinity,side,level:p.level};
  r.z0=Math.min(r.z0,p.center[2]-p.size[2]/2);r.z1=Math.max(r.z1,p.center[2]+p.size[2]/2);runs.set(key,r);
 }
 const add=(id:string,kind:BuildingPart['kind'],size:Vec3,center:Vec3,extra:Partial<BuildingPart>={})=>m.parts.push({id,kind,size,center,variant:0,group:'roof',tint:'#68777d',...extra});
 for(const [i,r] of [...runs.values()].entries()){
  if(blockedSides.includes(r.side))continue;
  const x=r.x+r.side*.122,y=r.y-.09,len=r.z1-r.z0,z=(r.z0+r.z1)/2,level=r.level;
  // Fascia is behind the trough; its top stops at the underside of the skin.
  add(`roof-fascia:${i}`,'beam',[.035,.20,len],[r.x+r.side*.0175,r.y-.10,z],{level,tint:'#8b7051'});
  add(`rain:${i}:back`,'railing',[.012,.14,len],[x-r.side*.081,y,z],{level});
  add(`rain:${i}:front`,'railing',[.012,.14,len],[x+r.side*.081,y,z],{level});
  add(`rain:${i}:bottom`,'railing',[.15,.012,len-.26],[x,y-.064,z],{level});
  const used:number[]=[];
  for(const [j,end] of [r.z0+.08,r.z1-.08].entries()){
   add(`rain:${i}:end${j}`,'railing',[.15,.14,.012],[x,y,end+(j?.074:-.074)],{level});
   // Measure from the actual wall face, independently of the roof overhang.
   // Keep the pipe on the side facade inside the corner, clear of front terraces.
   const wallX=r.side*(m.width/2000+PROFILE.column/2000);
   const px=wallX+r.side*.075;
   const top=y-.65,bottom=m.groundElevation/1000;
   const desired=(j?1:-1)*(m.depth/2000-.10),blocked:[number,number][]=[];
   for(const p of m.parts){
    if(p.id.startsWith('rain:'))continue;
    if(p.center[0]+p.size[0]/2<=px-.07||p.center[0]-p.size[0]/2>=px+.07||p.center[1]+p.size[1]/2<=bottom+1e-6||p.center[1]-p.size[1]/2>=top)continue;
    blocked.push([p.center[2]-p.size[2]/2-.09,p.center[2]+p.size[2]/2+.09]);
   }
   for(const w of m.walls.filter(w=>w.axis==='z'&&Math.abs(w.at-(r.side<0?0:m.width))<1))
    for(const o of w.openings)blocked.push([o.offset/1000-m.depth/2000-.12,(o.offset+o.width)/1000-m.depth/2000+.12]);
   const candidates=[desired,...m.axesZ.map(v=>(v-m.depth/2)/1000),...blocked.flatMap(([a,b])=>[a-.01,b+.01])];
   const pz=candidates.filter(v=>Math.abs(v)<=m.depth/2000-.099&&used.every(u=>Math.abs(u-v)>.25)&&blocked.every(([a,b])=>v<a||v>b)).sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired))[0];
   if(pz===undefined)throw new Error('Nema slobodnog mesta za odvodnu cev uz fasadu.');
   used.push(pz);
   add(`rain:${i}:outlet${j}`,'railing',[.10,.22,.10],[x,y-.14,end],{shape:'roundColumn',level});
   const distance=Math.hypot(px-x,pz-end),dx=(px-x)/distance,dz=(pz-end)/distance,yaw=Math.atan2(dz,dx);
   add(`rain:${i}:elbow${j}`,'railing',[.25,.25,.25],[x+dx*.075,y-.375,end+dz*.075],{shape:'pipeElbowUp',yaw,level});
   add(`rain:${i}:return${j}`,'railing',[distance-.4,.10,.10],[(px+x)/2,y-.45,(pz+end)/2],{shape:'pipeHorizontal',yaw,level});
   add(`rain:${i}:bend${j}`,'railing',[.25,.25,.25],[px-dx*.075,top+.125,pz-dz*.075],{shape:'pipeElbowDown',yaw,level});
   add(`rain:${i}:pipe${j}`,'railing',[.10,top-bottom,.10],[px,(top+bottom)/2,pz],{shape:'roundColumn',level:undefined});
   // The visible pipe terminates flush at the concrete; the storm sewer is below.
   for(let h=bottom+.4,k=0;h<top-.3;h+=1.8,k++){
    add(`rain:${i}:mount${j}-${k}`,'railing',[.005,.035,.035],[wallX+r.side*.0025,h,pz],{level:undefined});
    for(const side of [-1,1]){
     add(`rain:${i}:clipX${j}-${k}-${side}`,'railing',[.02,.035,.10],[px+side*.06,h,pz],{level:undefined});
     add(`rain:${i}:clipZ${j}-${k}-${side}`,'railing',[.14,.035,.02],[px,h,pz+side*.06],{level:undefined});
    }
   }
  }
 }
}
