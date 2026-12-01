import { faceDepth } from "./rockFaceDepth.ts";
import { scanDepth, scanSize } from "./quarryScan.ts";

// The terrain worker and the material bake project the scan in metres.
// Offset the phase gently across the landscape without breaking tile boundaries.
export const rockUvWGSL = `fn rockUV(p:vec2f)->vec2f {
  return vec2f(dot(p,vec2f(.62,.78))/18.,dot(p,vec2f(-.78,.62))/12.)+
    vec2f(.095*sin(.061*p.y+.015*p.x),.084*sin(.054*p.x-.022*p.y));
}`;

function sample(data:Int8Array,side:number,u:number,v:number){
  const x=(u-Math.floor(u))*side-.5,y=(v-Math.floor(v))*side-.5;
  const i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j;
  const left=(i+side)%side,right=(left+1)%side,top=(j+side)%side,bottom=(top+1)%side;
  const a=data[top*side+left]*(1-fx)+data[top*side+right]*fx;
  const b=data[bottom*side+left]*(1-fx)+data[bottom*side+right]*fx;
  return (a*(1-fy)+b*fy)*.01;
}

export function erodedFace(x:number,z:number,h:number){
  const along=.62*x+.78*z,across=-.78*x+.62*z;
  const u=along/18+.095*Math.sin(.061*z+.015*x);
  const v=across/12+.084*Math.sin(.054*x-.022*z);
  // Long buttresses carry smaller chips from the surface scan.
  return 2.9*sample(scanDepth,scanSize,(along+.19*h)/44,(across-.39*h)/32)+1.35*sample(faceDepth,64,u,v);
}
