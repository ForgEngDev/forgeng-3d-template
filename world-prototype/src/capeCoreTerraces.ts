import type {Earthwork,V3,World,XZ} from "./contracts.ts";
import {CAPE_WALK_LIFT,cityWalkWidth,subtract} from "./cityPavement.ts";
import {clamp} from "./math.ts";
import {Terrain} from "./terrain.ts";
import {capeBlockApronParts,capeCoreBlocks,capeCoreHeight,capeCoreLocal,capeCorePerimeter,capeCorePoint,capeCoreYaw,
  capeCorePlots,capeCrownBuildingPlots,capeWestBuildingPlots,capeSideBuildingPlots} from "./capeCoreStreets.ts";
import type {placeCapeCoreModel} from "./capeCoreBuildings.ts";

const xz=([x,,z]:V3):XZ=>[x,z];
const surveyedPlots=[capeCorePlots,capeCrownBuildingPlots,capeWestBuildingPlots,capeSideBuildingPlots];
export const isCapeSurveyedPlot=(id:string)=>surveyedPlots.some(plots=>plots.has(id));

/** Join the street landing to the door landing within the lot setback. */
export function capeCoreDoorApproaches(world:World,streetHeight:(x:number,z:number)=>number,
  apronHeight?:(x:number,z:number,feet:number)=>number){
  const region=world.region!,roads=new Map(region.roads.map(road=>[road.id,road]));
  const approaches:V3[][]=[];
  for(const [i,site] of region.sites.entries()){
    if(!site.civicParcel||!isCapeSurveyedPlot(site.civicParcel))continue;
    const road=roads.get(site.frontStreet??""),door=region.walks[i]?.[0];
    if(!road?.surveyedSidewalk||road.points.length!==2||!door)continue;
    const [a,b]=road.points,run=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run;
    const side=Math.sign((door[2]-a[2])*dx-(door[0]-a[0])*dz),nx=-dz*side,nz=dx*side;
    const depth=(door[0]-a[0])*nx+(door[2]-a[2])*nz-road.width/2-cityWalkWidth(road);
    if(depth<1.6)continue;
    const corner=(back:number,lateral:number,height=door[1]):V3=>[door[0]-nx*back+dx*lateral,height,door[2]-nz*back+dz*lateral];
    const width=.91,landing=.80;
    const ends=(shift:number)=>[-width,width].map(d=>{
      const p=corner(depth+.012,shift+d);
      p[1]=streetHeight(...xz(p));
      return p;
    });
    const straight=ends(0);
    if(straight.some(p=>!p[1]))continue;
    const rise=(edge:V3[])=>Math.max(...edge.map(p=>Math.abs(p[1]-door[1])));
    if(apronHeight&&rise(straight)<=.12&&[-.55,0,.55].every(lateral=>
      [.15,.3,.5,.7,.9].every(f=>{
        const [x,y,z]=corner(depth*f,lateral);
        const floor=apronHeight(x,z,y);
        return floor&&Math.abs(floor-y)<=.13;
      })))continue;
    const alternatives=[straight];
    if(rise(straight)>(depth-landing)*.083)alternatives.push(ends(-2.2),ends(2.2));
    const [left,right]=alternatives.filter(edge=>edge.every(p=>p[1])).sort((p,q)=>rise(p)-rise(q))[0];
    const insideLeft=corner(landing,-width),insideRight=corner(landing,width);
    const maxRise=rise([left,right]),rampRun=Math.max(.01,depth-landing);
    if(maxRise>rampRun*.085&&maxRise>.16){
      // Build crisp horizontal concrete steps instead of a steep doorway ramp.
      const count=Math.max(2,Math.ceil(maxRise/.16));
      const baseY=(left[1]+right[1])/2;
      const mixPt=(a:V3,b:V3,t:number,y:number):V3=>[a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t];
      for(let s=0;s<count;s++){
        const t0=s/count,t1=(s+1)/count,y=baseY+(door[1]-baseY)*(s+.5)/count;
        approaches.push([mixPt(left,insideLeft,t0,y),mixPt(right,insideRight,t0,y),
          mixPt(right,insideRight,t1,y),mixPt(left,insideLeft,t1,y)]);
      }
    }else{
      approaches.push([left,right,insideRight,insideLeft]);
    }
    approaches.push([insideLeft,insideRight,corner(-.025,width),corner(-.025,-width)]);
  }
  return approaches;
}

export function terraceGrade(id:string,a:V3,b:V3,c:V3,blend:number):Earthwork {
  const x=(a[0]+b[0]+c[0])/3,z=(a[2]+b[2]+c[2])/3;
  const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2];
  const dy=b[1]-a[1],ey=c[1]-a[1],det=dx*ez-dz*ex;
  const footprint=[a,b,c].map(xz);
  return {id,kind:"pad",points:[[x,(a[1]+b[1]+c[1])/3-.11,z]],footprint,
    halfWidth:Math.max(...footprint.map(p=>Math.abs(p[0]-x))),
    halfDepth:Math.max(...footprint.map(p=>Math.abs(p[1]-z))),
    gradient:[(dy*ez-ey*dz)/det,(dx*ey-ex*dy)/det],surfaceStep:1,blend,operation:"cut-fill"};
}

type SurveyedBlock=Pick<typeof capeCoreBlocks[number],"u"|"v"|"west"|"east"|"north"|"south"|"westInset"|"northInset"|"southInset"> & {
  id:string;
  eastInset?:number;
};
export function applyCapeStreetBlock(world:World,block:Parameters<typeof capeBlockApronParts>[0],sites:ReturnType<typeof placeCapeCoreModel>[],
  heightAt:typeof capeCoreHeight){
  const parts=capeBlockApronParts(block);
  if(parts.length===1){applyCapeCoreBlock(world,block,sites,heightAt);return;}
  for(const [side,part] of parts.entries()){
    applyCapeCoreBlock(world,part,sites.filter((_,lot)=>lot%2===side),heightAt);
  }
}
export function applyCapeCoreBlock(world:World,block:SurveyedBlock,sites:ReturnType<typeof placeCapeCoreModel>[],heightAt=capeCoreHeight){
  const {id,west,east,north,south,westInset,northInset,southInset}=block;
  const region=world.region!,eastInset=block.eastInset??7.2,cornerRun=5;
  const front=(u:number)=>heightAt(u,north-northInset)+CAPE_WALK_LIFT;
  const rear=(u:number)=>heightAt(u,south+southInset)+CAPE_WALK_LIFT;
  const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
  const extend=(v:number,min:number,max:number,before:number,after:number)=>
    v-before*clamp(1-(v-min)/cornerRun,0,1)+after*clamp(1-(max-v)/cornerRun,0,1);
  const alongU=(u:number)=>extend(u,west,east,westInset,eastInset);
  const alongV=(v:number)=>extend(v,north,south,northInset,southInset);
  const left=(v:number)=>heightAt(west-westInset,alongV(v))+CAPE_WALK_LIFT;
  const right=(v:number)=>heightAt(east+eastInset,alongV(v))+CAPE_WALK_LIFT;
  const base=(u:number,v:number)=>{
    u=clamp(u,west,east);v=clamp(v,north,south);
    const a=(u-west)/(east-west),b=(v-north)/(south-north);
    const across=lerp(left(v),right(v),a);
    const along=lerp(front(alongU(u)),rear(alongU(u)),b);
    const corners=lerp(lerp(left(north),right(north),a),lerp(left(south),right(south),a),b);
    // Keep the central pedestrian route on the direct street-to-street grade.
    // Corner mitres still govern the paving that meets the side streets.
    const passage=clamp(1-Math.abs(u-block.u)/2.8,0,1);
    const entrance=clamp(1-(Math.min(v-north,south-v)-cornerRun)/20,0,1);
    return along+(across-corners)*(1-passage*entrance);
  };
  const lots=sites.map(({door,footprints})=>{
    const points=footprints[0].map(capeCoreLocal),[doorU,doorV]=capeCoreLocal(xz(door));
    const xs=points.map(([u])=>u),zs=points.map(([,v])=>v);
    return {left:Math.min(...xs),right:Math.max(...xs),north:Math.min(...zs),south:Math.max(...zs),
      doorU,doorV,level:door[1],lower:doorV>block.v};
  });
  const pavingLevel=(u:number,v:number)=>{
    let y=base(u,v);
    for(const lot of lots){
      const facade=lot.lower?lot.south:lot.north;
      const outer=lot.lower?south:north;
      const du=Math.max(lot.left-u,0,u-lot.right);
      const onFront=lot.lower?v>=facade-.012:v<=facade+.012;
      if(onFront&&du<1.1){
        const w=clamp(1-du/1.1,0,1)*clamp((lot.lower?outer-v:v-outer)/.7,0,1);
        y=lerp(y,lot.lower?rear(u):front(u),w);
      }
    }
    return y;
  };
  const stairs=[];
  const v0=block.v+.72,v1=block.v+2.62,mid=(v0+v1)/2;
  for(const [u0,u1] of [[west+1.8,block.u-4],[block.u+4,east-1.8]]){
    const from=pavingLevel(u0,mid),to=pavingLevel(u1,mid),rise=to-from;
    if(Math.abs(rise)/(u1-u0)>.15){
      const outline=([ [u0,v0],[u1,v0],[u1,v1],[u0,v1] ] as XZ[]).map(([u,v])=>xz(capeCorePoint(u,v,0)));
      stairs.push({u0,u1,from,to,outline});
    }
  }
  const margin=2.45,passageHalf=.90;
  const rims=lots.map(lot=>({
    west:Math.min(lot.left,Math.max(lot.left-margin,lot.left>block.u?block.u+passageHalf:west)),
    east:Math.max(lot.right,Math.min(lot.right+margin,lot.right<block.u?block.u-passageHalf:east)),
    north:Math.min(lot.north,Math.max(lot.north-margin,lot.north>block.v?block.v+passageHalf:north)),
    south:Math.max(lot.south,Math.min(lot.south+margin,lot.south<block.v?block.v-passageHalf:south)),
  }));
  const openings=[...rims.map(rim=>([[rim.west,rim.north],[rim.east,rim.north],
    [rim.east,rim.south],[rim.west,rim.south]] as XZ[]).map(([u,v])=>xz(capeCorePoint(u,v,0)))),
    ...stairs.map(stair=>stair.outline)];
  const tile=([a,b,c,d]:V3[],name:string,holes: XZ[][]=openings)=>{
    for(const [index,vertices] of [[a,b,c],[a,c,d]].entries()){
      const [p,q,r]=vertices;
      if(Math.abs((q[0]-p[0])*(r[2]-p[2])-(q[2]-p[2])*(r[0]-p[0]))<1e-7)continue;
      const work=terraceGrade("cape-core-terrace-"+id+"-"+name+"-"+index,...vertices as [V3,V3,V3],.45);
      let exposed=[work.footprint!];
      for(const footprint of holes)exposed=exposed.flatMap(polygon=>subtract(polygon,footprint));
      if(!exposed.length)continue;
      const [x0,y0,z0]=work.points[0],[gx,gz]=work.gradient!;
      for(const [fragment,polygon] of exposed.entries()){
        world.earthworks.push({...work,id:fragment?`${work.id}-${fragment}`:work.id,footprint:polygon});
        const slab:V3[]=polygon.map(([x,z])=>[x,y0+.11+(x-x0)*gx+(z-z0)*gz,z]);
        region.capeCoreAprons!.push(slab);
      }
    }
  };
  const knots=(low:number,high:number,values:number[])=>[low,
    ...values.filter(v=>v>low+.015&&v<high-.015).sort((a,b)=>a-b)
      .filter((v,i,all)=>!i||v-all[i-1]>.015),high];
  const us=knots(west,east,[west+cornerRun,east-cornerRun,block.u,
    ...rims.flatMap((rim,i)=>[rim.west,lots[i].doorU,rim.east])]);
  const vs=knots(north,south,[north+cornerRun,south-cornerRun,block.v,...rims.flatMap(rim=>[rim.north,rim.south])]);
  const points=vs.map(v=>us.map(u=>capeCorePoint(u,v,pavingLevel(u,v))));
  for(let j=1;j<vs.length;j++)for(let i=1;i<us.length;i++)
    tile([points[j-1][i-1],points[j-1][i],points[j][i],points[j][i-1]],`plot-${i}-${j}`);
  for(const [i,lot] of lots.entries()){
    const {left:lotLeft,right:lotRight,doorU,doorV,level,lower,north,south}=lot,rim=rims[i];
    // Keep coarse terrain triangles below the plinth. The surrounding
    // paving has its own surveyed grade beyond this strip.
    const clearance=1.5,x=(lotLeft+lotRight)/2,z=(north+south)/2;
    const footprint=([[lotLeft-clearance,north-clearance],[lotRight+clearance,north-clearance],
      [lotRight+clearance,south+clearance],[lotLeft-clearance,south+clearance]] as XZ[])
      .map(([u,v])=>xz(capeCorePoint(u,v)));
    world.earthworks.push({id:`cape-core-terrace-${id}-lot-${i}-clearance`,kind:"pad",
      points:[capeCorePoint(x,z,level-.11)],
      halfWidth:(lotRight-lotLeft)/2+clearance,halfDepth:(south-north)/2+clearance,
      yaw:-capeCoreYaw,footprint,blend:.35,surfaceStep:1,pavementCeiling:true,operation:"cut-fill"});
    const point=(u:number,v:number)=>capeCorePoint(u,v,level);
    const wall=[ [lotLeft,north],[lotRight,north],[lotRight,south],[lotLeft,south] ] as XZ[];
    const edge=[ [rim.west,rim.north],[rim.east,rim.north],[rim.east,rim.south],[rim.west,rim.south] ] as XZ[];
    const sideDepths=[north-rim.north,rim.east-lotRight,rim.south-south,lotLeft-rim.west];
    const lotGentle=sideDepths.every((depth,side)=>{
      const next=(side+1)%4;
      const limit=Math.min(.18,.075*Math.max(0,depth-1.0));
      let maxDiff=0;
      for(const f of [0,.25,.5,.75,1]){
        const s=lerp(edge[side][0],edge[next][0],f),t=lerp(edge[side][1],edge[next][1],f);
        maxDiff=Math.max(maxDiff,Math.abs(pavingLevel(s,t)-level));
      }
      return maxDiff<=limit;
    });
    const station=(side:number,f:number)=>{
      const next=(side+1)%4;
      const [u,v]=wall[side].map((p,j)=>lerp(p,wall[next][j],f));
      const [s,t]=edge[side].map((p,j)=>lerp(p,edge[next][j],f));
      const depth=Math.max(Math.abs(s-u),Math.abs(t-v));
      const landing=Math.min(depth*.5,1.05);
      const shoulder=(a:number,b:number)=>a+clamp(b-a,-landing,landing);
      if(lotGentle){
        const target=pavingLevel(s,t);
        return [point(u,v),point(shoulder(u,s),shoulder(v,t)),capeCorePoint(s,t,target)];
      }
      // Keep sloped-street storefront terraces 100% flat at foundation level
      // (retained by vertical plinth + guardrail, with dedicated concrete stairs).
      return [point(u,v),point(shoulder(u,s),shoulder(v,t)),point(s,t)];
    };
    // Sample exactly the same stations as the block surface. On sloped streets,
    // carve clean parallel concrete steps inside the outer 1.25 m of the flat
    // terrace so pedestrians step smoothly down to the lower sidewalk.
    const stairWidth=1.25;
    for(let side=0;side<4;side++){
      const axis=side%2,[start,end]=[edge[side][axis],edge[(side+1)%4][axis]];
      if(Math.abs(end-start)<.001)continue;
      const sideHoles:XZ[][]=[];
      const depth=sideDepths[side];
      if(!lotGentle&&depth>=1.85){
        const wStart=wall[side][axis],wEnd=wall[(side+1)%4][axis];
        const cLo=Math.min(wStart,wEnd)+1.35,cHi=Math.max(wStart,wEnd)-1.35;
        const edgeConst=edge[side][1-axis],wallConst=wall[side][1-axis];
        const inwardSign=Math.sign(wallConst-edgeConst);
        const outerA=edgeConst,innerA=edgeConst+inwardSign*stairWidth;
        const uvOf=(c:number,perp:number):XZ=>axis===0?[c,perp]:[perp,c];
        const rectUV=(c0:number,c1:number,y:number):V3[]=>{
          const a0=Math.min(c0,c1),a1=Math.max(c0,c1),b0=Math.min(outerA,innerA),b1=Math.max(outerA,innerA);
          return [uvOf(a0,b0),uvOf(a1,b0),uvOf(a1,b1),uvOf(a0,b1)].map(([uu,vv])=>capeCorePoint(uu,vv,y));
        };
        const isFrontSide=(side===0&&!lower)||(side===2&&lower);
        const spans:[number,number][]=isFrontSide
          ?[[cLo,Math.min(cHi,doorU-1.65)],[Math.max(cLo,doorU+1.65),cHi]].filter(([a,b])=>b-a>=2.6) as [number,number][]
          :(cHi-cLo>=2.6?[[cLo,cHi]]:[]);
        let best:{cMouth:number;dir:number;drop:number;baseY:number;span:[number,number]}|undefined;
        for(const span of spans){
          for(const [cMouth,dir] of [[span[0],1],[span[1],-1]] as const){
            const [eu,ev]=uvOf(cMouth,outerA);
            const baseY=pavingLevel(eu,ev),drop=level-baseY;
            if(drop>.18&&drop<=2.6&&(!best||drop>best.drop))best={cMouth,dir,drop,baseY,span};
          }
        }
        if(best){
          const {cMouth,dir,drop,baseY,span}=best;
          const avail=span[1]-span[0];
          const steps=Math.max(2,Math.ceil(drop/.16));
          const bottomLanding=.65;
          const tread=clamp((avail-bottomLanding-.4)/steps,.28,.36);
          const totalLen=bottomLanding+steps*tread;
          if(totalLen<=avail-.15){
            const cTop=cMouth+dir*totalLen;
            const holePoly=rectUV(cMouth,cTop,level).map(xz);
            sideHoles.push(holePoly);
            // Keep terrain below the bottom stair landing.
            const midU=(Math.min(cMouth,cTop)+Math.max(cMouth,cTop))/2,midPerp=(outerA+innerA)/2;
            const [mu,mv]=uvOf(midU,midPerp);
            world.earthworks.push({id:`cape-core-terrace-${id}-lot-${i}-stair-${side}-cut`,kind:"pad",
              points:[capeCorePoint(mu,mv,baseY-.12)],
              halfWidth:axis===0?totalLen/2:stairWidth/2,halfDepth:axis===0?stairWidth/2:totalLen/2,
              yaw:-capeCoreYaw,footprint:holePoly,blend:.35,surfaceStep:1,pavementCeiling:true,operation:"cut-fill"});
            // Flat bottom landing flush with the lower sidewalk/plaza
            const cLandingEnd=cMouth+dir*bottomLanding;
            region.capeCoreAprons!.push(rectUV(cMouth,cLandingEnd,baseY));
            // Crisp horizontal concrete step treads ascending to terrace level
            for(let s=0;s<steps;s++){
              const t0=cLandingEnd+dir*(s*tread),t1=cLandingEnd+dir*((s+1)*tread);
              const y=baseY+(level-baseY)*(s+1)/(steps+1);
              region.capeCoreAprons!.push(rectUV(t0,t1,y));
            }
          }
        }
      }
      const breaks=(axis?vs:us).map(value=>(value-start)/(end-start))
        .filter(f=>f>.00001&&f<.99999).sort((a,b)=>a-b);
      let a=station(side,0);
      for(const [j,f] of [...breaks,1].entries()){
        const b=station(side,f);
        for(let band=0;band<2;band++)
          tile([a[band],b[band],b[band+1],a[band+1]],`lot-${i}-${side}-${j}-${band}`,sideHoles);
        a=b;
      }
    }
    // Continue the platform through the opening to the recessed threshold.
    const a=lower?south:north,b=doorV+(lower?-.05:.05);
    const left=doorU-1.0,right=doorU+1.0;
    region.capeCoreAprons!.push([point(left,a),point(right,a),point(right,b),point(left,b)]);
  }
  for(const {u0,u1,from,to} of stairs){
    const steps=Math.ceil(Math.abs(to-from)/.16),flights=Math.ceil(steps/6);
    const strip=(a:number,b:number,y:number)=>{
      region.capeCoreAprons!.push([capeCorePoint(a,v0,y),capeCorePoint(b,v0,y),
        capeCorePoint(b,v1,y),capeCorePoint(a,v1,y)]);
    };
    for(let flight=0;flight<flights;flight++){
      const start=Math.floor(flight*steps/flights),end=Math.floor((flight+1)*steps/flights),n=end-start;
      const a=lerp(u0,u1,start/steps),b=lerp(u0,u1,end/steps);
      const tread=Math.min(.42,(b-a)/(n+2)),landing=(b-a-n*tread)/2;
      let x=a+landing;
      strip(a,x,lerp(from,to,start/steps));
      for(let step=0;step<n;step++){
        strip(x,x+tread,lerp(from,to,(start+step+1)/steps));
        x+=tread;
      }
      strip(x,b,lerp(from,to,end/steps));
    }
  }
  // Add raised stone planters & ornamental shade trees along the interior
  // pedestrian passages between Cape Core buildings, keeping walkways clear.
  const planterCandidates:[number,number,boolean][]=[
    [block.u,north+9.5,false],
    [block.u,block.v-8.5,false],
    [block.u,block.v+9.5,false],
    [block.u,south-9.5,false],
    [west+12,block.v-1.2,true],
    [east-12,block.v-1.2,true],
  ];
  const beds=(region.capeCoreBeds??=[]);
  for(const [pIdx,[pu,pv,alongU]] of planterCandidates.entries()){
    if(pu<west+3.5||pu>east-3.5||pv<north+4.5||pv>south-4.5)continue;
    const hw=alongU?1.35:.62,hd=alongU?.62:1.35;
    // Keep clear of all building lots (including terrace margins), doors, and block stairs
    const hitsLot=lots.some(l=>pu+hw>l.left-1.45&&pu-hw<l.right+1.45&&pv+hd>l.north-1.45&&pv-hd<l.south+1.45);
    const hitsDoor=lots.some(l=>Math.hypot(pu-l.doorU,pv-l.doorV)<4.2);
    const hitsStair=stairs.some(st=>pu+hw>st.u0-1.2&&pu-hw<st.u1+1.2&&pv+hd>v0-1.2&&pv-hd<v1+1.2);
    if(hitsLot||hitsDoor||hitsStair)continue;
    const py=pavingLevel(pu,pv);
    const [cx,,cz]=capeCorePoint(pu,pv,py);
    const bedPoly=([[pu-hw,pv-hd],[pu+hw,pv-hd],[pu+hw,pv+hd],[pu-hw,pv+hd]] as XZ[])
      .map(([uu,vv])=>xz(capeCorePoint(uu,vv,0)));
    beds.push(bedPoly);
    region.trees.push([cx,cz]);
    // Raised Mediterranean limestone planter box + dark soil cap (batched in decoration)
    region.furniture?.push(
      {id:`cape-passage-planter-${id}-${pIdx}`,kind:"paving",variant:0,tint:"#b7b1a4",
        center:[cx,py+.22,cz],size:[hw*2,0.48,hd*2],yaw:capeCoreYaw},
      {id:`cape-passage-soil-${id}-${pIdx}`,kind:"paving",variant:0,tint:"#3c3429",
        center:[cx,py+.455,cz],size:[hw*2-.24,0.06,hd*2-.24],yaw:capeCoreYaw},
    );
  }
}

/** Survey a compact bench outside each perimeter street. That bench is the
 * ground tie-in for an adjoining district, independent of the road profile. */
export function applyCapeCorePerimeter(world:World){
  const terrain=new Terrain(world.settings,[]).enableCache(),region=world.region!;
  for(const {road,outward:[vx,vz]} of capeCorePerimeter){
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    const side=road.width/2+road.sidewalkWidth!,rim=side+.68,benchWidth=6.8;
    const margin=side+.7,segments=Math.ceil((run-2*margin)/6.5);
    const roadPoint=(u:number,v:number,h:number):V3=>[a[0]+u*dx+v*vx,h,a[2]+u*dz+v*vz];
    const section=(index:number)=>{
      const u=(margin+index*(run-2*margin)/segments)/run;
      const street=a[1]+u*(b[1]-a[1])+CAPE_WALK_LIFT;
      const probe=roadPoint(u,rim+8,0);
      const upper=street+clamp(terrain.height(probe[0],probe[2])-street,-3.2,3.2);
      const bank=upper-clamp(upper-street,-.15*benchWidth,.15*benchWidth);
      return {street:roadPoint(u,rim,street),edge:roadPoint(u,rim,bank),outer:roadPoint(u,rim+benchWidth,upper)};
    };
    for(let i=0;i<segments;i++){
      const a=section(i),b=section(i+1),id=road.id+"-bench-"+i;
      const roadEdge=(p:V3):V3=>[p[0]-.68*vx,p[1],p[2]-.68*vz];
      const aa=roadEdge(a.street),bb=roadEdge(b.street);
      for(const [n,[p,q,r]] of [[aa,bb,b.street],[aa,b.street,a.street]].entries()){
        region.capeCoreAprons!.push([p,q,r]);
        world.earthworks.push(terraceGrade(`${id}-walk-${n}`,p,q,r,.45));
      }
      for(const [n,[p,q,r]] of [[a.edge,b.edge,b.outer],[a.edge,b.outer,a.outer]].entries())
        world.earthworks.push(terraceGrade(id+"-"+n,p,q,r,1.4));
      const height=Math.max(Math.abs(a.edge[1]-a.street[1]),Math.abs(b.edge[1]-b.street[1]));
      if(height<.18)continue;
      const length=Math.hypot(b.edge[0]-a.edge[0],b.edge[2]-a.edge[2]);
      const x=(a.edge[0]+b.edge[0])/2,z=(a.edge[2]+b.edge[2])/2;
      const topA=Math.max(a.edge[1],a.street[1]),topB=Math.max(b.edge[1],b.street[1]),top=(topA+topB)/2;
      const retainedHeight=height+.43,yaw=Math.atan2(b.edge[2]-a.edge[2],b.edge[0]-a.edge[0]);
      const shearYx=(topB-topA)/length;
      region.furniture?.push({id,kind:"wall",variant:0,center:[x,top-retainedHeight/2+.06,z],
        size:[length,retainedHeight,.48],yaw,shearYx,tint:"#a8a69d"});
      if(height>.7)region.furniture?.push({id:id+"-parapet",kind:"wall",variant:0,center:[x,top+.32,z],
        size:[length,.61,.31],yaw,shearYx,tint:"#bbb8ac"});
      if(a.edge[1]>a.street[1]&&b.edge[1]>b.street[1])region.furniture?.push({
        id:id+"-drain",kind:"paving",variant:0,center:[x-vx*.34,(a.street[1]+b.street[1])/2+.009,z-vz*.34],
        size:[length,.018,.17],yaw,shearYx:(b.street[1]-a.street[1])/length,tint:"#484d50"});
    }
  }
}
