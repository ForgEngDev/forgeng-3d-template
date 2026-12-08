import type { GeometryData, InstancedMesh } from "forgeng";
import type { Region } from "./region.ts";
import type {TownPart} from "./townArchitecture.ts";
import {partMatrix} from "../../src/scene/buildingData.ts";
import {rgb,surface} from "../../src/scene/materials.ts";
import {setInstance} from "../../src/scene/instances.ts";
import {townFacadeTint,townFinish} from "./townFinishes.ts";
import {isSolidFacade,proceduralFacadeFinish} from "./proceduralFacade.ts";
import {entryProximity} from "./entryDoors.ts";
import {inside} from "./math.ts";
import {townContactGeometry} from "./townContacts.ts";
import {skylineBays} from "./skylineBays.ts";

interface TownBatch {mesh:InstancedMesh; count:number}

function mergeDoorGeometries(list:GeometryData[]):GeometryData{
  let verts=0,idxs=0,hasColors=false;
  for(const g of list){verts+=g.positions.length/3;idxs+=g.indices?.length??0;if(g.colors?.length)hasColors=true;}
  const positions=new Float32Array(verts*3),normals=new Float32Array(verts*3),uvs=new Float32Array(verts*2);
  const colors=hasColors?new Float32Array(verts*4):undefined;
  const indices=new Uint32Array(idxs);
  let vOff=0,iOff=0;
  for(const g of list){
    const n=g.positions.length/3,gIndices=g.indices;
    positions.set(g.positions,vOff*3);
    if(g.normals)normals.set(g.normals,vOff*3);
    if(g.uvs)uvs.set(g.uvs,vOff*2);
    if(colors){
      if(g.colors?.length)colors.set(g.colors,vOff*4);
      else for(let k=0;k<n*4;k++)colors[vOff*4+k]=1;
    }
    if(gIndices){
      for(let k=0;k<gIndices.length;k++)indices[iOff+k]=gIndices[k]+vOff;
      iOff+=gIndices.length;
    }
    vOff+=n;
  }
  return colors?{positions,normals,uvs,colors,indices}:{positions,normals,uvs,indices};
}

/** Compact-filter triangles whose vertical centroid falls within [minY, maxY]. */
function filterGeometryByY(g:GeometryData,minY:number,maxY:number):GeometryData{
  const srcIdx=g.indices,pos=g.positions,nrm=g.normals,uvs=g.uvs,col=g.colors;
  if(!srcIdx?.length)return {positions:new Float32Array(0),normals:new Float32Array(0),uvs:new Float32Array(0),indices:new Uint32Array(0)};
  const kept:number[]=[];
  for(let i=0;i+2<srcIdx.length;i+=3){
    const a=srcIdx[i],b=srcIdx[i+1],c=srcIdx[i+2];
    const cy=(pos[a*3+1]+pos[b*3+1]+pos[c*3+1])/3;
    if(cy>=minY && cy<=maxY)kept.push(a,b,c);
  }
  if(!kept.length)return {positions:new Float32Array(0),normals:new Float32Array(0),uvs:new Float32Array(0),indices:new Uint32Array(0)};
  const vertCount=pos.length/3;
  const remap=new Int32Array(vertCount).fill(-1);
  let next=0;
  for(let i=0;i<kept.length;i++){
    const v=kept[i];
    if(remap[v]<0)remap[v]=next++;
  }
  const outPos=new Float32Array(next*3);
  const outNrm=nrm?new Float32Array(next*3):new Float32Array(0);
  const outUvs=uvs?new Float32Array(next*2):new Float32Array(0);
  const outCol=col?.length?new Float32Array(next*4):undefined;
  const outIdx=new Uint32Array(kept.length);
  for(let v=0;v<vertCount;v++){
    const dst=remap[v];
    if(dst<0)continue;
    outPos[dst*3]=pos[v*3];outPos[dst*3+1]=pos[v*3+1];outPos[dst*3+2]=pos[v*3+2];
    if(nrm){outNrm[dst*3]=nrm[v*3];outNrm[dst*3+1]=nrm[v*3+1];outNrm[dst*3+2]=nrm[v*3+2];}
    if(uvs){outUvs[dst*2]=uvs[v*2];outUvs[dst*2+1]=uvs[v*2+1];}
    if(outCol && col){outCol[dst*4]=col[v*4];outCol[dst*4+1]=col[v*4+1];outCol[dst*4+2]=col[v*4+2];outCol[dst*4+3]=col[v*4+3];}
  }
  for(let i=0;i<kept.length;i++)outIdx[i]=remap[kept[i]];
  return outCol?{positions:outPos,normals:outNrm,uvs:outUvs,colors:outCol,indices:outIdx}
    :{positions:outPos,normals:outNrm,uvs:outUvs,indices:outIdx};
}

/** Strictly internal structural skeleton IDs (never exterior balconies/corbels/balusters). */
const INTERIOR_STRUCT_RE=/^(?:deck|L-?\d+:(?:W\d+:)?(?:column|stair|landing|deck:|seat:))/;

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
  showGlass?:(near:number[],enclosed:number[])=>void,
  defer?:(task:()=>Promise<void>)=>void,
  lod?:{nearFadeStart:number;nearFadeEnd:number;middleFadeStart:number;middleFadeEnd:number;shadowFar?:number}) {
  const {sites,models}=region;
  const shapes=new Set<string>();
  type Tier="inside"|"near"|"far"|"skyline";
  type RenderPart=TownPart & {meshKey?:string;entry?:number;contactShape?:string};
  const facadePart=(p:RenderPart,finish:string)=>p.finish?isSolidFacade(p.finish)||
    p.finish==="plain"&&(!!p.meshKey||p.finish===finish&&p.kind==="wall"):!finish&&p.kind==="wall";
  const key=(p:RenderPart,facade:string)=>(p.meshKey??p.contactShape??p.shape??"cube")+"|"+
    (facadePart(p,facade)?proceduralFacadeFinish:p.finish??"plain");
  const skins=new Map<string,GeometryData>();
  const renderModels=models.map((m,index)=>{
    const shell:RenderPart[]=[],nearShell:RenderPart[]=[],sky:RenderPart[]=[],middle:RenderPart[]=[];
    let maxClearY=0;
    for(const group of m.skins??[]){
      if(group.finish==="entry-glazing" && group.geometry.positions.length){
        const pos=group.geometry.positions;
        for(let k=1;k<pos.length;k+=3)if(pos[k]>maxClearY)maxClearY=pos[k];
      }
    }
    for(const entry of m.entries??[]){
      const pos=entry.glass.positions;
      for(let k=1;k<pos.length;k+=3)if(pos[k]>maxClearY)maxClearY=pos[k];
    }
    // Outside (`near`), interior structural/lining geometry is only visible through clear
    // entry/lobby glazing. Above that height, upper windows are opaque until the player enters.
    const lobbyCutoff=m.opaqueStreetGlazing || maxClearY<=0 ? -1 : maxClearY+1.0;
    for(const group of m.skins??[]){
      const meshKey="elevation-"+index+"-"+group.finish;
      skins.set(meshKey,group.geometry);
      const fixedDoorGlass=group.finish==="entry-glazing";
      const p:RenderPart={id:meshKey,meshKey,finish:fixedDoorGlass?"door-glazing":group.finish,kind:"frame",
        center:[0,0,0],size:[1,1,1],variant:0,tint:"#ffffff"};
      if(fixedDoorGlass){
        if(group.geometry.indices.length)middle.push(p);
        continue;
      }
      if(group.geometry.indices.length){
        shell.push(p);
        if(group.finish==="interior-lining"){
          if(lobbyCutoff>0){
            const lobbyLining=filterGeometryByY(group.geometry,-0.5,lobbyCutoff);
            if(lobbyLining.indices?.length){
              const lobbyKey=meshKey+"-lobby";
              skins.set(lobbyKey,lobbyLining);
              nearShell.push({...p,id:lobbyKey,meshKey:lobbyKey});
            }
          }
        }else if(group.finish==="window-sashes" && group.middle?.indices.length && group.geometry.indices.length>36000){
          // Street-level floors (y <= 11.5 m) keep full 3D extruded sashes; upper tower
          // floors use the 25x lighter pre-baked middle sash frames when viewed from outside.
          const lower=filterGeometryByY(group.geometry,-2,11.5);
          const upper=filterGeometryByY(group.middle,11.5,1e6);
          const hybrid=mergeDoorGeometries([lower,upper]);
          if(hybrid.indices?.length){
            const hybridKey=meshKey+"-near-lod";
            skins.set(hybridKey,hybrid);
            nearShell.push({...p,id:hybridKey,meshKey:hybridKey});
          }else nearShell.push(p);
        }else{
          nearShell.push(p);
        }
      }
      let skylinePart:RenderPart|undefined;
      if(group.distant===group.geometry)skylinePart=p;
      else if(group.distant){
        const coarse=meshKey+"-sky";
        if(group.distant.indices.length){skins.set(coarse,group.distant);skylinePart={...p,meshKey:coarse};}
      }else if(group.finish!=="window-sashes" && group.finish!=="interior-lining")skylinePart=p;
      if(skylinePart)sky.push(skylinePart);
      if(group.middle){
        if(group.middle.indices.length){
          const mid=meshKey+"-middle";skins.set(mid,group.middle);middle.push({...p,meshKey:mid});
        }
      }else if(group.middleUsesNear || group.finish==="entry-leaves")middle.push(p);
      else if(skylinePart)middle.push(skylinePart);
    }
    skylineBays(sky,skins,m.facade,m.floors);
    const entries=m.entries??[];
    const middleSolids:GeometryData[]=[];
    for(const [entry,leaf] of entries.entries()){
      if(leaf.solid.indices.length)middleSolids.push(leaf.solid);
      for(const [finish,geometry] of [["entry-leaves",leaf.solid],["door-glazing",leaf.glass]] as const){
        if(!geometry.indices.length)continue;
        const meshKey="door-"+index+"-"+entry+"-"+finish;
        skins.set(meshKey,geometry);
        const p:RenderPart={id:meshKey,meshKey,finish,entry,kind:"frame",center:[0,0,0],size:[1,1,1],variant:0,tint:"#ffffff"};
        shell.push(p);
        nearShell.push(p);
        if(finish!=="door-glazing" && entries.length===1)middle.push(p);
      }
    }
    if(entries.length>1 && middleSolids.length){
      const mergedKey="door-middle-"+index+"-entry-leaves";
      skins.set(mergedKey,mergeDoorGeometries(middleSolids));
      middle.push({id:mergedKey,meshKey:mergedKey,finish:"entry-leaves",kind:"frame",center:[0,0,0],size:[1,1,1],variant:0,tint:"#ffffff"});
    }
    const keepLowRiseRain=m.floors<=3&&(m.family==="house"||m.family==="residential"||m.family==="workshop"||m.family==="warehouse"||m.family==="garageRow");
    const pack=(list:TownPart[],faces:RenderPart[],contactIndex?:0|1,dropAllRain=false,outsideOnly=false)=>{
      const visible:RenderPart[]=[];
      for(const p of list){
        if(p.face||p.liningFace||p.collisionOnly)continue;
        if(p.id.startsWith("urban-rain:")&&(dropAllRain||!keepLowRiseRain))continue;
        if(dropAllRain&&p.id.startsWith("rain:"))continue;
        if(outsideOnly){
          // Drop 3 mm window gaskets, underground basement floors, and interior structural
          // cubes behind opaque upper-floor glazing; all stay intact in `inside` (tier 3).
          if(p.id.startsWith("joinery-stop:"))continue;
          if(p.center[1]+p.size[1]/2<-0.05 && p.kind!=="foundation" && !p.id.startsWith("plinth"))continue;
          if(INTERIOR_STRUCT_RE.test(p.id) && p.center[1]-p.size[1]/2>lobbyCutoff)continue;
        }
        const mask=contactIndex===undefined?undefined:p.contactMasks?.[contactIndex];
        if(mask===0)continue;
        if(mask!==undefined&&mask!==63){
          const contactShape="contact-box-"+mask;
          if(!skins.has(contactShape))skins.set(contactShape,townContactGeometry(mask));
          visible.push({...p,contactShape});
        }else visible.push(p);
      }
      return [...visible,...faces];
    };
    const insideGlassFinishes=new Set(["street-glazing","glass","villa-glazing","filtered-curtain","landmark","door-glazing"]);
    const insideShell=shell.filter(p=>!insideGlassFinishes.has(p.finish??""));
    return {near:pack(m.near.filter(p=>!p.indoor),nearShell,0,false,true),inside:pack(m.near,insideShell,1),
      far:pack(m.far,middle,undefined,true),skyline:pack(skylineRoofParts(m.skyline),sky,undefined,true)};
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
  const usage=variants.map(v=>{
    const m=renderModels[v.model];
    return {near:histogram(m.near,v),inside:histogram(m.inside,v),far:histogram(m.far,v),skyline:histogram(m.skyline,v)};
  });
  // The overview needs only the skyline. Build the detailed transforms once,
  // when a player first approaches a building of that model.
  function prepare(parts:RenderPart[],facade:string){
    return parts.map(p=>({shape:key(p,facade),entry:p.entry,matrix:partMatrix(p,0),color:rgb(p.tint??surface(p.kind,"warm",p).color),
      paint:p.finish==="skyline-bays"||facadePart(p,facade)&&p.finish===facade,flatRoof:p.id.startsWith("weather-roof:") || p.group==="roof" && p.id.startsWith("deck") && p.tint==="#707571"}));
  }
  const templates=models.map(():Partial<Record<Tier,ReturnType<typeof prepare>>>=>({}));
  // Upper bound the detailed instances that can share one camera cell.
  const bounds=models.map(m=>{
    let low=0,top=0,halfX=m.width/2,halfZ=m.depth/2;
    for(const p of [...m.near,...m.skyline]){
      if(p.indoor)continue;
      low=Math.min(low,p.center[1]-p.size[1]/2);
      top=Math.max(top,p.center[1]+p.size[1]/2);
      const c=Math.abs(Math.cos(p.yaw??0)),s=Math.abs(Math.sin(p.yaw??0));
      halfX=Math.max(halfX,Math.abs(p.center[0])+(c*p.size[0]+s*p.size[2])/2);
      halfZ=Math.max(halfZ,Math.abs(p.center[2])+(s*p.size[0]+c*p.size[2])/2);
    }
    const radius=Math.hypot(halfX,halfZ),midY=(top+low)/2;
    return {low,top,midY,halfX,halfZ,radius,sphere:Math.hypot((top-low)/2,radius)};
  });
  const cellSize=160;
  const nearFadeStart=lod?.nearFadeStart??38,nearFadeEnd=lod?.nearFadeEnd??52;
  const middleFadeStart=lod?.middleFadeStart??115,middleFadeEnd=lod?.middleFadeEnd??140;
  const shadowReachMax=lod?.shadowFar??460,shadowReachMaxSq=shadowReachMax*shadowReachMax;
  const nearExit=nearFadeEnd+4,middleExit=middleFadeEnd+6;
  function neighbourhood(radius:number){
    const cells=new Map<string,number[]>();
    for(const [id,site] of sites.entries()){
      const [x,,z]=site.origin;
      const reach=radius+bounds[site.model].radius;
      for(let j=Math.floor((z-reach)/cellSize);j<=Math.floor((z+reach)/cellSize);j++)
        for(let i=Math.floor((x-reach)/cellSize);i<=Math.floor((x+reach)/cellSize);i++){
          const key=i+","+j;let counts=cells.get(key);
          if(!counts){counts=Array(variants.length).fill(0);cells.set(key,counts);}
          counts[siteVariants[id]]++;
        }
    }
    const counts=Array.from(cells.values()),peaks=populationByVariant(counts);
    return {counts,peaks};
  }
  function populationByVariant(cells:number[][]){
    const peaks=Array<number>(variants.length).fill(0);
    for(const cell of cells)for(let v=0;v<cell.length;v++)peaks[v]=Math.max(peaks[v],cell[v]);
    return peaks;
  }
  const close=neighbourhood(nearExit),middle=neighbourhood(middleExit);
  const population=Array<number>(variants.length).fill(0);
  for(const variant of siteVariants)population[variant]++;
  const batches=new Map<string,T>();
  const deferredShapes:{shape:string;geometry:string;finish:string;capacity:number}[]=[];
  for(const shape of shapes){
    const counts=usage.map(m=>({
      near:m.near.get(shape)??0,
      inside:m.inside.get(shape)??0,
      far:m.far.get(shape)??0,
      sky:m.skyline.get(shape)??0,
    }));
    function extra(cells:typeof close,tier:"near"|"far"){
      const gains=counts.map((n,v)=>({v,gain:n[tier]})).filter(n=>n.gain>0);
      if(gains.length<2)return gains.length?gains[0].gain*cells.peaks[gains[0].v]:0;
      let maximum=0;
      for(const cell of cells.counts){
        let total=0;
        for(const {v,gain} of gains)total+=gain*cell[v];
        maximum=Math.max(maximum,total);
      }
      return maximum;
    }
    const skyTotal=counts.reduce((sum,n,v)=>sum+population[v]*n.sky,0);
    // At most one building can be enclosed (`inside`) at any moment; only add its delta above `near`.
    const insideExtra=counts.reduce((max,n)=>Math.max(max,Math.max(0,n.inside-n.near)),0);
    const capacity=skyTotal+extra(close,"near")+extra(middle,"far")+insideExtra;
    if(!capacity)continue;
    const [geometry,finish]=shape.split("|");
    if(defer && skyTotal===0){
      deferredShapes.push({shape,geometry,finish,capacity});
      continue;
    }
    const b=await create(geometry,finish,capacity,skins.get(geometry));
    if(b) batches.set(shape,b);
  }
  let detailsReady=deferredShapes.length===0;
  if(detailsReady)skins.clear();
  if(defer && deferredShapes.length){
    defer(async()=>{
      for(const item of deferredShapes){
        const b=await create(item.geometry,item.finish,item.capacity,skins.get(item.geometry));
        if(b) batches.set(item.shape,b);
      }
      deferredShapes.length=0;
      skins.clear();
      detailsReady=true;
    });
  }
  const active=sites.map(()=>({
    tier:-1,slots:new Int32Array(0),
    blendTier:-1,blendSlots:new Int32Array(0),
    fade:0,doors:undefined as Float32Array|undefined,
  }));
  const reverse=new Map<T,{site:Int32Array;part:Int32Array;blend:Uint8Array}>();
  const matrix=new Float32Array(16),rotation=sites.map(s=>[Math.cos(s.yaw),Math.sin(s.yaw)]);
  const parts=(id:number,tier:number)=>{
    const index=sites[id].model,name=tier===3?"inside":tier===2?"near":tier===1?"far":"skyline";
    let list=templates[index][name];
    if(!list){
      list=prepare(renderModels[index][name],models[index].facade);
      templates[index][name]=list;
      renderModels[index][name]=[];
    }
    return list;
  };
  const primaryAlpha=(id:number)=>active[id].blendTier>=0?-(1+active[id].fade/16):1;
  const blendAlpha=(id:number)=>-(3+active[id].fade/16);
  const rgba=[1,1,1,1];
  function write(b:T,slot:number,id:number,p:ReturnType<typeof parts>[number],alpha=1){
    let [c,s]=rotation[id];
    const site=sites[id],origin=site.origin;
    let translateX=origin[0],translateZ=origin[2];
    const open=p.entry===undefined?0:active[id].doors?.[p.entry]??0;
    if(open && p.entry!==undefined){
      const {pivot,angle}=models[site.model].entries![p.entry];
      const yaw=site.yaw+angle*open,cos=Math.cos(yaw),sin=Math.sin(yaw);
      translateX+=(c-cos)*pivot[0]-(s-sin)*pivot[2];
      translateZ+=(s-sin)*pivot[0]+(c-cos)*pivot[2];
      c=cos;s=sin;
    }
    matrix.set(p.matrix);
    for(const k of [0,4,8,12]){
      const x=p.matrix[k],z=p.matrix[k+2];matrix[k]=c*x-s*z;matrix[k+2]=s*x+c*z;
    }
    matrix[12]+=translateX;matrix[13]+=origin[1];matrix[14]+=translateZ;
    const finish=finishes[id];
    const col=p.flatRoof?finish.roof:p.paint?finish.tint:p.color;
    rgba[0]=col[0];rgba[1]=col[1];rgba[2]=col[2];rgba[3]=alpha;
    setInstance(b.mesh,slot,matrix,rgba);
  }
  const touched=new Set<T>();
  function removeTier(id:number,tier:number,slots:Int32Array){
    if(tier<0)return;
    const old=parts(id,tier);
    for(let j=old.length-1;j>=0;j--){
      const b=batches.get(variants[siteVariants[id]].keys.get(old[j].shape)!);if(!b)continue;
      const ref=reverse.get(b)!,slot=slots[j],tail=--b.count;
      if(slot!==tail){
        const owner=ref.site[tail],part=ref.part[tail],isBlend=ref.blend[tail];
        ref.site[slot]=owner;ref.part[slot]=part;ref.blend[slot]=isBlend;
        if(isBlend){
          active[owner].blendSlots[part]=slot;
          write(b,slot,owner,parts(owner,active[owner].blendTier)[part],blendAlpha(owner));
        }else{
          active[owner].slots[part]=slot;
          write(b,slot,owner,parts(owner,active[owner].tier)[part],primaryAlpha(owner));
        }
      }
      touched.add(b);
    }
  }
  function remove(id:number){
    const state=active[id];
    if(state.blendTier>=0)removeTier(id,state.blendTier,state.blendSlots);
    if(state.tier>=0)removeTier(id,state.tier,state.slots);
    state.tier=-1;state.blendTier=-1;state.fade=0;
  }
  function addTier(id:number,tier:number,isBlend:boolean,alpha:number){
    const list=parts(id,tier),state=active[id];
    let slots=isBlend?state.blendSlots:state.slots;
    if(slots.length!==list.length){
      slots=new Int32Array(list.length);
      if(isBlend)state.blendSlots=slots;else state.slots=slots;
    }
    list.forEach((p,j)=>{
      const b=batches.get(variants[siteVariants[id]].keys.get(p.shape)!);if(!b)return;
      let ref=reverse.get(b);
      if(!ref || b.count>=ref.site.length){
        const count=Math.max(256,2*(ref?.site.length??0)),site=new Int32Array(count),part=new Int32Array(count),blend=new Uint8Array(count);
        if(ref){site.set(ref.site);part.set(ref.part);blend.set(ref.blend);}
        ref={site,part,blend};reverse.set(b,ref);
      }
      const slot=b.count++;ref.site[slot]=id;ref.part[slot]=j;ref.blend[slot]=isBlend?1:0;slots[j]=slot;
      write(b,slot,id,p,alpha);touched.add(b);
    });
  }
  function add(id:number,tier:number,blendTier:number,fade:number){
    const state=active[id];
    state.tier=tier;state.blendTier=blendTier;state.fade=fade;
    addTier(id,tier,false,primaryAlpha(id));
    if(blendTier>=0)addTier(id,blendTier,true,blendAlpha(id));
  }
  function refreshFade(id:number,fade:number){
    const state=active[id];
    state.fade=fade;
    const pAlpha=primaryAlpha(id),bAlpha=blendAlpha(id);
    if(state.tier>=0){
      const list=parts(id,state.tier);
      for(let j=0;j<list.length;j++){
        const b=batches.get(variants[siteVariants[id]].keys.get(list[j].shape)!);
        if(b){write(b,state.slots[j],id,list[j],pAlpha);touched.add(b);}
      }
    }
    if(state.blendTier>=0){
      const list=parts(id,state.blendTier);
      for(let j=0;j<list.length;j++){
        const b=batches.get(variants[siteVariants[id]].keys.get(list[j].shape)!);
        if(b){write(b,state.blendSlots[j],id,list[j],bAlpha);touched.add(b);}
      }
    }
  }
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
      x+=origin[0];y+=origin[1]+bounds[model].midY;z+=origin[2];
    }
    x/=ids.length;y/=ids.length;z/=ids.length;
    let radius=0,keep=0,top=0;
    for(const id of ids){
      const {origin,model}=sites[id],b=bounds[model],dx=origin[0]-x,dz=origin[2]-z;
      radius=Math.max(radius,Math.hypot(dx,origin[1]+b.midY-y,dz)+b.sphere+28);
      keep=Math.max(keep,Math.hypot(dx,dz)+b.radius+nearExit);
      top=Math.max(top,b.top);
    }
    return {ids,x,y,z,radius,keep,top};
  });
  const tiers=new Int8Array(sites.length);
  const blendTiers=new Int8Array(sites.length);
  const fades=new Uint8Array(sites.length);
  const nearbyDoors=new Set<number>();
  const doorChanges=new Set<number>(),departed=new Set<number>();
  const changed:number[]=[];
  const glassNear:number[]=[],glassEnclosed:number[]=[];
  function fadeStep(distance:number,lo:number,hi:number){
    const t=Math.max(0,Math.min(1,(distance-lo)/(hi-lo)));
    return Math.round(16*t*t*(3-2*t));
  }
  return (eye:ArrayLike<number>,outside?:(x:number,y:number,z:number,r:number)=>boolean,shadowReach=2.5,walking=false,visitor?:{id:number;position:ArrayLike<number>},occluded?:(x:number,topY:number,z:number,radius:number)=>boolean)=>{
    doorChanges.clear();departed.clear();
    for(const id of nearbyDoors)departed.add(id);
    tiers.fill(-1);blendTiers.fill(-1);fades.fill(0);
    function classify(i:number){
      const [x,y,z]=sites[i].origin,b=bounds[sites[i].model],dx=x-eye[0],dz=z-eye[2];
      const groundDistanceSq=dx*dx+dz*dz;
      // Keep off-screen casters near the observer and add hysteresis at the frustum edge.
      const margin=active[i].tier<0?12:28;
      if(outside && groundDistanceSq>(b.radius+b.top*shadowReach+nearExit)**2 &&
        outside(x,y+b.midY,z,b.sphere+b.top*shadowReach+margin))return;
      const [c,s]=rotation[i],model=models[sites[i].model];
      const u=-dx*c-dz*s,v=dx*s-dz*c,h=eye[1]-y;
      const distance=Math.hypot(Math.max(0,Math.abs(u)-b.halfX),Math.max(0,Math.abs(v)-b.halfZ),
        Math.max(0,b.low-h,h-b.top));
      const enclosed=distance===0 && h>=b.low+.15 && h<=b.top &&
        model.envelope?.plates.some(plate=>inside([u,v],plate));
      // Off-screen buildings retained solely for shadow casting only need skyline HLOD geometry,
      // and beyond the directional shadow cascade reach (460 m) they cannot cast visible shadows.
      const offscreenShadowOnly=!enclosed && !!outside && distance>16 && outside(x,y+b.midY,z,b.sphere+margin);
      if(offscreenShadowOnly && groundDistanceSq>shadowReachMaxSq)return;
      // Conservative 2.5D urban horizon occlusion: buildings strictly behind closer blocks
      // either drop completely (beyond shadow reach / night) or downgrade to skyline shadow-only.
      const hiddenBehindBlocks=!enclosed && !offscreenShadowOnly && !!occluded && occluded(x,y+b.top,z,b.radius);
      if(hiddenBehindBlocks && (shadowReach<=0 || groundDistanceSq>Math.min(shadowReachMax,b.radius+b.top*shadowReach+24)**2))return;
      if(!detailsReady){
        tiers[i]=0;
      }else if(enclosed){
        tiers[i]=3;
      }else if(offscreenShadowOnly || hiddenBehindBlocks){
        tiers[i]=0;
      }else if(distance<=nearFadeStart){
        tiers[i]=2;
      }else if(distance<nearFadeEnd){
        const step=fadeStep(distance,nearFadeStart,nearFadeEnd);
        if(step<=0)tiers[i]=2;
        else if(step>=16)tiers[i]=1;
        else{tiers[i]=2;blendTiers[i]=1;fades[i]=step;}
      }else if(distance<=middleFadeStart){
        tiers[i]=1;
      }else if(distance<middleFadeEnd){
        const step=fadeStep(distance,middleFadeStart,middleFadeEnd);
        if(step<=0)tiers[i]=1;
        else if(step>=16)tiers[i]=0;
        else{tiers[i]=1;blendTiers[i]=0;fades[i]=step;}
      }else{
        tiers[i]=0;
      }
      const arrival=visitor?.id===i?visitor.position:undefined;
      if((walking && distance<4.4 || arrival) && model.entries?.length){
        departed.delete(i);
        const amounts=active[i].doors??new Float32Array(model.entries.length);
        const localEye=[u,h,v];
        const guest=arrival?[(arrival[0]-x)*c+(arrival[2]-z)*s,arrival[1]-y+1.5,-(arrival[0]-x)*s+(arrival[2]-z)*c]:undefined;
        let changed=false,open=false;
        for(const [entry,leaf] of model.entries.entries()){
          const amount=Math.fround(Math.max(walking?entryProximity(leaf.trigger,localEye):0,guest?entryProximity(leaf.trigger,guest):0));
          changed ||=amount!==amounts[entry];
          open ||=amount>0;
          amounts[entry]=amount;
        }
        active[i].doors=open?amounts:undefined;
        if(open)nearbyDoors.add(i);else nearbyDoors.delete(i);
        if(changed)doorChanges.add(i);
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
    for(const id of departed){
      nearbyDoors.delete(id);active[id].doors=undefined;
      doorChanges.add(id);
    }
    // Retire all outgoing slots before allocating the new neighbourhood.
    changed.length=0;
    for(let id=0;id<tiers.length;id++){
      const tier=tiers[id],state=active[id];
      if(tier!==state.tier || blendTiers[id]!==state.blendTier){
        remove(id);changed.push(id);
      }else if(fades[id]!==state.fade){
        refreshFade(id,fades[id]);
      }
    }
    for(let i=0;i<changed.length;i++){
      const id=changed[i];
      doorChanges.delete(id);
      if(tiers[id]>=0)add(id,tiers[id],blendTiers[id],fades[id]);
    }
    for(const id of doorChanges){
      if(active[id].tier<0)continue;
      const pAlpha=primaryAlpha(id);
      const list=parts(id,active[id].tier);
      for(let j=0;j<list.length;j++){
        const p=list[j];
        if(p.entry===undefined)continue;
        const b=batches.get(variants[siteVariants[id]].keys.get(p.shape)!);
        if(b)write(b,active[id].slots[j],id,p,pAlpha);
      }
    }
    if(changed.length && showGlass){
      glassNear.length=0;glassEnclosed.length=0;
      for(let id=0;id<sites.length;id++){
        const tier=tiers[id];
        if(tier>=2 && !models[sites[id].model].opaqueStreetGlazing)glassNear.push(id);
        if(tier===3)glassEnclosed.push(id);
      }
      showGlass(glassNear,glassEnclosed);
    }
    for(const b of touched)refresh(b);touched.clear();
  };
}
