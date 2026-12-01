import {surfaceGeometry} from "./renderGeometry.ts";
import type {Scene,StandardMesh} from "forgeng";
import type {Region} from "./region.ts";

type Pane=StandardMesh & {renderInMainPass:boolean};
type Slot={site:number;pane?:Pane;triangles:number};

/** Pool the transparent glass of open entrance doors at street level. */
export class TownGlass{
  private pools=new Map<number,Slot[]>();
  private visible=true;
  private disposed=false;
  private scene:Scene;
  private region:Region;
  private prepare?:(mesh:StandardMesh)=>void;
  constructor(scene:Scene,region:Region,prepare?:(mesh:StandardMesh)=>void){
    this.scene=scene;this.region=region;this.prepare=prepare;
  }
  update(ids:number[]){
    for(const slots of this.pools.values())for(const slot of slots){
      if(slot.site>=0 && !ids.includes(slot.site)){slot.site=-1;if(slot.pane)slot.pane.renderInMainPass=false;}
    }
    for(const id of ids){
      const model=this.region.sites[id].model;
      const slots=this.pools.get(model)??[];
      if(slots.some(s=>s.site===id))continue;
      const geometry=this.region.models[model].skins.find(s=>s.finish==="entry-glazing")?.geometry;
      if(!geometry?.indices.length)continue;
      let slot=slots.find(s=>s.site<0);
      if(!slot){
        slot={site:id,triangles:geometry.indices.length/3};slots.push(slot);this.pools.set(model,slots);
        const entry=slot;
        const builder=this.scene.add.meshFromGeometryData(surfaceGeometry(geometry,false)).setMaterialPreset("ClearGlass").castShadows(false).name("town/entry-glass");
        builder.skipCooperativeYield?.();
        void builder.build().then(mesh=>{
          if(this.disposed){mesh.destroy();return;}
          this.prepare?.(mesh);entry.pane=mesh as Pane;this.place(entry);
        }).catch(err=>console.warn("Town entrance glazing unavailable",err));
      }else{slot.site=id;this.place(slot);}
    }
  }
  private place(slot:Slot){
    const mesh=slot.pane;
    if(!mesh)return;
    mesh.renderInMainPass=this.visible && slot.site>=0;
    if(slot.site<0)return;
    const {origin,yaw}=this.region.sites[slot.site];
    const pose=mesh.transform as unknown as {setPosition(x:number,y:number,z:number):void;setRotation(x:number,y:number,z:number):void};
    pose.setPosition(...origin);pose.setRotation(0,yaw,0);
  }
  show(value:boolean){this.visible=value;for(const slots of this.pools.values())for(const slot of slots)this.place(slot);}
  stats(){
    let batches=0,triangles=0;
    for(const slots of this.pools.values())for(const slot of slots)if(slot.pane?.renderInMainPass){batches++;triangles+=slot.triangles;}
    return {batches,triangles};
  }
  destroy(){this.disposed=true;for(const slots of this.pools.values())for(const slot of slots)slot.pane?.destroy();this.pools.clear();}
}
