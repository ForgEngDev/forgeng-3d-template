import type {SiteModel} from "../../src/scene/siteData.ts";
import type {V3} from "./contracts.ts";
import type {TownPart} from "./townArchitecture.ts";

/** Unoccupied mechanical enclosures sit entirely on the uppermost occupied
 * plate. The stepped pair carries two roof blades visible from the bay. */
export function towerCrown(model:SiteModel):TownPart[]{
  const bays=model.massing??[];
  const roof=Math.max(...bays.map(b=>b.top));
  const top=bays.filter(b=>b.top===roof);
  if(!top.length)return [];
  const west=(Math.min(...top.map(b=>b.rect.x0))-model.width/2)/1000;
  const east=(Math.max(...top.map(b=>b.rect.x1))-model.width/2)/1000;
  const north=(Math.min(...top.map(b=>b.rect.z0))-model.depth/2)/1000;
  const south=(Math.max(...top.map(b=>b.rect.z1))-model.depth/2)/1000;
  const x=(west+east)/2,z=(north+south)/2,y=roof/1000;
  const w=east-west-1.5,d=south-north-1.5,twin=model.floorCount===44;
  const parts:TownPart[]=[];
  function panel(id:string,center:V3,size:V3,tint:string){
    parts.push({id:"tower-crown-"+id,kind:"frame",finish:"metal",variant:0,center,size,tint});
  }
  const h=twin?7:4;
  panel("plant",[x,y+h/2,z],[w*.78,h,d*.83],"#435255");
  for(let i=0;i<3;i++){
    const level=y+.6+i*(h-1.2)/2;
    panel("louvre-"+i,[x,level,z],[w*.80,.18,d*.85],"#a0aaa7");
  }
  if(twin){
    for(const side of [-1,1]){
      const height=11,px=x+side*w*.43;
      panel("blade-"+side,[px,y+height/2,z],[.58,height,d*.66],"#c1c6bf");
      panel("blade-tip-"+side,[px,y+height+1.2,z+d*.12],[.48,2.4,d*.39],"#c1c6bf");
    }
  }else{
    // The station tower has a broad projecting cornice and a recessed lantern.
    panel("cornice",[x,y+.65,z],[w,.36,d],"#c9c8ba");
    panel("lantern",[x,y+h+1.4,z],[w*.56,2.8,d*.58],"#77878b");
    panel("lantern-cap",[x,y+h+2.91,z],[w*.59,.22,d*.61],"#b9c0bc");
  }
  return parts;
}
