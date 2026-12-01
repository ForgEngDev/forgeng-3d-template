import type {V3} from "./contracts.ts";
import {rgb} from "../../src/scene/materials.ts";
import type {MeshData} from "./geometry.ts";
import {vehicleFinishUv,type VehicleFinish} from "./vehicleMaterials.ts";
import {vehicleWindowPanel,type VehicleWindow} from "./vehicleWindows.ts";

/** Double-ended harbour ferry, local X along the fairway and Y at waterline.
 * The two boarding ramps and continuous rubbing strake meet identical quay heads. */
export function ferryModel(){
  const mesh:MeshData & {colors:number[]}={positions:[],normals:[],uvs:[],colors:[],indices:[]};
  const palette=new Map<string,number[]>();
  function panel(points:V3[],out:V3,tint:string,finish:VehicleFinish="plain"){
    const [a,b,c]=points;
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n),flip=n[0]*out[0]+n[1]*out[1]+n[2]*out[2]<0;
    const k=mesh.positions.length/3,col=palette.get(tint)??rgb(tint);palette.set(tint,col);
    for(const p of points){
      mesh.positions.push(...p);mesh.normals.push(...n.map(value=>(flip?-1:1)*value/len));
      mesh.uvs.push(vehicleFinishUv(finish),.5);mesh.colors.push(...col,1);
    }
    for(let i=1;i<points.length-1;i++)mesh.indices.push(k,k+i+(flip?1:0),k+i+(flip?0:1));
  }
  const face=(a:V3,b:V3,c:V3,d:V3,out:V3,tint:string)=>panel([a,b,c,d],out,tint);
  function box(x:number,y:number,z:number,l:number,h:number,w:number,tint:string,windows?:(out:V3)=>VehicleWindow[],openTop=false){
    const pts:V3[]=[];
    for(const yy of [-h/2,h/2])for(const zz of [-w/2,w/2])for(const xx of [-l/2,l/2])pts.push([x+xx,y+yy,z+zz]);
    for(const [i,j,k,q,n] of [
      [0,1,3,2,[0,-1,0]],[4,5,7,6,[0,1,0]],[0,4,5,1,[0,0,-1]],[2,6,7,3,[0,0,1]],
      [0,2,6,4,[-1,0,0]],[1,3,7,5,[1,0,0]],
    ] as [number,number,number,number,V3][]){
      if(openTop&&n[1]>0)continue;
      vehicleWindowPanel(panel,[pts[i],pts[j],pts[k],pts[q]],n,tint,n[0]?2:0,windows?.(n)??[]);
    }
  }
  const stations=[[-12.95,1.50],[-11.4,2.95],[-8.2,4.18],[-5.8,4.48],[5.8,4.48],[8.2,4.18],[11.4,2.95],[12.95,1.50]];
  for(let i=1;i<stations.length;i++){
    const [a,aw]=stations[i-1],[b,bw]=stations[i];
    for(const sign of [-1,1]){
      const layers=[[-1.08,.55],[.58,.99],[.80,1.02],[1.49,1.00]];
      for(let j=1;j<layers.length;j++){
        const [h,w]=layers[j-1],[top,beam]=layers[j];
        face([a,h,sign*aw*w],[b,h,sign*bw*w],[b,top,sign*bw*beam],[a,top,sign*aw*beam],
          [0,0,sign],["#22566a","#263b3d","#c77542"][j-1]);
      }
    }
    face([a,1.49,-aw],[a,1.49,aw],[b,1.49,bw],[b,1.49,-bw],[0,1,0],"#a19a84");
    face([a,-1.08,-aw*.55],[a,-1.08,aw*.55],[b,-1.08,bw*.55],[b,-1.08,-bw*.55],[0,-1,0],"#263e47");
  }
  for(const sign of [-1,1]){
    const x=12.95*sign;
    face([x,-1.08,-.825],[x,-1.08,.825],[x,1.49,1.5],[x,1.49,-1.5],[sign,0,0],"#235569");
    box(sign*11.45,1.56,0,3.1,.12,2.5,"#c3ba98");
    for(const side of [-1,1]){
      box(sign*9.2,2.1,side*2.8,3.15,.09,.09,"#eee6d3");
      for(const xx of [8,10.3])box(sign*xx,1.83,side*2.8,.1,.67,.1,"#e8e4d8");
    }
  }
  box(0,2.87,0,15.4,2.72,6.28,"#e5e3d4",out=>
    out[2]?Array.from({length:7},(_,i)=>({left:(i-3)*2.04-.87,right:(i-3)*2.04+.87,bottom:2.59,top:3.89,color:"#315364"})):
    out[0]?[{left:-2.36,right:2.36,bottom:2.60,top:3.88,color:"#375766"}]:[]);
  box(0,4.28,0,16.0,.22,6.83,"#286674");
  for(const s of [-1,1]){
    box(0,4.54,s*2.45,3.15,.53,.64,"#eaa15c");
  }
  box(0,4.98,0,5.12,1.24,3.42,"#e0dfcf",out=>
    out[2]?[{left:-2.325,right:2.325,bottom:4.84,top:5.4,color:"#36596a"}]:
    out[0]?[{left:-1.5,right:1.5,bottom:4.83,top:5.39,color:"#36596a"}]:[],true);
  box(0,5.71,0,5.46,.22,3.68,"#4d7479");
  box(0,6.20,0,.10,.94,.10,"#edefe1");
  box(0,6.65,0,1.12,.13,.12,"#bfc5bd");
  return mesh;
}
