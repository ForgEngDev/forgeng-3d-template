import {rgb} from "../../src/scene/materials.ts";
import type {V3} from "./contracts.ts";
import type {Plant} from "./planting.ts";
import {plantRadius} from "./planting.ts";
import {REFLECTION_SIZE} from "./reflectionField.ts";
import {type ReflectionGround,reflectionGroundSize} from "./reflectionGround.ts";
import {ReflectionShapes,reflectionShapeRows,reflectionTreeRows} from "./reflectionShapes.ts";
import {treeWidthScale,treeDepthScale} from "./forestLod.ts";
import {palmDetailRows} from "./reflectionPalm.ts";
import type {VehicleAsset} from "./vehicleAdapter.ts";
import type {Season} from "./vegetationSeason.ts";

// The reflection atlas keeps its baked data intact. These rows hold a small
// camera-local grid and its live object records.
export const reflectionAtlasWidth=REFLECTION_SIZE*2,localReflectionRows=8;
const groundTop=reflectionAtlasWidth+localReflectionRows,shapesTop=groundTop+reflectionGroundSize;
export const reflectionAtlasHeight=shapesTop+reflectionShapeRows+reflectionTreeRows+palmDetailRows;
const grid=12,cellWidth=16,halfSpan=grid*cellWidth/2;
const recordSize=5,maxVolumes=1000,maxPerCell=24;
const records=grid*grid+2,lists=records+recordSize*maxVolumes;
const maxDistance=92;

interface Volume {
  center:V3;
  half:V3;
  yaw:number;
  color:readonly number[];
  kind?:number;
  pitch?:number;
}

const vehicleBounds=new WeakMap<VehicleAsset,{min:V3;max:V3}>();
function boundsOf(asset:VehicleAsset){
  let bounds=vehicleBounds.get(asset);
  if(bounds)return bounds;
  const min:V3=[Infinity,Infinity,Infinity],max:V3=[-Infinity,-Infinity,-Infinity];
  for(const mesh of [asset.body.details,asset.body.paint,asset.body.glass]){
    if(!mesh)continue;
    const points=mesh.positions;
    for(let i=0;i<points.length;i+=3)for(let axis=0;axis<3;axis++){
      min[axis]=Math.min(min[axis],points[i+axis]);max[axis]=Math.max(max[axis],points[i+axis]);
    }
  }
  bounds={min,max};vehicleBounds.set(asset,bounds);
  return bounds;
}

const leaves={
  summer:rgb("#57683e"),spring:rgb("#677b41"),autumn:rgb("#947544"),winter:rgb("#52594a"),
};
const evergreen=rgb("#435840"),palmFrond=rgb("#406c2e"),bark=rgb("#675345");
const vehicleTrim=rgb("#68777d");

export class LocalReflections {
  readonly pixels=new Uint8Array(reflectionAtlasWidth*localReflectionRows*4);
  readonly shapes=new ReflectionShapes();
  private readonly cells=Array.from({length:grid*grid},()=>[] as number[]);
  private readonly trees=new Map<string,Plant[]>();
  private readonly props=new Map<string,Volume[]>();
  private origin:V3=[0,0,0];
  private eye:ArrayLike<number>=[0,0,0];
  private count=0;
  private last=-Infinity;
  private active=false;
  private layers=-1;
  private readonly ground?:ReflectionGround;

  constructor(ground?:ReflectionGround){this.ground=ground;}

  setTrees(plants:readonly Plant[]){
    this.trees.clear();
    for(const plant of plants){
      const [x,,z]=plant.origin,key=Math.floor(x/32)+","+Math.floor(z/32);
      const group=this.trees.get(key);
      if(group)group.push(plant);else this.trees.set(key,[plant]);
    }
    this.last=-Infinity;
  }

  /** Register static street-level billboards, Citylight totems, and streetlamp heads
   * so storefront & building glass reflects real nearby street signage and night lights. */
  setCityProps(items:readonly {center:V3;half:V3;yaw:number;color:readonly number[];glow?:number}[]){
    this.props.clear();
    for(const item of items){
      const [x,,z]=item.center,key=Math.floor(x/32)+","+Math.floor(z/32);
      const group=this.props.get(key);
      // Store glow intensity in pitch (unused for kind=0 boxes, mapped to alpha 0.55..1.0).
      const pitch=item.glow?Math.max(.15,Math.min(1,item.glow)):0;
      const vol:Volume={center:item.center,half:item.half,yaw:item.yaw,color:item.color,kind:0,pitch};
      if(group)group.push(vol);else this.props.set(key,[vol]);
    }
    this.last=-Infinity;
  }

  /** Emit a live self-illuminated box (e.g. an animated LED video wall) for the current frame. */
  glowBox(center:V3,half:V3,yaw:number,color:readonly number[],glow=1){
    if(!this.within(center[0],center[1],center[2]))return;
    this.add({center,half,yaw,color,kind:0,pitch:Math.max(.15,Math.min(1,glow))});
  }

  cityProps(afterDark:boolean){
    if(!this.active||!this.props.size)return;
    const [left,,top]=this.origin;
    for(let j=Math.floor(top/32);j<=Math.floor((top+2*halfSpan)/32);j++){
      for(let i=Math.floor(left/32);i<=Math.floor((left+2*halfSpan)/32);i++){
        for(const prop of this.props.get(i+","+j)??[]){
          if(!this.within(prop.center[0],prop.center[1],prop.center[2]))continue;
          // Daytime hides pure streetlamp-head glows (half[0] < 0.45) while keeping billboards/totems.
          if(!afterDark&&prop.half[0]<.45&&prop.half[1]<.2)continue;
          this.add(afterDark?prop:{...prop,pitch:prop.pitch?prop.pitch*.35:0});
        }
      }
    }
  }

  begin(eye:ArrayLike<number>,now:number,buildings:boolean,roads:boolean,plants:boolean){
    const layers=Number(buildings)+2*Number(roads)+4*Number(plants);
    if(layers===this.layers && now-this.last<33)return false;
    if(!buildings && this.layers===layers)return false;
    this.layers=layers;this.last=now;this.active=buildings;
    this.eye=eye;
    this.origin=[Math.round(eye[0]/cellWidth)*cellWidth-halfSpan,Math.floor(eye[1]/16)*16,
      Math.round(eye[2]/cellWidth)*cellWidth-halfSpan];
    this.count=0;
    this.shapes.beginFrame();
    for(const cell of this.cells)cell.length=0;
    return true;
  }

  within(x:number,y:number,z:number){
    return this.active && (x-this.eye[0])**2+(y-this.eye[1])**2+(z-this.eye[2])**2<maxDistance**2;
  }

  vehicle(matrix:Float32Array,asset:VehicleAsset,paint:readonly number[]){
    if(!this.within(matrix[12],matrix[13],matrix[14]))return;
    const measured=this.shapes.vehicle(asset);
    if(measured){
      const [x,y,z]=measured.center;
      this.add({center:[matrix[12]+matrix[0]*x+matrix[4]*y+matrix[8]*z,
        matrix[13]+matrix[1]*x+matrix[5]*y+matrix[9]*z,matrix[14]+matrix[2]*x+matrix[6]*y+matrix[10]*z],
        half:measured.half,yaw:Math.atan2(matrix[2],matrix[0]),
        pitch:Math.asin(Math.max(-1,Math.min(1,matrix[1]))),color:paint,kind:measured.kind});
      return;
    }
    const {min,max}=boundsOf(asset);
    const half:V3=[(max[0]-min[0])/2,(max[1]-min[1])/2,(max[2]-min[2])/2];
    if(!Number.isFinite(half[0])||Math.min(...half)<=0)return;
    const x=(max[0]+min[0])/2,z=(max[2]+min[2])/2,yaw=Math.atan2(matrix[2],matrix[0]);
    const center=(height:number):V3=>[matrix[12]+matrix[0]*x+matrix[4]*height+matrix[8]*z,
      matrix[13]+matrix[1]*x+matrix[5]*height+matrix[9]*z,matrix[14]+matrix[2]*x+matrix[6]*height+matrix[10]*z];
    const commercial=half[1]>1.05,body=half[1]*(commercial?.85:.58);
    this.add({center:center(min[1]+half[1]*.18+body),half:[half[0],body,half[2]],yaw,color:paint,kind:Number(!commercial)});
    if(!commercial)this.add({center:center(min[1]+half[1]*1.47),half:[half[0]*.79,half[1]*.52,half[2]*.59],
      yaw,color:vehicleTrim,kind:1});
  }

  person(x:number,y:number,z:number,yaw:number,look:{height:number;width:number;shirt:readonly number[];
    skin:readonly number[];trousers:readonly number[]}){
    if(!this.within(x,y,z))return;
    const {height:h,width:w,shirt,skin,trousers}=look;
    this.add({center:[x,y+h*.68,z],half:[.235*w,h*.18,.14*w],yaw,color:shirt,kind:1});
    this.add({center:[x,y+h*.26,z],half:[.145*w,h*.26,.105*w],yaw,color:trousers,kind:1});
    this.add({center:[x,y+h*.93,z],half:[.092*w,h*.065,.10*w],yaw,color:skin,kind:1});
  }

  vegetation(season:Season){
    if(!this.active)return;
    const [left,,top]=this.origin;
    for(let j=Math.floor(top/32);j<=Math.floor((top+2*halfSpan)/32);j++){
      for(let i=Math.floor(left/32);i<=Math.floor((left+2*halfSpan)/32);i++){
        for(const {origin:[x,y,z],yaw,scale,kind,widthFactor=1} of this.trees.get(i+","+j)??[]){
          if(!this.within(x,y,z))continue;
          const measured=this.shapes.trees.get(kind)??(kind==="palm"?this.shapes.palm:undefined);
          if(measured){
            const [u,h,v]=measured.center,c=Math.cos(yaw),s=Math.sin(yaw);
            const w=treeWidthScale(yaw,x)*scale*widthFactor,d=treeDepthScale(yaw,z)*scale*widthFactor;
            this.add({center:[x+c*u*w+s*v*d,y+h*scale,z-s*u*w+c*v*d],
              half:[measured.half[0]*w,measured.half[1]*scale,measured.half[2]*d],yaw:-yaw,
              color:kind==="palm"?palmFrond:kind==="pine"||kind==="fir"?evergreen:leaves[season],kind:measured.kind});
            continue;
          }
          const palm=kind==="palm",conifer=kind==="pine"||kind==="fir",radius=plantRadius(kind,scale)*widthFactor;
          const crown=palm?.18:conifer?.40:.32,center=palm?.88:conifer?.58:.69;
          this.add({center:[x,y+scale*center,z],half:[radius,crown*scale,radius*.92],
            yaw,color:palm||conifer?evergreen:leaves[season],kind:1});
          const trunk=Math.max(.10,scale*.023)*widthFactor;
          this.add({center:[x,y+scale*.28,z],half:[trunk,scale*.28,trunk],yaw,color:bark});
        }
      }
    }
  }

  private add({center,half,yaw,color,kind=0,pitch=0}:Volume){
    if(this.count>=maxVolumes)return;
    const [left,base,top]=this.origin,[x,y,z]=center;
    const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
    const along=half[0]+Math.abs(Math.sin(pitch))*half[1];
    const reachX=c*along+s*half[2],reachZ=s*along+c*half[2];
    const x0=Math.max(0,Math.floor((x-left-reachX)/cellWidth)),x1=Math.min(grid-1,Math.floor((x-left+reachX)/cellWidth));
    const z0=Math.max(0,Math.floor((z-top-reachZ)/cellWidth)),z1=Math.min(grid-1,Math.floor((z-top+reachZ)/cellWidth));
    if(x0>x1||z0>z1)return;
    const id=this.count++,offset=records+id*recordSize;
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const cell=this.cells[j*grid+i];
      if(cell.length<maxPerCell)cell.push(id);
    }
    this.pair(offset,Math.round((x-left+32)*128),Math.round((z-top+32)*128));
    this.pair(offset+1,Math.round((y-base+128)*128),Math.round(((yaw/(2*Math.PI)+1)%1)*65535));
    this.pair(offset+2,Math.round(half[0]*512),Math.round(half[1]*512));
    this.pair(offset+3,Math.round(half[2]*512),kind);
    for(let i=0;i<3;i++)this.pixels[4*(offset+4)+i]=Math.round(255*Math.sqrt(Math.max(0,Math.min(1,color[i]))));
    this.pixels[4*(offset+4)+3]=Math.round(128+127*Math.max(-1,Math.min(1,pitch)));
  }

  private pair(texel:number,a:number,b:number){
    const offset=texel*4;
    this.pixels[offset]=a>>8;this.pixels[offset+1]=a&255;
    this.pixels[offset+2]=b>>8;this.pixels[offset+3]=b&255;
  }

  finish(){
    const [left,base,top]=this.origin;
    this.pair(0,left+32768,top+32768);this.pair(1,base+32768,this.count);
    let offset=lists;
    for(const [cell,ids] of this.cells.entries()){
      this.pair(cell+2,offset,ids.length);
      for(let i=0;i<ids.length;i+=2)this.pair(offset++,ids[i],ids[i+1]??0);
    }
    return this.pixels;
  }

  upload(queue:GPUQueue,texture:GPUTexture){
    queue.writeTexture({texture,origin:[0,reflectionAtlasWidth]},this.finish(),
      {bytesPerRow:reflectionAtlasWidth*4},[reflectionAtlasWidth,localReflectionRows]);
    if(this.active){
      const ground=this.ground?.sample(this.origin,!!(this.layers&2));
      if(ground)queue.writeTexture({texture,origin:[0,groundTop]},ground,
        {bytesPerRow:reflectionGroundSize*4},[reflectionGroundSize,reflectionGroundSize]);
      this.shapes.upload(queue,texture,shapesTop);
    }
  }
}
