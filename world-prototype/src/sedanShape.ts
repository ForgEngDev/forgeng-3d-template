import type {V3} from "./contracts.ts";
import type {VehicleFinish} from "./vehicleMaterials.ts";

type Face = (points:V3[],out:V3,color:string,finish?:VehicleFinish,normals?:V3[])=>void;
type Box = (center:V3,size:V3,color:string,finish?:VehicleFinish)=>void;
type Tire = (x:number,side:number,width:number,radius:number,segments?:number)=>void;
type Station = readonly [x:number,...values:number[]];

const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const unit=(v:V3):V3=>{
  const length=Math.hypot(...v)||1;
  return [v[0]/length,v[1]/length,v[2]/length];
};
const between=(a:V3,b:V3):V3=>[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unique=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);

// Cubic interpolation through measured stations. Tangents vanish at extrema so
// the shoulder or roof does not bulge beyond the prescribed silhouette.
function profile(stations:readonly Station[],x:number){
  const at=stations.findIndex(row=>row[0]>=x);
  const i=Math.max(0,at<0?stations.length-2:at-1),a=stations[i],b=stations[i+1];
  const span=b[0]-a[0],t=Math.min(1,Math.max(0,(x-a[0])/span));
  const slope=(j:number,k:number)=>{
    const lo=stations[Math.max(0,j-1)],p=stations[j],hi=stations[Math.min(j+1,stations.length-1)];
    const left=lo===p?(hi[k]-p[k])/(hi[0]-p[0]):(p[k]-lo[k])/(p[0]-lo[0]);
    const right=hi===p?left:(hi[k]-p[k])/(hi[0]-p[0]);
    return left*right>0?2*left*right/(left+right):0;
  };
  return a.slice(1).map((value,k)=>{
    const basis=t*(1-t),column=k+1;
    return mix(value,b[column],t*t*(3-2*t))+span*basis*((1-t)*slope(i,column)-t*slope(i+1,column));
  });
}

// x, sill height, shoulder height, centre height and half width, in metres.
const body=[
  [-2.26,.352,.747,.775,.735],[-2.15,.282,.833,.871,.827],[-1.88,.238,.868,.917,.892],
  [-1.44,.224,.881,.938,.909],[-.91,.222,.875,.929,.892],[-.18,.225,.872,.925,.881],
  [.70,.223,.879,.939,.891],[1.24,.229,.872,.931,.910],[1.67,.241,.834,.890,.903],
  [2.01,.268,.781,.839,.877],[2.18,.311,.726,.784,.820],[2.24,.344,.669,.724,.747],
] as const;
// x, cabin centre height, roof half-width, lower glass half-width.
const cabin=[
  [-1.57,.949,.662,.668],[-1.44,1.022,.647,.704],[-1.16,1.270,.601,.730],
  [-.91,1.431,.576,.739],[-.40,1.475,.593,.740],[.16,1.452,.591,.745],
  [.36,1.416,.578,.742],[.60,1.269,.614,.732],[.84,1.074,.678,.711],[1.03,.944,.704,.708],
] as const;
const axles=[-1.37,1.37],wheelRadius=.325,archRadius=.430;
const sideRows=[0,.16,.71,.76,.81,1],deckRows=[0,.24,.50,.75,1];
const gaps=[[-.914,-.907],[-.237,-.229],[.791,.799]];
const handles=[[-.814,-.681],[.492,.623]];
const trim="#252b31",glass="#2c434f",rubber="#202329",alloy="#929c9f";

export function buildSedan(face:Face,box:Box,tire:Tire,paint:string){
  const bodySamples=new Map<number,number[]>(),cabinSamples=new Map<number,number[]>();
  const at=(stations:readonly Station[],samples:Map<number,number[]>,x:number)=>{
    let values=samples.get(x);
    if(!values){values=profile(stations,x);samples.set(x,values);}
    return values;
  };
  const bodyAt=(x:number)=>at(body,bodySamples,x);
  const cabinAt=(x:number)=>at(cabin,cabinSamples,x);
  const sidePoint=(x:number,t:number,side:number):V3=>{
    const [sill,shoulder,,width]=bodyAt(x);
    return [x,mix(sill,shoulder,t),side*width*(.928+.108*t-.036*t*t)];
  };
  const deckPoint=(x:number,t:number,side:number):V3=>{
    const [,shoulder,top,width]=bodyAt(x),angle=t*Math.PI/2;
    return [x,mix(shoulder,top,Math.sin(angle)),side*width*Math.cos(angle)];
  };
  const arcAt=(x:number)=>{
    const offset=Math.min(...axles.map(a=>Math.abs(a-x)));
    if(offset>=archRadius)return 0;
    const [sill,shoulder]=bodyAt(x);
    return (.742-sill)*Math.sqrt(1-(offset/archRadius)**2)/(shoulder-sill);
  };
  type Surface = (x:number,t:number,side:number)=>V3;
  function patch(surface:Surface,x:number,next:number,a:number,b:number,c:number,d:number,side:number,color:string,finish?:VehicleFinish){
    const coordinates=[[x,a],[next,b],[next,c],[x,d]];
    const normals=coordinates.map(([p,t])=>{
      const along=between(surface(p-.003,t,side),surface(p+.003,t,side));
      const across=between(surface(p,Math.max(0,t-.004),side),surface(p,Math.min(1,t+.004),side));
      const n=cross(along,across);
      return unit([side*n[0],side*n[1],side*n[2]]);
    });
    face(coordinates.map(([p,t])=>surface(p,t,side)),normals[0],color,finish,normals);
  }
  const arcStations=axles.map(x=>Array.from({length:11},(_,i)=>x-archRadius*Math.cos(i*Math.PI/10)));
  const first=body[0][0],last=body.at(-1)![0];
  const xs=unique([...body.map(s=>s[0]),...Array.from({length:15},(_,i)=>mix(first,last,(i+1)/16)),
    ...arcStations.flat(),...gaps.flat(),...handles.flat()]);
  for(const side of [-1,1]){
    for(let i=1;i<xs.length;i++){
      const x=xs[i-1],next=xs[i],mid=(x+next)*.5;
      const from=arcAt(x),to=arcAt(next);
      const inGap=gaps.some(([lo,hi])=>lo<mid&&mid<hi),handle=handles.some(([lo,hi])=>lo<mid&&mid<hi);
      for(let j=1;j<sideRows.length;j++){
        const [lo,hi]=[sideRows[j-1],sideRows[j]];
        const seam=inGap&&j>1&&j<sideRows.length-1;
        const grip=handle&&j===4;
        patch(sidePoint,x,next,mix(from,1,lo),mix(to,1,lo),mix(to,1,hi),mix(from,1,hi),side,
          grip?"#515b5e":seam?"#394046":paint,grip?"alloy":undefined);
      }
      for(let j=1;j<deckRows.length;j++){
        const a=deckRows[j-1],b=deckRows[j];
        patch(deckPoint,x,next,a,a,b,b,side,paint);
      }
      const a=sidePoint(x,from,side),b=sidePoint(next,to,side);
      if(axles.some(axle=>Math.abs(mid-axle)<archRadius)){
        // The visible cut edge rolls into the liner, above and behind the tire.
        const inset=(p:V3):V3=>[p[0],p[1]+.014,p[2]-side*.031];
        const aa=inset(a),bb=inset(b);
        face([a,b,bb,aa],[0,-1,side],paint);
        face([aa,bb,[bb[0],bb[1]+.012,side*.515],[aa[0],aa[1]+.012,side*.515]],[0,-1,0],rubber,"rubber");
      }else{
        face([a,b,[next,b[1],0],[x,a[1],0]],[0,-1,0],trim);
      }
    }
    for(const axle of axles)tire(axle,side,.748,wheelRadius,18);
  }
  box([0,.239,0],[4.12,.069,.966],trim);

  type Socket={low:number;high:number;left:number;right:number;finish:"headlamp"|"tailLamp"|"trim";color:string};
  function fascia(x:number,sign:number){
    const outline=[...sideRows.map(t=>sidePoint(x,t,1)),...deckRows.slice(1).map(t=>deckPoint(x,t,1))];
    const halfWidth=(y:number)=>{
      const i=outline.findIndex(p=>p[1]>=y);
      if(i<=0)return outline[i===0?0:outline.length-1][2];
      const a=outline[i-1],b=outline[i];
      return mix(a[2],b[2],(y-a[1])/(b[1]-a[1]));
    };
    const front=sign>0;
    const sockets:Socket[]=[
      {low:front?.516:.609,high:front?.630:.714,left:-.689,right:-.367,finish:front?"headlamp":"tailLamp",color:front?"#eee6ce":"#972a34"},
      {low:front?.516:.609,high:front?.630:.714,left:.367,right:.689,finish:front?"headlamp":"tailLamp",color:front?"#eee6ce":"#972a34"},
      {low:front?.523:.479,high:front?.608:.576,left:front?-.296:-.225,right:front?.296:.225,
        finish:"trim",color:front?"#252b30":"#d3d4c8"},
      {low:.387,high:.465,left:front?-.48:-.54,right:front?.48:.54,finish:"trim",color:"#222529"},
    ];
    const axis:V3=[sign,0,0];
    const ys=unique([...outline.map(p=>p[1]),...sockets.flatMap(s=>[s.low,s.high])]);
    for(let i=1;i<ys.length;i++){
      const a=ys[i-1],b=ys[i],mid=(a+b)*.5;
      const active=sockets.filter(s=>s.low<mid&&mid<s.high);
      const zs=[-Infinity,...unique(active.flatMap(s=>[s.left,s.right])),Infinity];
      const at=(y:number,z:number):V3=>[x,y,Math.max(-halfWidth(y),Math.min(halfWidth(y),z))];
      for(let j=1;j<zs.length;j++){
        const lo=zs[j-1],hi=zs[j];
        if(active.some(s=>s.left===lo&&s.right===hi))continue;
        const p=at(b,lo),q=at(b,hi),corners=[at(a,lo),at(a,hi),q];
        if(Math.abs(p[2]-q[2])>1e-8)corners.push(p);
        face(corners,axis,mid<.429?trim:paint);
      }
    }
    for(const {low,high,left,right,finish,color} of sockets){
      const outer:V3[]=[[x,low,left],[x,low,right],[x,high,right],[x,high,left]];
      const pocket=x-sign*.037,bevel=.012;
      const y0=low+bevel,y1=high-bevel,z0=left+bevel,z1=right-bevel;
      const inner:V3[]=[[pocket,y0,z0],[pocket,y0,z1],[pocket,y1,z1],[pocket,y1,z0]];
      for(let i=0;i<4;i++){const j=(i+1)%4;face([outer[i],outer[j],inner[j],inner[i]],axis,trim);}
      if(finish==="trim"){
        face(inner,axis,color);
      }else{
        const split=y0+(y1-y0)*.46,lip=.012;
        const band=(a:number,b:number,tint:string,lens:VehicleFinish)=>
          face([[pocket,a,z0],[pocket,a,z1],[pocket,b,z1],[pocket,b,z0]],axis,tint,lens);
        band(y0,split,front?"#899598":"#721f29",front?"alloy":"trim");
        band(split,split+lip,trim,"trim");
        band(split+lip,y1,color,finish);
      }
    }
  }
  fascia(first,-1);
  fascia(last,1);

  const deckAt=(x:number,z:number)=>{
    const [,shoulder,top,width]=bodyAt(x);
    return mix(shoulder,top,Math.sqrt(Math.max(0,1-(z/width)**2)));
  };
  const roof:Surface=(x,t,side)=>{
    const [height,width]=cabinAt(x),z=width*(1-t);
    const rise=Math.max(.006,height-deckAt(x,0));
    const camber=Math.min(.063,rise*.14)*(1-t)**2;
    return [x,deckAt(x,z)+rise-camber,z*side];
  };
  const window:Surface=(x,t,side)=>{
    const [,,width]=cabinAt(x),top=roof(x,0,side);
    return [x,mix(deckAt(x,width)-.006,top[1],t),mix(side*width,top[2],t)];
  };
  const pillars=[-1.49,-1.42,-.286,-.226,.819,.906];
  const cabins=unique([...cabin.map(p=>p[0]),...pillars,...Array.from({length:12},(_,i)=>mix(-1.57,1.03,(i+1)/13))]);
  const glassRows=[0,.075,.94,1],roofRows=[0,.055,.24,.50,.75,1];
  for(const side of [-1,1]){
    for(let i=1;i<cabins.length;i++){
      const x=cabins[i-1],next=cabins[i],mid=(x+next)*.5;
      const pillar=mid<-1.42||mid>.819,post=mid>-.286&&mid<-.226;
      for(let j=1;j<glassRows.length;j++){
        const a=glassRows[j-1],b=glassRows[j];
        patch(window,x,next,a,a,b,b,side,pillar?paint:post||j!==2?trim:glass,j===2&&!pillar&&!post?"glass":undefined);
      }
      for(let j=1;j<roofRows.length;j++){
        const a=roofRows[j-1],b=roofRows[j];
        const windshield=mid<-.91||mid>.36;
        patch(roof,x,next,a,a,b,b,side,!windshield?paint:j===1?trim:glass,windshield&&j!==1?"glass":undefined);
      }
    }
    // Close the windshield and rear-window edges where they meet the deck.
    for(const [x,sign] of [[cabins[0],-1],[cabins.at(-1)!,1]]){
      for(let j=1;j<roofRows.length;j++){
        const a=roof(x,roofRows[j-1],side),b=roof(x,roofRows[j],side);
        const deck=(p:V3):V3=>[x,deckAt(x,Math.abs(p[2]))-.006,p[2]];
        face([deck(a),deck(b),b,a],[sign,0,0],trim);
      }
    }
    box([.705,1.025,side*.744],[.117,.049,.153],trim);
    const mirrors=[[.788,.082,.041],[.917,.122,.057],[1.017,.074,.042]].map(([z,width,height])=>
      Array.from({length:10},(_,i):V3=>{
        const a=i*Math.PI/5;
        return [.675+Math.cos(a)*width,1.063+Math.sin(a)*height,side*z];
      }));
    for(let j=1;j<mirrors.length;j++)for(let i=0;i<10;i++){
      const n=(i+1)%10,a=mirrors[j-1],b=mirrors[j];
      face([a[i],a[n],b[n],b[i]],[a[i][0]-.675,a[i][1]-1.063,0],paint);
    }
    face(mirrors[0],[0,0,-side],trim);
    face(mirrors.at(-1)!,[0,0,side],paint);
  }
}
