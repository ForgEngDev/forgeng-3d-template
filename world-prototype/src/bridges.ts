import type {Road,V3} from "./contracts.ts";
import type {MeshData} from "./geometry.ts";
import type {Terrain} from "./terrain.ts";
import {segment} from "./math.ts";
import {motorwayCrossfall} from "./motorwayFormation.ts";
import {capeSportsBridge} from "./capeSportsRoads.ts";

export function deckStations(road:Road,a:number,b:number,t:Terrain){
  if(road.motorway||road.motorwayRamp||capeSportsBridge(road))return road.points.slice(a,b+1);
  return road.points.slice(a,b+1).map(([x,y,z],i):V3=>
    [x,i===0||i===b-a?t.surface(x,z):y,z]);
}
export function bridgeDeck(path:V3[],width:number,lift:number,parapet:boolean){
  const mesh:MeshData={positions:[],normals:[],indices:[],uvs:[]};
  function strip(side1:number,height1:number,side2:number,height2:number){
    const first=mesh.positions.length/3;
    path.forEach(([x,y,z],i)=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      const dx=b[0]-a[0],dz=b[2]-a[2],run=Math.hypot(dx,dz);
      for(const [off,h] of [[side1,height1],[side2,height2]]){
        mesh.positions.push(x-dz/run*off,y+h+lift,z+dx/run*off);mesh.normals.push(0,1,0);mesh.uvs.push(x-dz/run*off,z+dx/run*off);
      }
      if(i){const k=first+2*i;mesh.indices.push(k-2,k-1,k,k,k-1,k+1);}
    });
  }
  strip(-width/2,0,width/2,0);
  if(parapet)for(const side of [-1,1]){
    const e=width/2;strip(side*e,-1.1,side*e,.72);strip(side*(e-.22),.72,side*e,.72);
    strip(side*(e-.22),.72,side*(e-.22),0);
  }
  return mesh;
}
export function bridgeHeight(roads:Road[],t:Terrain){
  const pieces=roads.flatMap(r=>(r.bridges??[]).flatMap(([a,b])=>{
    const path=deckStations(r,a,b,t);
    return path.slice(1).map((p,i)=>({p,q:path[i],w:r.width/2+.65,motorway:r.motorway}));
  }));
  return (x:number,z:number)=>{
    let y=-Infinity,nearest=Infinity;
    for(const {p,q,w,motorway} of pieces){
      if(x<Math.min(p[0],q[0])-w||x>Math.max(p[0],q[0])+w||z<Math.min(p[2],q[2])-w||z>Math.max(p[2],q[2])+w)continue;
      const s=segment(x,z,p,q);if(s.distance<w && s.distance<nearest){
        nearest=s.distance;y=s.height+(motorway ? .035+motorwayCrossfall(s.distance) : .05);
      }
    }
    return y;
  };
}
