import type {Road,V3,World} from "./contracts.ts";
import type {Terrain} from "./terrain.ts";
import type {MeshData} from "./geometry.ts";
import type {Solid} from "../../src/scene/physics.ts";
import {motorwayRoute} from "./motorwayNetwork.ts";
import {motorwayGores} from "./motorwayGores.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import {corridorDistance} from "./woodland.ts";
import {capeParkFence} from "./capeCentralPark.ts";
import {capeWaterfrontMotorwayRamp,capeWaterfrontParkRoad} from "./capeParkMotorwayLink.ts";

type Post={p:V3;nx:number;nz:number;station:number};
export type ProtectionRun={kind:"rail"|"fence";posts:Post[];id?:string};
const terminalHeight=(s:number,first:number,last:number)=>Math.min(1,.25+(s-first)/4,.25+(last-s)/4);
const folds=[[.04,.46],[-.10,.53],[.0,.62],[-.1,.72],[.04,.79],[.065,.76],[.065,.46],[.04,.46]];

/** The crash barrier follows the shoulder. The right-of-way fence follows the
 * ground further out, with its own openings at the actual feeder alignments. */
export function motorwayProtection(roads:Road[],terrain:Terrain){
  const runs:ProtectionRun[]=[],route=motorwayRoute(roads);
  if(!route)return runs;
  const centre=(a:V3,b:V3):V3=>[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
  const noses=motorwayGores(roads,route).gores.flatMap(({slices})=>slices.slice(1).map((b,i)=>{
    const a=slices[i];
    return {width:Math.max(a.width,b.width),points:[centre(a.a,a.b),centre(b.a,b.b)]};
  }));
  const access=corridorDistance([...roads.filter(r=>!r.motorway),...noses],5);
  type Alignment=Pick<NonNullable<typeof route>,"stations"|"length"|"auxiliary">&{
    frame:(s:number)=>{p:V3;dx:number;dz:number;halfWidth:number;elevated:boolean}
  };
  function protect(alignment:Alignment,lo:number,hi:number){
    for(const side of [-1,1])for(const kind of ["rail","fence"] as const){
      let run:ProtectionRun|undefined,previous:Post|undefined;
      const count=Math.ceil((hi-lo)/5.5);
      for(let i=0;i<=count;i++){
        const station=lo+(hi-lo)*i/count,{p,dx,dz,halfWidth}=alignment.frame(station);
        const width=halfWidth+alignment.auxiliary(station,side),offset=width+(kind==="rail"?.60:8.2);
        const nx=-dz*side,nz=dx*side,x=p[0]+nx*offset,z=p[2]+nz*offset;
        // The W-beam posts sit on the 0.82 m engineered gravel strip. Its
        // finished elevation can be metres above the natural bank on fill.
        const ground=terrain.surface(x,z);
        const y=kind==="rail"?Math.max(ground,p[1]+motorwayCrossfall(offset)+.021):ground;
        const post:Post={p:[x,y,z],nx,nz,station};
        // The query uses the actual outside edge on this side, including the
        // acceleration lane. Roads and ramps on the opposite side stay closed.
        if(access(x,z,{y,tolerance:3})<2||y<terrain.waterLevel(x,z)+.16){run=undefined;previous=undefined;continue;}
        if(previous&&access((x+previous.p[0])/2,(z+previous.p[2])/2,{y:(y+previous.p[1])/2,tolerance:3})>=2){
          if(!run){run={kind,posts:[previous]};runs.push(run);}
          run.posts.push(post);
        }else run=undefined;
        previous=post;
      }
    }
  }
  // Group ground sections before placing posts so their pitch does not depend
  // on survey tessellation or graph splits at exits.
  function add(alignment:Alignment){
    let start=0;
    for(let i=0;i<alignment.stations.length-1;i++){
      const a=alignment.stations[i],b=alignment.stations[i+1];
      if(!alignment.frame((a+b)/2).elevated)continue;
      if(a>start)protect(alignment,start,a);
      start=b;
    }
    if(start<alignment.length)protect(alignment,start,alignment.length);
  }
  add(route);
  for(const road of roads.filter(r=>r.motorwayCode)){
    const stations=[0],points=road.points,structures=[...road.bridges??[],...road.tunnels??[]];
    for(let i=1;i<points.length;i++)stations.push(stations[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2]));
    add({stations,length:stations.at(-1)!,auxiliary:()=>0,frame(s){
      let lo=0,hi=points.length-1;
      while(hi-lo>1){const mid=(lo+hi)>>1;if(stations[mid]<=s)lo=mid;else hi=mid;}
      const a=points[lo],b=points[hi],d=stations[hi]-stations[lo],f=(s-stations[lo])/d;
      return {p:a.map((v,i)=>v+f*(b[i]-v)) as V3,dx:(b[0]-a[0])/d,dz:(b[2]-a[2])/d,
        halfWidth:road.width/2,elevated:structures.some(([a,b])=>lo>=a&&lo<b)};
    }});
  }
  return runs;
}

export function worldProtection(world:World,terrain:Terrain){
  const roads=world.region?.roads??[],parkAccess=roads.filter(r=>capeWaterfrontMotorwayRamp(r)||capeWaterfrontParkRoad(r));
  return [...motorwayProtection(roads,terrain),...capeParkFence(world.region?.capeCentralPark,terrain,parkAccess)];
}

const empty=():MeshData=>({positions:[],normals:[],uvs:[],indices:[]});
const at=(p:Post,offset:number,h:number):V3=>[p.p[0]+offset*p.nx,p.p[1]+h,p.p[2]+offset*p.nz];

export function protectionMeshes(runs:ProtectionRun[]){
  const fence=empty(),steel=empty();
  function quad(mesh:MeshData,a:V3,b:V3,c:V3,d:V3,u:number,v:number){
    const ab=b.map((n,k)=>n-a[k]),ac=c.map((n,k)=>n-a[k]);
    const nx=ab[1]*ac[2]-ab[2]*ac[1],ny=ab[2]*ac[0]-ab[0]*ac[2],nz=ab[0]*ac[1]-ab[1]*ac[0];
    const len=Math.hypot(nx,ny,nz);if(len<1e-8)return;
    const k=mesh.positions.length/3;
    mesh.positions.push(...a,...b,...c,...d);
    for(let i=0;i<4;i++)mesh.normals.push(nx/len,ny/len,nz/len);
    mesh.uvs.push(u,0,v,0,v,1,u,1);
    mesh.indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  const terminals=new Set<string>();
  function upright(a:Post,b:Post,station:number,endpoint:boolean){
    const f=(station-a.station)/(b.station-a.station);
    const x=a.p[0]+f*(b.p[0]-a.p[0]),y=a.p[1]+f*(b.p[1]-a.p[1]),z=a.p[2]+f*(b.p[2]-a.p[2]);
    if(endpoint){
      const key=Math.round(x*100)+","+Math.round(y*100)+","+Math.round(z*100);
      if(terminals.has(key))return;
      terminals.add(key);
    }
    const nx=a.nx+f*(b.nx-a.nx),nz=a.nz+f*(b.nz-a.nz),r=.039/Math.hypot(nx,nz);
    const dx=r*nx,dz=r*nz,k=steel.positions.length/3;
    for(const [cx,cz] of [[dx-dz,dz+dx],[-dx-dz,-dz+dx],[-dx+dz,-dz-dx],[dx+dz,dz-dx]]){
      const inv=1/Math.hypot(cx,cz);
      steel.positions.push(x+cx,y-.06,z+cz,x+cx,y+1.88,z+cz);
      steel.normals.push(cx*inv,0,cz*inv,cx*inv,0,cz*inv);
      steel.uvs.push(0,0,0,1);
    }
    for(let j=0;j<4;j++){
      const a=k+2*j,b=k+2*((j+1)%4);
      steel.indices.push(a,a+1,b+1,a,b+1,b);
    }
    // A capped section, open only below grade. The eight corners are shared.
    steel.indices.push(k+1,k+7,k+5,k+1,k+5,k+3);
  }
  for(const {kind,posts} of runs){
    const first=posts[0].station,last=posts.at(-1)!.station;
    const bays=Math.max(1,Math.round((last-first)/3));
    let support=0;
    for(let i=1;i<posts.length;i++){
      const a=posts[i-1],b=posts[i];
      if(kind==="fence"){
        // The wire panel is double-sided. The separate steel uprights give
        // the fence a visible profile from along the line of the panels.
        quad(fence,at(a,0,-.06),at(b,0,-.06),at(b,0,1.85),at(a,0,1.85),a.station/3,b.station/3);
        while(support<=bays){
          const station=support===bays?last:first+(last-first)*support/bays;
          if(station>b.station)break;
          upright(a,b,station,support===0||support===bays);
          support++;
        }
        continue;
      }
      // Rolled W-beam and its return face. Lowered end terminals avoid a
      // projecting rail nose beside a merge. Mount each span on a steel post.
      const ta=terminalHeight(a.station,first,last),tb=terminalHeight(b.station,first,last);
      const reverse=(b.p[0]-a.p[0])*a.nz-(b.p[2]-a.p[2])*a.nx>0;
      for(let j=1;j<folds.length;j++){
        const [x,y]=folds[j-1],[xx,yy]=folds[j];
        const p=at(a,x,y*ta),q=at(b,x,y*tb),r=at(b,xx,yy*tb),s=at(a,xx,yy*ta);
        if(reverse)quad(steel,s,r,q,p,0,1);else quad(steel,p,q,r,s,0,1);
      }
      const left=at(a,.065,-.06),right=at(a,.20,-.06),dx=a.nz*.075,dz=-a.nx*.075;
      const corners=[left,left,right,right].map((pt,k):V3=>[pt[0]+(k<1||k>2?-dx:dx),pt[1],pt[2]+(k<1||k>2?-dz:dz)]);
      for(let j=0;j<4;j++){
        const p=corners[j],q=corners[(j+1)%4];
        quad(steel,q,p,[p[0],p[1]+.79*ta,p[2]],[q[0],q[1]+.79*ta,q[2]],0,1);
      }
    }
  }
  return {fence,steel};
}

export function protectionSolids(runs:ProtectionRun[]){
  const result:Solid[]=[];
  for(const {kind,posts,id="A1/"+kind} of runs)for(let i=1;i<posts.length;i++){
    const a=posts[i-1],b=posts[i],dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2];
    const height=(p:Post)=>kind==="rail"?.79*terminalHeight(p.station,posts[0].station,posts.at(-1)!.station):1.85;
    const top=a.p[1]+height(a),grade=(b.p[1]+height(b)-top)/(dx*dx+dz*dz||1),radius=kind==="rail"?.12:.045;
    result.push({id:id+"/"+a.station+"/"+a.nx,origin:[a.p[0],a.p[2]],
      points:[at(a,-radius,0),at(a,radius,0),at(b,radius,0),at(b,-radius,0)].map(([x,,z])=>[x,z]),
      bottom:top-(kind==="rail"?1:2),top,slopeX:dx*grade,slopeZ:dz*grade});
  }
  return result;
}
