import {srgbToLinear} from "../../src/scene/materials.ts";
import type {Terrain} from "./terrain.ts";
import {CHUNK_SIZE,CHUNKS_PER_SIDE,EAST,WEST,NORTH,SOUTH} from "./terrain.ts";
import {groundSites,soilWeights} from "./groundSites.ts";
import type {World} from "./contracts.ts";
import {clamp,fieldNoise,inside,random,seedOf,smooth} from "./math.ts";
import {inDistrict} from "./districtFootprint.ts";
import {islandClimate,meadowOpening} from "./habitat.ts";
import type {OutsideSphere} from "./cameraFrustum.ts";
import {localPoint} from "./townPlan.ts";

export type GroundSpecies="grass"|"fern"|"flowers";
export interface GroundClump {kind:GroundSpecies;matrix:Float32Array;color:number[];height:number;reach:number;far:boolean;horizon:boolean}
export interface FloraSink {write(slot:number,m:Float32Array,color:number[]):void;resize(count:number):void}
const cellSize=12,rings=4,grid=8,perCell=grid*grid;
const fieldRadius=120,fieldRings=Math.ceil(fieldRadius/cellSize);
export const meadowRadius=48, bladeRadius=27, farMeadowRadius=204;
const farRings=Math.ceil(farMeadowRadius/cellSize),ceiling=590;
export const floraCapacity=(rings*2+1)**2*perCell;
// The inner square samples half of the sites, the outer square one in eight.
export const farFloraCapacity=(farRings*2+1)**2*(perCell/8)+(fieldRings*2+1)**2*(perCell/2-perCell/8);

/** Outlying tiles survey one stable site per pair. These exact same
 * roots are retained when the close tile is filled in. */
type HeightRange=(x:number,z:number)=>[number,number];
// Chunk extrema enclose every native ground triangle, including steep slopes.
export function floraHeightRange(tiles:readonly {positions:Float32Array}[]):HeightRange{
  const bounds=tiles.map(({positions})=>{
    let lo=Infinity,hi=-Infinity;
    for(let i=1;i<positions.length;i+=3){lo=Math.min(lo,positions[i]);hi=Math.max(hi,positions[i]);}
    return [lo,hi];
  });
  const index=(v:number,origin:number)=>clamp(Math.floor((v-origin)/CHUNK_SIZE),0,CHUNKS_PER_SIDE-1);
  return (x,z)=>{
    let lo=Infinity,hi=-Infinity;
    for(let j=index(z,NORTH);j<=index(z+cellSize,NORTH);j++)
      for(let i=index(x,WEST);i<=index(x+cellSize,WEST);i++){
        const b=bounds[j*CHUNKS_PER_SIDE+i];lo=Math.min(lo,b[0]);hi=Math.max(hi,b[1]);
      }
    return [lo,hi];
  };
}
export function groundFlora(world:World,t:Terrain,cover:Uint8Array,sites=groundSites(world),heightRange?:HeightRange) {
  const weights=soilWeights(cover),vip=world.region?.vipCoast;
  const seed=seedOf(world.settings.seed,"wild-herbs");
  type Root=GroundClump & {soilY:number};
  function generate(cx:number,cz:number,tier:"near"|"field"|"horizon",roots:(Root|null|undefined)[]=[]){
    const out:GroundClump[]=[],sx=cx*cellSize,sz=cz*cellSize,xm=sx+cellSize/2,zm=sz+cellSize/2;
    let lowest=Infinity,highest=-Infinity;
    const tile={plants:out,x:xm,z:zm,y:0,radius:0,tier,roots};
    if(sx>=EAST || sz>=SOUTH || sx+cellSize<=WEST || sz+cellSize<=NORTH)return tile;
    const region=world.region,terrace=region?.center;
    const town=!!terrace && Math.abs(xm-terrace[0])<192 && Math.abs(zm-terrace[2])<159;
    const wet=t.landscape.wetAt(xm,zm);
    const climate=islandClimate(xm,zm,t.base(xm,zm),wet,t.seed);
    const dx=(t.surface(xm+3,zm)-t.surface(xm-3,zm))/6;
    const dz=(t.surface(xm,zm+3)-t.surface(xm,zm-3))/6;
    const tileSeed=seedOf(seed,cx+","+cz);
    for(let i=0;i<perCell;i++){
      const col=i%grid;
      const pair=i>>1;
      const pick=Math.imul(tileSeed^Math.imul(pair+1,0x85ebca6b),0x9e3779b1)>>>31;
      const far=col%2===pick;
      // Exactly one of each four pairs survives into the outer field, at the
      // same root it occupied nearer the camera. Vary the choice by group.
      const horizon=far && (pair%4)===(Math.imul(tileSeed^(pair>>2),0x7feb352d)>>>30);
      if((tier!=="near" && !far) || (tier==="horizon" && !horizon))continue;
      // Each index owns an independent seed. Reuse surveyed soil (including
      // rejected sites) when a camera crossing changes this cell's LOD.
      const known=roots[i];
      if(known!==undefined){
        if(known){out.push(known);lowest=Math.min(lowest,known.soilY);highest=Math.max(highest,known.soilY);}
        continue;
      }
      roots[i]=null;
      const rng=random(tileSeed^Math.imul(i+1,0x85ebca6b));
      const x=sx+(i%grid+.12+.76*rng())*cellSize/grid,z=sz+(Math.floor(i/grid)+.12+.76*rng())*cellSize/grid;
      if(x<=WEST||x>=EAST||z<=NORTH||z>=SOUTH)continue;
      const {sand,rock,humus,cover:green}=weights(x,z);
      if(sand>.34 || rock>.30 || humus>.93)continue;
      const patch=fieldNoise(x/12,z/12,seed)+.32*fieldNoise(x/3.7,z/3.7,seed+1);
      const opening=meadowOpening(region?.meadow,x,z);
      const fertility=clamp(.20+.75*green+.24*wet+.22*patch+.24*opening-.38*humus-1.15*rock,0,1);
      const density=clamp((.52+.60*fertility+.20*patch)*(1-.76*climate.dry)*(1-.40*humus)*(1-1.85*rock),.015,.985);
      if(rng()>density)continue;
      const h=t.surface(x,z);
      if(h<t.waterLevel(x,z)+.38 || h>ceiling || t.biome(x,z,h)!=="grass")continue;
      const urban=town || region?.settlements?.some(s=>inDistrict(s,x,z,2));
      let scale=urban?.16+.13*rng():(.82+.47*fertility+.31*rng())*(1-.26*climate.dry);
      let radius=1.53*scale+(urban?.16:.64);
      const bed=!!urban && sites.bed(x,z,radius);
      if(urban && !bed)continue;
      let edge=1;
      if(!sites.clear(x,z,h,radius,1.3,bed)){
        // Short tufts can fill soil along the verge without bending over the tread.
        edge=.38;scale*=edge;radius*=edge;
        if(!sites.clear(x,z,h,radius,.5,bed))continue;
      }
      if(rock>.10 || sand>.10 || Math.hypot(dx,dz)>.23){
        const bare=(u:number,v:number)=>{
          const s=weights(u,v);
          return s.sand>.34 || s.rock>.30 || t.biome(u,v)!=="grass";
        };
        if(bare(x-radius,z)||bare(x+radius,z)||bare(x,z-radius)||bare(x,z+radius))continue;
      }
      if(vip){
        if(Math.hypot(x-vip.outlook[0],z-vip.outlook[2])<85&&vip.publicPaving.slice(0,2).some(p=>inside([x,z],p)))continue;
        if(vip.hardscape.some(({site,halfWidth,back,front})=>{
          if(Math.abs(x-site.origin[0])+Math.abs(z-site.origin[2])>38)return false;
          const [u,v]=localPoint(site,x,z);
          return Math.abs(u)<halfWidth+.5&&v>-back-.5&&v<front+.5;
        }))continue;
      }
      if(Math.abs(x)<162 && Math.abs(z)<166 && world.parcels.some(p=>inside([x,z],p.boundary)))continue;
      const fern=!urban && wet>.32 && humus>.48 && climate.dry<.3 && rng()<.16;
      const flower=!fern && !urban && humus<.42 && climate.dry<.48 && green>.32 && patch>.16 && rng()<.062;
      const kind:GroundSpecies=fern?"fern":flower?"flowers":"grass";
      const tall=(urban?.28:fern?.78:flower?1.25:.61+1.13*fertility+.32*opening+.15*patch)*
        (.83+.34*rng())*(1-.57*climate.dry)*edge;
      const yaw=rng()*Math.PI*2,c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale;
      const dry=clamp(climate.dry*1.4+rock*.42+.1*patch,0,1),light=.88+.16*rng()-.11*humus;
      const tint=fern?[.34,.43,.25]:flower?[.96,.91,.78]:
        [.45+.33*dry+.045*patch,.535+.115*dry+.032*fertility,.32+.035*dry];
      const color=[...tint.map(v=>srgbToLinear(v*light)),1];
      const reach=(.80+.20*rng())*(kind==="flowers"?24:kind==="fern"?30:meadowRadius);
      const root:Root={kind,matrix:new Float32Array([c,c*dx-s*dz,-s,0,0,tall,0,0,s,s*dx+c*dz,c,0,x,h-.012,z,1]),color,height:tall,reach,far,horizon,soilY:h};
      roots[i]=root;out.push(root);
      lowest=Math.min(lowest,h);highest=Math.max(highest,h);
    }
    if(out.length){
      tile.y=(lowest+highest)/2;
      tile.radius=Math.hypot(cellSize/Math.sqrt(2),(highest-lowest)/2)+4;
    }
    return tile;
  }
  type Cell={i:number;j:number;tier:"near"|"field"|"horizon";bounds?:[number,number];data?:ReturnType<typeof generate>};
  let cache=new Map<number,Cell>(),lastCell=NaN,lastRadius=0,visible=false;
  const slots:Record<GroundSpecies,GroundClump[]>={grass:[],fern:[],flowers:[]};
  function geometryTier(taperFootprint=false){
    const owners:GroundClump[]=[],heights:number[]=[],matrix=new Float32Array(16);
    let count=0;
    return {
      add(sink:FloraSink,plant:GroundClump,scale:number){
        const slot=count++,height=Math.fround(plant.height*scale);
        if(owners[slot]===plant && heights[slot]===height)return;
        matrix.set(plant.matrix);matrix[5]=height;
        // Bent leaves have projected area even at zero height. Contract the
        // last subpixel footprint on entry and exit as well.
        if(taperFootprint && scale<.32){
          const width=smooth(scale/.32);
          for(const axis of [0,1,2,8,9,10])matrix[axis]*=width;
        }
        sink.write(slot,matrix,plant.color);owners[slot]=plant;heights[slot]=height;
      },
      finish(sink?:FloraSink){owners.length=count;heights.length=count;sink?.resize(count);count=0;}
    };
  }
  const detailTier=geometryTier(),farTier=geometryTier(true);
  const rangeEye=[Infinity,Infinity,Infinity];
  return (eye:ArrayLike<number>,sinks:Record<GroundSpecies,FloraSink>,blades?:FloraSink,pixelScale=520,outside?:OutsideSphere,farSink?:FloraSink,dormant=false)=>{
    const x=eye[0],z=eye[2];
    if(dormant || eye[1]>ceiling+farMeadowRadius || eye[1]<t.settings.water-farMeadowRadius){
      if(visible){
        for(const k of ["grass","fern","flowers"] as const){sinks[k].resize(0);slots[k].length=0;}
        detailTier.finish(blades);farTier.finish(farSink);
      }
      visible=false;return;
    }
    // Frustum culling follows every turn. Hold distance-based instance data
    // between short steps so walking does not re-upload a ring every frame.
    if(!visible || Math.hypot(x-rangeEye[0],eye[1]-rangeEye[1],z-rangeEye[2])>.35){
      rangeEye[0]=x;rangeEye[1]=eye[1];rangeEye[2]=z;
    }
    visible=true;
    const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize),id=cx+cz*8192;
    const radius=farSink?farRings:rings;
    if(id!==lastCell || radius!==lastRadius){
      const next=new Map<number,Cell>();
      for(let j=cz-radius;j<=cz+radius;j++)for(let i=cx-radius;i<=cx+radius;i++){
        const di=Math.abs(i-cx),dj=Math.abs(j-cz);
        if(Math.hypot(Math.max(0,di-1),Math.max(0,dj-1))>radius)continue;
        const ring=Math.max(di,dj),tier=ring<=rings?"near":ring<=fieldRings?"field":"horizon";
        const k=i+j*8192,cell=cache.get(k)??{i,j,tier,bounds:heightRange?.(i*cellSize,j*cellSize)};
        cell.tier=tier;next.set(k,cell);
      }
      cache=next;lastCell=id;lastRadius=radius;
    }
    const lodScale=clamp(pixelScale/520,.6,1);
    const counts={grass:0,fern:0,flowers:0};
    for(const cell of cache.values()){
      if(cell.data?.tier!==cell.tier){
        if(cell.bounds){
          const [lo,hi]=cell.bounds,mid=(lo+hi)/2;
          // Enclose even the old, padded sphere of any subset of roots.
          const r=(hi-lo)/2+cellSize/Math.SQRT2+4.02;
          if(rangeEye[1]>hi+.02+(farSink?farMeadowRadius:meadowRadius) ||
            rangeEye[1]<lo-.02-(farSink?farMeadowRadius:meadowRadius) ||
            outside?.((cell.i+.5)*cellSize,mid,(cell.j+.5)*cellSize,r))continue;
        }
        cell.data=generate(cell.i,cell.j,cell.tier,cell.data?.roots);
      }
      const tile=cell.data;
      if(!tile.plants.length || outside?.(tile.x,tile.y,tile.z,tile.radius))continue;
      const dx=tile.x-rangeEye[0],dy=tile.y-rangeEye[1],dz=tile.z-rangeEye[2];
      const reach=tile.radius+(farSink?farMeadowRadius:meadowRadius);
      if(dx*dx+dy*dy+dz*dz>reach*reach)continue;
      for(const plant of tile.plants){
        const m=plant.matrix,d=Math.hypot(rangeEye[0]-m[12],rangeEye[2]-m[14],rangeEye[1]-m[13]);
        const grass=plant.kind==="grass";
        // Short, mown grass occupies fewer pixels than tall meadow grass. Use
        // the full eye-to-plant distance so a rising camera follows this same curve.
        const size=grass?clamp(Math.sqrt(plant.height),.48,1.22):1;
        const reach=Math.min(meadowRadius,plant.reach*lodScale*size);
        if(farSink && grass && plant.far){
          const limit=plant.horizon?farMeadowRadius:fieldRadius;
          const farEnd=limit*Math.min(1,lodScale*size)*plant.reach/meadowRadius;
          const amount=smooth((d-.43*reach)/(.49*reach))*smooth((farEnd-d)/(.48*farEnd));
          if(amount>0)farTier.add(farSink,plant,amount);
        }
        if(d>=reach)continue;
        const detailEnd=Math.min(bladeRadius,bladeRadius*lodScale*size*plant.reach/meadowRadius);
        if(blades && grass && d<detailEnd){
          detailTier.add(blades,plant,smooth((detailEnd-d)/(.64*detailEnd)));
        }
        const slot=counts[plant.kind]++,h=Math.fround(plant.height*smooth((reach-d)/(reach*.32)));
        if(slots[plant.kind][slot]!==plant || m[5]!==h){
          slots[plant.kind][slot]=plant;m[5]=h;sinks[plant.kind].write(slot,m,plant.color);
        }
      }
    }
    detailTier.finish(blades);farTier.finish(farSink);
    for(const k of ["grass","fern","flowers"] as const){slots[k].length=counts[k];sinks[k].resize(counts[k]);}
  };
}
