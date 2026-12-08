import type {Plant} from "./planting.ts";
import type {OutsideSphere} from "./cameraFrustum.ts";

export type TreeTier = "near" | "middle" | "far";
// Use a stable viewport budget so adaptive rendering cannot bounce between tree tiers.
export const treeLodViewportScale=.80;
export const treeWidthScale=(yaw:number,x:number)=>.89+.11*Math.sin(yaw*4.3+x*.018);
export const treeDepthScale=(yaw:number,z:number)=>.93+.07*Math.cos(yaw*6.7-z*.011);
export interface TreeSlot {
  write(slot:number,matrix:Float32Array,alpha:number,id:number):void;
  tint(slot:number,alpha:number,id:number):void;
  resize(count:number):void;
}

// A packed instance list per mesh. Removing a tree only moves the last slot.
class TreeList {
  sinks:TreeSlot[]=[];
  private slots:Int32Array;
  private ids:Int32Array;
  private alpha:Float32Array;
  count=0;
  forEach(visit:(id:number,alpha:number)=>void){
    for(let slot=0;slot<this.count;slot++){const id=this.ids[slot];visit(id,this.alpha[id]);}
  }
  constructor(capacity:number){
    this.slots=new Int32Array(capacity).fill(-1);
    this.ids=new Int32Array(capacity);
    this.alpha=new Float32Array(capacity);
  }
  set(id:number,value:number,matrices:Float32Array[]){
    const index=this.slots[id],alpha=Math.fround(value);
    if(!alpha){
      if(index<0)return;
      const last=--this.count, moved=this.ids[last];
      if(index!==last){
        this.ids[index]=moved;this.slots[moved]=index;
        for(const sink of this.sinks)sink.write(index,matrices[moved],this.alpha[moved],moved);
      }
      this.slots[id]=-1;
    }else if(index<0){
      const slot=this.count++;
      this.ids[slot]=id;this.slots[id]=slot;this.alpha[id]=alpha;
      for(const sink of this.sinks)sink.write(slot,matrices[id],alpha,id);
    }else if(this.alpha[id]!==alpha){
      this.alpha[id]=alpha;
      for(const sink of this.sinks)sink.tint(index,alpha,id);
    }
  }
}

function ditherProgress(pixels:number,lower:number,upper:number){
  const t=(upper-pixels)/(upper-lower);
  return Math.round(64*t*t*(3-2*t))/64;
}

interface Cell {x:number;y:number;z:number;radius:number;height:number;minHeight:number;ids:number[];state:"out"|"mixed"|"far"}

/** Spatial cells select trees for the camera and nearby shadow receivers.
 * The GPU keeps a single instanced draw per species, material and tier. */
export class ForestLod {
  readonly trees:Plant[];
  readonly tones:Float32Array;
  readonly levels:Record<TreeTier,TreeList>;
  readonly matrices:Float32Array[];
  private cells:Cell[]=[];
  private readonly cullSubpixel:boolean;
  private readonly detailedCrown:boolean;
  constructor(trees:Plant[],cullSubpixel=false,detailedCrown=false){
    this.cullSubpixel=cullSubpixel;
    this.detailedCrown=detailedCrown;
    this.trees=trees;
    this.tones=new Float32Array(3*trees.length);
    trees.forEach(({origin:[x,y,z],yaw,dryness=0},i)=>{
      const stand=.5+.5*Math.sin(x*.013+z*.019+Math.sin(z*.031)),warm=.5+.5*Math.sin(yaw*11.7+y*.039);
      this.tones[3*i]=(.78+.17*warm+.10*stand)*(1+.46*dryness);
      this.tones[3*i+1]=(.84+.11*stand+.06*warm)*(1-.12*dryness);
      this.tones[3*i+2]=(.76+.17*(1-warm)+.08*stand)*(1-.20*dryness);
    });
    this.levels={near:new TreeList(trees.length),middle:new TreeList(trees.length),far:new TreeList(trees.length)};
    this.matrices=trees.map(({origin:[x,y,z],scale,yaw,widthFactor=1})=>{
      const c=Math.cos(yaw)*scale*widthFactor,s=Math.sin(yaw)*scale*widthFactor;
      // A narrow and a spreading crown use the same proportions across all three LODs.
      const width=treeWidthScale(yaw,x);
      const depth=treeDepthScale(yaw,z);
      return new Float32Array([c*width,0,-s*width,0,0,scale,0,0,s*depth,0,c*depth,0,x,y,z,1]);
    });
    const grid=new Map<string,number[]>();
    trees.forEach(({origin:[x,,z]},id)=>{
      const key=Math.floor(x/48)+","+Math.floor(z/48);
      let ids=grid.get(key);
      if(!ids){ids=[];grid.set(key,ids);}
      ids.push(id);
    });
    for(const ids of grid.values()){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      let height=0,minHeight=Infinity;
      for(const id of ids){
        const {origin,scale}=trees[id];height=Math.max(height,scale);minHeight=Math.min(minHeight,scale);
        for(let k=0;k<3;k++){
          lo[k]=Math.min(lo[k],origin[k]-(k===1?.1:.7)*scale);
          hi[k]=Math.max(hi[k],origin[k]+(k===1?1.15:.7)*scale);
        }
      }
      this.cells.push({x:(lo[0]+hi[0])/2,y:(lo[1]+hi[1])/2,z:(lo[2]+hi[2])/2,
        radius:Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2,height,minHeight,ids,state:"out"});
    }
  }
  update(eye:ArrayLike<number>,fx:number,fy:number,fz:number,focal:number,outsideSphere:OutsideSphere,shadowReach:number,occluded?:(x:number,topY:number,z:number,radius:number)=>boolean,lodScale=1){
    const {near,middle,far}=this.levels;
    const nearPrev=near.count,middlePrev=middle.count,farPrev=far.count;
    // Fade in screen space across a wide band so crown swaps dissolve smoothly without popping.
    const nearStart=(this.detailedCrown?88:52)*lodScale,nearFull=(this.detailedCrown?235:132)*lodScale;
    const middleStart=(this.detailedCrown?16:12)*lodScale,middleFull=(this.detailedCrown?58:46)*lodScale;
    for(const cell of this.cells){
      const x=cell.x-eye[0],y=cell.y-eye[1],z=cell.z-eye[2],depth=x*fx+y*fy+z*fz;
      const r=cell.radius+cell.height*shadowReach+4;
      const outside=outsideSphere(cell.x,cell.y,cell.z,r) ||
        (!!occluded && x*x+z*z>(cell.radius+cell.height*shadowReach+20)**2 && occluded(cell.x,cell.y+cell.radius,cell.z,cell.radius));
      // If even the largest tree at the front of the cell is sub-threshold,
      // its far draw stays unchanged through camera movement.
      const nearest=depth-cell.radius;
      const subpixel=this.cullSubpixel && cell.height*focal<1.2*nearest;
      const fading=this.cullSubpixel && cell.minHeight*focal<2.8*(depth+cell.radius);
      const state=outside || subpixel?"out":!fading && cell.height*focal<middleStart*nearest?"far":"mixed";
      if(state===cell.state && state!=="mixed")continue;
      cell.state=state;
      for(const id of cell.ids){
        let nearMask=0,middleMask=0,farMask=0;
        if(state==="far")farMask=1;
        else if(state==="mixed"){
          const {origin,scale}=this.trees[id];
          const dx=origin[0]-eye[0],dy=origin[1]+scale*.5-eye[1],dz=origin[2]-eye[2];
          const depth=dx*fx+dy*fy+dz*fz;
          const reach=scale*(1+shadowReach)+2;
          if(!outsideSphere(origin[0],origin[1]+scale*.5,origin[2],reach)){
            const pixels=scale*focal/Math.max(scale*.5,depth);
            if(pixels>=nearFull)nearMask=1;
            else if(pixels>nearStart){
              const progress=ditherProgress(pixels,nearStart,nearFull);
              nearMask=progress===1?0:progress===0?1:-(1+progress);
              middleMask=progress===0?0:progress===1?1:-(3+progress);
            }else if(pixels>=middleFull)middleMask=1;
            else if(pixels>middleStart){
              const progress=ditherProgress(pixels,middleStart,middleFull);
              middleMask=progress===1?0:progress===0?1:-(1+progress);
              farMask=progress===0?0:progress===1?1:-(3+progress);
            }else if(!this.cullSubpixel || pixels>=2.8)farMask=1;
            else if(pixels>1.2)farMask=-(1+(2.8-pixels)/1.6);
          }
        }
        near.set(id,nearMask,this.matrices);
        middle.set(id,middleMask,this.matrices);
        far.set(id,farMask,this.matrices);
      }
    }
    if(nearPrev!==near.count)for(const sink of near.sinks)sink.resize(near.count);
    if(middlePrev!==middle.count)for(const sink of middle.sinks)sink.resize(middle.count);
    if(farPrev!==far.count)for(const sink of far.sinks)sink.resize(far.count);
  }
}
