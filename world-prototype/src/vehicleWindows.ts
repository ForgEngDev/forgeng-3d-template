import type {V3} from "./contracts.ts";
import type {VehicleFinish} from "./vehicleMaterials.ts";

export type VehiclePanel=(points:V3[],out:V3,color:string,finish?:VehicleFinish)=>void;
export interface VehicleWindow{
  left:number;right:number;bottom:number;top:number;color:string;
  finish?:VehicleFinish;
}

function clip(points:V3[],axis:number,edge:number,side:number){
  const result:V3[]=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],u=(a[axis]-edge)*side,v=(b[axis]-edge)*side;
    if(u>=0)result.push(a);
    if(u*v<0){
      const t=u/(u-v);
      result.push(a.map((x,j)=>j===axis?edge:x+(b[j]-x)*t) as V3);
    }
  }
  return result;
}

function compact(points:V3[]){
  return points.filter((p,i)=>{
    const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
    const [x,y,z]=p.map((v,k)=>v-a[k]),[u,v,w]=b.map((value,k)=>value-p[k]);
    return Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>1e-10;
  });
}

/** Partition the skin itself so paint and glass share an edge and never a depth layer.
 * The horizontal axis is X for side walls and Z for front or rear panels. */
export function vehicleWindowPanel(face:VehiclePanel,outline:V3[],out:V3,color:string,horizontal:0|2,
  windows:readonly VehicleWindow[],finish:VehicleFinish="plain"){
  const xs=outline.map(p=>p[horizontal]),ys=outline.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
  const panes=windows.filter(w=>w.left<right&&w.right>left&&w.bottom<top&&w.top>bottom);
  if(!panes.length){face(outline,out,color,finish);return;}
  const cuts=(low:number,high:number,extra:number[])=>[low,...new Set(extra.filter(n=>n>low&&n<high).sort((a,b)=>a-b)),high];
  const heights=cuts(bottom,top,panes.flatMap(w=>[w.bottom,w.top]));
  for(let j=1;j<heights.length;j++){
    const lo=heights[j-1],hi=heights[j],y=(lo+hi)*.5;
    const band=clip(clip(outline,1,lo,1),1,hi,-1);
    const active=panes.filter(w=>w.bottom<y&&w.top>y);
    const widths=cuts(left,right,active.flatMap(w=>[w.left,w.right]));
    for(let i=1;i<widths.length;i++){
      const from=widths[i-1],to=widths[i],x=(from+to)*.5;
      const pane=active.find(w=>w.left<x&&w.right>x);
      const patch=compact(clip(clip(band,horizontal,from,1),horizontal,to,-1));
      if(patch.length>=3)face(patch,out,pane?.color??color,pane?(pane.finish??"glass"):finish);
    }
  }
}
