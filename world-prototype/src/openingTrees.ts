import type {InstancedMesh,Scene} from "forgeng";
import {setInstance} from "../../src/scene/instances.ts";
import {rgb} from "../../src/scene/materials.ts";
import type {Season} from "./vegetationSeason.ts";
import type {OutsideSphere} from "./cameraFrustum.ts";
import {ForestLod,type TreeTier} from "./forestLod.ts";
import type {Plant,PlantKind} from "./planting.ts";
import type {PlantSurface} from "./plantModels.ts";
import {surfaceGeometry} from "./renderGeometry.ts";
import {hasDetailedTreeCrown,loadTreesBinding,obalaPlantTier,prepareTreesSurfaces,treesMaterialRole,type TreesBinding,type TreesTextureRole} from "./treesAdapter.ts";

type TreeKind=Exclude<PlantKind,"fern">;
type View={eye:ArrayLike<number>;matrix:ArrayLike<number>;focal:number;outside:OutsideSphere;shadowReach:number};
const streamedTiers=["near","middle"] as const;

/** Multiple requested LODs can temporarily resolve to the same resident model.
 * Merge their complementary masks so the tree stays solid during a download. */
class TreeDraw {
  private ids:Int32Array;
  private masks:Float32Array;
  private previousIds:Int32Array;
  private previousMasks:Float32Array;
  private slots:Int32Array;
  private count=0;
  private visibleCount=0;
  readonly meshes:InstancedMesh[];
  readonly capacity:number;
  constructor(meshes:InstancedMesh[],capacity:number,treeCount:number){
    this.meshes=meshes;this.capacity=capacity;
    this.ids=new Int32Array(capacity);
    this.masks=new Float32Array(capacity);
    this.previousIds=new Int32Array(capacity).fill(-1);
    this.previousMasks=new Float32Array(capacity);
    this.slots=new Int32Array(treeCount).fill(-1);
  }
  add(id:number,mask:number){
    const slot=this.slots[id];
    if(slot>=0 && slot<this.count && this.ids[slot]===id){this.masks[slot]=1;return;}
    this.slots[id]=this.count;
    this.ids[this.count]=id;
    this.masks[this.count++]=mask;
  }
  flush(forest:ForestLod){
    for(let i=0;i<this.count;i++){
      const id=this.ids[i],alpha=this.masks[i];
      if(this.previousIds[i]===id && this.previousMasks[i]===alpha)continue;
      this.previousIds[i]=id;this.previousMasks[i]=alpha;
      const offset=3*id,tones=forest.tones;
      const color=[tones[offset],tones[offset+1],tones[offset+2],alpha];
      for(const mesh of this.meshes)setInstance(mesh,i,forest.matrices[id],color);
    }
    if(this.visibleCount!==this.count){
      for(const mesh of this.meshes)mesh.setInstanceCount(this.count);
      this.visibleCount=this.count;
    }
    this.count=0;
  }
  dispose(){for(const mesh of this.meshes)mesh.destroy();}
}

export function openingTrees(scene:Scene,signal:AbortSignal,changed:()=>void,getBinding=loadTreesBinding,season:Season="summer"){
  let alive=true,binding:TreesBinding|undefined,bindingPending=false;
  let bindingRetry:ReturnType<typeof setTimeout>|undefined;
  const timers=new Set<ReturnType<typeof setTimeout>>();
  const draws=new Set<TreeDraw>();
  const updates:((view:View)=>void)[]=[];
  let dirty=true,lastFocal=-1,lastShadowReach=-1;
  const lastView=new Float32Array(16);
  function invalidate(){dirty=true;changed();}
  // GPU builds are serial. A sudden flight can invalidate a queued near build.
  let tail=Promise.resolve();
  function connect(){
    if(binding || bindingPending || !alive || signal.aborted)return;
    bindingPending=true;
    void getBinding(scene).then(result=>{
      if(alive && !signal.aborted){binding=result;invalidate();}
    }).catch(()=>{
      if(alive && !signal.aborted)bindingRetry=setTimeout(connect,10000);
    }).finally(()=>{bindingPending=false;});
  }
  connect();

  async function build(surfaces:PlantSurface[],capacity:number,total:number,tier:TreeTier,
    prepare:(mesh:InstancedMesh,surface:PlantSurface)=>void|Promise<void>){
    const meshes:InstancedMesh[]=[];
    try{
      for(const surface of surfaces){
        if(!alive || signal.aborted)throw new DOMException("Opening closed","AbortError");
        const builder=scene.add.instancedMesh(surfaceGeometry(surface.mesh),capacity,1)
          .name("opening-tree-"+surface.kind+"-"+tier).castShadows(tier!=="far");
        if(tier==="far")builder.skipCooperativeYield();
        const mesh=await builder.build();
        mesh.setInstanceCount(0);meshes.push(mesh);
        const [red,green,blue]=rgb(surface.color);
        mesh.setColor(red,green,blue,1);
        if(!alive || signal.aborted)throw new DOMException("Opening closed","AbortError");
        await prepare(mesh,surface);
      }
      if(!alive || signal.aborted)throw new DOMException("Opening closed","AbortError");
      const draw=new TreeDraw(meshes,capacity,total);
      draws.add(draw);
      return draw;
    }catch(error){for(const mesh of meshes)mesh.destroy();throw error;}
  }
  async function buildApi(kind:TreeKind,tier:TreeTier,capacity:number,total:number){
    const {api,materials}=binding!;
    const surfaces=obalaPlantTier(api,kind,tier,season);
    await prepareTreesSurfaces(materials,surfaces);
    return build(surfaces,capacity,total,tier,(mesh,surface)=>{
      if(surface.texture)materials.apply(mesh,treesMaterialRole(surface.texture as TreesTextureRole),surface.treesFinish);
    });
  }

  async function add(kind:TreeKind,sites:Float32Array,local:()=>PlantSurface,
    prepareLocal:(mesh:InstancedMesh,role:string)=>Promise<void>){
    const plants:Plant[]=[];
    // The opening packet stores opposite yaw for its original matrix convention.
    for(let k=0;k<sites.length;k+=8)plants.push({kind,origin:[sites[k],sites[k+1],sites[k+2]],yaw:-sites[k+3],scale:sites[k+4],
      dryness:Math.max(0,Math.min(1,(.90-sites[k+6])/.10))});
    const total=plants.length;
    if(!total)return;
    const forest=new ForestLod(plants,false,hasDetailedTreeCrown(kind));
    const distant=await build([local()],total,total,"far",(mesh,surface)=>surface.texture?prepareLocal(mesh,surface.texture):undefined);
    const resident:Partial<Record<"near"|"middle",TreeDraw>>={};
    const staged:Partial<Record<"near"|"middle",TreeDraw>>={};
    const pending=new Set<"near"|"middle">(),retryAt:Partial<Record<"near"|"middle",number>>={};
    const demand={near:0,middle:0};
    function request(tier:"near"|"middle"){
      if(!binding || !demand[tier] || pending.has(tier) || staged[tier] ||
        (resident[tier]?.capacity??0)>=demand[tier] || performance.now()<(retryAt[tier]??0))return;
      pending.add(tier);
      tail=tail.then(async()=>{
        await new Promise<void>(resolve=>setTimeout(resolve,0));
        if(!alive || signal.aborted || !demand[tier])return;
        const capacity=Math.min(total,Math.max(16,Math.ceil(demand[tier]*1.35)));
        staged[tier]=await buildApi(kind,tier,capacity,total);
        invalidate();
      }).catch(error=>{
        if(!alive || signal.aborted)return;
        console.warn("Could not prepare opening tree",kind,tier,error);
        retryAt[tier]=performance.now()+10000;
        const timer=setTimeout(()=>{timers.delete(timer);if(alive)invalidate();},10010);
        timers.add(timer);
      }).finally(()=>{pending.delete(tier);});
    }
    updates.push(({eye,matrix,focal,outside,shadowReach})=>{
      forest.update(eye,matrix[3],matrix[7],matrix[11],focal,outside,shadowReach);
      for(const tier of streamedTiers){
        const next=staged[tier];
        if(next){
          const previous=resident[tier];
          if(previous){previous.dispose();draws.delete(previous);}
          resident[tier]=next;delete staged[tier];
        }
      }
      const {near,middle,far}=forest.levels;
      demand.near=near.count;
      const hero=resident.near && resident.near.capacity>=near.count?resident.near:undefined;
      // When the hero is in flight, its trees can use a resident forest mesh.
      demand.middle=Math.min(total,middle.count+(hero?0:near.count));
      const stand=resident.middle && resident.middle.capacity>=demand.middle?resident.middle:undefined;
      near.forEach((id,mask)=>(hero??stand??distant).add(id,mask));
      middle.forEach((id,mask)=>(stand??distant).add(id,mask));
      far.forEach((id,mask)=>distant.add(id,mask));
      distant.flush(forest);
      for(const tier of streamedTiers)resident[tier]?.flush(forest);
      request("near");request("middle");
    });
  }
  return {add,update(view:View){
    if(!dirty && view.focal===lastFocal && view.shadowReach===lastShadowReach &&
      lastView.every((v,i)=>v===view.matrix[i]))return;
    dirty=false;lastView.set(view.matrix);lastFocal=view.focal;lastShadowReach=view.shadowReach;
    for(const update of updates)update(view);
  },dispose(){
    alive=false;
    clearTimeout(bindingRetry);
    for(const timer of timers)clearTimeout(timer);
    for(const draw of draws)draw.dispose();
    timers.clear();draws.clear();updates.length=0;
  }};
}
