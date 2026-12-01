import type {World} from "./contracts.ts";
import type {RenderTile} from "./geometry.ts";
import {CHUNK_SIZE,CHUNKS_PER_SIDE,WEST,NORTH} from "./terrain.ts";

/** Forward depth loses precision quadratically. Use the orbit's free space to
 * resolve centimetre-thick pavement layers, including in the whole-island view. */
export function orbitDepth(world:World,tiles:RenderTile[]){
  const side=CHUNKS_PER_SIDE,ceiling=new Float32Array(side*side);
  for(const [i,tile] of tiles.entries()){
    let high=world.settings.water;
    for(let k=1;k<tile.positions.length;k+=3)high=Math.max(high,tile.positions[k]);
    ceiling[i]=high+45; // canopy, poles, rock outcrops and road decks
  }
  const tops=world.region?.models.map(m=>{
    let top=0;
    for(const part of m.skyline)top=Math.max(top,part.center[1]+part.size[1]/2);
    return top;
  });
  for(const site of world.region?.sites??[]){
    const model=world.region!.models[site.model],r=Math.hypot(model.width,model.depth)/2+4;
    const [x,y,z]=site.origin,top=y+tops![site.model]+3;
    for(let j=Math.max(0,Math.floor((z-r-NORTH)/CHUNK_SIZE));j<=Math.min(side-1,Math.floor((z+r-NORTH)/CHUNK_SIZE));j++)
      for(let i=Math.max(0,Math.floor((x-r-WEST)/CHUNK_SIZE));i<=Math.min(side-1,Math.floor((x+r-WEST)/CHUNK_SIZE));i++){
        ceiling[j*side+i]=Math.max(top,ceiling[j*side+i]);
      }
  }
  return (distance:number,x:number,y:number,z:number,aspect:number,fov=48,regionalRoad=false)=>{
    // In an oblique road panorama, distant lane edges occupy the same depth
    // bins as the underlying terrain well beyond the centre of the frame.
    const roadNear=regionalRoad?Math.min(6,distance*distance/7000):0;
    const desired=Math.max(.8,Math.min(distance*.20,Math.max(distance*distance/74000,roadNear)));
    if(desired===.8)return desired;
    const tangent=Math.tan(fov*Math.PI/360),diagonal=Math.hypot(1,tangent,tangent*aspect);
    const reach=desired*diagonal+4;
    let nearest=reach;
    for(let j=Math.max(0,Math.floor((z-reach-NORTH)/CHUNK_SIZE));j<=Math.min(side-1,Math.floor((z+reach-NORTH)/CHUNK_SIZE));j++)
      for(let i=Math.max(0,Math.floor((x-reach-WEST)/CHUNK_SIZE));i<=Math.min(side-1,Math.floor((x+reach-WEST)/CHUNK_SIZE));i++){
        const left=WEST+i*CHUNK_SIZE,top=NORTH+j*CHUNK_SIZE;
        const dx=Math.max(0,left-x,x-left-CHUNK_SIZE),dz=Math.max(0,top-z,z-top-CHUNK_SIZE);
        nearest=Math.min(nearest,Math.hypot(dx,Math.max(0,y-ceiling[j*side+i]),dz));
      }
    // A camera outside the terrain can still be above the sea apron.
    nearest=Math.min(nearest,Math.max(0,y-world.settings.water-6));
    return Math.max(.8,Math.min(desired,(nearest-2)/diagonal));
  };
}
