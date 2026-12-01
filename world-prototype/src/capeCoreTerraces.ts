import type {Earthwork,V3,World,XZ} from "./contracts.ts";
import {CAPE_WALK_LIFT,subtract} from "./cityPavement.ts";
import {clamp} from "./math.ts";
import {Terrain} from "./terrain.ts";
import {capeBlockApronParts,capeCoreBlocks,capeCoreHeight,capeCoreLocal,capeCorePerimeter,capeCorePoint,capeCoreYaw} from "./capeCoreStreets.ts";
import type {placeCapeCoreModel} from "./capeCoreBuildings.ts";

const xz=([x,,z]:V3):XZ=>[x,z];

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
  const region=world.region!,lap=.14,eastInset=block.eastInset??7.2,cornerRun=5;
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
    const edge=Math.min(u-west,east-u,v-north,south-v);
    return y-.024*clamp(1-edge/.14,0,1);
  };
  const stairs=[];
  const v0=block.v+.72,v1=block.v+2.62,mid=(v0+v1)/2;
  for(const [u0,u1] of [[west+1.8,block.u-4],[block.u+4,east-1.8]]){
    const from=pavingLevel(u0,mid),to=pavingLevel(u1,mid),rise=to-from;
    if(Math.abs(rise)/(u1-u0)>.11){
      const outline=([ [u0,v0],[u1,v0],[u1,v1],[u0,v1] ] as XZ[]).map(([u,v])=>xz(capeCorePoint(u,v,0)));
      stairs.push({u0,u1,from,to,outline});
    }
  }
  const margin=.82;
  const rims=lots.map(lot=>({west:lot.left-margin,east:lot.right+margin,north:lot.north-margin,south:lot.south+margin}));
  const openings=[...rims.map(rim=>([[rim.west,rim.north],[rim.east,rim.north],
    [rim.east,rim.south],[rim.west,rim.south]] as XZ[]).map(([u,v])=>xz(capeCorePoint(u,v,0)))),
    ...stairs.map(stair=>stair.outline)];
  const tile=([a,b,c,d]:V3[],name:string,holes: XZ[][]=openings)=>{
    for(const [index,vertices] of [[a,b,c],[a,c,d]].entries()){
      const work=terraceGrade("cape-core-terrace-"+id+"-"+name+"-"+index,...vertices as [V3,V3,V3],.45);
      let exposed=[work.footprint!];
      for(const footprint of holes)exposed=exposed.flatMap(polygon=>subtract(polygon,footprint));
      if(!exposed.length)continue;
      world.earthworks.push(work);
      const [x0,y0,z0]=work.points[0],[gx,gz]=work.gradient!;
      for(const polygon of exposed)region.capeCoreAprons!.push(polygon.map(([x,z])=>[x,y0+.11+(x-x0)*gx+(z-z0)*gz,z]));
    }
  };
  const knots=(low:number,high:number,values:number[])=>[low-lap,
    ...values.filter(v=>v>low+.015&&v<high-.015).sort((a,b)=>a-b)
      .filter((v,i,all)=>!i||v-all[i-1]>.015),high+lap];
  const us=knots(west,east,[west+cornerRun,east-cornerRun,block.u,
    ...rims.flatMap((rim,i)=>[rim.west,lots[i].doorU,rim.east])]);
  const vs=knots(north,south,[north+cornerRun,south-cornerRun,block.v,...rims.flatMap(rim=>[rim.north,rim.south])]);
  const points=vs.map(v=>us.map(u=>capeCorePoint(u,v,pavingLevel(u,v))));
  for(let j=1;j<vs.length;j++)for(let i=1;i<us.length;i++)
    tile([points[j-1][i-1],points[j-1][i],points[j][i],points[j][i-1]],`plot-${i}-${j}`);
  for(const [i,lot] of lots.entries()){
    const {left:lotLeft,right:lotRight,doorU,doorV,level,lower,north,south}=lot,rim=rims[i];
    const pavement=(u:number,v:number)=>Math.min(pavingLevel(u,v),level);
    const point=(u:number,v:number)=>capeCorePoint(u,v,pavement(u,v));
    const border=(a:number,b:number,c:number,d:number,name:string)=>
      tile([point(a,c),point(b,c),point(b,d),point(a,d)],`lot-${i}-${name}`,[]);
    // The foundation strip has its own grade. Any high pavement beside it
    // ends at a concrete riser, without a steep wedge against the windows.
    const edges=[rim.west,lotLeft,doorU-1,doorU,doorU+1,lotRight,rim.east];
    for(let j=1;j<edges.length;j++){
      border(edges[j-1],edges[j],rim.north,north,`front-${j}`);
      border(edges[j-1],edges[j],south,rim.south,`rear-${j}`);
    }
    border(rim.west,lotLeft,north,south,"west");
    border(lotRight,rim.east,north,south,"east");
    // Bridge the exposed plinth from the public paving to the recessed sill.
    const a=lower?south:north,b=doorV+(lower?-.05:.05);
    const ground=(u:number)=>pavement(u,a);
    const left=doorU-1.0,right=doorU+1.0;
    region.capeCoreAprons!.push([capeCorePoint(left,a,ground(left)),capeCorePoint(doorU,a,level),
      capeCorePoint(doorU,b,level),capeCorePoint(left,b,level)],
    [capeCorePoint(doorU,a,level),capeCorePoint(right,a,ground(right)),
      capeCorePoint(right,b,level),capeCorePoint(doorU,b,level)]);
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
}

/** Survey a compact bench outside each perimeter street. That bench is the
 * ground tie-in for an adjoining district, independent of the road profile. */
export function applyCapeCorePerimeter(world:World){
  const terrain=new Terrain(world.settings,[]).enableCache(),region=world.region!;
  for(const {road,outward:[vx,vz]} of capeCorePerimeter){
    const [a,b]=road.points,dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
    const side=road.width/2+road.sidewalkWidth!,rim=side+.68;
    const margin=side+.7,segments=Math.ceil((run-2*margin)/6.5);
    const roadPoint=(u:number,v:number,h:number):V3=>[a[0]+u*dx+v*vx,h,a[2]+u*dz+v*vz];
    const section=(index:number)=>{
      const u=(margin+index*(run-2*margin)/segments)/run;
      const street=a[1]+u*(b[1]-a[1])+CAPE_WALK_LIFT;
      const probe=roadPoint(u,rim+8,0);
      const upper=street+clamp(terrain.height(probe[0],probe[2])-street,-3.2,3.2);
      return {street:roadPoint(u,rim,street),edge:roadPoint(u,rim,upper),outer:roadPoint(u,rim+6.8,upper)};
    };
    for(let i=0;i<segments;i++){
      const a=section(i),b=section(i+1),id=road.id+"-bench-"+i;
      const roadEdge=(p:V3):V3=>[p[0]-.68*vx,p[1],p[2]-.68*vz];
      const aa=roadEdge(a.street),bb=roadEdge(b.street);
      region.capeCoreAprons!.push([aa,bb,b.street,a.street]);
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
