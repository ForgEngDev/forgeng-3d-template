import {type BuildingPart,type Rect} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

/** Terraces belong to living rooms, with the opening serving as their explicit access link. */
export function addHouseTerraces(m:SiteModel):void {
  m.parts=m.parts.filter(p=>p.group!=='terrace');
  m.balconies=[];
  for(let level=1;level<m.floorCount!;level++) {
    const room=m.rooms.find(r=>r.id===`L${level}:living`)!;
    const door=m.walls.filter(w=>w.rooms.includes(room.id)&&w.exterior).flatMap(w=>w.openings).find(o=>o.type==='door');
    if(!door)throw new Error('Nedostaju balkonska vrata dnevnog boravka.');
    // Align to the room's structural bay, rather than inset into its clear area.
    // A shallow, wide balcony reads as part of the facade on compact houses.
    const frame=m.profile!.frame,span=room.x1-room.x0;
    const depth=Math.max(1400,Math.min(1900,Math.round(span*.38/50)*50));
    const rect={x0:Math.max(-frame/2,room.x0-frame/2),x1:Math.min(m.width+frame/2,room.x1+frame/2),z0:m.depth+frame/2,z1:m.depth+frame/2+depth};
    const y=m.groundElevation+level*3000,id=`balcony:L${level}`,group='terrace' as const;
    const add=(suffix:string,kind:BuildingPart['kind'],r:Rect,bottom:number,top:number)=>{
      m.parts.push({id:id+':'+suffix,kind,group,level,variant:0,size:[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000],center:[(r.x0+r.x1-m.width)/2000,(bottom+top)/2000,(r.z0+r.z1-m.depth)/2000]});
    };
    add('deck','floor',rect,y-180,y);
    const posts=new Set<string>();
    for(const [edge,a,b] of [['left',[rect.x0+25,rect.z0+25],[rect.x0+25,rect.z1-25]],['front',[rect.x0+25,rect.z1-25],[rect.x1-25,rect.z1-25]],['right',[rect.x1-25,rect.z1-25],[rect.x1-25,rect.z0+25]]] as const) {
      const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/900),dx=(b[0]-a[0])/n,dz=(b[1]-a[1])/n;
      for(let i=0;i<=n;i++) {
        const x=a[0]+i*dx,z=a[1]+i*dz,key=x+':'+z;
        if(!posts.has(key)){posts.add(key);add(edge+'post'+i,'railing',{x0:x-25,x1:x+25,z0:z-25,z1:z+25},y,y+1100);}
        if(i<n)for(const h of [400,750,1075])add(edge+'rail'+i+':'+h,'railing',{x0:dx?Math.min(x,x+dx)+25:x-15,x1:dx?Math.max(x,x+dx)-25:x+15,z0:dz?Math.min(z,z+dz)+25:z-15,z1:dz?Math.max(z,z+dz)-25:z+15},y+h-15,y+h+15);
      }
    }
    door.connects=[room.id,id];door.glazed=true;
    m.balconies.push({level,rect});if(level===1)m.terrace=rect;
    const st=m.storeys.find(s=>s.elevation===level*3000);
    if(st)st.model={...st.model,walls:m.walls.filter(w=>w.id.startsWith(`L${level}:`)),rooms:m.rooms.filter(r=>r.id.startsWith(`L${level}:`)),openings:m.walls.filter(w=>w.id.startsWith(`L${level}:`)).flatMap(w=>w.openings)};
  }
}
