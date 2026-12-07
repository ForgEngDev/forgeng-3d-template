import {surfaceGeometry} from "./renderGeometry.ts";
import type {GeometryData,Scene,StandardMesh} from "forgeng";
import type {Region} from "./region.ts";

type Pane=StandardMesh & {renderInMainPass:boolean};
type Slot={site:number;pane?:Pane;triangles:number};

const INSIDE_GLASS_FINISHES=new Set(["street-glazing","glass","villa-glazing","filtered-curtain","landmark"]);

function mergeGlazing(parts:GeometryData[]):GeometryData|undefined{
  let vertexCount=0,indexCount=0;
  for(const g of parts){
    const idx=g.indices;
    if(!idx?.length)continue;
    vertexCount+=g.positions.length/3;
    indexCount+=idx.length;
  }
  if(!indexCount)return undefined;
  const positions=new Float32Array(vertexCount*3);
  const normals=new Float32Array(vertexCount*3);
  const uvs=new Float32Array(vertexCount*2);
  const indices=new Uint32Array(indexCount);
  let vOff=0,iOff=0;
  for(const g of parts){
    const idx=g.indices;
    if(!idx?.length)continue;
    const count=g.positions.length/3;
    positions.set(g.positions,vOff*3);
    if(g.normals)normals.set(g.normals,vOff*3);
    if(g.uvs && g.uvs.length===count*2)uvs.set(g.uvs,vOff*2);
    for(let i=0;i<idx.length;i++)indices[iOff+i]=idx[i]+vOff;
    vOff+=count;
    iOff+=idx.length;
  }
  return {positions,normals,uvs,indices};
}

/** Pool the transparent glass of open entrance doors at street level, plus
 * true see-through ClearGlass windows for whichever building the player is currently inside. */
export class TownGlass{
  private pools=new Map<number,Slot[]>();
  private insidePools=new Map<number,Slot[]>();
  private insideCache=new Map<number,GeometryData|null>();
  private visible=true;
  private disposed=false;
  private scene:Scene;
  private region:Region;
  private insideRegion:Region;
  private prepare?:(mesh:StandardMesh,insideWindow?:boolean)=>void;
  constructor(scene:Scene,region:Region,prepare?:(mesh:StandardMesh,insideWindow?:boolean)=>void,insideRegion:Region=region){
    this.scene=scene;this.region=region;this.insideRegion=insideRegion;this.prepare=prepare;
  }
  private insideGeometry(model:number):GeometryData|undefined{
    let cached=this.insideCache.get(model);
    if(cached===undefined){
      const skins=this.insideRegion.models[model]?.skins??[];
      cached=mergeGlazing(skins.filter(s=>INSIDE_GLASS_FINISHES.has(s.finish)).map(s=>s.geometry))??null;
      this.insideCache.set(model,cached);
    }
    return cached??undefined;
  }
  private syncPool(pools:Map<number,Slot[]>,ids:number[],insideWindow:boolean){
    const source=insideWindow?this.insideRegion:this.region;
    for(const slots of pools.values())for(const slot of slots){
      if(slot.site>=0 && !ids.includes(slot.site)){slot.site=-1;if(slot.pane)slot.pane.renderInMainPass=false;}
    }
    for(const id of ids){
      const model=source.sites[id].model;
      const slots=pools.get(model)??[];
      if(slots.some(s=>s.site===id))continue;
      const geometry=insideWindow
        ?this.insideGeometry(model)
        :source.models[model].skins.find(s=>s.finish==="entry-glazing")?.geometry;
      const indices=geometry?.indices;
      if(!geometry||!indices?.length)continue;
      let slot=slots.find(s=>s.site<0);
      if(!slot){
        slot={site:id,triangles:indices.length/3};slots.push(slot);pools.set(model,slots);
        const entry=slot;
        const builder=this.scene.add.meshFromGeometryData(surfaceGeometry(geometry,false))
          .setMaterialPreset("ClearGlass").castShadows(false).name(insideWindow?"town/inside-glass":"town/entry-glass");
        builder.skipCooperativeYield?.();
        void builder.build().then(mesh=>{
          if(this.disposed){mesh.destroy();return;}
          this.prepare?.(mesh,insideWindow);entry.pane=mesh as Pane;this.place(entry,insideWindow);
        }).catch(err=>console.warn("Town glazing unavailable",err));
      }else{slot.site=id;this.place(slot,insideWindow);}
    }
  }
  update(ids:number[],enclosed:number[]=[]){
    this.syncPool(this.pools,ids,false);
    this.syncPool(this.insidePools,enclosed,true);
  }
  private place(slot:Slot,insideWindow:boolean){
    const mesh=slot.pane;
    if(!mesh)return;
    mesh.renderInMainPass=this.visible && slot.site>=0;
    if(slot.site<0)return;
    const source=insideWindow?this.insideRegion:this.region;
    const {origin,yaw}=source.sites[slot.site];
    const pose=mesh.transform as unknown as {setPosition(x:number,y:number,z:number):void;setRotation(x:number,y:number,z:number):void};
    pose.setPosition(...origin);pose.setRotation(0,yaw,0);
  }
  show(value:boolean){
    this.visible=value;
    for(const slots of this.pools.values())for(const slot of slots)this.place(slot,false);
    for(const slots of this.insidePools.values())for(const slot of slots)this.place(slot,true);
  }
  stats(){
    let batches=0,triangles=0;
    for(const map of [this.pools,this.insidePools])
      for(const slots of map.values())for(const slot of slots)if(slot.pane?.renderInMainPass){batches++;triangles+=slot.triangles;}
    return {batches,triangles};
  }
  destroy(){
    this.disposed=true;
    for(const map of [this.pools,this.insidePools]){
      for(const slots of map.values())for(const slot of slots)slot.pane?.destroy();
      map.clear();
    }
  }
}
