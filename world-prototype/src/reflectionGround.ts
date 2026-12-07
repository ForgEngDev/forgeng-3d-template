import type {V3} from "./contracts.ts";
import type {PackedSurfaces,SurfacePatch} from "./surfacePatches.ts";
import type {Terrain} from "./terrain.ts";

export const reflectionGroundSize=128;
const step=1.5;
const span=step*reflectionGroundSize;
type GroundTerrain=Pick<Terrain,"surface"|"waterLevel">&Partial<Pick<Terrain,"rasterSurfaceSampler"|"edits"|"settings">>;
type RoadTriangles={kind:number;patch:SurfacePatch;offsets:number[]};
type GroundWindow={left:number;top:number;heights:Float32Array;kinds:Uint8Array};
export interface BakedReflectionGround {
  version:number;left:number;top:number;width:number;height:number;data:Uint8Array;
}
const layers=[
  [2,["roads","motorwayAsphalt","waterfrontAsphalt"]],
  [5,["sidewalks","waterfrontWalk","access","plazas","villaPaving","curbs","waterfrontConcrete"]],
  [6,["cityCrossings"]],
] as const satisfies readonly [number,readonly (keyof PackedSurfaces)[]][];

export class ReflectionGround {
  private readonly data=new Uint8Array(reflectionGroundSize**2*4);
  private readonly heights=new Float32Array(reflectionGroundSize**2);
  private readonly patches:{kind:number;patch:SurfacePatch}[];
  private readonly terrain:GroundTerrain;
  private readonly roadWindows=new Map<string,RoadTriangles[]>();
  private readonly windows=new Map<string,GroundWindow>();
  private terrainRevision?:number;
  private waterLevel?:number;
  private previous:V3=[Infinity,Infinity,Infinity];
  private hasRoads=false;
  private baked?:BakedReflectionGround;
  private previousBaked=false;
  private readonly initialRevision:number|undefined;
  private readonly initialWater:number|undefined;

  constructor(terrain:GroundTerrain,surfaces:Partial<PackedSurfaces>,baked?:BakedReflectionGround){
    this.terrain=terrain;
    this.initialRevision=terrain.edits?.length;
    this.initialWater=terrain.settings?.water;
    if(baked)this.setBaked(baked);
    this.patches=layers.flatMap(([kind,names])=>names.flatMap(name=>(surfaces[name]??[]).map(patch=>({kind,patch}))));
  }

  setBaked(field:BakedReflectionGround){
    if(field?.version!==1||!Number.isSafeInteger(field.left)||!Number.isSafeInteger(field.top)||
      !Number.isSafeInteger(field.width)||field.width<1||!Number.isSafeInteger(field.height)||field.height<1||
      !(field.data instanceof Uint8Array)||field.data.length!==6*field.width*field.height)return;
    if(this.initialWater===this.terrain.settings?.water&&this.initialRevision===this.terrain.edits?.length)this.baked=field;
  }

  private readBaked(field:BakedReflectionGround,[left,base,top]:V3,roads:boolean){
    const x=(left-field.left)*2,z=(top-field.top)*2,offset=base*64,size=reflectionGroundSize;
    if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||!Number.isSafeInteger(offset)||x<0||z<0||
      x+3*(size-1)>=field.width||z+3*(size-1)>=field.height)return false;
    const plane=roads?field.width*field.height:0,source=field.data;
    for(let row=0;row<size;row++){
      let src=3*(plane+(z+row*3)*field.width+x),dst=4*row*size;
      for(let col=0;col<size;col++,src+=9,dst+=4){
        const value=Math.max(0,Math.min(65535,source[src]*256+source[src+1]-offset));
        this.data[dst]=value>>8;this.data[dst+1]=value&255;
        this.data[dst+2]=source[src+2];this.data[dst+3]=255;
      }
    }
    return true;
  }

  // Every 192 m window starting in this sector fits inside a 2×2-sector
  // square. Keep original triangle order, including coincident surface layers.
  private roadsNear(left:number,top:number){
    const x=Math.floor(left/span)*span,z=Math.floor(top/span)*span,key=x+","+z;
    const cached=this.roadWindows.get(key);
    if(cached)return cached;
    const right=x+2*span,bottom=z+2*span,groups:RoadTriangles[]=[];
    for(const entry of this.patches){
      const {patch}=entry;
      if(patch.minX>right||patch.maxX<x||patch.minZ>bottom||patch.maxZ<z)continue;
      const {positions:p,indices}=patch,offsets:number[]=[];
      for(let k=0;k<indices.length;k+=3){
        const a=indices[k]*3,b=indices[k+1]*3,c=indices[k+2]*3;
        if(Math.max(p[a],p[b],p[c])<x||Math.min(p[a],p[b],p[c])>right||
          Math.max(p[a+2],p[b+2],p[c+2])<z||Math.min(p[a+2],p[b+2],p[c+2])>bottom)continue;
        offsets.push(k);
      }
      if(offsets.length)groups.push({...entry,offsets});
    }
    if(this.roadWindows.size>=4)this.roadWindows.delete(this.roadWindows.keys().next().value!);
    this.roadWindows.set(key,groups);
    return groups;
  }

  sample(origin:V3,roads:boolean){
    if(this.baked&&(this.initialWater!==this.terrain.settings?.water||this.initialRevision!==this.terrain.edits?.length))this.baked=undefined;
    if(this.terrainRevision!==this.terrain.edits?.length||this.waterLevel!==this.terrain.settings?.water||roads!==this.hasRoads){
      this.windows.clear();this.previous=[Infinity,Infinity,Infinity];
      this.terrainRevision=this.terrain.edits?.length;this.waterLevel=this.terrain.settings?.water;
    }
    if(this.hasRoads===roads&&origin.every((value,i)=>value===this.previous[i]))return;
    const rebase=!this.previousBaked&&this.previous[0]===origin[0]&&this.previous[2]===origin[2]&&this.hasRoads===roads;
    this.previous=[...origin];this.hasRoads=roads;
    this.previousBaked=!!this.baked&&this.readBaked(this.baked,origin,roads);
    if(this.previousBaked)return this.data;
    const [left,base,top]=origin;
    if(!rebase)this.updateWindow(left,top,roads);
    for(let i=0;i<this.heights.length;i++){
      const value=Math.max(0,Math.min(65535,Math.round((this.heights[i]-base)*64+32768)));
      this.data[i*4]=value>>8;this.data[i*4+1]=value&255;this.data[i*4+3]=255;
    }
    return this.data;
  }

  private updateWindow(left:number,top:number,roads:boolean){
    const size=reflectionGroundSize;
    // Moving the actor grid by 16 m changes the phase of its 1.5 m ground
    // samples. Only reuse cells with exactly matching world coordinates.
    const phase=(v:number)=>v-Math.floor(v/step)*step;
    const key=phase(left)+","+phase(top);
    let cached=this.windows.get(key);
    const surface=this.terrain.rasterSurfaceSampler?.()??this.terrain.surface.bind(this.terrain);
    const fill=(x0:number,z0:number,x1:number,z1:number)=>{
      if(x0<x1&&z0<z1)this.fillRect(left,top,roads,surface,x0,z0,x1,z1);
    };
    const dx=cached?(left-cached.left)/step:Infinity,dz=cached?(top-cached.top)/step:Infinity;
    if(cached&&Number.isInteger(dx)&&Number.isInteger(dz)&&Math.abs(dx)<size&&Math.abs(dz)<size){
      const x0=Math.max(0,-dx),x1=Math.min(size,size-dx),z0=Math.max(0,-dz),z1=Math.min(size,size-dz);
      for(let j=z0;j<z1;j++){
        const from=(j+dz)*size+x0+dx,to=j*size+x0;
        this.heights.set(cached.heights.subarray(from,from+x1-x0),to);
        for(let i=0;i<x1-x0;i++)this.data[(to+i)*4+2]=cached.kinds[from+i];
      }
      fill(0,0,size,z0);fill(0,z1,size,size);
      fill(0,z0,x0,z1);fill(x1,z0,size,z1);
    }else fill(0,0,size,size);
    if(!cached){
      if(this.windows.size>=9)this.windows.delete(this.windows.keys().next().value!);
      cached={left,top,heights:new Float32Array(size*size),kinds:new Uint8Array(size*size)};
      this.windows.set(key,cached);
    }
    cached.left=left;cached.top=top;cached.heights.set(this.heights);
    for(let i=0;i<size*size;i++)cached.kinds[i]=this.data[i*4+2];
  }

  private fillRect(left:number,top:number,roads:boolean,surface:(x:number,z:number)=>number,
    x0:number,z0:number,x1:number,z1:number){
    const size=reflectionGroundSize;
    for(let j=z0;j<z1;j++)for(let i=x0;i<x1;i++){
      const x=left+(i+.5)*step,z=top+(j+.5)*step,k=j*size+i;
      const terrain=surface(x,z),water=this.terrain.waterLevel(x,z);
      this.heights[k]=Math.max(terrain,water);
      this.data[k*4+2]=terrain>=water?0:1;
    }

    if(roads)for(const {kind,patch,offsets} of this.roadsNear(left,top)){
      if(patch.minX>left+size*step||patch.maxX<left||patch.minZ>top+size*step||patch.maxZ<top)continue;
      const {positions:p,indices}=patch;
      for(const k of offsets){
        const a=indices[k]*3,b=indices[k+1]*3,c=indices[k+2]*3;
        const ax=p[a],az=p[a+2],ux=p[b]-ax,uz=p[b+2]-az,vx=p[c]-ax,vz=p[c+2]-az;
        const area=ux*vz-uz*vx;
        if(Math.abs(area)<1e-6)continue;
        const minX=Math.max(x0,Math.ceil((Math.min(ax,p[b],p[c])-left)/step-.5));
        const maxX=Math.min(x1-1,Math.floor((Math.max(ax,p[b],p[c])-left)/step-.5));
        const minZ=Math.max(z0,Math.ceil((Math.min(az,p[b+2],p[c+2])-top)/step-.5));
        const maxZ=Math.min(z1-1,Math.floor((Math.max(az,p[b+2],p[c+2])-top)/step-.5));
        for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
          const x=left+(i+.5)*step-ax,z=top+(j+.5)*step-az;
          const u=(x*vz-z*vx)/area,v=(ux*z-uz*x)/area;
          if(u<-.00001||v<-.00001||u+v>1.00001)continue;
          const height=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]),index=j*size+i;
          if(height<this.heights[index]-.20)continue;
          this.heights[index]=height;
          this.data[index*4+2]=kind;
        }
      }
    }
  }
}
