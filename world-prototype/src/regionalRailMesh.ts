import type {V3,XZ} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import type {Bore} from "./highwayStructures.ts";
import type {Terrain} from "./terrain.ts";
import type {IslandRailLine} from "./islandRail.ts";
import {horizontal,offset,unit,xz} from "./islandRailAlignment.ts";
import {at,box,face} from "./railMeshPrimitives.ts";
import {regionalBankReach,regionalDeckHalfWidth,regionalRunningOffset,regionalTrackOffset,viaductSoffitDepth} from "./regionalRailTrack.ts";
import {corridorDistance} from "./woodland.ts";

const halfBallast=4.30,shoulder=5.15,bed=-.62,crown=6.20,wire=5.25;
const overRoad=(line:IslandRailLine,index:number)=>
  line.roadUnderpassSpans?.some(([a,b])=>index>=a&&index<b);
type RoadGap=ReturnType<typeof corridorDistance>;
const roadside=new WeakMap<Terrain,{revision:number;gap:RoadGap}>();
function roadEdges(terrain?:Terrain):RoadGap|undefined{
  if(!terrain?.edits?.length)return;
  const entry=roadside.get(terrain);
  if(entry?.revision===terrain.edits.length)return entry.gap;
  const roads=terrain.edits.filter(e=>e.kind==="road"&&!e.cutOnly).map(e=>({points:e.points,width:2*e.halfWidth}));
  const gap=corridorDistance(roads,3);
  roadside.set(terrain,{revision:terrain.edits.length,gap});return gap;
}
type Side={width:number;toe:V3;top:V3;normal:V3;cut:boolean;joined:boolean};
type Section={
  p:V3;d:XZ;chain:number;station:boolean;half:number;ground:number;left:Side;right:Side;
  at:(width:number,height:number)=>V3;
};

/** Meet the triangulated surface on each side independently. The toe of a fill
 * normally falls outwards at 1:2; a rock cut rises at 1:1.5. Retain a bank
 * where a real surface street occupies its toe. */
function daylight(point:(v:number,y:number)=>V3,sign:number,half:number,sideGround:number,terrain?:Terrain,gap?:RoadGap,maxReach=regionalBankReach,neighbor?:RoadGap):Side{
  const sample=(w:number)=>{const p=point(sign*w,bed);return terrain?terrain.surface(p[0],p[2]):sideGround;};
  const y=point(0,bed)[1],cut=sample(half)>y;
  const slope=cut?1/1.5:-.5;
  let lo=0,hi=0;
  const blocked=(reach:number,h:number)=>{
    if(!gap)return false;
    const p=point(sign*(half+reach),bed);
    return gap(p[0],p[2],{y:h,tolerance:3})<.8;
  };
  const joins=(reach:number)=>{
    if(!neighbor)return false;
    const [x,at,z]=point(sign*(half+reach),0);
    return neighbor(x,z,{y:at,tolerance:2.3})<.05;
  };
  const finished=(reach:number)=>{
    const h=sample(half+reach);
    return (h-y-slope*reach)*(cut?1:-1)<=0||blocked(reach,h)||joins(reach);
  };
  for(let reach=1;;reach=Math.min(maxReach,reach===1?3:reach+3)){
    hi=reach;
    if(finished(reach)){
      for(let j=0;j<5;j++){
        const mid=(hi+lo)/2;
        if(finished(mid))hi=mid;else lo=mid;
      }
      break;
    }
    lo=reach;
    if(reach===maxReach)break;
  }
  const width=half+hi,ground=sample(width),joined=joins(hi),toe=point(sign*width,joined?bed:bed+slope*hi);
  // Even a steep unoccupied hillside receives a daylight slope. A finite
  // rendering corridor alone must never generate a vertical perimeter face.
  if(!joined&&!blocked(hi,ground))toe[1]=ground;
  // Extend a few centimetres into the uncut terrain at the daylight line.
  const normal=terrain?.surfaceNormal?.(toe[0],toe[2])??[0,1,0];
  return {width,toe,top:[toe[0],joined?toe[1]:ground+(cut?.035:-.09),toe[2]],normal,cut,joined};
}

const neighboring=new WeakMap<IslandRailLine[],WeakMap<IslandRailLine,RoadGap>>();
export function regionalRailNeighbors(lines:IslandRailLine[],line:IslandRailLine):RoadGap|undefined{
  if(lines.length<2)return;
  let entries=neighboring.get(lines);
  if(!entries)neighboring.set(lines,entries=new WeakMap());
  let gap=entries.get(line);
  if(!gap){
    gap=corridorDistance(lines.filter(other=>other!==line).map(other=>({points:other.points,
      width:2*(other.kind!=="regional"||other.singleTrack?3.12:shoulder+.07)})),regionalBankReach+8);
    entries.set(line,gap);
  }
  return gap;
}

const surveyed=new WeakMap<Terrain,WeakMap<IslandRailLine,{revision:number;neighbor?:RoadGap;sections:Section[]}>>();
function sections(line:IslandRailLine,terrain?:Terrain,neighbor?:RoadGap):Section[]{
  const cache=terrain?surveyed.get(terrain):undefined,cached=cache?.get(line);
  const revision=terrain?.edits?.length??0;
  if(cached?.revision===revision&&cached.neighbor===neighbor)return cached.sections;
  const points=line.points,chain=[0];
  for(let i=1;i<points.length;i++)chain.push(chain[i-1]+horizontal(xz(points[i-1]),xz(points[i])));
  const gap=roadEdges(terrain);
  const result=points.map((p,i)=>{
    const d=unit(xz(points[Math.max(0,i-1)]),xz(points[Math.min(points.length-1,i+1)]));
    const point=(v:number,y:number)=>at(offset(xz(p),d,0,v),p[1]+y);
    const station=line.stops.some(k=>Math.abs(chain[i]-chain[k])<25);
    const half=line.singleTrack?3.05:station?7.85:shoulder,reach=line.singleTrack?9:regionalBankReach;
    const left=daylight(point,-1,half,line.leftFoot[i],terrain,gap,reach,neighbor),
      right=daylight(point,1,half,line.rightFoot[i],terrain,gap,reach,neighbor);
    return {p,d,chain:chain[i],station,half,ground:terrain?.surface(...xz(p))??line.ground[i],left,right,at:point};
  });
  if(terrain){
    const entries=cache??new WeakMap();
    entries.set(line,{revision,neighbor,sections:result});
    if(!cache)surveyed.set(terrain,entries);
  }
  return result;
}

function openRailCut(a:Section,b:Section,terrain?:Terrain){
  if([a,b].some(s=>s.left.cut||s.right.cut||s.ground>s.p[1]+bed))return true;
  if(!terrain)return false;
  // A narrow rise can sit between two survey sections on the final terrain.
  for(const across of [-.8,0,.8]){
    const p=a.at(a.half*across,bed),q=b.at(b.half*across,bed);
    for(const fraction of [.25,.5,.75]){
      const [x,y,z]=p.map((v,k)=>v+(q[k]-v)*fraction);
      if(terrain.surface(x,z)>y)return true;
    }
  }
  return false;
}

/** Terrain clipping uses the same daylight vertices as the rendered cut. A
 * tunnel clips only below its concrete crown, preserving the terrain above. */
export function regionalRailBores(line:IslandRailLine,terrain?:Terrain,neighbor?:RoadGap):Bore[]{
  const sec=sections(line,terrain,neighbor),out:Bore[]=[];
  const boreWidth=line.singleTrack?3.44:5.60;
  for(let i=1;i<sec.length;i++){
    const a=sec[i-1],b=sec[i],kind=line.structures![i-1];
    if(kind==="viaduct"&&overRoad(line,i-1))continue;
    const tunnel=kind==="tunnel"&&!a.station&&!b.station;
    const outline=tunnel?[a.at(-boreWidth,0),a.at(boreWidth,0),b.at(boreWidth,0),b.at(-boreWidth,0)]:
      [a.left.top,a.right.top,b.right.top,b.left.top];
    if(!tunnel&&!openRailCut(a,b,terrain))continue;
    if(tunnel){
      const cover=terrain?outline.map(([x,y,z])=>terrain.surface(x,z)-y).concat(a.ground-a.p[1],b.ground-b.p[1]):
        [i-1,i].flatMap(k=>[line.leftFoot[k],line.rightFoot[k],line.ground[k]].map(y=>y-line.points[k][1]));
      if(Math.min(...cover)>crown+1.6)continue;
    }
    const dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2],grade=(b.p[1]-a.p[1])/(dx*dx+dz*dz||1);
    out.push({outline:outline.map(xz),x:a.p[0],z:a.p[2],roof:a.p[1]+crown+.22,
      gx:grade*dx,gz:grade*dz,openCut:!tunnel});
  }
  return out;
}

/** Banks are independent meshes. Clear their triangles from every running
 * surface, including the short rail links between two separate formations. */
export function regionalRailBankClearance(line:IslandRailLine):Bore[]{
  const out:Bore[]=[];
  function add(points:V3[],half:number){
    const edges=points.map((p,i)=>{
      const d=unit(xz(points[Math.max(0,i-1)]),xz(points[Math.min(points.length-1,i+1)]));
      return [offset(xz(p),d,0,-half),offset(xz(p),d,0,half)];
    });
    for(let i=1;i<points.length;i++){
      const [x,y,z]=points[i-1],[u,v,w]=points[i],dx=u-x,dz=w-z,length2=dx*dx+dz*dz;
      if(length2<1e-6)continue;
      const grade=(v-y)/length2,[al,ar]=edges[i-1],[bl,br]=edges[i];
      out.push({outline:[al,ar,br,bl],x,z,roof:y+wire+1.72,floor:y-.18,gx:dx*grade,gz:dz*grade});
    }
  }
  add(line.points,line.singleTrack?2.20:halfBallast+.05);
  if(line.turnout)add(line.turnout,2.15);
  return out;
}

type RailMeshes={ballast:MeshData;trackbed:MeshData;earth:MeshData;steel:MeshData;concrete:MeshData;overhead:MeshData};

function retainingFace(mesh:MeshData,a:V3,b:V3,c:V3,d:V3){
  face(mesh,a,b,c,d);face(mesh,d,c,b,a);
}

/** Seal the exposed cross-section of the bank at a tunnel portal. The
 * triangle terrain has no thickness of its own at the edge of an excavation. */
function portalWings(mesh:MeshData,s:Section,width:number,terrain?:Terrain){
  const ground=(v:number)=>{
    const p=s.at(v,0);p[1]=terrain?.surface(p[0],p[2])??s.ground;return p;
  };
  for(const sign of [-1,1]){
    const side=sign<0?s.left:s.right,inner=width;
    if(side.width<=inner+.03)continue;
    const atFoot=Math.max(0,(inner-s.half)/(side.width-s.half));
    const y=bed+(side.toe[1]-s.p[1]-bed)*atFoot;
    const p=s.at(sign*inner,y),q=ground(sign*inner);
    retainingFace(mesh,p,side.toe,side.top,q);
  }
  const a=s.at(-width,crown+.2),b=s.at(width,crown+.2),c=ground(width),d=ground(-width);
  c[1]=Math.max(b[1],c[1]);d[1]=Math.max(a[1],d[1]);retainingFace(mesh,a,b,c,d);
}

/** The cut ends at the surveyed track end. Retain the exposed earth behind the
 * buffer and connect the wall to the existing bank sections. */
function terminalWall(mesh:MeshData,s:Section,terrain?:Terrain){
  const shelf=s.p[1]+bed;
  const top=(v:number)=>{
    const p=s.at(v,0),height=terrain?.surface(p[0],p[2])??s.ground;
    const side=v<0?s.left:s.right;
    const taper=side.joined?Math.min(1,Math.max(0,s.half-Math.abs(v))/.9):1;
    p[1]=shelf+taper*Math.max(0,height-shelf+.025);
    return p;
  };
  const low=(p:V3):V3=>[p[0],shelf-.035,p[2]];
  const count=Math.ceil(s.half);
  for(let i=1;i<=count;i++){
    const a=top(s.half*(2*(i-1)/count-1)),b=top(s.half*(2*i/count-1));
    if(Math.max(a[1],b[1])>shelf+.04)retainingFace(mesh,low(a),low(b),b,a);
  }
  for(const sign of [-1,1]){
    const side=sign<0?s.left:s.right,end=top(sign*s.half);
    if(Math.max(end[1]-shelf,side.top[1]-side.toe[1])>.04)
      retainingFace(mesh,low(end),side.toe,side.top,end);
  }
}

type HeadwallTie={edge:[V3,V3,V3,V3];base:[V3,V3]};
/** Adjacent cuts can end on different cross sections. Join their headwalls
 * with a short return into the hillside, closing the skew seam from above. */
export function regionalRailHeadwalls(lines:IslandRailLine[],terrain?:Terrain){
  if(!terrain)return [];
  const terminals:Section[]=[],portals:{s:Section;rear:number;width:number}[]=[];
  for(const line of lines){
    if(line.kind!=="regional"||!line.structures||line.points.length<2)continue;
    const sec=sections(line,terrain,regionalRailNeighbors(lines,line));
    const tunnel=(i:number)=>line.structures![i]==="tunnel"&&!sec[i]?.station&&!sec[i+1]?.station;
    for(const [start,s] of [[true,sec[0]],[false,sec.at(-1)!]] as const){
      const turnout=line.turnout&&Boolean(line.turnoutAtStart)===start;
      const side=start?sec[1]:sec.at(-2)!;
      if(!turnout&&!tunnel(start?0:line.structures.length-1)&&s.ground>s.p[1]+1.5&&openRailCut(s,side,terrain))terminals.push(s);
    }
    for(let i=1;i<sec.length-1;i++){
      const before=tunnel(i-1),after=tunnel(i);
      if(before!==after)portals.push({s:sec[i],rear:after?1:-1,width:line.singleTrack?3.44:5.60});
    }
  }
  const ties:HeadwallTie[]=[];
  for(const terminal of terminals)for(const {s:portal,rear,width} of portals){
    const dx=terminal.p[0]-portal.p[0],dz=terminal.p[2]-portal.p[2];
    const gap=portal.d[0]*dz-portal.d[1]*dx;
    if(Math.abs(dx*portal.d[0]+dz*portal.d[1])>4||Math.abs(gap)>width+terminal.half+4||
      Math.abs(gap)<width+terminal.half-.1||Math.abs(terminal.p[1]-portal.p[1])>.75||
      Math.abs(terminal.d[0]*portal.d[0]+terminal.d[1]*portal.d[1])<.94)continue;
    const side=Math.sign(gap),terminalSide=Math.sign(terminal.d[1]*dx-terminal.d[0]*dz);
    const a=portal.at(side*(width+.04),bed-.11);
    const b=terminal.at(terminalSide*(terminal.half*.48),bed-.11);
    const roof=(p:V3):V3=>[p[0],terrain.surface(p[0],p[2])+.045,p[2]];
    const behind=(p:V3)=>offset(xz(p),portal.d,rear*1.20);
    ties.push({edge:[roof(a),roof(b),roof(at(behind(b),0)),roof(at(behind(a),0))],base:[a,b]});
    break;
  }
  return ties;
}

export function drawRegionalRailHeadwall(mesh:MeshData,{edge:[a,b,c,d],base:[lo,hi]}:HeadwallTie){
  retainingFace(mesh,lo,hi,b,a);
  retainingFace(mesh,a,b,c,d);
}

/** Turn the last cross-section into a spill-through abutment. Both side
 * slopes wrap around the bridge seat and meet the terrain under the first
 * span. Only an actual road at the toe calls for a retaining wall. */
function bridgeBank(mesh:RailMeshes,s:Section,along:number,terrain?:Terrain,maxReach=regionalBankReach){
  const gap=roadEdges(terrain),origin=xz(s.p);
  const ray=(v:number,side:number,ahead:number)=>daylight((r,h)=>
    at(offset(origin,s.d,along*r*ahead,v+r*side),s.p[1]+h),1,0,s.ground,terrain,gap,maxReach);
  const rim=(a:Side,b:Side)=>{
    if(Math.max(Math.abs(a.top[1]-a.toe[1]),Math.abs(b.top[1]-b.toe[1]))<.24)return;
    face(mesh.concrete,a.top,b.top,b.toe,a.toe);
    face(mesh.concrete,a.toe,b.toe,b.top,a.top);
  };
  const groundFace=(a:V3,b:V3,c:V3,d:V3,feet:Side[])=>{
    let corners:[V3,V3,V3,V3]=[a,b,c,d];
    if((b[2]-a[2])*(c[0]-a[0])<(b[0]-a[0])*(c[2]-a[2]))corners=[a,d,c,b];
    const first=mesh.earth.positions.length;
    face(mesh.earth,...corners);
    if(first===mesh.earth.positions.length)return;
    for(let j=0;j<4;j++){
      const p=corners[j],k=first+3*j,uv=k/3*2;
      mesh.earth.uvs[uv]=p[0]/16;mesh.earth.uvs[uv+1]=p[2]/16;
      const foot=feet.find(f=>f.toe===p);
      if(foot)for(let c=0;c<3;c++)mesh.earth.normals[k+c]=foot.normal[c];
    }
  };
  const front=ray(0,0,1),centre=s.at(0,bed);
  for(const sign of [-1,1]){
    const v=sign*s.half,crest=s.at(v,bed);
    let last=sign<0?s.left:s.right;
    for(const angle of [Math.PI/6,Math.PI/3,Math.PI/2]){
      const next=ray(v,sign*Math.cos(angle),Math.sin(angle));
      groundFace(crest,last.toe,next.toe,crest,[last,next]);rim(last,next);last=next;
    }
    groundFace(crest,last.toe,front.toe,centre,[last,front]);rim(last,front);
  }
}

function retainingAbutment(mesh:MeshData,s:Section,width:number,terrain?:Terrain){
  const origin=xz(s.p);
  const footing=(p:V3):V3=>[p[0],(terrain?.surface(p[0],p[2])??s.ground)-.30,p[2]];
  const bottom=Math.min(footing(s.at(-width,0))[1],footing(s.at(width,0))[1],s.ground-.35);
  box(mesh,offset(origin,s.d,-.65),offset(origin,s.d,.37),2*width-.06,s.p[1]-.48,bottom);
  // Close the embankment on its last cross section, without a spill-through toe.
  for(const [sign,side] of [[-1,s.left],[1,s.right]] as const){
    const crest=s.at(sign*s.half,bed);
    retainingFace(mesh,footing(crest),side.toe,side.top,crest);
  }
}

function runningRail(mesh:MeshData,a:Pick<Section,"at">,b:Pick<Section,"at">,from:number,to:number){
  for(const gauge of [-.7175,.7175]){
    const r=from+gauge,s=to+gauge,w=.039;
    face(mesh,a.at(r-w,0),a.at(r+w,0),b.at(s+w,0),b.at(s-w,0));
    face(mesh,a.at(r+w,-.15),b.at(s+w,-.15),b.at(s+w,0),a.at(r+w,0));
    face(mesh,b.at(s-w,-.15),a.at(r-w,-.15),a.at(r-w,0),b.at(s-w,0));
  }
}

function electrification(mesh:MeshData,sec:Section[],line:IslandRailLine){
  const mix=(a:V3,b:V3,f:number):V3=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
  const covered=(i:number)=>line.structures![i]==="tunnel"&&!sec[i].station&&!sec[i+1].station;
  const contact=(s:Section,side:number)=>s.at(side*regionalTrackOffset,wire);
  const tracks=line.singleTrack?[0]:[-1,1];
  // A tensioned span is straight between registration arms. Shorten it on
  // curves so the wire stays inside the pantograph even between the supports.
  const supports=[0];
  for(let end=1;end<sec.length;end++){
    const start=supports.at(-1)!,a=sec[start],b=sec[end],span=b.chain-a.chain;
    if(end===start+1)continue;
    let split=span>52||covered(start)!==covered(end-1);
    for(const side of tracks){
      if(split)break;
      const from=contact(a,side),to=contact(b,side);
      for(let j=start+1;j<end;j++){
        const track=contact(sec[j],side),chord=mix(from,to,(sec[j].chain-a.chain)/span);
        if(Math.hypot(track[0]-chord[0],track[2]-chord[2])>.23||Math.abs(track[1]-chord[1])>.09){
          split=true;break;
        }
      }
    }
    if(split)supports.push(end-1);
  }
  if(supports.at(-1)!==sec.length-1)supports.push(sec.length-1);
  const conductor=(a:V3,b:V3,size:number)=>{
    const dir=unit(xz(a),xz(b)),r=size/2;
    const end=(p:V3,delta:number,h:number)=>at(offset(xz(p),dir,0,delta),p[1]+h);
    const p=[end(a,-r,0),end(a,r,0),end(a,0,-size)];
    const q=[end(b,-r,0),end(b,r,0),end(b,0,-size)];
    for(let k=0;k<3;k++){const j=(k+1)%3;face(mesh,p[k],p[j],q[j],q[k]);}
  };
  const dropper=(low:V3,high:V3)=>{
    const triangle=[[.014,.01],[-.014,.01],[0,-.015]];
    const end=(p:V3,[x,z]:number[]):V3=>[p[0]+x,p[1],p[2]+z];
    for(let i=0;i<3;i++){
      const a=triangle[i],b=triangle[(i+1)%3];
      face(mesh,end(low,a),end(low,b),end(high,b),end(high,a));
    }
  };
  const stagger=(i:number)=>i%2?.12:-.12;
  for(let k=0;k<supports.length;k++){
    const i=supports[k],s=sec[i],next=supports[k+1];
    const left=k>0&&!covered(supports[k-1]),right=next!==undefined&&!covered(i);
    for(const track of tracks){
      const sign=track||(line.id==="works"?(i<sec.length/2?1:-1):i<sec.length/2?-1:1);
      const v=track*regionalTrackOffset+stagger(k);
      if(left||right){
        const side=sign*(line.singleTrack?2.9:s.station?7.26:4.95),p=xz(s.at(side,0)),base=s.p[1];
        box(mesh,offset(p,s.d,-.14),offset(p,s.d,.14),.22,base+wire+1.52,base-(s.station?0:.64));
        conductor(s.at(side,wire+1.25),s.at(v-sign*.18,wire+1.05),.12);
        conductor(s.at(side,wire+.06),s.at(v+sign*.25,wire+1.02),.072);
        conductor(s.at(v+sign*.25,wire+.88),s.at(v,wire),.054);
      }
      if(next===undefined)continue;
      const t=sec[next],p=s.at(v,wire),q=t.at(track*regionalTrackOffset+stagger(k+1),wire);
      conductor(p,q,right?.036:.13);
      if(!right)continue;
      const length=t.chain-s.chain,divisions=length<20?2:3;
      const messenger=(f:number):V3=>{
        const point=mix(p,q,f);
        point[1]+=1.05-Math.min(.43,length**2*.00015)*4*f*(1-f);
        return point;
      };
      for(let j=1;j<=divisions;j++){
        const f=j/divisions,high=messenger(f);
        conductor(messenger((j-1)/divisions),high,.039);
        if(j<divisions)dropper(mix(p,q,f),high);
      }
    }
  }
  if(line.singleTrack)return;
  // Contact wires over the two terminal crossovers follow the turnout.
  const first=sec[line.stops[0]].chain,last=sec[line.stops.at(-1)!].chain;
  for(let i=1;i<sec.length;i++)for(const increasing of [false,true]){
    const a=sec[i-1],b=sec[i],v=regionalRunningOffset(a.chain,increasing,first,last);
    const w=regionalRunningOffset(b.chain,increasing,first,last);
    if(Math.abs(v-w)>1e-4)conductor(a.at(v,wire),b.at(w,wire),.036);
  }
}
export function drawRegionalRail(line:IslandRailLine,mesh:RailMeshes,terrain?:Terrain,neighbor?:RoadGap){
  const sec=sections(line,terrain,neighbor),first=sec[line.stops[0]].chain,last=sec[line.stops.at(-1)!].chain;
  const ballast=line.singleTrack?2.15:halfBallast,formation=line.singleTrack?3.05:shoulder;
  const gauge=line.singleTrack?[0]:[-regionalTrackOffset,regionalTrackOffset],boreWidth=line.singleTrack?3.44:5.60;
  let lastPier=-Infinity;
  for(let i=1;i<sec.length;i++){
    const a=sec[i-1],b=sec[i],kind=line.structures![i-1];
    const strip=(m:MeshData,v1:number,y1:number,v2:number,y2:number)=>
      face(m,a.at(v1,y1),a.at(v2,y2),b.at(v2,y2),b.at(v1,y1));
    const tape=mesh.trackbed;
    strip(tape,-ballast,-.16,ballast,-.16);
    // One repeating sleeper/ballast tile per track. UVs in chainage keep
    // sleeper spacing constant through curves; mipmaps integrate it at range.
    tape.uvs.splice(-8,8,0,a.chain/2.6,gauge.length,a.chain/2.6,gauge.length,b.chain/2.6,0,b.chain/2.6);
    strip(mesh.ballast,-formation,bed,-ballast,-.16);
    strip(mesh.ballast,ballast,-.16,formation,bed);
    for(const side of gauge)runningRail(mesh.steel,a,b,side,side);
    for(const forward of line.singleTrack?[]:[false,true]){
      const v=regionalRunningOffset(a.chain,forward,first,last),w=regionalRunningOffset(b.chain,forward,first,last);
      if(Math.abs(v-w)>1e-4)runningRail(mesh.steel,a,b,v,w);
    }
    if(kind==="viaduct"){
      if(line.structures![i-2]!=="viaduct")lastPier=a.chain;
      const width=line.singleTrack?3.34:regionalDeckHalfWidth,lip=-.44,underside=-viaductSoffitDepth;
      strip(mesh.concrete,-width,underside,-width,lip);strip(mesh.concrete,width,lip,width,underside);
      strip(mesh.concrete,width,underside,-width,underside);
      strip(mesh.concrete,-width,lip,-formation+.26,lip);strip(mesh.concrete,formation-.26,lip,width,lip);
      if(b.chain-lastPier>=36&&line.piers[i]&&b.ground<b.p[1]+underside-.35){
        const p=xz(b.p);
        box(mesh.concrete,offset(p,b.d,-.8),offset(p,b.d,.8),1.78,b.p[1]-1.92,b.ground-.55);
        box(mesh.concrete,offset(p,b.d,-1),offset(p,b.d,1),line.singleTrack?4.9:7.5,b.p[1]-1.38,b.p[1]-2.12);
        lastPier=b.chain;
      }
      for(const s of [a,b]){
        if(s===a&&i>1&&line.structures![i-2]==="viaduct")continue;
        if(s===b&&line.structures![i]==="viaduct")continue;
        if(line.retainingAbutments?.includes(s===a?i-1:i)){
          retainingAbutment(mesh.concrete,s,width,terrain);
          continue;
        }
        const p=xz(s.p),adjacent=s===a?line.structures![i-2]:line.structures![i];
        if(s.ground<s.p[1]-.9){
          box(mesh.concrete,offset(p,s.d,-.38),offset(p,s.d,.38),2*width-.06,s.p[1]-.57,Math.max(s.ground-.35,s.p[1]-1.78));
          if(adjacent==="formation"||adjacent==="cut")bridgeBank(mesh,s,s===a?1:-1,terrain,line.singleTrack?9:regionalBankReach);
          else box(mesh.concrete,offset(p,s.d,-.60),offset(p,s.d,.60),4.2,s.p[1]-1.76,s.ground-.35);
        }
      }
      if(overRoad(line,i-1)||!openRailCut(a,b,terrain))continue;
    }
    if(kind==="tunnel"&&!a.station&&!b.station){
      const shell=mesh.concrete;
      for(const side of [-1,1]){
        const outer=side*boreWidth,inner=side*(boreWidth-.25);
        strip(shell,outer,bed,inner,bed);
        if(side<0)strip(shell,inner,crown,inner,bed);else strip(shell,inner,bed,inner,crown);
        if(side<0)strip(shell,outer,bed,outer,crown+.2);else strip(shell,outer,crown+.2,outer,bed);
        strip(mesh.ballast,Math.min(side*formation,inner),bed,Math.max(side*formation,inner),bed);
      }
      strip(shell,boreWidth,crown,-boreWidth,crown);
      strip(shell,-boreWidth,crown+.20,boreWidth,crown+.20);
      for(const s of [a,b]){
        if(s===a&&i>1&&line.structures![i-2]==="tunnel"&&!sec[i-2].station)continue;
        if(s===b&&line.structures![i]==="tunnel"&&!sec[i+1].station)continue;
        const p=xz(s.p),from=offset(p,s.d,-.62),to=offset(p,s.d,.62);
        box(shell,from,to,2*boreWidth+.6,s.p[1]+crown+.52,s.p[1]+crown-.04);
        for(const v of [-boreWidth+.03,boreWidth-.03])box(shell,offset(from,s.d,0,v),offset(to,s.d,0,v),.44,s.p[1]+crown,s.p[1]+bed);
        portalWings(shell,s,boreWidth,terrain);
      }
      continue;
    }
    for(const sign of [-1,1]){
      const side=sign<0?"left":"right",u=a[side],v=b[side];
      const aShoulder=a.at(sign*formation,bed),bShoulder=b.at(sign*formation,bed);
      const aBreak=a.at(sign*a.half,bed),bBreak=b.at(sign*b.half,bed);
      const slope=(layer:MeshData,p:V3,q:V3,r:V3,s:V3)=>{
        const corners:[V3,V3,V3,V3]=sign<0?[q,p,s,r]:[p,q,r,s],at=layer.normals.length;
        face(layer,...corners);
        if(layer!==mesh.earth||at===layer.normals.length)return;
        for(let j=0;j<4;j++){
          const corner=corners[j],k=at+3*j,uv=k/3*2;
          layer.uvs[uv]=corner[0]/16;layer.uvs[uv+1]=corner[2]/16;
          const normal=(corner===u.toe||corner===u.top)?u.normal:(corner===v.toe||corner===v.top)?v.normal:undefined;
          if(normal){layer.normals[k]=normal[0];layer.normals[k+1]=normal[1];layer.normals[k+2]=normal[2];}
        }
      };
      if(a.station||b.station)slope(mesh.ballast,aShoulder,aBreak,bBreak,bShoulder);
      slope(mesh.earth,aBreak,u.toe,v.toe,bBreak);
      if(Math.max(Math.abs(u.top[1]-u.toe[1]),Math.abs(v.top[1]-v.toe[1]))>.25){
        slope(mesh.concrete,u.toe,u.top,v.top,v.toe);
        slope(mesh.concrete,u.top,u.toe,v.toe,v.top);
      }else slope(mesh.earth,u.toe,u.top,v.top,v.toe);
    }
  }
  if(!line.turnoutAtStart&&line.structures![0]!=="tunnel"&&openRailCut(sec[0],sec[1],terrain))
    terminalWall(mesh.concrete,sec[0],terrain);
  if((!line.turnout||line.turnoutAtStart)&&line.structures!.at(-1)!=="tunnel"&&openRailCut(sec.at(-2)!,sec.at(-1)!,terrain))
    terminalWall(mesh.concrete,sec.at(-1)!,terrain);
  electrification(mesh.overhead,sec,line);
  if(line.turnout)drawTurnout(line.turnout,mesh,terrain);
}

function drawTurnout(points:V3[],mesh:RailMeshes,terrain?:Terrain){
  let metres=0;
  const sections=points.map((p,i)=>{
    if(i)metres+=horizontal(xz(points[i-1]),xz(p));
    const d=unit(xz(points[Math.max(0,i-1)]),xz(points[Math.min(points.length-1,i+1)]));
    return {p,d,metres,at:(v:number,y:number)=>at(offset(xz(p),d,0,v),p[1]+y)};
  });
  const taper=17,trackWidth=2.15,deckWidth=3.34;
  const factor=(s:typeof sections[number])=>Math.min(1,(metres-s.metres)/taper);
  let lastPier=0;
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i],w=factor(a),next=factor(b);
    // The parent track owns the running rails at the weld.
    if(i<sections.length-1)runningRail(mesh.steel,a,b,0,0);
    const strip=(m:MeshData,left:number,y:number,right:number,h:number)=>
      face(m,a.at(left*w,y),a.at(right*w,h),b.at(right*next,h),b.at(left*next,y));
    const uv=mesh.trackbed.uvs.length;
    strip(mesh.trackbed,-trackWidth,-.16,trackWidth,-.16);
    if(mesh.trackbed.uvs.length>uv)mesh.trackbed.uvs.splice(uv,8,
      .5-w/2,a.metres/2.6,.5+w/2,a.metres/2.6,.5+next/2,b.metres/2.6,.5-next/2,b.metres/2.6);
    strip(mesh.ballast,-deckWidth,bed,-trackWidth,-.16);
    strip(mesh.ballast,trackWidth,-.16,deckWidth,bed);
    strip(mesh.concrete,-deckWidth,-1.4,-deckWidth,bed);
    strip(mesh.concrete,deckWidth,bed,deckWidth,-1.4);
    strip(mesh.concrete,deckWidth,-1.4,-deckWidth,-1.4);
    if(terrain&&b.metres-lastPier>=30&&next>.75){
      const p=xz(b.p),foot=terrain.surface(...p);
      if(foot<b.p[1]-1.65){
        box(mesh.concrete,offset(p,b.d,-.74),offset(p,b.d,.74),1.60,b.p[1]-1.38,foot-.3);
        lastPier=b.metres;
      }
    }
  }
}
