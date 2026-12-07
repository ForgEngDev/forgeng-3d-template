import type {Road,V3,XZ} from "./contracts.ts";
import type {CityStreetFixtures,Stop} from "./cityStreetFixtures.ts";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import {rgb} from "../../src/scene/materials.ts";
import {capeArrow,capeLaneLayout,type CapeTurn} from "./capeRoadRules.ts";
import type {SignFace,SignPanel} from "./motorwaySign.ts";
import type {Signal} from "./cityStreetFixtures.ts";

type Box={p:V3;size:V3;paint:string;solid?:boolean;open?:"front"|"ends"|"lens"};
const box=(p:V3,size:V3,paint:string,solid=false,open?:Box["open"]):Box=>({p,size,paint,solid,open});
const steel="#495554",trim="#344443",blue="#236473",wood="#ab8056";

const lampPitch=.38;
export const capeLensHeight={red:lampPitch,amber:0,green:-lampPitch};
export const overheadHeadHeight=6.02,overheadArmHeight=6.85;
export const lensFace=.188,pedestrianLensFace=.185;
const headFront=.224,headHalfWidth=.235,apertureRadius=.136;
const pedFront=.224;
export const pedestrianLensHeight={red:2.41,green:2.05};

export function citySignalMount(head:Signal,road?:Road){
  const layout=road?capeLaneLayout(road,road.from===head.junction):undefined;
  const outer=layout?.outer??3.7;
  const c=Math.cos(head.yaw),s=Math.sin(head.yaw),p=road?.from===head.junction?road.points[0]:road?.points.at(-1);
  const curb=p?(head.origin[0]-p[0])*s-(head.origin[2]-p[2])*c:outer+1.15;
  const right=layout?.divider===undefined?curb-.41*outer:curb-(layout.divider+outer)/2;
  const left=layout?.divider===undefined?right+.62:curb-(layout.divider+layout.inner)/2;
  const turns=head.turns;
  const main:CapeTurn|undefined=!turns||turns.includes("through")?"through":turns.includes("right")?"right":undefined;
  const lamps:{turn:CapeTurn;offset:number}[]=[];
  if(main)lamps.push({turn:main,offset:right-(layout?.divider===undefined&&turns?.includes("left") ? .31 : 0)});
  if(turns?.includes("left"))lamps.push({turn:"left",offset:main?left-(layout?.divider===undefined ? .31 : 0):right});
  return {lamps,reach:Math.max(...lamps.map(head=>head.offset),right)+.42};
}

const streetSignStyle={
  stop:{kind:"stopControl"},yield:{kind:"yield"},priority:{kind:"priority"},crossing:{kind:"pedCrossing"},
} as const satisfies Record<string,SignFace>;

export function citySignPanels(fixtures:CityStreetFixtures|undefined):SignPanel[]{
  return (fixtures?.signs??[]).map((s,i)=>{
    const y=s.kind==="yield"?.79:.82;
    return {id:"city-sign-"+i,kind:"frame",variant:0,
      center:[s.origin[0]+.098*Math.cos(s.yaw),s.origin[1]+2.53,s.origin[2]+.098*Math.sin(s.yaw)],
      yaw:s.yaw-Math.PI/2,size:[.84,y,.064],signFace:streetSignStyle[s.kind]};
  });
}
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
const pole=(height:number)=>[
  box([0,.075,0],[.26,.15,.26],steel),box([0,height/2,0],[.12,height,.12],steel,true),
];
const vehicleHead:Box[]=[
  box([.045,0,0],[.358,3*lampPitch,2*headHalfWidth],"#21282b",false,"lens"),
  box([-.03,.659,0],[.14,.18,.13],steel),
  box([-.03,.782,0],[.235,.078,.22],trim),
];
const pedestrianHead:Box[]=[
  ...pole(2.24),box([.045,2.23,0],[.358,.72,.44],"#21282b",false,"lens"),
];
const mast:Box[]=[
  box([0,.12,0],[.45,.24,.46],trim),
  box([0,3.54,0],[.25,6.6,.25],steel,true),
  box([0,6.77,0],[.31,.10,.31],trim),
];
const mastArm:Box[]=[box([-.036,overheadArmHeight,.5],[.17,.16,1],steel)];
const signPole=[...pole(2.56),box([.065,2.53,0],[.09,.12,.17],steel)];
const bodies={signal:mast,stop:shelterBoxes,"mast-arm":mastArm,"vehicle-head":vehicleHead,pedestrian:pedestrianHead,
  "stop-sign":signPole,yield:signPole,priority:signPole,crossing:signPole};
type Body=keyof typeof bodies;
export type FixtureMesh=Body|"lens"|"left"|"through"|"right"|"walk"|"stand";
export const signMesh=(kind:"stop"|"yield"|"priority"|"crossing")=>kind==="stop"?"stop-sign":kind;

export function fixtureCollision(fixtures:CityStreetFixtures|undefined):BuildingPart[]{
  const result:BuildingPart[]=[];
  function solids(site:Stop,kind:Body){
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    for(const b of bodies[kind])if(b.solid)result.push({
      id:"street-"+kind,kind:"frame",variant:0,size:b.size,yaw:site.yaw,
      center:[site.origin[0]+b.p[0]*c-b.p[2]*s,site.origin[1]+b.p[1],site.origin[2]+b.p[0]*s+b.p[2]*c]});
  }
  for(const head of fixtures?.signals??[])solids(head,"signal");
  for(const stop of fixtures?.stops??[])solids(stop,"stop");
  for(const crossing of fixtures?.pedestrianCrossings??[])for(const end of crossing.ends)solids(end,"pedestrian");
  for(const sign of fixtures?.signs??[])solids(sign,signMesh(sign.kind));
  return result;
}

export function fixtureMesh(kind:FixtureMesh){
  const m={positions:[] as number[],normals:[] as number[],colors:[] as number[],uvs:[] as number[],indices:[] as number[]};
  function polygon(points:V3[],normal:V3,color:string){
    const first=m.positions.length/3,c=rgb(color);
    for(const p of points){m.positions.push(...p);m.normals.push(...normal);m.uvs.push(0,0);m.colors.push(...c,1);}
    for(let k=2;k<points.length;k++)m.indices.push(first,first+k-1,first+k);
  }
  function disk(x:number,y:number,r:number,color:string){
    const points=Array.from({length:24},(_,i):V3=>[x,y+r*Math.cos(i*Math.PI/12),r*Math.sin(i*Math.PI/12)]);
    polygon(points,[1,0,0],color);
  }
  function opening(x:number,y:number,halfY:number,halfZ:number,r:number){
    // Include the rectangular corners explicitly for different width and height.
    const corners=[Math.atan2(halfZ,halfY),Math.PI-Math.atan2(halfZ,halfY),
      Math.PI+Math.atan2(halfZ,halfY),Math.PI*2-Math.atan2(halfZ,halfY)];
    const angles=[...Array.from({length:24},(_,i)=>i*Math.PI/12),...corners].sort((a,b)=>a-b);
    const point=(a:number,outer:boolean):V3=>{
      const c=Math.cos(a),s=Math.sin(a),n=outer?1/Math.max(Math.abs(c)/halfY,Math.abs(s)/halfZ):r;
      return [x,y+c*n,s*n];
    };
    for(let i=0;i<angles.length;i++){
      const a=angles[i],b=angles[(i+1)%angles.length];
      polygon([point(a,true),point(b,true),point(b,false),point(a,false)],[1,0,0],"#252d30");
      const p=point(a,false),q=point(b,false),rim=.164;
      const mid=(a+(i===angles.length-1?b+2*Math.PI:b))/2;
      const n:V3=[0,-Math.cos(mid),-Math.sin(mid)];
      polygon([p,q,[rim,q[1],q[2]],[rim,p[1],p[2]]],n,"#151b1c");
    }
    disk(.133,y,r,"#101517");
  }
  function visor(x:number,y:number,span:number,depth:number){
    const pieces=10,r=.165,inner=.144;
    const p=(u:number,a:number,radius:number):V3=>[u,y+Math.cos(a)*radius,Math.sin(a)*radius];
    for(let i=0;i<pieces;i++){
      const a=-span+2*span*i/pieces,b=-span+2*span*(i+1)/pieces,mid=(a+b)/2;
      const end=(angle:number)=>x+depth*(.72+.28*Math.cos(angle));
      const n:V3=[0,Math.cos(mid),Math.sin(mid)];
      polygon([p(x,b,r),p(end(b),b,r),p(end(a),a,r),p(x,a,r)],n,"#292f31");
      polygon([p(x,a,inner),p(end(a),a,inner),p(end(b),b,inner),p(x,b,inner)],n.map(v=>-v) as V3,"#171c1e");
      polygon([p(end(a),a,r),p(end(b),b,r),p(end(b),b,inner),p(end(a),a,inner)],[1,0,0],"#303639");
    }
  }
  function face(shape:XZ[],x:number,y:number,color:string,size=1,direction=1){
    const area=shape.reduce((sum,[u,v],i)=>{
      const [a,b]=shape[(i+1)%shape.length];return sum+u*b-v*a;
    },0);
    const points=shape.map(([u,v]):V3=>[x,y+v*size,-u*size]);
    polygon(area*direction>0?points:points.reverse(),[direction,0,0],color);
  }
  function person(walking:boolean){
    const rows=walking?[
      "......##.....","......##.....",".............",".....###.....",
      "....#####....","...##.####...","...#..##.#...","......##.....",
      ".....###.....","....#####....","...###.##....","..###...##...",
      "..##.....##..","..##......##.","..........##.",
    ]:[
      "......##.....","......##.....",".............",".....####....",
      "...########..","..##.####.##.","..##.####.##.","...#.####.#..",
      ".....####....",".....####....",".....##.#....",".....##.##...",
      ".....##.##...",".....##.##...",".....##.##...",
    ];
    const step=.014;
    for(const [row,line] of rows.entries())for(let j=0;j<line.length;){
      const start=j;
      while(j<line.length&&line[j]===line[start])j++;
      if(line[start]!== "#")continue;
      const lo=(start-6.5)*step,hi=(j-6.5)*step,y=(7.5-row)*step;
      face([[lo,y-step],[hi,y-step],[hi,y],[lo,y]],0,0,"#ffffff");
    }
  }
  if(kind==="lens"){disk(0,0,.117,"#ffffff");return m;}
  if(kind==="left"||kind==="right"||kind==="through"){
    for(const p of capeArrow(["through"]))face(p.map(([u,v])=>kind==="through"?[v,u]:[u*(kind==="left"?-1:1),v]),
      0,0,"#ffffff",.068);
    return m;
  }
  if(kind==="walk"||kind==="stand"){person(kind==="walk");return m;}
  for(const b of bodies[kind]){
    const p=(x:number,y:number,z:number):V3=>[b.p[0]+x*b.size[0]/2,b.p[1]+y*b.size[1]/2,b.p[2]+z*b.size[2]/2];
    if(b.open!=="ends"){
      if(b.open!=="lens")polygon([p(1,-1,-1),p(1,1,-1),p(1,1,1),p(1,-1,1)],[1,0,0],b.paint);
      polygon([p(-1,-1,1),p(-1,1,1),p(-1,1,-1),p(-1,-1,-1)],[-1,0,0],b.paint);
    }
    polygon([p(-1,1,1),p(1,1,1),p(1,1,-1),p(-1,1,-1)],[0,1,0],b.paint);
    polygon([p(-1,-1,-1),p(1,-1,-1),p(1,-1,1),p(-1,-1,1)],[0,-1,0],b.paint);
    polygon([p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1)],[0,0,1],b.paint);
    if(b.open!=="front")polygon([p(1,-1,-1),p(-1,-1,-1),p(-1,1,-1),p(1,1,-1)],[0,0,-1],b.paint);
  }
  if(kind==="vehicle-head"){
    for(const y of Object.values(capeLensHeight)){
      opening(headFront,y,lampPitch/2,headHalfWidth,apertureRadius);
      visor(headFront,y,1.30,.19);
    }
    return m;
  }
  if(kind==="pedestrian"){
    for(const y of Object.values(pedestrianLensHeight)){
      opening(pedFront,y,.18,.22,.141);
      visor(pedFront,y,1.26,.105);
    }
    return m;
  }
  if(kind!=="stop")return m;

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
