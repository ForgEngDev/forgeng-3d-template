import type {GeometryData,InstancedMesh,Scene} from 'forgeng';
import type {PartGroup,ViewMode} from './buildingData.ts';
import type {OperableOpening} from './joineryData.ts';
import {visiblePaneSlice} from './joineryData.ts';
import {setInstance} from './instances.ts';
import {rgb,applySurface} from './materials.ts';

const PALETTE=['#cfc5b0','#bdb9ac','#cec6b5','#9caa9e'] as const;

function hash(seed:number,id:string):number {
  let h=(2166136261^seed)>>>0;
  for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619)>>>0;
  return h;
}

/** Sinusoidally pleated cloth mesh ported from Obala (16 triangles per drape). */
export function drapeGeometry():GeometryData {
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(let i=0;i<=8;i++) {
    const u=i/8,angle=u*Math.PI*4,depth=.5*Math.cos(angle);
    const nx=Math.PI*2*Math.sin(angle),length=Math.hypot(1,nx);
    positions.push(u-.5,-.5+.015*Math.cos(angle),depth,u-.5,.5,depth);
    normals.push(nx/length,0,1/length,nx/length,0,1/length);
    uvs.push(u,0,u,1);
    if(i)indices.push(i*2-2,i*2,i*2-1,i*2-1,i*2,i*2+1);
  }
  return {positions,normals,uvs,indices};
}

export interface DrapeItem {
  opening:OperableOpening;
  matrix:Float32Array;
  color:[number,number,number,number];
}

/** Deterministic pleated drapes tucked behind ~62% of above-ground windows,
 * matching Obala's window depth and visual clarity. */
export function buildWindowDrapes(openings:OperableOpening[],seed:number):DrapeItem[] {
  const items:DrapeItem[]=[];
  for(const d of openings) {
    if(d.type!=='window'||d.glazing==='curtain'||(d.level??0)<0||!d.leaves.length)continue;
    const h=hash(seed,d.id);
    if(h%100>62)continue;
    const first=d.leaves[0];
    // Compute opening span along the first leaf's axis.
    const ax=first.along[0],az=first.along[2];
    const [px,py,pz]=first.pivot;
    let minU=Infinity,maxU=-Infinity,maxH=0;
    for(const l of d.leaves) {
      const u0=(l.pivot[0]-px)*ax+(l.pivot[2]-pz)*az;
      const u1=u0+((l.along[0]*ax+l.along[2]*az)>=0?l.width:-l.width);
      minU=Math.min(minU,u0,u1);
      maxU=Math.max(maxU,u0,u1);
      maxH=Math.max(maxH,l.height);
    }
    const span=maxU-minU;
    if(span<.35||maxH<.4)continue;
    // Windows swing inward into the room, so `outward` points directly into the room.
    const nx=first.outward[0],nz=first.outward[2];
    const color:[number,number,number,number]=[...(rgb(PALETTE[(h>>>16)%PALETTE.length]) as [number,number,number]),1];
    const twoSides=span>1.1;
    const edges=twoSides?[-1,1]:[(h&16)?1:-1];
    const inset=.22,drapeH=maxH-.045,drapeD=.055;
    for(const edge of edges) {
      const w=span*(.18+((h>>>8)%9)*.01);
      const u=edge<0?minU+w/2:maxU-w/2;
      const cx=px+ax*u+nx*inset,cy=py+maxH/2+.01,cz=pz+az*u+nz*inset;
      // Column-major 4x4: local X along opening, local Y up, local Z outward (-inward).
      const ox=-nx,oz=-nz;
      const m=new Float32Array([
        ax*w,0,az*w,0,
        0,drapeH,0,0,
        ox*drapeD,0,oz*drapeD,0,
        cx,cy,cz,1,
      ]);
      items.push({opening:d,matrix:m,color});
    }
  }
  return items;
}

export class WindowDrapesRenderer {
  private mesh:InstancedMesh|null=null;
  private capacity=0;
  private scene:Scene|null=null;
  private items:DrapeItem[]=[];
  private lastOpenings:OperableOpening[]|null=null;
  private lastSeed=-1;

  async build(scene:Scene):Promise<void> {
    this.scene=scene;
    await this.ensureCapacity(256);
  }

  private async ensureCapacity(needed:number):Promise<void> {
    if(!this.scene||needed<=this.capacity)return;
    const cap=Math.max(256,Math.ceil(needed/256)*256);
    const builder=this.scene.add.instancedMesh(drapeGeometry(),cap,1).name('window-drapes');
    builder.skipCooperativeYield?.();
    const mesh=await builder.build();
    mesh.setColor(1,1,1,1);
    mesh.setInstanceCount(0);
    applySurface(mesh,{color:'#ffffff',roughness:.88,metallic:0});
    this.mesh?.destroy();
    this.mesh=mesh;
    this.capacity=cap;
  }

  async prepare(openings:OperableOpening[],seed:number):Promise<void> {
    this.items=buildWindowDrapes(openings,seed);
    this.lastOpenings=openings;
    this.lastSeed=seed;
    await this.ensureCapacity(this.items.length);
  }

  render(openings:OperableOpening[],seed:number,view:{
    enabled:boolean;mode:ViewMode;groups:Record<PartGroup,boolean>;level:number|null;walkingLevel:number|null;finish:string;separation:number;
  }):void {
    if(!this.mesh)return;
    if(this.lastOpenings!==openings||this.lastSeed!==seed) {
      this.items=buildWindowDrapes(openings,seed);
      this.lastOpenings=openings;
      this.lastSeed=seed;
    }
    if(!view.enabled||view.mode==='frame'||view.finish==='construction'||view.separation>0) {
      this.mesh.setInstanceCount(0);
      return;
    }
    let count=0;
    for(const item of this.items) {
      if(count>=this.capacity)break;
      const d=item.opening;
      if(view.mode==='cutaway'&&d.cutawayHidden)continue;
      if(!visiblePaneSlice(d,d.leaves[0],{size:[1,d.leaves[0].height,1],local:[0,d.leaves[0].height/2,0]},view.level,view.groups,view.walkingLevel))continue;
      setInstance(this.mesh,count++,item.matrix,item.color);
    }
    this.mesh.setInstanceCount(count);
  }

  destroy():void {
    this.mesh?.destroy();
    this.mesh=null;
    this.capacity=0;
  }
}
