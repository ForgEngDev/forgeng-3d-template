import type {V3,XZ} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import type {Bore} from "./highwayStructures.ts";
import type {IslandRail,IslandRailLine} from "./islandRail.ts";
import {horizontal,lerpXZ,offset,unit,xz} from "./islandRailAlignment.ts";
import {branchApproachWidth,sharedPlatformEdge,stationCirculation,stationWell} from "./islandRailStation.ts";
import type {Terrain} from "./terrain.ts";
import {drawRegionalRail,drawRegionalRailHeadwall,regionalRailBankClearance,regionalRailBores,regionalRailHeadwalls,regionalRailNeighbors} from "./regionalRailMesh.ts";
import {regionalTrackOffset} from "./regionalRailTrack.ts";
import {cutTerrain,excavation} from "./excavationMesh.ts";
export {islandRailFloor,railGuardBlocks} from "./islandRailStation.ts";

import {empty,at,face,box,inclinedBeam} from "./railMeshPrimitives.ts";
/** Face of a fixed buffer stop, measured inwards from the end of the rails. */
export function terminalBuffers(line:IslandRailLine){
  if(line.points.length<2)return [];
  return (line.turnout?[!!line.turnoutAtStart]:[false,true]).map(reverse=>{
    const points=line.points,begin=reverse?points.length-1:0,step=reverse?-1:1;
    let remaining=4;
    for(let i=begin;i+step>=0&&i+step<points.length;i+=step){
      const a=points[i],b=points[i+step],d=horizontal(xz(a),xz(b));
      if(d<1e-5)continue;
      if(remaining>d&&i+2*step>=0&&i+2*step<points.length){remaining-=d;continue;}
      const t=Math.min(1,remaining/d),y=a[1]+t*(b[1]-a[1]);
      return {point:at(lerpXZ(xz(a),xz(b),t),y),direction:unit(xz(a),xz(b)),grade:(b[1]-a[1])/d};
    }
  }).filter((v):v is NonNullable<typeof v>=>!!v);
}
function sections(line:IslandRailLine){
  const near=new Set<number>();
  for(const stop of line.stops){
    const p=line.points[stop];
    for(let i=stop;i>=0&&horizontal(xz(p),xz(line.points[i]))<22;i--)near.add(i);
    for(let i=stop+1;i<line.points.length&&horizontal(xz(p),xz(line.points[i]))<22;i++)near.add(i);
  }
  return line.points.map((p,i)=>{
    const d=unit(xz(line.points[Math.max(0,i-1)]),xz(line.points[Math.min(line.points.length-1,i+1)]));
    const width=near.has(i)?6.0:3.05;
    return {p,d,width,point:(v:number,h:number)=>at(offset(xz(p),d,0,v),p[1]+h)};
  });
}

/** Only daylight intersections are subtracted from the terrain. The intact ground
 * remains over the deep part of each tunnel; shallow cuts acquire retaining walls. */
export function islandRailBores(rail:IslandRail|undefined,terrain?:Terrain):Bore[]{
  const bores:Bore[]=[];
  for(const line of rail?.lines??[]){
    if(line.kind==="regional"&&line.structures){
      bores.push(...regionalRailBores(line,terrain,regionalRailNeighbors(rail!.lines,line)));
      continue;
    }
    const sec=sections(line);
    for(let i=1;i<sec.length;i++){
      const a=sec[i-1],b=sec[i],cover=[i-1,i].flatMap(k=>[line.ground[k],line.leftFoot[k],line.rightFoot[k]].map(y=>y-line.points[k][1]));
      if(Math.max(...cover)<-.3||Math.min(...cover)>6.4)continue;
      const dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2],g=(b.p[1]-a.p[1])/(dx*dx+dz*dz||1);
      bores.push({outline:[a.point(-a.width,0),a.point(a.width,0),b.point(b.width,0),b.point(-b.width,0)].map(xz),
        x:a.p[0],z:a.p[2],roof:a.p[1]+4.96,gx:g*dx,gz:g*dz});
    }
  }
  function openFootway(a:V3,b:V3,width:number){
    const dir=unit(xz(a),xz(b)),run=horizontal(xz(a),xz(b)),w=width/2;
    const outline=[offset(xz(a),dir,0,-w),offset(xz(a),dir,0,w),offset(xz(b),dir,0,w),offset(xz(b),dir,0,-w)];
    const ground=terrain?Math.max(...[...outline,xz(a),xz(b),lerpXZ(xz(a),xz(b),.5)].map(p=>terrain.surface(...p))):Infinity;
    if(ground<Math.min(a[1],b[1])-.14)return;
    const grade=(b[1]-a[1])/(run||1);
    bores.push({outline,x:a[0],z:a[2],roof:Math.max(a[1]+4,Number.isFinite(ground)?ground+4:a[1]+12),
      gx:grade*dir[0],gz:grade*dir[1]});
  }
  for(const s of rail?.stations??[]){
    if(s.streetHall){
      const {slabs,ramps}=stationCirculation(s);
      for(const {a,b,top,width} of slabs)openFootway(at(a,top),at(b,top),width);
      for(const {a,b,width} of ramps)openFootway(a,b,width);
    }else if(s.access[1]>s.platform[1]+.35){
      bores.push({outline:stationWell(s),x:s.point[0],z:s.point[2],roof:s.access[1]+4.4,gx:0,gz:0});
    }
    if(s.approach)for(let i=1;i<s.approach.length;i++)openFootway(s.approach[i-1],s.approach[i],branchApproachWidth+.08);
  }
  for(const {edge,base:[a]} of regionalRailHeadwalls(rail?.lines??[],terrain))
    bores.push({outline:edge.map(xz),x:a[0],z:a[2],roof:a[1],gx:0,gz:0,openCut:true});
  return bores;
}

export function islandRailMeshes(rail:IslandRail,terrain?:Terrain){
  const ballast=empty(),steel=empty(),concrete=empty(),canopies=empty();
  const trackbed=empty(),earth=empty(),overhead=empty();
  for(const line of rail.lines){
    const engineered=line.kind==="regional"&&!!line.structures;
    if(engineered)drawRegionalRail(line,{ballast,trackbed,earth,overhead,steel,concrete},terrain,regionalRailNeighbors(rail.lines,line));
    const sec=engineered?[]:sections(line);let chain=0,lastPier=-30;
    for(let i=1;i<sec.length;i++){
      const a=sec[i-1],b=sec[i],length=horizontal(xz(a.p),xz(b.p));if(length<.001)continue;
      const ribbon=(mesh:MeshData,v1:number,y1:number,v2:number,y2:number)=>
        face(mesh,a.point(v1,y1),a.point(v2,y2),b.point(v2,y2),b.point(v1,y1));
      ribbon(ballast,-2.1,-.245,2.1,-.245);
      const height=Math.min(a.p[1]-line.ground[i-1],b.p[1]-line.ground[i]);
      const bridge=height>2.4;
      if(bridge){
        ribbon(concrete,-2.45,-1.08,-2.45,-.29);ribbon(concrete,-2.45,-.29,2.45,-.29);
        ribbon(concrete,2.45,-.29,2.45,-1.08);ribbon(concrete,2.45,-1.08,-2.45,-1.08);
        if(chain-lastPier>30&&line.piers[i]&&b.p[1]-line.ground[i]>1.6){
          const p=xz(b.p),column=line.kind==="metro"?.95:1.35;
          box(concrete,offset(p,b.d,-.72),offset(p,b.d,.72),column,b.p[1]-1,line.ground[i]-.55);
          box(concrete,offset(p,b.d,-.64),offset(p,b.d,.64),4.2,b.p[1]-.78,b.p[1]-1.55);lastPier=chain;
        }
      }else{
        for(const sign of [-1,1]){
          const foot=sign<0?line.leftFoot:line.rightFoot;
          const v=sign*3.05;
          const edgeA=a.point(sign*2.1,-.245),edgeB=b.point(sign*2.1,-.245);
          const lowA=a.point(v,Math.min(-.30,foot[i-1]-a.p[1]-.12)),lowB=b.point(v,Math.min(-.30,foot[i]-b.p[1]-.12));
          if(sign<0)face(ballast,lowA,edgeA,edgeB,lowB);else face(ballast,edgeA,lowA,lowB,edgeB);
          const coverA=Math.max(line.ground[i-1],foot[i-1])-a.p[1],coverB=Math.max(line.ground[i],foot[i])-b.p[1];
          if(Math.max(coverA,coverB)<-.25)continue;
          const wa=a.point(sign*a.width,-.38),wb=b.point(sign*b.width,-.38);
          const topA=a.point(sign*a.width,Math.max(-.25,Math.min(4.98,coverA+.22))),topB=b.point(sign*b.width,Math.max(-.25,Math.min(4.98,coverB+.22)));
          face(concrete,wa,wb,topB,topA);face(concrete,topA,topB,wb,wa);
          const floorA=a.point(sign*2.08,-.28),floorB=b.point(sign*2.08,-.28);
          if(sign<0)face(ballast,wa,floorA,floorB,wb);else face(ballast,floorA,wa,wb,floorB);
        }
        if(Math.min(line.ground[i-1]-a.p[1],line.ground[i]-b.p[1])>4.7){
          face(concrete,a.point(-a.width,4.8),a.point(a.width,4.8),b.point(b.width,4.8),b.point(-b.width,4.8));
          face(concrete,b.point(-b.width,4.65),b.point(b.width,4.65),a.point(a.width,4.65),a.point(-a.width,4.65));
        }
      }
      for(const v of [-.7175,.7175]){
        ribbon(steel,v-.07,0,v+.07,0);
        ribbon(steel,v+.05,0,v+.05,-.15);ribbon(steel,v-.05,-.15,v-.05,0);
      }
      // Sleepers are single exposed upper faces laid at constant chainage. In a
      // fully covered bore they can be omitted without changing the running rails.
      if(height>-4.4){
        for(let u=Math.ceil(chain/.82)*.82;u+.21<chain+length;u+=.82){
          const f=(u-chain)/length,g=(u-chain+.21)/length;
          const across=(v:number,s:number):V3=>{
            const p=lerpXZ(xz(a.point(v,0)),xz(b.point(v,0)),s);
            return at(p,a.p[1]+s*(b.p[1]-a.p[1])-.15);
          };
          face(concrete,across(-1.22,f),across(1.22,f),across(1.22,g),across(-1.22,g));
        }
      }
      chain+=length;
    }
    for(const buffer of terminalBuffers(line))for(const axis of engineered&&!line.singleTrack?[-regionalTrackOffset,regionalTrackOffset]:[0]){
      const dir=buffer.direction,p=offset(xz(buffer.point),dir,0,axis),y=buffer.point[1];
      const pos=(u:number,v:number)=>offset(p,dir,u,v);
      const frame=(u:number,v:number,h:number)=>at(pos(u,v),y+u*buffer.grade+h);
      for(const side of [-.7175,.7175]){
        box(steel,pos(-2.65,side),pos(.10,side),.3,y+.1,y-.15);
        inclinedBeam(steel,frame(-2.56,side,.17),frame(-.32,side,1.05),.24,.19);
        box(steel,pos(-.48,side),pos(-.20,side),.22,y+1.05,y-.13);
      }
      // A dark transverse buffer beam with pale witness bands reads from the
      // cab and from the street underneath, within the existing material batches.
      box(ballast,pos(-.18,-1.48),pos(-.18,1.48),.38,y+1.24,y+.68);
      for(const v of [-1.18,-.56,.56,1.18])
        box(concrete,pos(.025,v-.13),pos(.025,v+.13),.034,y+1.21,y+.71);
    }
  }
  for(const tie of regionalRailHeadwalls(rail.lines,terrain))drawRegionalRailHeadwall(concrete,tie);
  const clearance=rail.lines.filter(l=>l.kind==="regional"&&l.structures).flatMap(regionalRailBankClearance);
  cutTerrain(earth,clearance.map(q=>excavation(q.outline,q)));
  for(const station of rail.stations){
    const dir=station.direction,p=xz(station.point),pos=(u:number,v:number)=>offset(p,dir,u,v*station.side);
    const {slabs,guards,ramps}=stationCirculation(station);
    for(const {a,b,width} of ramps)inclinedBeam(concrete,a,b,width,.26);
    if(station.streetHall){
      const y=station.access[1],roof=(u:number,h:number)=>at(pos(u,12.08),y+h);
      inclinedBeam(canopies,roof(-12.65,3.28),roof(-8,4.20),5.45,.23);
      inclinedBeam(canopies,roof(-8,4.20),roof(-3.35,3.28),5.45,.23);
    }
    if(station.platformLink&&!station.parentStation){
      const {along,end}=station.platformLink,a=pos(along,5.71),b=offset(xz(end),dir,0,-station.side*.60);
      const y=station.platform[1],axis=unit(a,b),length=horizontal(a,b);
      box(canopies,a,b,2.93,y+3.24,y+3.00);
      if(terrain&&length>2){
        const mid=lerpXZ(a,b,.5),ground=terrain.surface(...mid)-.18;
        if(ground<y-.22)box(concrete,offset(mid,axis,-.65),offset(mid,axis,.65),1.13,y-.22,ground);
      }
      for(const side of [-1,1])for(const f of [.06,.94]){
        const q=offset(lerpXZ(a,b,f),axis,0,side*1.23);
        box(steel,offset(q,axis,-.08),offset(q,axis,.08),.16,y+3.01,y-.1);
      }
    }
    if(station.approach)for(let i=1;i<station.approach.length;i++){
      const a=station.approach[i-1],b=station.approach[i],axis=unit(xz(a),xz(b)),w=branchApproachWidth/2;
      const al=offset(xz(a),axis,0,-w),ar=offset(xz(a),axis,0,w),bl=offset(xz(b),axis,0,-w),br=offset(xz(b),axis,0,w);
      face(concrete,at(al,a[1]),at(ar,a[1]),at(br,b[1]),at(bl,b[1]));
      if(terrain)for(const [u,v,y1,y2] of [[al,bl,a[1],b[1]],[br,ar,b[1],a[1]]] as const){
        const ground1=terrain.surface(...u),ground2=terrain.surface(...v);
        face(concrete,at(v,y2),at(u,y1),at(u,Math.min(y1-.24,ground1-.08)),at(v,Math.min(y2-.24,ground2-.08)));
        if(Math.max(ground1-y1,ground2-y2)>.18){
          const uTop=at(u,Math.max(y1,ground1+.12)),vTop=at(v,Math.max(y2,ground2+.12));
          face(concrete,at(u,y1-.03),at(v,y2-.03),vTop,uTop);
          face(concrete,uTop,vTop,at(v,y2-.03),at(u,y1-.03));
        }
      }
      if(terrain&&i%2===0){
        const foot=terrain.surface(b[0],b[2]);
        if(b[1]>foot+.70)box(concrete,offset(xz(b),axis,-.35),offset(xz(b),axis,.35),.52,b[1]-.1,foot-.2);
      }
    }
    for(const slab of slabs)box(concrete,slab.a,slab.b,slab.width,slab.top,slab.top-.22);
    const h=station.platform[1];
    for(const foot of station.footings){
      if(h>foot[1]+1.2)box(concrete,offset(xz(foot),dir,-.36),offset(xz(foot),dir,.36),.7,h-.19,foot[1]);
    }
    for(const u of [-14.8,14.8])box(concrete,pos(u,1.5),pos(u,5.15),.64,h-.16,h-.72);
    const posts=new Set<string>();
    for(const {a,b} of guards){
      for(const height of [.53,1.08])
        inclinedBeam(steel,[a[0],a[1]+height,a[2]],[b[0],b[1]+height,b[2]],.075,.065);
      const count=Math.max(1,Math.ceil(horizontal(xz(a),xz(b))/1.8)),axis=unit(xz(a),xz(b));
      for(let i=0;i<=count;i++){
        const f=i/count,q=lerpXZ(xz(a),xz(b),f),base=a[1]+f*(b[1]-a[1]);
        const key=[q[0],base,q[1]].map(n=>Math.round(n*100)).join(",");
        if(posts.has(key))continue;
        posts.add(key);
        box(steel,offset(q,axis,-.032),offset(q,axis,.032),.064,base+1.05,base-.15);
      }
    }
    for(const far of station.doubleTrack?[false,true]:[false]){
      const v=(distance:number)=>far?-2*regionalTrackOffset-distance:distance;
      const start=station.doubleTrack?3.8:-12,end=station.doubleTrack?17:12;
      box(canopies,pos(start,v(3.55)),pos(end,v(3.55)),4.15,h+3.24,h+3.00);
      for(const u of station.doubleTrack?[5,15]:[-10,0,10])
        box(steel,pos(u-.15,v(4.48)),pos(u+.15,v(4.48)),.22,h+3.0,h-.12);
      box(steel,pos(-19.8,v(1.94)),pos(19.8,v(1.94)),.22,h+.027,h+.004);
      if(far&&station.transfer){
        const edge=v(sharedPlatformEdge(station)-.27);
        box(steel,pos(-19.8,edge),pos(19.8,edge),.22,h+.027,h+.004);
      }
      if(station.doubleTrack&&!station.groundPlatforms){
        box(steel,pos(-3.78,v(4.64)),pos(-3.48,v(4.64)),.28,h+6.17,h-.12);
        inclinedBeam(steel,at(pos(-18.2,v(4.26)),h-.16),at(pos(-4.4,v(4.26)),h+6.18),.62,.26);
      }
      if(!far)continue;
      for(const u of [-14.8,14.8]){
        // Split the concourse pier into a portal with the columns beyond the
        // hall openings. Keep the bridge seat supported over the pedestrian aisle.
        const portal=station.civicHall&&!station.groundPlatforms&&u>0;
        for(const support of portal?[9.0,29.5]:[u]){
          const base=pos(support,v(4.55)),foot=terrain?.surface(...base)??station.footings[0][1];
          if(h>foot+1.2)box(concrete,offset(base,dir,-.36),offset(base,dir,.36),.7,h-.19,foot-.16);
        }
        if(portal)box(concrete,pos(8.6,v(4.55)),pos(29.9,v(4.55)),1.24,h-.2,h-1.52);
        box(concrete,pos(u,v(1.5)),pos(u,v(5.15)),.64,h-.16,h-.72);
      }
    }
    if(station.doubleTrack&&!station.groundPlatforms)for(const u of [-4.26,-2.99])
      box(steel,pos(u,-2*regionalTrackOffset-4.8),pos(u,4.8),.13,h+6.14,h+5.88);
    if(!station.streetHall&&station.access[1]>h+.35){
      const well=stationWell(station),top=station.access[1]+.08;
      for(let i=0;i<4;i++){
        const a=well[i],b=well[(i+1)%4],d=unit(a,b);
        // Opening in the inner wall connects the bottom landing to the platform.
        if(i===0)continue;
        box(concrete,offset(a,d,.02),offset(b,d,-.02),.18,top,h-.42);
      }
    }
    const ent=xz(station.access),y=station.access[1];
    if(!station.civicHall&&!station.parentStation&&!station.streetHall){
      box(canopies,offset(ent,dir,-2),offset(ent,dir,2),2.7,y+3.1,y+2.9);
      for(const side of [-1,1])box(steel,offset(ent,dir,side*1.77-.1,.97),offset(ent,dir,side*1.77+.1,.97),.18,y+2.9,y-.08);
    }
  }
  return {ballast,steel,concrete,canopies,trackbed,earth,overhead};
}
