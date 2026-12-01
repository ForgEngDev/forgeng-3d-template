import {rgb} from "../../src/scene/materials.ts";
import type {V3} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import {vehicleFinishUv} from "./vehicleMaterials.ts";

/** Driving end of the island express, with a raked windshield and a low nose.
 * Origin and rail-top datum are shared with the end car and its bogies. */
export function regionalTrainCab(){
  const mesh:MeshData & {colors:number[]}={positions:[],indices:[],uvs:[],normals:[],colors:[]};
  const body="#deded1",skirt="#325167",glass="#324953";
  function panel(a:V3,b:V3,c:V3,d:V3,tint:string){
    const u=b.map((v,i)=>v-a[i]),v=c.map((value,i)=>value-a[i]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const norm=Math.hypot(...normal);
    if(norm<1e-8)return;
    const start=mesh.positions.length/3,col=rgb(tint);
    for(const p of [a,b,c,d]){
      mesh.positions.push(...p);mesh.normals.push(...normal.map(n=>n/norm));
      mesh.colors.push(...col,1);mesh.uvs.push(vehicleFinishUv(tint===glass?"glass":"plain"),.5);
    }
    mesh.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  // x, half-width, sill, crown. The windshield occupies the recessed upper faces.
  const contours=[[2.24,1.385,.415,3.14],[2.76,1.37,.40,3.10],[3.78,1.25,.39,2.83],
    [4.68,1.09,.38,2.10],[5.48,.84,.45,1.66],[5.96,.54,.55,1.38],[6.11,.26,.72,1.18]];
  const rings=contours.map(([x,w,low,top]):V3[]=>{
    const h=top-low;
    return [[x,low,-w*.76],[x,low+.15*h,-w],[x,low+.52*h,-w],[x,top-.12*h,-w*.91],
      [x,top,-w*.67],[x,top,w*.67],[x,top-.12*h,w*.91],[x,low+.52*h,w],
      [x,low+.15*h,w],[x,low,w*.76]];
  });
  for(let i=1;i<rings.length;i++){
    const a=rings[i-1],b=rings[i];
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length;
      const windscreen=i===2||i===3;
      const color=j===0||j===8||j===9?skirt:windscreen&&j>=2&&j<=6?glass:
        i===5&&(j===2||j===6)?"#ffe6bd":body;
      panel(a[j],a[k],b[k],b[j],color);
    }
  }
  const nose=rings.at(-1)!;
  for(let i=1;i<nose.length/2;i++)panel(nose[i-1],nose[i],nose[nose.length-i-1],nose[nose.length-i],body);
  return mesh;
}
