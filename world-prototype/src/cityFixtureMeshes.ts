import type {V3} from "./contracts.ts";
import type {CityStreetFixtures,Stop} from "./cityStreetFixtures.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {rgb} from "../../src/scene/materials.ts";

type Box={p:V3;size:V3;paint:string;solid?:boolean;open?:"front"|"ends"};
const box=(p:V3,size:V3,paint:string,solid=false,open?:Box["open"]):Box=>({p,size,paint,solid,open});
const steel="#495554",trim="#344443",blue="#236473",wood="#ab8056";
const lampY=[3.62,3.27,2.92];
export const lensHeight={red:lampY[0],amber:lampY[1],green:lampY[2]};

const signalBoxes:Box[]=[
  box([0,.13,0],[.32,.26,.32],steel),box([0,1.67,0],[.16,3.5,.16],steel,true),
  box([.075,3.27,0],[.29,1.09,.43],"#202a2a"),
  ...lampY.flatMap(y=>[
    box([.31,y+.14,0],[.2,.043,.34],trim),
    box([.28,y+.077,-.154],[.15,.085,.031],trim),
    box([.28,y+.077,.154],[.15,.085,.031],trim),
  ]),
];
const shelterBoxes:Box[]=[
  box([0,2.55,0],[5.42,.15,1.78],blue,true),
  box([0,2.47,0],[5.18,.075,1.61],"#d7d2bd"),
  box([0,2.34,.64],[5.15,.15,.12],steel),
  box([-2.50,1.19,.64],[.14,2.57,.14],steel,true),
  box([2.50,1.19,.64],[.14,2.57,.14],steel,true),
  box([-2.50,1.19,-.52],[.12,2.57,.12],steel,true),
  // One wind screen on the trailing side, open towards boarding passengers.
  ...[.55,.78,1.01,1.24,1.47,1.70].map(y=>box([-2.5,y,.06],[.071,.13,1.07],wood,true)),
  box([.25,.46,.37],[2.78,.12,.45],wood,true),
  box([.25,.82,.62],[2.78,.24,.07],wood,true),
  ...[-.78,1.28].flatMap(x=>[
    box([x,.18,.4],[.14,.46,.32],trim,true),box([x,.63,.58],[.07,.43,.065],steel),
  ]),
  box([1.90,1.80,.68],[.09,1.05,.07],steel),
  box([1.90,1.45,.62],[.81,.91,.10],trim,true,"front"),
  box([2.98,1.27,-.48],[.09,2.68,.09],steel,true),
  box([2.98,2.35,-.48],[.11,.72,.63],blue,false,"ends"),
];
const body=(kind:"signal"|"stop")=>kind==="signal"?signalBoxes:shelterBoxes;

export function fixtureCollision(fixtures:CityStreetFixtures|undefined):BuildingPart[]{
  const result:BuildingPart[]=[];
  function solids(site:Stop,kind:"signal"|"stop"){
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    for(const b of body(kind))if(b.solid)result.push({
      id:"street-"+kind,kind:"frame",variant:0,size:b.size,yaw:site.yaw,
      center:[site.origin[0]+b.p[0]*c-b.p[2]*s,site.origin[1]+b.p[1],site.origin[2]+b.p[0]*s+b.p[2]*c]});
  }
  for(const head of fixtures?.signals??[])solids(head,"signal");
  for(const stop of fixtures?.stops??[])solids(stop,"stop");
  return result;
}

export function fixtureMesh(kind:"signal"|"stop"|"lens"){
  const m={positions:[] as number[],normals:[] as number[],colors:[] as number[],uvs:[] as number[],indices:[] as number[]};
  function polygon(points:V3[],normal:V3,color:string){
    const first=m.positions.length/3,c=rgb(color);
    for(const p of points){m.positions.push(...p);m.normals.push(...normal);m.uvs.push(0,0);m.colors.push(...c,1);}
    for(let k=2;k<points.length;k++)m.indices.push(first,first+k-1,first+k);
  }
  function disk(y:number,ring:boolean){
    const n=12,point=(i:number,r:number):V3=>[ring ? .28 : 0,y+r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n)];
    const outer=Array.from({length:n},(_,i)=>point(i,ring ? .137 : .115));
    if(!ring){polygon(outer,[1,0,0],"#ffffff");return;}
    for(let i=0;i<n;i++)polygon([outer[i],outer[(i+1)%n],point(i+1,.116),point(i,.116)],[1,0,0],"#384040");
  }
  if(kind==="lens"){disk(0,false);return m;}
  for(const b of body(kind)){
    const p=(x:number,y:number,z:number):V3=>[b.p[0]+x*b.size[0]/2,b.p[1]+y*b.size[1]/2,b.p[2]+z*b.size[2]/2];
    if(b.open!=="ends"){
      polygon([p(1,-1,-1),p(1,1,-1),p(1,1,1),p(1,-1,1)],[1,0,0],b.paint);
      polygon([p(-1,-1,1),p(-1,1,1),p(-1,1,-1),p(-1,-1,-1)],[-1,0,0],b.paint);
    }
    polygon([p(-1,1,1),p(1,1,1),p(1,1,-1),p(-1,1,-1)],[0,1,0],b.paint);
    polygon([p(-1,-1,-1),p(1,-1,-1),p(1,-1,1),p(-1,-1,1)],[0,-1,0],b.paint);
    polygon([p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1)],[0,0,1],b.paint);
    if(b.open!=="front")polygon([p(1,-1,-1),p(-1,-1,-1),p(-1,1,-1),p(1,1,-1)],[0,0,-1],b.paint);
  }
  if(kind==="signal"){for(const y of lampY)disk(y,true);return m;}

  // Tile enamel characters and route diagrams into their panel face. Adjacent
  // ink regions share an edge so lettering never sits on top of a second face.
  function graphic(cx:number,cy:number,cz:number,width:number,height:number,rows:string[],palette:Record<string,string>,nx=0,nz=-1){
    const p=(u:number,y:number):V3=>[cx-u*nz,y,cz+u*nx];
    const cols=rows[0].length,h=rows.length;
    for(let i=0;i<h;i++)for(let j=0;j<cols;){
      const token=rows[i][j],start=j;while(j<cols&&rows[i][j]===token)j++;
      const u0=(start/cols-.5)*width,u1=(j/cols-.5)*width;
      const y0=cy+(.5-i/h)*height,y1=cy+(.5-(i+1)/h)*height;
      polygon([p(u0,y0),p(u1,y0),p(u1,y1),p(u0,y1)],[nx,0,nz],palette[token]);
    }
  }
  for(const side of [-1,1])graphic(2.98+.055*side,2.35,-.48,.63,.72,[
    "............","...######...","..########..","..#......#..","..#......#..","..########..",
    "..#.####.#..","..########..","...#....#...","............",
  ],{".":blue,"#":"#f8f4df"},side,0);
  graphic(1.90,1.45,.57,.81,.91,[
    "############","=====.......","............","....*.......","....*..----.","....O.......",
    "....*..---..","....**......",".....O.--...",".....*......","............",
  ],{".":"#dfdfcb","#":blue,"=":trim,"*":"#d47440","O":"#924830","-":"#879294"});
  return m;
}
