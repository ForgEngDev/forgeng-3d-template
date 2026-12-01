import {CORE_SIZE,CORE_WEST,CORE_NORTH,MAP_SIZE,NORTH} from "./terrain.ts";

// Keep a four-metre texel on the original island; an outer sector needs a
// lower-resolution regional mask. Both bands meet exactly on a texel edge.
const fine=4,outer=16;
const insideTexels=CORE_SIZE/fine, outerTexels=(MAP_SIZE-CORE_SIZE)/outer;
export const COVER_SIZE=insideTexels+outerTexels;
export const GEO_SIZE=COVER_SIZE/4;
export function coverColumn(x:number){
  const d=x-CORE_WEST;return Math.min(d,CORE_SIZE)/fine+Math.max(0,d-CORE_SIZE)/outer;
}
export function coverRow(z:number){
  const d=z-CORE_NORTH;return outerTexels+Math.min(d,0)/outer+Math.max(0,d)/fine;
}
export function coverX(u:number){return CORE_WEST+fine*Math.min(u,insideTexels)+outer*Math.max(0,u-insideTexels);}
export function coverZ(v:number){return NORTH+outer*Math.min(v,outerTexels)+fine*Math.max(0,v-outerTexels);}

export const materialUV=`fn materialUV(p:vec2f)->vec2f {
  let d=p-vec2f(${CORE_WEST}.,${CORE_NORTH}.);
  return vec2f(min(d.x,${CORE_SIZE}.)/${fine}.+max(0.,d.x-${CORE_SIZE}.)/${outer}.,
               ${outerTexels}.+min(d.y,0.)/${outer}.+max(0.,d.y)/${fine}.)/${COVER_SIZE}.;
}`;
