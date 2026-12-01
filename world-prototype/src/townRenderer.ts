import type { GeometryData, InstancedMesh } from "forgeng";
import type { Region } from "./region.ts";
import type {TownPart} from "./townArchitecture.ts";
import {partMatrix} from "../../src/scene/buildingData.ts";
import {rgb,surface} from "../../src/scene/materials.ts";
import {setInstance} from "../../src/scene/instances.ts";
import {townFacadeTint,townFinish} from "./townFinishes.ts";
import {isSolidFacade,proceduralFacadeFinish} from "./proceduralFacade.ts";

interface TownBatch {mesh:InstancedMesh; count:number}

/** Join complete roof bays and parapet runs on their original horizontal planes. */
export function skylineRoofParts(parts:TownPart[]):TownPart[]{
  let current=parts;
  for(const axis of [0,2] as const){
    const cross=axis===0?2:0;
    const result:TownPart[]=[],rows=new Map<string,TownPart[]>();
    for(const part of current){
      const type=part.id.split(":",1)[0],ridge=type==="ridge";
      if((ridge?axis!==2:type!=="parapet" && type!=="weather-roof") ||
        part.shape || part.yaw || part.basis || part.slopeXZ || part.terrainSlope || (!ridge && part.shearYx) ||
        part.face || part.liningFace || part.collisionOnly){
        result.push(part);continue;
      }
      // Opposite sides of a ridge have different slopes. A parapet drain can
      // split a run vertically; both height and thickness must match.
      const dimensions=[part.center[1],part.size[1],part.center[cross],part.size[cross]].map(v=>Math.round(v*1e6));
      const key=[type,part.kind,part.finish,part.tint,part.variant,part.shearYx,...dimensions].join("|");
      const row=rows.get(key);
      if(row)row.push(part);else rows.set(key,[part]);
    }
    for(const row of rows.values()){
      const start=(p:TownPart)=>p.center[axis]-p.size[axis]/2;
      const end=(p:TownPart)=>p.center[axis]+p.size[axis]/2;
      row.sort((a,b)=>start(a)-start(b));
      let run=row[0];
      for(const next of row.slice(1)){
        const gap=start(next)-end(run);
        // Ridge tiles have a 3 mm joint over a continuous pitched roof.
        const tolerance=run.id.startsWith("ridge:")?.003001:.000001;
        if(gap<-.000001 || gap>tolerance){result.push(run);run=next;continue;}
        const lo=start(run),hi=end(next);
        run={...run,center:[...run.center],size:[...run.size]};
        run.center[axis]=(lo+hi)/2;run.size[axis]=hi-lo;
      }
      result.push(run);
    }
    current=result;
  }
  return current;
}

export async function townRenderer<T extends TownBatch>(region:Region,
  create:(shape:string,finish:string,capacity:number,geometry?:GeometryData)=>Promise<T|undefined>,refresh:(b:T)=>void,
  showGlass?:(near:number[])=>void) {
  const {sites,models}=region;
  const shapes=new Set<string>();
  type Tier="near"|"far"|"skyline";
  type RenderPart=TownPart & {meshKey?:string};
  const facadePart=(p:RenderPart,finish:string)=>p.finish?isSolidFacade(p.finish)||
    p.finish==="plain"&&(!!p.meshKey||p.finish===finish&&p.kind==="wall"):!finish&&p.kind==="wall";
  const key=(p:RenderPart,facade:string)=>(p.meshKey??p.shape??"cube")+"|"+
    (facadePart(p,facade)?proceduralFacadeFinish:p.finish??"plain");
  const skins=new Map<string,GeometryData>();
  const renderModels=models.map((m,index)=>{
    const shell:RenderPart[]=[],sky:RenderPart[]=[],middle:RenderPart[]=[];
    for(const group of m.skins??[]){
      if(group.finish==="entry-glazing")continue;
      const meshKey="elevation-"+index+"-"+group.finish;
      skins.set(meshKey,group.geometry);
      const p:RenderPart={id:meshKey,meshKey,finish:group.finish,kind:"frame",center:[0,0,0],size:[1,1,1],variant:0,tint:"#ffffff"};
      if(group.geometry.indices.length)shell.push(p);
      let skylinePart:RenderPart|undefined;
      if(group.distant===group.geometry)skylinePart=p;
      else if(group.distant){
        const coarse=meshKey+"-sky";
        if(group.distant.indices.length){skins.set(coarse,group.distant);skylinePart={...p,meshKey:coarse};}
      }else if(group.finish!=="entry-leaves" && group.finish!=="window-sashes" && group.finish!=="interior-lining")skylinePart=p;
      if(skylinePart)sky.push(skylinePart);
      if(group.middle){
        if(group.middle.indices.length){
          const mid=meshKey+"-middle";skins.set(mid,group.middle);middle.push({...p,meshKey:mid});
        }
      }else if(group.middleUsesNear || group.finish==="entry-leaves")middle.push(p);
      else if(skylinePart)middle.push(skylinePart);
    }
    const pack=(list:TownPart[],faces:RenderPart[])=>[...list.filter(p=>!p.face && !p.liningFace && !p.collisionOnly),...faces];
    return {near:pack(m.near,shell),far:pack(m.far,middle),skyline:pack(skylineRoofParts(m.skyline),sky)};
  });
  const finishes=sites.map(site=>{
    const finish=townFinish(models[site.model],site);
    return {...finish,tint:townFacadeTint(finish)};
  });
  // Facade hues are instance colors, so different palettes share a material batch.
  const variants:{model:number;tile?:string;keys:Map<string,string>}[]=[],byVariant=new Map<string,number>();
  const siteVariants=sites.map((site,i)=>{
    const {tile}=finishes[i],id=[site.model,tile].join("/");
    let variant=byVariant.get(id);
    if(variant===undefined){variant=variants.length;byVariant.set(id,variant);variants.push({model:site.model,tile,keys:new Map()});}
    return variant;
  });
  function histogram(parts:RenderPart[],v:typeof variants[number]){
    const counts=new Map<string,number>();
    for(const p of parts){
      const original=key(p,models[v.model].facade);
      let k=v.keys.get(original);
      if(k===undefined){
        k=v.tile&&p.finish?.startsWith("roof:")?(p.meshKey??p.shape??"cube")+"|roof:"+v.tile:original;
        v.keys.set(original,k);
      }
      counts.set(k,(counts.get(k)??0)+1);shapes.add(k);
    }
    return counts;
  }
  const usage=variants.map(v=>{const m=renderModels[v.model];return {near:histogram(m.near,v),far:histogram(m.far,v),skyline:histogram(m.skyline,v)};});
  // The overview needs only the skyline. Build the detailed transforms once,
  // when a player first approaches a building of that model.
  function prepare(parts:TownPart[],facade:string){
    return parts.map(p=>({shape:key(p,facade),matrix:partMatrix(p,0),color:rgb(p.tint??surface(p.kind,"warm",p).color),
      paint:facadePart(p,facade)&&p.finish===facade,flatRoof:p.id.startsWith("weather-roof:") || p.group==="roof" && p.id.startsWith("deck") && p.tint==="#707571"}));
  }
  const templates=models.map(():Partial<Record<Tier,ReturnType<typeof prepare>>>=>({}));
  // Upper bound the detailed instances that can share one camera cell.
  const cellSize=160;
  function neighbourhood(radius:number){
    const cells=new Map<string,number[]>();
    for(const [id,site] of sites.entries()){
      const [x,,z]=site.origin;
      for(let j=Math.floor((z-radius)/cellSize);j<=Math.floor((z+radius)/cellSize);j++)
        for(let i=Math.floor((x-radius)/cellSize);i<=Math.floor((x+radius)/cellSize);i++){
          const key=i+","+j;let counts=cells.get(key);
          if(!counts){counts=Array(variants.length).fill(0);cells.set(key,counts);}
          counts[siteVariants[id]]++;
        }
    }
    return Array.from(cells.values());
  }
  const nearLimit=4,middleLimit=20;
  const close=neighbourhood(125),middle=neighbourhood(290);
  const population=Array<number>(variants.length).fill(0);
  for(const variant of siteVariants)population[variant]++;
  const batches=new Map<string,T>();
  for(const shape of shapes){
    const counts=usage.map(m=>({near:m.near.get(shape)??0,far:m.far.get(shape)??0,sky:m.skyline.get(shape)??0}));
    function extra(cells:number[][],tier:"near"|"far",limit:number){
      // Each distinct model/material repeats across many streets. Rank the
      // variants once instead of sorting the entire peninsula for each mesh.
      const gains=counts.map((n,v)=>({v,gain:n[tier]-n.sky})).filter(n=>n.gain>0)
        .sort((a,b)=>b.gain-a.gain);
      let seats=limit,upper=0;
      for(const {v,gain} of gains){
        const used=Math.min(population[v],seats);upper+=gain*used;seats-=used;
        if(!seats)break;
      }
      if(!upper)return 0;
      let maximum=0;
      for(const cell of cells){
        let total=0;
        for(const {v,gain} of gains)total+=gain*cell[v];
        if(total>=upper)return upper;
        maximum=Math.max(maximum,total);
      }
      return maximum;
    }
    const capacity=counts.reduce((sum,n,v)=>sum+population[v]*n.sky,0)
      +extra(close,"near",nearLimit)+extra(middle,"far",middleLimit);
    if(!capacity)continue;
    const [geometry,finish]=shape.split("|");
    const b=await create(geometry,finish,capacity,skins.get(geometry));
    if(b) batches.set(shape,b);
  }
  const active=sites.map(()=>({tier:-1,slots:new Int32Array(0)}));
  const reverse=new Map<T,{site:Int32Array;part:Int32Array}>();
  const matrix=new Float32Array(16),rotation=sites.map(s=>[Math.cos(s.yaw),Math.sin(s.yaw)]);
  const parts=(id:number,tier:number)=>{
    const index=sites[id].model,name=tier===2?"near":tier===1?"far":"skyline";
    return templates[index][name]??=prepare(renderModels[index][name],models[index].facade);
  };
  function write(b:T,slot:number,id:number,p:ReturnType<typeof parts>[number]){
    const [c,s]=rotation[id],origin=sites[id].origin;
    matrix.set(p.matrix);
    for(const k of [0,4,8,12]){
      const x=p.matrix[k],z=p.matrix[k+2];matrix[k]=c*x-s*z;matrix[k+2]=s*x+c*z;
    }
    matrix[12]+=origin[0];matrix[13]+=origin[1];matrix[14]+=origin[2];
    const finish=finishes[id];
    setInstance(b.mesh,slot,matrix,p.flatRoof?finish.roof:p.paint?finish.tint:p.color);
  }
  const touched=new Set<T>();
  function remove(id:number){
    const state=active[id];
    if(state.tier<0)return;
    const old=parts(id,state.tier);
    for(let j=old.length-1;j>=0;j--){
      const b=batches.get(variants[siteVariants[id]].keys.get(old[j].shape)!);if(!b)continue;
      const ref=reverse.get(b)!,slot=state.slots[j],tail=--b.count;
      if(slot!==tail){
        const owner=ref.site[tail],part=ref.part[tail];
        ref.site[slot]=owner;ref.part[slot]=part;active[owner].slots[part]=slot;
        write(b,slot,owner,parts(owner,active[owner].tier)[part]);
      }
      touched.add(b);
    }
  }
  function add(id:number,tier:number){
    const list=parts(id,tier),state=active[id];state.tier=tier;
    if(state.slots.length!==list.length)state.slots=new Int32Array(list.length);
    list.forEach((p,j)=>{
      const b=batches.get(variants[siteVariants[id]].keys.get(p.shape)!);if(!b)return;
      let ref=reverse.get(b);
      if(!ref || b.count>=ref.site.length){
        const count=Math.max(256,2*(ref?.site.length??0)),site=new Int32Array(count),part=new Int32Array(count);
        if(ref){site.set(ref.site);part.set(ref.part);}
        ref={site,part};reverse.set(b,ref);
      }
      const slot=b.count++;ref.site[slot]=id;ref.part[slot]=j;state.slots[j]=slot;
      write(b,slot,id,p);touched.add(b);
    });
  }
  // Include the architectural crown and spire in the visibility bound.
  const bounds=models.map(m=>{
    let top=0,radius=Math.hypot(m.width,m.depth)/2;
    for(const p of m.skyline){
      top=Math.max(top,p.center[1]+p.size[1]/2);
      radius=Math.max(radius,Math.hypot(p.center[0],p.center[2])+Math.hypot(p.size[0],p.size[2])/2);
    }
    return {top,radius,sphere:Math.hypot(top/2,radius)};
  });
  const districts=new Map<string,number[]>();
  sites.forEach(({origin:[x,,z]},id)=>{
    const key=Math.floor(x/144)+","+Math.floor(z/144);
    const ids=districts.get(key);
    if(ids)ids.push(id);else districts.set(key,[id]);
  });
  const cells=Array.from(districts.values(),ids=>{
    let x=0,y=0,z=0;
    for(const id of ids){
      const {origin,model}=sites[id];
      x+=origin[0];y+=origin[1]+bounds[model].top/2;z+=origin[2];
    }
    x/=ids.length;y/=ids.length;z/=ids.length;
    let radius=0,keep=0,top=0;
    for(const id of ids){
      const {origin,model}=sites[id],b=bounds[model],dx=origin[0]-x,dz=origin[2]-z;
      radius=Math.max(radius,Math.hypot(dx,origin[1]+b.top/2-y,dz)+b.sphere+28);
      keep=Math.max(keep,Math.hypot(dx,dz)+b.radius+55);
      top=Math.max(top,b.top);
    }
    return {ids,x,y,z,radius,keep,top};
  });
  const tiers=new Int8Array(sites.length);
  return (eye:ArrayLike<number>,outside?:(x:number,y:number,z:number,r:number)=>boolean,shadowReach=2.5)=>{
    const ranked:{id:number;d:number;toFacade:number;priority:number;nearRadius:number}[]=[];
    tiers.fill(-1);
    function classify(i:number){
      const [x,y,z]=sites[i].origin,b=bounds[sites[i].model],dx=x-eye[0],dz=z-eye[2];
      const groundDistanceSq=dx*dx+dz*dz;
      // Keep off-screen casters near the observer and add hysteresis at the frustum edge.
      const margin=active[i].tier<0?12:28;
      if(outside && groundDistanceSq>(b.radius+b.top*shadowReach+55)**2 &&
        outside(x,y+b.top/2,z,b.sphere+b.top*shadowReach+margin))return;
      tiers[i]=0;
      const dy=Math.max(0,y-eye[1],eye[1]-y-b.top),distanceSq=groundDistanceSq+dy*dy;
      if(distanceSq<290*290){
        const d=Math.sqrt(distanceSq);
        const [c,s]=rotation[i],model=models[sites[i].model];
        const toFacade=Math.hypot(Math.max(0,Math.abs(dx*c+dz*s)-model.width/2),
          Math.max(0,Math.abs(dz*c-dx*s)-model.depth/2),Math.max(0,y-eye[1],eye[1]-y-b.top));
        const tier=active[i].tier;
        const nearRadius=(model.floors<=7?22:12)+(tier===2?5:0);
        // The fourth near slot owns real glazing. Keep its incumbent through
        // small camera sway, but entering another building always takes priority.
        const retain=tier===2 && d<125 && toFacade<nearRadius;
        const priority=toFacade===0?0:retain?Math.max(.0001,toFacade-Math.min(2.5,.75+.15*toFacade)):
          toFacade*(tier>0?.92:1);
        ranked.push({id:i,d,toFacade,priority,nearRadius});
      }
    }
    for(const cell of cells){
      // Both bounds enclose every member's test, including tall off-screen
      // casters and the larger hysteresis margin of an already visible site.
      const shadow=cell.top*shadowReach,dx=eye[0]-cell.x,dz=eye[2]-cell.z;
      if(outside && dx*dx+dz*dz>(cell.keep+shadow)**2 &&
        outside(cell.x,cell.y,cell.z,cell.radius+shadow))continue;
      for(const id of cell.ids)classify(id);
    }
    ranked.sort((a,b)=>a.priority-b.priority || a.d-b.d || a.id-b.id);
    let near=0,middle=0;
    for(const {id,d,toFacade,nearRadius} of ranked){
      if(near<nearLimit && toFacade<nearRadius && d<125){tiers[id]=2;near++;}
      else if(middle<middleLimit && d<(active[id].tier>0?290:255)){tiers[id]=1;middle++;}
    }
    // Retire all outgoing slots before allocating the new neighbourhood.
    const changed:number[]=[];
    tiers.forEach((tier,id)=>{if(tier!==active[id].tier){remove(id);changed.push(id);}});
    for(const id of changed){if(tiers[id]<0)active[id].tier=-1;else add(id,tiers[id]);}
    if(changed.length && showGlass)showGlass(ranked.filter(p=>tiers[p.id]===2 && !models[sites[p.id].model].opaqueStreetGlazing).map(p=>p.id));
    for(const b of touched)refresh(b);touched.clear();
  };
}
