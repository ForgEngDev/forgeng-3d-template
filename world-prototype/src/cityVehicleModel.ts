import {cubeGeometry} from "../../src/scene/exporter.ts";
import {rgb} from "../../src/scene/materials.ts";
import type {V3} from "./contracts.ts";
import type {TrafficVehicleKind} from "./capeTraffic.ts";
import {vehicleFinishUv,type VehicleFinish} from "./vehicleMaterials.ts";
import {buildSedan} from "./sedanShape.ts";
import {vehicleWindowPanel,type VehicleWindow} from "./vehicleWindows.ts";

type Section={x:number;bottom:number;top:number;half:number;bevel:number};
type SidePaint={from:number;to:number;bottom:number;top:number;color:string};
const palette={sedan:"#547b9a",wagon:"#888784",taxi:"#eeaf37",police:"#f4f4ed",bus:"#278684",
  tractor:"#b44337",trailer:"#e3e1d9"};

export function cityVehicleModel(kind:TrafficVehicleKind|"tractor"|"trailer",layer:"all"|"paint"|"details"="all"){
  const mesh={positions:[] as number[],normals:[] as number[],uvs:[] as number[],colors:[] as number[],indices:[] as number[],
    skipTangentGeneration:true};
  const cube=cubeGeometry(),paint=palette[kind],glass="#314a56",trim="#262e32";
  const visible=(color:string)=>layer==="all"||(layer==="paint")===(color===paint);
  const finishFor=(color:string):VehicleFinish=>color===paint?"paint":color===glass?"glass":"trim";
  function vertex(p:V3,n:V3,color:number[],u:number){
    mesh.positions.push(...p);mesh.normals.push(...n);mesh.uvs.push(u,.5);mesh.colors.push(...color,1);
  }
  function face(points:V3[],out:V3,color:string,finish=finishFor(color),shading?:V3[]){
    if(!visible(color))return;
    const [a,b,c]=points,u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
    const n:V3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n);
    if(len<1e-7)return;
    const flip=n.reduce((d,x,i)=>d+x*out[i],0)<0,first=mesh.positions.length/3;
    const col=layer==="paint"?[1,1,1]:rgb(color),uFinish=vehicleFinishUv(finish);
    const normal=n.map(x=>x/len*(flip?-1:1)) as V3;
    points.forEach((p,i)=>vertex(p,shading?.[i]??normal,col,uFinish));
    for(let i=1;i<points.length-1;i++)mesh.indices.push(first,first+i+(flip?1:0),first+i+(flip?0:1));
  }
  function box(center:V3,size:V3,color:string,finish=finishFor(color)){
    if(!visible(color))return;
    const first=mesh.positions.length/3,c=layer==="paint"?[1,1,1]:rgb(color),u=vehicleFinishUv(finish);
    for(let i=0;i<cube.positions.length;i+=3){
      const p=[0,1,2].map(k=>center[k]+cube.positions[i+k]*size[k]) as V3;
      vertex(p,cube.normals!.slice(i,i+3) as V3,c,u);
    }
    for(const i of cube.indices!)mesh.indices.push(first+i);
  }
  function ring({x,bottom,top,half,bevel}:Section):V3[]{
    const b=Math.min(bevel,(top-bottom)*.37);
    return [[x,bottom,-half+b],[x,bottom+b,-half],[x,top-b,-half],[x,top,-half+b],
      [x,top,half-b],[x,top-b,half],[x,bottom+b,half],[x,bottom,half-b]];
  }
  type LoftDetail=(points:V3[],out:V3,edge:number,station:number)=>boolean;
  function loft(sections:Section[],color:string,finish=finishFor(color),stripes:SidePaint[]=[],smooth=false,detail?:LoftDetail){
    const rims=sections.map(ring),out=[[0,-1,-1],[0,0,-1],[0,1,-1],[0,1,0],[0,1,1],[0,0,1],[0,-1,1],[0,-1,0]] as V3[];
    if(!detail?.(rims[0],[-1,0,0],-1,0))face(rims[0],[-1,0,0],color,finish);
    if(!detail?.(rims.at(-1)!,[1,0,0],-1,rims.length-1))face(rims.at(-1)!,[1,0,0],color,finish);
    for(let i=1;i<rims.length;i++)for(let e=0;e<8;e++){
      const f=(e+1)%8;
      const points:V3[]=[rims[i-1][e],rims[i][e],rims[i][f],rims[i-1][f]];
      if(detail?.(points,out[e],e,i))continue;
      if(stripes.length&&(e===1||e===5)){
        sidePanel(points,out[e],color,stripes);
      }else if(smooth){
        const normal=(index:number):V3=>{
          const a=rims[Math.max(0,index-1)],b=rims[Math.min(rims.length-1,index+1)];
          const along=b[e].map((v,k)=>(v+b[f][k]-a[e][k]-a[f][k])*.5);
          const edge=rims[index][f].map((v,k)=>v-rims[index][e][k]);
          const cross:V3=[along[1]*edge[2]-along[2]*edge[1],along[2]*edge[0]-along[0]*edge[2],
            along[0]*edge[1]-along[1]*edge[0]];
          const length=Math.hypot(...cross);
          return cross.map(v=>-v/length) as V3;
        };
        const start=normal(i-1),end=normal(i);
        face(points,out[e],color,finish,[start,end,end,start]);
      }else{
        face(points,out[e],color,finish);
      }
    }
  }
  // Paint graphics partition the panel instead of floating above its depth.
  function sidePanel(points:V3[],out:V3,color:string,stripes:SidePaint[]){
    const [a,b,c,d]=points,from=a[0],to=b[0],active=stripes.filter(s=>s.from<to&&s.to>from);
    if(!active.length){face(points,out,color,"paint");return;}
    const cuts=[from,to,...active.flatMap(s=>[s.from,s.to]).filter(x=>x>from&&x<to)];
    const stations=[...new Set(cuts)].sort((x,y)=>x-y);
    const at=(x:number,t:number):V3=>{
      const u=(x-from)/(to-from),left=a[1]+(d[1]-a[1])*t,right=b[1]+(c[1]-b[1])*t;
      return [x,left+(right-left)*u,a[2]+(b[2]-a[2])*u];
    };
    const fraction=(y:number,x:number)=>{
      const u=(x-from)/(to-from),bottom=a[1]+(b[1]-a[1])*u,top=d[1]+(c[1]-d[1])*u;
      return Math.max(0,Math.min(1,(y-bottom)/(top-bottom)));
    };
    for(let i=1;i<stations.length;i++){
      const x=stations[i-1],next=stations[i],mid=(x+next)*.5;
      const bands=active.filter(s=>s.from<mid&&s.to>mid).reverse();
      const heights=[-Infinity,...new Set(bands.flatMap(s=>[s.bottom,s.top]).sort((l,r)=>l-r)),Infinity];
      // One side's ring traverses from the shoulder to the sill.
      if(out[2]>0)heights.reverse();
      for(let j=1;j<heights.length;j++){
        const low=heights[j-1],high=heights[j],y=(low+high)*.5;
        const tint=bands.find(s=>y>=s.bottom&&y<=s.top)?.color??color;
        face([at(x,fraction(low,x)),at(next,fraction(low,next)),at(next,fraction(high,next)),at(x,fraction(high,x))],
          out,tint,"paint");
      }
    }
  }
  function tire(x:number,side:number,w:number,r:number,sides=16){
    const rubber="#292b2d",alloy="#a6adb0",hub="#666e73";
    const rings=[
      [r,w-.175],[r,w+.04],[r*.92,w+.085],
      [r*.54,w+.085],[r*.54,w+.112],[r*.17,w+.112],
    ].map(([radius,lateral])=>Array.from({length:sides},(_,i):V3=>{
        const angle=i*2*Math.PI/sides;
        return [x+Math.cos(angle)*radius,r+Math.sin(angle)*radius,lateral*side];
    }));
    for(let k=1;k<rings.length;k++){
      const a=rings[k-1],b=rings[k],color=k<=3?rubber:alloy;
      for(let i=0;i<sides;i++){
        const j=(i+1)%a.length;
        const outward:V3=k===3||k===5?[0,0,side]:[a[i][0]+a[j][0]-2*x,a[i][1]+a[j][1]-2*r,0];
        face([a[i],a[j],b[j],b[i]],outward,color,k<=3?"rubber":"alloy");
      }
    }
    face(rings.at(-1)!,[0,0,side],hub,"alloy");
  }
  if(kind==="sedan"){
    buildSedan(face,box,tire,paint);
    return mesh;
  }
  if(kind==="tractor"){
    box([-.15,.78,0],[6.35,.34,1.52],trim);
    box([-2.1,1.12,0],[.90,.18,1.44],"#47494b");
    loft([
      {x:-.08,bottom:1.01,top:3.52,half:1.21,bevel:.12},
      {x:1.73,bottom:.94,top:3.54,half:1.22,bevel:.12},
      {x:2.90,bottom:.76,top:3.28,half:1.17,bevel:.15},
      {x:3.24,bottom:.68,top:2.53,half:1.03,bevel:.17},
    ],paint,"paint",[],false,(points,out,edge,station)=>{
      if(edge===1||edge===5){
        vehicleWindowPanel(face,points,out,paint,0,[
          {left:.99,right:2.55,bottom:2.33,top:3.10,color:glass},
          {left:.955,right:2.585,bottom:2.30,top:3.135,color:trim,finish:"trim"},
        ],"paint");
        return true;
      }
      if(edge===3&&station===3){
        vehicleWindowPanel(face,points,out,paint,2,[
          {left:-.845,right:.845,bottom:2.63,top:3.185,color:glass},
          {left:-.88,right:.88,bottom:2.596,top:3.219,color:trim,finish:"trim"},
        ],"paint");
        return true;
      }
      return false;
    });
    box([3.243,1.56,0],[.052,1.11,1.40],trim);
    box([3.262,.76,0],[.069,.24,2.17],"#515a60");
    for(let i=0;i<5;i++)box([3.278,1.22+i*.15,0],[.048,.042,1.36],"#697379","alloy");
    for(const side of [-1,1]){
      for(const x of [-2.90,2.02])tire(x,side,1.13,.50,12);
      box([.05,.85,side*.81],[1.52,.51,.74],"#747d82");
      box([1.08,.83,side*1.125],[.63,.16,.28],trim);
      box([1.25,2.10,side*1.232],[.23,.056,.038],trim);
      box([2.54,2.28,side*1.32],[.13,.10,.34],trim);
      box([2.61,2.41,side*1.51],[.23,.44,.16],trim);
      box([3.2515,1.02,side*.865],[.105,.22,.37],"#fff2d1","headlamp");
      box([-3.325,.89,side*.79],[.071,.19,.33],"#b92a31","tailLamp");
    }
    return mesh;
  }
  if(kind==="trailer"){
    loft([{x:-5.55,bottom:1.189,top:3.979,half:1.265,bevel:.018},
      {x:5.55,bottom:1.189,top:3.979,half:1.265,bevel:.018}],paint,"paint",
      [{from:-5.54,to:5.54,bottom:1.277,top:1.353,color:"#eac853"}]);
    box([0,1.145,0],[11.18,.195,2.44],"#70777b","alloy");
    box([-2.12,.81,0],[6.68,.42,1.62],trim);
    box([2.44,.43,0],[.33,.88,1.46],"#3e484b");
    box([-5.576,2.58,0],[.070,2.70,.045],"#8d9596");
    box([-5.68,.61,0],[.13,.14,2.44],"#a2a7a7");
    for(const side of [-1,1]){
      for(const x of [-3.97,-2.76,-1.55])tire(x,side,1.13,.47,12);
      box([.35,.80,side*1.15],[3.08,.22,.10],"#949a9d");
      box([-5.567,2.60,side*1.198],[.080,2.65,.085],"#a4a7a7","alloy");
      box([-5.575,2.56,side*.59],[.088,2.43,.056],"#8d9596","alloy");
      box([-5.676,.87,side*.972],[.071,.17,.41],"#c03838","tailLamp");
      for(const x of [-4.75,-.53,3.75])box([x,1.13,side*1.228],[.14,.086,.071],"#edb253");
      box([-5.587,1.315,side*.905],[.104,.094,.45],"#b63034","tailLamp");
    }
    return mesh;
  }
  if(kind==="bus"){
    const bodyColor="#e4e3d4";
    const sideWindows=(doors:boolean):VehicleWindow[]=>Array.from({length:6},(_,i)=>{
      const x=-4.04+i*1.53;
      if(doors&&(i===1||i===5))return [-.34,.34].map(dx=>({left:x+dx-.27,right:x+dx+.27,bottom:1.04,top:2.66,color:"#567480"}));
      return [{left:x-.685,right:x+.685,bottom:1.645,top:2.705,color:glass}];
    }).flat();
    const sides=[sideWindows(false),sideWindows(true)];
    for(const cuts of sides)cuts.push({left:-4.845,right:4.685,bottom:1.19,top:1.57,color:paint,finish:"paint"});
    const front:VehicleWindow[]=[
      {left:-.96,right:.96,bottom:1.54,top:2.66,color:glass},
      ...Array.from({length:9},(_,i):VehicleWindow=>({left:-.64+i*.15,right:-.56+i*.15,bottom:2.75,top:2.81,color:"#e9b64b",finish:"trim"})),
      {left:-.82,right:.82,bottom:2.70,top:2.86,color:trim,finish:"trim"},
    ];
    loft([
      {x:-5.25,bottom:.47,top:2.91,half:1.12,bevel:.13},
      {x:-4.91,bottom:.43,top:3.06,half:1.22,bevel:.09},
      {x:4.90,bottom:.43,top:3.06,half:1.22,bevel:.09},
      {x:5.25,bottom:.47,top:2.91,half:1.11,bevel:.13},
    ],bodyColor,"paint",[],false,(points,out,edge,station)=>{
      if(edge===1||edge===5){
        vehicleWindowPanel(face,points,out,bodyColor,0,sides[edge===1?0:1],"paint");
        return true;
      }
      if(edge===-1){
        vehicleWindowPanel(face,points,out,bodyColor,2,station===0?
          [{left:-.92,right:.92,bottom:1.72,top:2.59,color:"#435e66"}]:front,"paint");
        return true;
      }
      return false;
    });
    box([0,3.145,0],[3.47,.24,1.58],"#6a8386");
    for(const side of [-1,1]){
      for(const x of [-3.12,3.12])tire(x,side,1.17,.45);
      box([5.265,.89,side*.88],[.070,.23,.43],"#fff2d1","headlamp");
      box([-5.265,.94,side*.91],[.070,.29,.22],"#bf2c31","tailLamp");
      box([4.65,2.01,side*1.36],[.15,.094,.25],trim);
      box([4.75,2.075,side*1.48],[.22,.28,.13],"#424c51");
    }
    box([5.272,.68,0],[.076,.13,1.88],"#53676b");
    box([-5.281,.658,0],[.096,.13,1.88],"#53676b");
    return mesh;
  }

  const police=kind==="police",wagon=kind==="wagon"||police,half=wagon?.935:.895,front=wagon?2.36:2.275,back=-front;
  const stripes=police?[
    {from:-1.22,to:.98,bottom:.585,top:.775,color:"#2463a0"},
    {from:-.62,to:-.32,bottom:.6325,top:.7315,color:"#dfedf5"},
  ]:kind==="taxi"?[{from:-.875,to:.395,bottom:.585,top:.685,color:"#454139"}]:[];
  loft([
    {x:back,bottom:.33,top:.795,half:half-.20,bevel:.1},
    {x:back+.34,bottom:.265,top:.94,half,bevel:.09},
    {x:-1.0,bottom:.265,top:.985,half,bevel:.08},
    {x:.80,bottom:.25,top:.91,half,bevel:.08},
    {x:front-.34,bottom:.27,top:.82,half:half-.045,bevel:.09},
    {x:front,bottom:.32,top:.712,half:half-.22,bevel:.09},
  ],paint,"paint",stripes,true);
  const rearShoulder=wagon?-1.86:-1.48,rearRoof=wagon?-1.68:-.92,roof=wagon?1.54:1.42;
  const a:Section={x:rearShoulder,bottom:.915,top:.988,half:half-.08,bevel:.025};
  const b:Section={x:rearRoof,bottom:.89,top:roof,half:half-.19,bevel:.055};
  const c:Section={x:.40,bottom:.87,top:roof,half:half-.20,bevel:.052};
  const d:Section={x:1.12,bottom:.84,top:.925,half:half-.085,bevel:.027};
  loft([a,b,c,d],glass);
  loft([{...b,bottom:roof-.048,top:roof+.055},{...c,bottom:roof-.048,top:roof+.055}],paint);
  for(const side of [-1,1]){
    for(const x of [-1.37,1.37])tire(x,side,half-.015,.325);
    box([-.20,1.12,side*(half-.174)],[.063,.39,.027],trim);
    box([.90,1.062,side*(half-.074)],[.155,.115,.21],paint);
    box([-.56,.81,side*(half+.003)],[.24,.039,.05],trim);
    box([front+.013,.603,side*(half-.36)],[.068,.137,.29],"#fff0ce","headlamp");
    box([back-.014,.66,side*(half-.32)],[.068,.134,.285],"#c03838","tailLamp");
  }
  box([front+.008,.47,0],[.05,.155,.45],trim);
  box([back-.021,.505,0],[.082,.095,.42],"#e5e5d3");
  if(kind==="taxi"){
    box([-.35,roof+.158,0],[.48,.18,.26],"#ffe5a1");
    box([-.11,roof+.165,0],[.053,.078,.19],"#393a34");
  }
  if(police){
    box([-.36,roof+.10,0],[.46,.115,1.02],"#303a44");
    box([-.37,roof+.194,0],[.37,.108,.26],"#acbbca");
    for(const side of [-1,1])box([-.371,roof+.208,side*.304],[.409,.126,.322],"#246be1");
  }
  return mesh;
}
