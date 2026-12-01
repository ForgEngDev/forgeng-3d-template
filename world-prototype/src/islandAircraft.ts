import type {V3} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import {rgb} from "../../src/scene/materials.ts";
import {vehicleFinishUv} from "./vehicleMaterials.ts";

/** High-wing island twin. Local +X points forward, y=0 at tyre contact. */
export function airportShuttleModel(){
  const mesh:MeshData & {colors:number[]}={positions:[],normals:[],uvs:[],indices:[],colors:[]};
  const colors=new Map<string,number[]>();
  const ivory="#e9e8db",belly="#becac5",teal="#347880",glass="#3e5964";
  const minus=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit=(a:V3):V3=>{const k=Math.hypot(...a)||1;return [a[0]/k,a[1]/k,a[2]/k];};
  function patch(p:V3[],out:V3,color:string,normals?:V3[]){
    const n=unit(cross(minus(p[1],p[0]),minus(p[2],p[0]))),flip=dot(n,out)<0;
    const col=colors.get(color)??rgb(color);colors.set(color,col);
    const start=mesh.positions.length/3;
    for(let k=0;k<p.length;k++){
      const i=flip?p.length-1-k:k;
      mesh.positions.push(...p[i]);mesh.normals.push(...(normals?.[i]??(flip?n.map(v=>-v) as V3:n)));
      mesh.uvs.push(vehicleFinishUv(color===glass?"glass":"plain"),.5);mesh.colors.push(...col,1);
    }
    mesh.indices.push(start,start+1,start+2);if(p.length===4)mesh.indices.push(start,start+2,start+3);
  }
  // Lofted elliptical sections, with normals following changing diameter and nose elevation.
  type Section=[number,number,number,number]; // x, centre height, vertical and lateral radius
  function loft(sections:Section[],z:number,tint:(x:number,theta:number)=>string,n=24,cuts:number[]=[]){
    const angles=[...new Set([...Array.from({length:n+1},(_,i)=>i*Math.PI*2/n),...cuts])].sort((a,b)=>a-b);
    const point=(i:number,angle:number):V3=>{
      const [x,y,h,w]=sections[i];return [x,y+h*Math.sin(angle),z+w*Math.cos(angle)];
    };
    const normal=(i:number,angle:number):V3=>{
      const [, ,h,w]=sections[i],along=minus(point(Math.min(i+1,sections.length-1),angle),point(Math.max(i-1,0),angle));
      const around:V3=[0,h*Math.cos(angle),-w*Math.sin(angle)];return unit(cross(along,around));
    };
    for(let i=1;i<sections.length;i++)for(let j=1;j<angles.length;j++){
      const a=angles[j-1],b=angles[j];
      const ids:[number,number][]=[[i-1,a],[i,a],[i,b],[i-1,b]];
      patch(ids.map(([k,v])=>point(k,v)),normal(i,(a+b)/2),tint((sections[i][0]+sections[i-1][0])/2,(a+b)/2),
        ids.map(([k,v])=>normal(k,v)));
    }
    for(const i of [0,sections.length-1]){
      const [x,y]=sections[i];for(let j=1;j<angles.length;j++)
        patch([[x,y,z],point(i,angles[j-1]),point(i,angles[j])],[i?1:-1,0,0],tint(x,0));
    }
  }
  const body:Section[]=[[-6.05,2.22,.06,.08],[-5.6,2.1,.33,.28],[-4.8,1.9,.55,.53],
    [-3.65,1.71,.80,.80],[-2.8,1.63,.94,.96],[1.6,1.64,1.03,1.0],
    [2.35,1.62,1.01,.97],[2.85,1.60,.88,.89],[3.60,1.43,.61,.69],[4.65,1.37,.42,.45],[5.08,1.33,.11,.15]];
  // Passenger panes occupy the fuselage skin rather than following it as overlays.
  const windows=Array.from({length:5},(_,i)=>[-2.72+i*.96,-2.14+i*.96]);
  const skin=body.slice();
  for(const x of windows.flat()){
    const i=body.findIndex(b=>b[0]>=x),a=body[i-1],b=body[i],f=(x-a[0])/(b[0]-a[0]);
    skin.push([x,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f,a[3]+(b[3]-a[3])*f]);
  }
  skin.sort((a,b)=>a[0]-b[0]);
  loft(skin,0,(x,v)=>{
    const h=Math.sin(v),side=Math.min(v,Math.PI-v);
    if(x>2.36&&x<3.65&&h>.24&&h<.98)return glass;
    if(side>.035&&side<.46&&windows.some(([a,b])=>x>a&&x<b))return glass;
    return h<-.43?belly:h<-.22?teal:ivory;
  },24,[.035,.46,Math.PI-.46,Math.PI-.035]);
  // Airfoil coordinates run around each rib from its nose to trailing edge and back.
  const foil:XZPair[]=[[1,0],[.91,.07],[.63,.105],[.21,.067],[0,.012],[.25,-.024],[.68,-.033],[.93,-.027]];
  type Rib=[number,number,number,number,number]; // span, leading edge X, chord, height, thickness
  function wing(rows:Rib[],side:number,tail:boolean){
    const p=(r:Rib,i:number):V3=>{
      const [v,x,chord,y,thick]=r,[f,h]=foil[i];return [x-chord*(1-f),y+h*thick,side*v];
    };
    for(let j=1;j<rows.length;j++)for(let i=0;i<foil.length;i++){
      const k=(i+1)%foil.length,top=i<4,color=tail?teal:top?ivory:belly;
      const out:V3=[i===0?.25:i===4?-.3:0,top?1:-1,side*.02];
      patch([p(rows[j-1],i),p(rows[j],i),p(rows[j],k),p(rows[j-1],k)],out,color);
    }
    const tip=rows.at(-1)!;for(let i=1;i<foil.length-1;i++)patch([p(tip,0),p(tip,i),p(tip,i+1)],[0,0,side],tail?teal:"#b75a47");
  }
  const main:Rib[]=[[.35,1.04,2.58,2.55,2.52],[2.75,1.02,2.48,2.56,2.28],[5.78,.68,1.64,2.72,1.42],[7.33,.18,1.03,2.82,1],[7.52,-.09,.55,2.83,.58]];
  const stabilizer:Rib[]=[[.16,-4.14,1.75,2.12,1.1],[2.24,-4.66,1.10,2.24,.65],[2.63,-4.92,.56,2.27,.43]];
  for(const side of [-1,1]){wing(main,side,false);wing(stabilizer,side,true);}
  const fin=[[-5.92,1.98],[-3.93,2.06],[-4.83,4.09],[-5.61,4.21],[-5.73,3.87]];
  for(const side of [-1,1]){
    const verts=fin.map(([x,y]):V3=>[x,y,side*(y>3?.07:.17)]);
    for(let i=1;i<verts.length-1;i++)patch([verts[0],verts[i],verts[i+1]],[0,0,side],teal);
  }
  for(let i=0;i<fin.length;i++){
    const [x,y]=fin[i],[xx,yy]=fin[(i+1)%fin.length],w=y>3?.07:.17,ww=yy>3?.07:.17;
    patch([[x,y,w],[xx,yy,ww],[xx,yy,-ww],[x,y,-w]],[yy-y,x-xx,0],"#70a6a3");
  }
  function rod(a:V3,b:V3,radius:number,tint:string){
    const axis=unit(minus(b,a)),vx=unit(cross(axis,Math.abs(axis[1])>.85?[1,0,0]:[0,1,0])),vy=cross(axis,vx);
    function edge(o:V3,j:number):V3{
      const c=Math.cos(j*Math.PI/4)*radius,s=Math.sin(j*Math.PI/4)*radius;
      return [o[0]+c*vx[0]+s*vy[0],o[1]+c*vx[1]+s*vy[1],o[2]+c*vx[2]+s*vy[2]];
    }
    for(let j=0;j<8;j++)patch([edge(a,j),edge(b,j),edge(b,j+1),edge(a,j+1)],minus(edge(a,j),a),tint);
  }
  function wheel(x:number,y:number,z:number,r:number,width:number){
    const layers=[[-.5,.69],[-.35,.92],[-.17,1],[.17,1],[.35,.92],[.5,.69]];
    function edge(i:number,j:number):V3{
      const [w,k]=layers[i],a=j*Math.PI/8;return [x+r*k*Math.cos(a),y+r*k*Math.sin(a),z+w*width];
    }
    for(let j=0;j<16;j++){
      for(let i=1;i<layers.length;i++)patch([edge(i-1,j),edge(i,j),edge(i,j+1),edge(i-1,j+1)],
        [Math.cos((j+.5)*Math.PI/8),Math.sin((j+.5)*Math.PI/8),0],"#303435");
      for(const i of [0,layers.length-1])patch([[x,y,z+layers[i][0]*width],edge(i,j),edge(i,j+1)],[0,0,i?1:-1],"#78817e");
    }
  }
  for(const side of [-1,1]){
    const z=2.66*side;
    loft([[-1.65,2.49,.09,.11],[-.75,2.38,.45,.49],[.63,2.31,.52,.55],[1.65,2.27,.43,.45],[1.94,2.27,.22,.25],
      [2.14,2.27,.07,.09]],z,(x,v)=>x>1.85?"#688686":Math.sin(v)<-.3?belly:ivory,16);
    for(let j=0;j<3;j++){
      const a=2*Math.PI*j/3+.18,p=(radius:number,offset:number):V3=>[2.03,2.27+radius*Math.cos(a)-offset*Math.sin(a),z+radius*Math.sin(a)+offset*Math.cos(a)];
      patch([p(.16,-.055),p(.83,-.075),p(.92,.04),p(.22,.085)],[1,0,0],"#363d40");
      patch([p(.83,-.075),p(1,-.04),p(1.03,.015),p(.92,.04)],[1,0,0],"#e6c967");
    }
    rod([-.41,.91,side*.55],[-.53,.36,side*1.34],.073,"#788381");
    wheel(-.53,.35,side*1.34,.35,.23);
  }
  rod([3.1,.91,0],[3.29,.25,0],.075,"#788381");
  wheel(3.29,.26,0,.26,.21);
  return mesh;
}
type XZPair=[number,number];
