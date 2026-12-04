import {tunnelWalk,bridgeBarrier,bridgeWalk,outerRail} from "./motorwayWalk.ts";
import type {Road,V3,XZ} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {MeshData} from "./geometry.ts";
import type {Solid} from "../../src/scene/physics.ts";
import {deckStations} from "./bridges.ts";
import {segment} from "./math.ts";
import {corridorDistance} from "./woodland.ts";
import {motorwayRoute,scenicDrive,type MotorwayRoute} from "./motorwayNetwork.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import {lampPitch,lampLength,lampHeight,liningV} from "./tunnelLighting.ts";
import {motorwayTexturePitch} from "./motorwayPaintLayout.ts";
import {motorwayProtection,protectionSolids} from "./motorwayProtection.ts";
import {rampTerminalGrade} from "./motorwayPavement.ts";
import {capeSeawardRamp,capeSeawardTerminal} from "./capeSportsRoads.ts";
import {capeSportsDeckLayout,type CapeDeckSection} from "./capeSportsDeck.ts";
import {capeWaterfrontMotorwayRamp} from "./capeParkMotorwayLink.ts";

export const tunnelCrown=7;
const protectedRoad=(r:Road)=>!!(r.motorway||r.motorwayRamp);

function bridgeJunctionOpening(road:Road,a:V3,b:V3,side:number,station:number,route?:MotorwayRoute){
  if(road.motorway&&route?.bridgeMouthAt(station,side))return true;
  if(road.motorwayRamp?.bridgeMouth){
    if(road.motorwayRamp.throughJoin)return station<(side<0?102:39);
    return side===-1&&station<79;
  }
  const near=(point:V3,radius:number)=>Math.hypot((a[0]+b[0])/2-point[0],(a[2]+b[2])/2-point[2])<radius;
  if(capeSeawardTerminal(road)){
    const inland=road.id.endsWith("-exit")?1:-1;
    return side===inland&&(near(road.points[0],3.7)||near(road.points.at(-1)!,4.25));
  }
  return capeSeawardRamp(road)&&near(road.motorwayRamp!.entering?road.points.at(-1)!:road.points[0],4.4);
}
const capWidth=bridgeBarrier+bridgeWalk+outerRail;

type Section=CapeDeckSection;
type XY=[number,number];
const empty=():MeshData=>({positions:[],normals:[],uvs:[],indices:[]});
export function roadSections(points:V3[]):Section[]{
  return points.map((p,i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
    return {p,nx:-dz/len,nz:dx/len};
  });
}
function position(s:Section,off:number,h:number):V3{return [s.p[0]+s.nx*off,s.p[1]+h,s.p[2]+s.nz*off];}
function quad(m:MeshData,a:V3,b:V3,c:V3,d:V3){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z);
  if(l<.000001){
    const wx=d[0]-a[0],wy=d[1]-a[1],wz=d[2]-a[2];
    x=vy*wz-vz*wy;y=vz*wx-vx*wz;z=vx*wy-vy*wx;l=Math.hypot(x,y,z);
  }
  if(l<.000001)return;
  const i=m.positions.length/3;
  for(const p of [a,b,c,d]){
    m.positions.push(...p);m.normals.push(x/l,y/l,z/l);
    if(Math.abs(y)>=Math.max(Math.abs(x),Math.abs(z)))m.uvs.push(p[0],p[2]);
    else m.uvs.push(Math.abs(z)>Math.abs(x)?p[0]:p[2],p[1]);
  }
  m.indices.push(i,i+1,i+2,i,i+2,i+3);
}
function band(m:MeshData,a:Section,b:Section,l:XY,r:XY){
  quad(m,position(a,...l),position(a,...r),position(b,...r),position(b,...l));
}
// Shade a swept concrete face with the road tangent at each end. On a curve
// neighbouring sections share both a normal and metric texture coordinates.
function barrierProfile(mesh:MeshData,a:Section,b:Section,begin:number,end:number,outline:XY[]){
  const grade=(b.p[1]-a.p[1])/(end-begin);
  if(!Number.isFinite(grade))return;
  let perimeter=0;
  for(let j=1;j<outline.length;j++){
    const left=outline[j-1],right=outline[j],across=right[0]-left[0],up=right[1]-left[1];
    const next=perimeter+Math.hypot(across,up),first=mesh.positions.length/3;
    for(const section of [a,b]){
      const {nx,nz}=section,nx3=-up*nx-across*grade*nz,nz3=-up*nz+across*grade*nx;
      const len=Math.hypot(nx3,across,nz3);
      for(const [off,h] of [left,right]){
        mesh.positions.push(...position(section,off,h));
        mesh.normals.push(nx3/len,across/len,nz3/len);
      }
    }
    mesh.uvs.push(begin,perimeter,begin,next,end,perimeter,end,next);
    mesh.indices.push(first,first+1,first+3,first,first+3,first+2);
    perimeter=next;
  }
}
function interpolate(a:Section,b:Section,f:number):Section{
  return {p:a.p.map((n,i)=>n+(b.p[i]-n)*f) as V3,nx:a.nx+(b.nx-a.nx)*f,nz:a.nz+(b.nz-a.nz)*f};
}
export function structureSpans(r:Road){
  return [...(r.bridges??[]).map(([a,b])=>({a,b,tunnel:false})),...(r.tunnels??[]).map(([a,b])=>({a,b,tunnel:true}))].sort((l,r)=>l.a-r.a);
}
export function spanPath(r:Road,a:number,b:number,t:Terrain,tunnel:boolean){
  return deckStations(r,a,b,t);
}

function divider(road:Road,aligned:Section[]|undefined,visit:(a:Section,b:Section,index:number,lo:number,hi:number)=>void){
  if(!road.motorway)return;
  const sections=aligned??roadSections(road.points);
  let length=0;
  const stations=sections.map((s,i)=>{
    if(i)length+=Math.hypot(s.p[0]-sections[i-1].p[0],s.p[2]-sections[i-1].p[2]);
    return length;
  });
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i],len=stations[i]-stations[i-1];
    // All slip roads join at the outside shoulder. A graph split is not a median opening.
    const lo=stations[i-1],hi=stations[i];
    if(lo>=hi)continue;
    visit(interpolate(a,b,(lo-stations[i-1])/len),interpolate(a,b,(hi-stations[i-1])/len),i-1,lo,hi);
  }
}
function slopedSolid(id:string,u:Section,v:Section,l:number,r:number,lo:number,hi:number):Solid{
  const a=u.p,b=v.p,dx=b[0]-a[0],dz=b[2]-a[2],g=(b[1]-a[1])/(dx*dx+dz*dz||1);
  return {id,points:[position(u,l,0),position(u,r,0),position(v,r,0),position(v,l,0)].map(([x,,z])=>[x,z]),
    origin:[a[0],a[2]],bottom:a[1]+lo,top:a[1]+hi,slopeX:g*dx,slopeZ:g*dz};
}
/** Four-sided strut between two points. The first pair spans across the deck. */
function strut(mesh:MeshData,a:V3,b:V3,nx:number,nz:number,across:number,depth:number){
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
  const ux=-dy*nz,uy=dx*nz-dz*nx,uz=dy*nx,n=Math.hypot(ux,uy,uz);
  if(!n)return;
  const ring=(p:V3)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]):V3=>[
    p[0]+nx*i*across/2+ux/n*j*depth/2,p[1]+uy/n*j*depth/2,p[2]+nz*i*across/2+uz/n*j*depth/2]);
  const lower=ring(a),upper=ring(b);
  for(let i=0;i<4;i++){const j=(i+1)%4;quad(mesh,lower[j],lower[i],upper[i],upper[j]);}
  quad(mesh,upper[3],upper[2],upper[1],upper[0]);
}
/** Landmark on the surveyed bay crossing. Towers stand outside the safety
 * parapets; their stays replace intermediate piers under the central span. */
function bayCrossing(mesh:MeshData,sec:Section[],half:number,t:Terrain){
  const stations=[0];
  for(let i=1;i<sec.length;i++)stations.push(stations[i-1]+Math.hypot(sec[i].p[0]-sec[i-1].p[0],sec[i].p[2]-sec[i-1].p[2]));
  const total=stations.at(-1)!,middle=total*.5;
  if(total<285)return;
  const frame=(s:number)=>{
    const i=stations.findIndex(st=>st>=s);
    return interpolate(sec[i-1],sec[i],(s-stations[i-1])/(stations[i]-stations[i-1]));
  };
  for(const tower of [middle-57,middle+57]){
    const top=frame(tower);
    for(const side of [-1,1]){
      const base=position(top,side*(half+1.35),-.8),cap=position(top,side*(half+.75),26);
      base[1]=Math.min(base[1],t.surface(base[0],base[2])-.9);
      strut(mesh,base,cap,top.nx,top.nz,1.34,2.3);
      for(const direction of [-1,1])for(let cable=1;cable<=5;cable++){
        const at=frame(tower+direction*(8+9*cable));
        strut(mesh,position(at,side*(half+.65),.24),position(top,side*(half+.79),15+cable*2.0),
          top.nx,top.nz,.18,.18);
      }
    }
    const left=position(top,-half-.82,22),right=position(top,half+.82,22);
    strut(mesh,left,right,-top.nz,top.nx,1.30,1.05);
  }
  return {first:middle-107,last:middle+107};
}
/** Cross-sections use the station grade, independent of the surface above or below. */
export function highwayStructures(roads:Road[],t:Terrain,cities:{focus:V3}[]=[]){
  const concrete=empty(),exterior=empty(),lights=empty(),markings=empty(),lining=empty(),dividerMesh=empty(),coveredDivider=empty();
  const localRoads=corridorDistance(roads.filter(r=>!r.motorway),10);
  const motorways=corridorDistance(roads.filter(r=>r.motorway),10);
  const route=motorwayRoute(roads),signature=route&&scenicDrive(route,t,cities).bridge;
  const capeDeck=capeSportsDeckLayout(roads);
  // The shoulder face closes the exact terrain cut below the pavement.
  // It follows the exposed boundary only and stays entirely below the tread.
  for(const {road,a,b} of capeDeck?.groundPavement??[])for(const side of [-1,1]){
    const offset=side*road.width/2;
    const edge=(f:number)=>{
      const s=interpolate(a,b,f),top=position(s,offset,.035);
      const [x,,z]=position(s,offset+side*.035,0);
      const foot:V3=[top[0],Math.min(top[1]-.015,t.surface(x,z)-.025),top[2]];
      return {top,foot};
    };
    for(const [lo,hi] of capeDeck!.exposed(road,a,b,offset)){
      const count=Math.ceil((hi-lo)*Math.hypot(b.p[0]-a.p[0],b.p[2]-a.p[2])/.75);
      let left=edge(lo);
      for(let i=1;i<=count;i++){
        const right=edge(lo+(hi-lo)*i/count);
        if(side>0)quad(concrete,left.top,left.foot,right.foot,right.top);
        else quad(concrete,right.top,right.foot,left.foot,left.top);
        left=right;
      }
    }
  }
  for(const r of roads){
    const half=r.width/2;
    const mainlineSections=route?.sections(r);
    const coast=capeDeck?.sections.get(r);
    const covered=structureSpans(r).filter(span=>span.tunnel);
    const start=route?.offsets.get(r)??0;
    divider(r,mainlineSections,(a,b,index,lo,hi)=>{
      const mesh=covered.some(s=>index>=s.a&&index<s.b)?coveredDivider:dividerMesh;
      const section:XY[]=[[-.32,-.08],[-.32,.16],[-.15,.69],[.15,.69],[.32,.16],[.32,-.08]];
      barrierProfile(mesh,a,b,start+lo,start+hi,section);
    });
    for(const {a,b,tunnel} of structureSpans(r)){
      const sec=(coast??mainlineSections)?.slice(a,b+1)??roadSections(spanPath(r,a,b,t,tunnel)),
        highway=protectedRoad(r)&&!coast&&!r.motorwayRamp?.bridgeMouth,
        w=half+(highway?(tunnel?tunnelWalk:capWidth):.35);
      const pitch=r.motorway&&route?motorwayTexturePitch(route.length):lampPitch;
      // Carry the asphalt's longitudinal phase through a portal, including
      // sections introduced by airport connections and motorway interchanges.
      let origin=0;
      if(r.motorway&&route){
        origin=route.offsets.get(r)??0;
        for(let k=1;k<=a;k++)origin+=Math.hypot(r.points[k][0]-r.points[k-1][0],r.points[k][2]-r.points[k-1][2]);
      }
      const suspended=!tunnel&&signature?.road===r&&signature.a===a?bayCrossing(concrete,sec,highway?w:half,t):undefined;
      const edge=r.motorway?motorwayCrossfall(half):0;
      const arch:XY[]=[[-w,edge],[-w,4.65],[-w+1.4,6.15],[-w*.56,6.65],[w*.56,6.65],[w-1.4,6.15],[w,4.65],[w,edge]];
      let station=0;
      for(let i=1;i<sec.length;i++){
        const u=sec[i-1],v=sec[i],len=Math.hypot(v.p[0]-u.p[0],v.p[2]-u.p[2]);
        if(!len)continue;
        if(tunnel){
          // The emergency walk starts at the outside edge of the paved shoulder.
          for(const side of [-1,1]){
            const top=edge+.035+(highway?.03:.065);
            const gutter:XY[]=[[side*half,edge+.035],[side*half,top],[side*w,top]];
            if(side<0)gutter.reverse();
            for(let k=1;k<gutter.length;k++)band(coveredDivider,u,v,gutter[k-1],gutter[k]);
          }
          for(let j=1;j<arch.length;j++){
            const uv=lining.uvs.length;
            band(lining,u,v,arch[j],arch[j-1]);
            if(lining.uvs.length>uv)lining.uvs.splice(uv,8,
              (origin+station)/pitch,liningV[j],(origin+station)/pitch,liningV[j-1],
              (origin+station+len)/pitch,liningV[j-1],(origin+station+len)/pitch,liningV[j]);
          }
          const outerWidth=w+.55,roof=tunnelCrown+.15;
          // Sample across as well as along the roof. Only the sections that
          // daylight through the hillside require an outside concrete shell.
          const strips=Math.ceil(len/4);
          for(let k=0;k<strips;k++){
            const from=interpolate(u,v,k/strips),to=interpolate(u,v,(k+1)/strips);
            const cover=(s:Section,off:number)=>{
              const [x,y,z]=position(s,off,0);return t.surface(x,z)-y;
            };
            const mid=interpolate(from,to,.5),samples=[from,mid,to];
            if(samples.some(s=>[-1,-.5,0,.5,1].some(f=>cover(s,f*outerWidth)<roof+.5)))
              band(exterior,from,to,[-outerWidth,roof],[outerWidth,roof]);
            for(const side of [-1,1]){
              const off=side*outerWidth;
              if(samples.every(s=>cover(s,off)>roof+.5))continue;
              const foot=(s:Section)=>position(s,off,Math.min(roof,cover(s,off)-.25,edge));
              const a=foot(from),b=position(from,off,roof),c=position(to,off,roof),d=foot(to);
              if(side<0)quad(exterior,a,b,c,d);else quad(exterior,d,c,b,a);
            }
          }
          // A concrete portal surround leaves the complete driving aperture open.
          for(const end of [i===1?u:null,i===sec.length-1?v:null])if(end){
            for(let j=1;j<arch.length;j++){
              const l=arch[j-1],rr=arch[j],outer=(p:XY):XY=>[p[0]*((w+.55)/w),p[1]<1?edge-.2:tunnelCrown+.15];
              const pts=[position(end,...l),position(end,...rr),position(end,...outer(rr)),position(end,...outer(l))] as const;
              if(end===u)quad(concrete,...pts);else quad(concrete,pts[3],pts[2],pts[1],pts[0]);
            }
            // Retain the bank above the headwall where the cut meets a hillside.
            const top=(off:number)=>position(end,off,roof);
            const bank=(p:V3):V3=>[p[0],Math.max(p[1],t.surface(p[0],p[2])),p[2]];
            for(let off=-outerWidth;off<outerWidth;off+=2){
              const l=top(off),r=top(Math.min(outerWidth,off+2));
              const highL=bank(l),highR=bank(r);
              if(end===u)quad(concrete,l,r,highR,highL);else quad(concrete,r,l,highL,highR);
            }
          }
          for(let pos=Math.ceil((origin+station)/pitch)*pitch-origin;pos<station+len;pos+=pitch){
            const mid=interpolate(u,v,(pos-station+lampLength/2)/len);
            const start=interpolate(u,v,(pos-station)/len),end=interpolate(u,v,(pos-station+lampLength)/len);
            for(const side of [-1,1]){
              const at=lights.uvs.length,head=position(mid,side*w*.51,lampHeight);
              band(lights,start,end,[side*w*.51+.15,lampHeight],[side*w*.51-.15,lampHeight]);
              // Every triangle retains its fixture identity after spatial packing.
              for(let j=at;j<lights.uvs.length;j+=2){lights.uvs[j]=head[0];lights.uvs[j+1]=head[2];}
            }
          }
          if(r.motorway)for(let pos=Math.ceil(station/12)*12;pos<station+len;pos+=12){
            const start=interpolate(u,v,(pos-station)/len),end=interpolate(u,v,Math.min(1,(pos-station+.68)/len));
            for(const side of [-1,1]){
              const wall=side*(w-.04);
              band(markings,start,end,[wall,1.15+side*.10],[wall,1.15-side*.10]);
            }
          }
        }else{
          band(concrete,u,v,[w,-.84],[-w,-.84]);
          for(const side of [-1,1]){
            if(!coast&&bridgeJunctionOpening(r,u.p,v.p,side,origin+station+len/2,route))continue;
            if(highway){
              const top=edge+.035+.15;
              // The vehicle barrier, clear service walk and outer railing share the deck grade.
              const sweep=(mesh:MeshData,profile:XY[])=>{
                const face:XY[]=profile.map(([x,y])=>[side*(half+x),y]);
                if(side<0)face.reverse();
                barrierProfile(mesh,u,v,station,station+len,face);
              };
              sweep(concrete,[[0,edge+.035],[.13,edge+.94],[.31,edge+.94],[bridgeBarrier,top],[capWidth,top],[capWidth,-.84]]);
              for(const h of [.55,1.12]){
                sweep(concrete,[[capWidth-outerRail,top+h-.08],[capWidth-outerRail,top+h],[capWidth,top+h],[capWidth,top+h-.08],[capWidth-outerRail,top+h-.08]]);
              }
              for(let at=Math.ceil(station/3)*3;at<station+len;at+=3){
                const f=interpolate(u,v,(at-station)/len),off=side*(half+capWidth-outerRail/2);
                strut(concrete,position(f,off,top),position(f,off,top+1.12),f.nx,f.nz,.10,.10);
              }
              continue;
            }
            const x=side*w;
            const toe=side*half;
            const outline:XY[]=side>0?[[toe,edge+.035],[x-.22,.93+edge],[x,.93+edge],[x,-.84]]:[[x,-.84],[x,.93+edge],[x+.22,.93+edge],[toe,edge+.035]];
            const runs=coast?capeDeck!.exposed(r,u,v,side*(half+.14),.18):[[0,1]];
            for(const [lo,hi] of runs)barrierProfile(concrete,interpolate(u,v,lo),interpolate(u,v,hi),station+len*lo,station+len*hi,outline);
          }
          for(let pos=Math.max(32,Math.ceil(station/48)*48);pos<station+len;pos+=48){
            if(suspended && pos>suspended.first&&pos<suspended.last)continue;
            const p=interpolate(u,v,(pos-station)/len),ground=t.surface(p.p[0],p.p[2]);
            if(r.bridgePierClearance?.some(({center:[x,z],radius})=>Math.hypot(p.p[0]-x,p.p[2]-z)<radius))continue;
            const roadBelow=r.motorway?localRoads:motorways;
            if(p.p[1]-ground<3 || roadBelow(p.p[0],p.p[2],{y:ground,tolerance:3})<5)continue;
            const pierWidth=Math.min(half*.53,2.1),bottom=ground-p.p[1]-.8;
            const near={...p,p:[p.p[0]-p.nz*.9,p.p[1],p.p[2]+p.nx*.9] as V3},far={...p,p:[p.p[0]+p.nz*.9,p.p[1],p.p[2]-p.nx*.9] as V3};
            const cross:XY[]=[[-pierWidth,bottom],[-pierWidth,-1.4],[-half*.72,-1.06],[-half*.72,-.82],[half*.72,-.82],[half*.72,-1.06],[pierWidth,-1.4],[pierWidth,bottom]];
            for(let j=1;j<cross.length;j++)band(concrete,near,far,cross[j-1],cross[j]);
            for(const k of [0,1,2]){const l=cross[k],rr=cross[7-k],l2=cross[k+1],rr2=cross[6-k];
              quad(concrete,position(near,...rr),position(near,...l),position(near,...l2),position(near,...rr2));
              quad(concrete,position(far,...l),position(far,...rr),position(far,...rr2),position(far,...l2));}
          }
        }
        if(!r.motorway&&!r.motorwayRamp&&!r.oneWay&&!(coast&&capeDeck!.hasLandLinks)){
          for(let p=Math.ceil(station/12)*12;p<station+len;p+=12)
            band(markings,interpolate(u,v,(p-station)/len),interpolate(u,v,Math.min(1,(p-station+3)/len)),[-.07,.072],[.07,.072]);
        }
        station+=len;
      }
    }
  }
  return {concrete,exterior,lights,markings,lining,divider:dividerMesh,coveredDivider};
}

export interface Bore {outline:XZ[];x:number;z:number;roof:number;gx:number;gz:number;openCut?:boolean;floor?:number}
export function tunnelBores(roads:Road[],t:Terrain):Bore[]{
  const bores:Bore[]=[],route=motorwayRoute(roads);
  for(const r of roads){
    if(!r.tunnels?.length)continue;
    const mainline=route?.sections(r);
    for(const [a,b] of r.tunnels){
      const sections=mainline?.slice(a,b+1)??roadSections(spanPath(r,a,b,t,true)),w=r.width/2+(protectedRoad(r)?tunnelWalk:.35)+.07;
      for(let i=1;i<sections.length;i++){
        const u=sections[i-1],v=sections[i],dx=v.p[0]-u.p[0],dz=v.p[2]-u.p[2],s=(v.p[1]-u.p[1])/(dx*dx+dz*dz||1);
        const outline=[position(u,-w,0),position(u,w,0),position(v,w,0),position(v,-w,0)].map(([x,,z]):XZ=>[x,z]);
        bores.push({outline,x:u.p[0],z:u.p[2],roof:u.p[1]+tunnelCrown+.12,gx:s*dx,gz:s*dz});
      }
    }
  }
  return bores;
}
type Piece={start:Section;end:Section;half:number;kind:"bridge"|"tunnel"|"ground";motorway:boolean;centreGround?:boolean;walk?:{inner:number;outer:number;rise:number};solids:Solid[];endWidths?:[number,number,number,number];terminal?:V3};
/** The approach elevation selects the tunnel or deck when two levels share XZ. */
export function highwayCollision(roads:Road[],t:Terrain,protection=motorwayProtection(roads,t)){
  const cells=new Map<string,Piece[]>(),key=(x:number,z:number)=>Math.floor(x/48)+","+Math.floor(z/48);
  function index(piece:Piece){
    const a=piece.start.p,b=piece.end.p,pad=Math.max(piece.walk?.outer??piece.half,...(piece.endWidths??[]))+2;
    for(let j=Math.floor((Math.min(a[2],b[2])-pad)/48);j<=Math.floor((Math.max(a[2],b[2])+pad)/48);j++)
      for(let k=Math.floor((Math.min(a[0],b[0])-pad)/48);k<=Math.floor((Math.max(a[0],b[0])+pad)/48);k++){
        const id=k+","+j,list=cells.get(id)??[];list.push(piece);cells.set(id,list);
      }
  }
  const route=motorwayRoute(roads),capeDeck=capeSportsDeckLayout(roads);
  for(const road of roads.filter(r=>r.motorway||r.motorwayRamp||capeDeck?.hasLandLinks&&capeDeck.stations.has(r))){
    let station=route?.offsets.get(road)??0;
    const coast=capeDeck?.sections.get(road);
    const half=road.width/2,spans=structureSpans(road),sections=coast??route?.sections(road)??roadSections(road.points);
    const centreGround=!!capeDeck?.hasLandLinks&&capeDeck.stations.has(road);
    const ramp=road.motorwayRamp;
    const terminal=ramp?.destination&&!coast&&!capeWaterfrontMotorwayRamp(road)?(ramp.entering?road.points.at(-1)!:road.points[0]):undefined;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],end=station+Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(!spans.some(s=>i>s.a&&i<=s.b)){
        const width=(s:number,side:number)=>half+(route?.offsets.has(road)?route.auxiliary(s,side):0);
        index({start:sections[i-1],end:sections[i],half,kind:"ground",motorway:!!road.motorway,solids:[],terminal,centreGround,
          endWidths:[width(station,-1),width(end,-1),width(station,1),width(end,1)]});
      }
      station=end;
    }
  }
  for(const road of roads)for(const span of structureSpans(road)){
    const coast=capeDeck?.sections.get(road);
    const sec:Section[]=(coast??route?.sections(road))?.slice(span.a,span.b+1)??roadSections(spanPath(road,span.a,span.b,t,span.tunnel));
    const half=road.width/2;
    let station=route?.offsets.get(road)??0;
    for(let i=1;i<=span.a;i++)station+=Math.hypot(road.points[i][0]-road.points[i-1][0],road.points[i][2]-road.points[i-1][2]);
    for(let i=1;i<sec.length;i++){
      const u=sec[i-1],v=sec[i],a=u.p,b=v.p,dx=b[0]-a[0],dz=b[2]-a[2],g=(b[1]-a[1])/(dx*dx+dz*dz||1);
      const length=Math.hypot(dx,dz),middle=station+length/2;
      station+=length;
      const solid=(l:number,r:number,lo:number,hi:number):Solid=>({id:road.id+"/"+span.a+"/"+i+"/"+l,
        points:[position(u,l,0),position(u,r,0),position(v,r,0),position(v,l,0)].map(([x,,z])=>[x,z]),origin:[a[0],a[2]],
        bottom:a[1]+lo,top:a[1]+hi,slopeX:g*dx,slopeZ:g*dz});
      const edge=road.motorway?motorwayCrossfall(half):0,top=span.tunnel?6.65:.92+edge;
      const wide=protectedRoad(road)&&!coast&&!road.motorwayRamp?.bridgeMouth;
      const walk=wide?{inner:half+(span.tunnel?0:bridgeBarrier),outer:half+(span.tunnel?tunnelWalk:bridgeBarrier+bridgeWalk),rise:span.tunnel?.03:.15}:undefined;
      const wallInner=span.tunnel?(walk?.outer??half+.35):half;
      const wallOuter=wide?(span.tunnel?wallInner+.55:half+bridgeBarrier):half+.5;
      const open=(side:number)=>!span.tunnel&&bridgeJunctionOpening(road,a,b,side,middle,route);
      const solids:Solid[]=[];
      for(const side of [-1,1]){
        const left=side<0?-wallOuter:wallInner,right=side<0?-wallInner:wallOuter;
        if(coast){
          for(const [lo,hi] of capeDeck!.exposed(road,u,v,side*(half+.14),.18))
            solids.push(slopedSolid(`${road.id}/${span.a}/${i}/${side}/${lo}`,interpolate(u,v,lo),interpolate(u,v,hi),left,right,-.5+edge,top));
        }else if(!open(side))solids.push(solid(left,right,-.5+edge,top));
      }
      if(walk)for(const side of [-1,1]){
        if(open(side))continue;
        const foot=edge+.035+walk.rise;
        const strip=(left:number,right:number,bottom:number,top:number)=>solid(Math.min(side*left,side*right),Math.max(side*left,side*right),bottom,top);
        solids.push(strip(walk.inner,walk.outer,span.tunnel?foot-.18:-.84,foot));
        if(!span.tunnel&&!open(side))solids.push(strip(walk.outer,walk.outer+outerRail,foot,foot+1.12));
      }
      if(span.tunnel)solids.push(solid(-wallOuter,wallOuter,6.65,tunnelCrown+.15));
      else if(road.motorway){
        // Each carriageway falls away from the median, including its physical top.
        const length=Math.hypot(dx,dz)||1;
        for(const side of [-1,1]){
          const slab=solid(Math.min(0,side*half),Math.max(0,side*half),-.84,.035);
          const slope=side*motorwayCrossfall(half)/half;
          slab.slopeX=g*dx-slope*dz/length;slab.slopeZ=g*dz+slope*dx/length;
          solids.push(slab);
        }
      }else solids.push(solid(-half,half,-.84,.035));
      index({start:u,end:v,half,walk,kind:span.tunnel?"tunnel":"bridge",motorway:!!road.motorway,solids});
    }
  }
  const medians=new Map<string,Solid[]>();
  for(const solid of protectionSolids(protection)){
    const xs=solid.points.map(p=>p[0]),zs=solid.points.map(p=>p[1]);
    for(let j=Math.floor((Math.min(...zs)-1)/48);j<=Math.floor((Math.max(...zs)+1)/48);j++)
      for(let k=Math.floor((Math.min(...xs)-1)/48);k<=Math.floor((Math.max(...xs)+1)/48);k++){
        const id=k+","+j,list=medians.get(id)??[];list.push(solid);medians.set(id,list);
      }
  }
  for(const r of roads)divider(r,route?.sections(r),(a,b)=>{
    const solid=slopedSolid(r.id+"/median",a,b,-.30,.30,-.08,.69);
    for(let j=Math.floor((Math.min(a.p[2],b.p[2])-1)/48);j<=Math.floor((Math.max(a.p[2],b.p[2])+1)/48);j++)
      for(let k=Math.floor((Math.min(a.p[0],b.p[0])-1)/48);k<=Math.floor((Math.max(a.p[0],b.p[0])+1)/48);k++){
        const id=k+","+j,list=medians.get(id)??[];list.push(solid);medians.set(id,list);
      }
  });
  return {
    solids:(x:number,z:number)=>{const id=key(x,z);return [...(cells.get(id)??[]).flatMap(p=>p.solids),...(medians.get(id)??[])];},
    lightSolids:(x:number,z:number,radius:number)=>{
      const result=new Set<Solid>();
      for(let j=Math.floor((z-radius)/48);j<=Math.floor((z+radius)/48);j++){
        for(let i=Math.floor((x-radius)/48);i<=Math.floor((x+radius)/48);i++){
          const cell=i+","+j;
          for(const piece of cells.get(cell)??[])for(const solid of piece.solids)result.add(solid);
          for(const solid of medians.get(cell)??[])result.add(solid);
        }
      }
      return [...result];
    },
    floor:(x:number,z:number,feet:number,natural:number)=>{
      let distance=Infinity,tunnelY:number|undefined,deckY=-Infinity,groundDistance=Infinity,groundY=natural,groundPriority=0;
      for(const p of cells.get(key(x,z))??[]){
        const a=p.start.p,b=p.end.p;
        // Stop at the actual cross-section. Rounded end caps would pull feet on
        // a tunnel roof down onto the approach pavement just outside its portal.
        if((x-a[0])*p.start.nz-(z-a[2])*p.start.nx<-.001||
           (x-b[0])*p.end.nz-(z-b[2])*p.end.nx>.001)continue;
        const s=segment(x,z,a,b);
        let width=p.half;
        if(p.endWidths){
          const side=(b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0])>=0?2:0;
          width=p.endWidths[side]*(1-s.t)+p.endWidths[side+1]*s.t;
        }
        const onWalk=p.walk && s.distance>=p.walk.inner && s.distance<=p.walk.outer;
        if(!onWalk && s.distance>width+.03)continue;
        const y=rampTerminalGrade(t,x,z,s.height,p.terminal)+.035+
          (p.motorway?motorwayCrossfall(onWalk?p.half:s.distance):0)+(onWalk?p.walk!.rise:0);
        // The continuous connector owns both the asphalt and the walking
        // surface wherever a tangent ramp overlaps its footprint.
        const priority=Number(!!p.centreGround);
        if(p.kind==="ground"&&(priority>groundPriority||priority===groundPriority&&s.distance<groundDistance)){
          groundY=y;groundDistance=s.distance;groundPriority=priority;
        }
        if(p.kind==="tunnel"&&s.distance<distance&&feet<s.height+6.45){tunnelY=y;distance=s.distance;}
        if(p.kind==="bridge"&&feet>=y-.34)deckY=Math.max(deckY,y);
      }
      return tunnelY??Math.max(groundY,deckY);
    }
  };
}

