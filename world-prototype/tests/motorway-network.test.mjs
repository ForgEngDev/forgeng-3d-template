import assert from "node:assert/strict";
import test from "node:test";
import {drivePose,furnishMotorway,motorwayRoute,scenicDrive,signedExits} from "../src/motorwayNetwork.ts";
import {highwayStructures} from "../src/highwayStructures.ts";
import {motorwayDetails} from "../src/geometry.ts";
import {motorwayCrossfall,motorwaySection} from "../src/motorwayFormation.ts";
import {gravelVerge} from "../src/motorwayPavement.ts";
import {StreetFootprints} from "../src/streetFootprints.ts";

const road=(id,from,to,points,extra={})=>({id,from,to,points,width:21.8,maxGrade:0,motorway:true,...extra});
const path=(x,z,dx,dz)=>Array.from({length:21},(_,i)=>[x+i*20*dx,8,z+i*20*dz]);
const a=road("ring-a","ring-km0","east",path(0,0,1,0),{bridges:[[3,19]]});
const b=road("ring-b","east","south",path(400,0,0,1));
const c=road("ring-c","south","west",path(400,400,-1,0));
const d=road("ring-d","west","ring-km0",path(0,400,0,-1),{tunnels:[[4,12]]});
const exit=road("ring-ramp-test","south","rt-gate",[[400,8,400],[340,7,358],[320,7,330]],{motorway:false,width:7});
const other=road("local","rt-gate","park-gate",[[320,7,330],[290,6,315]],{motorway:false});
const roads=[d,b,a,other,c,exit],terrain={base:()=>-5,waterLevel:()=>0,surface:()=>7};
const cities=[{id:"cape",name:"Grad na rtu",focus:[400,20,0],gate:{id:"rt-gate"}},
  {id:"gardens",name:"Vrtno predgrađe",focus:[240,10,310],gate:{id:"park-gate"}},
  {id:"south",name:"Južna luka",focus:[900,10,100],gate:{id:"disconnected"}}];

test("mainline kilometres survive shuffled sections, wrap in both directions and exclude the ramps",()=>{
  const route=motorwayRoute(roads,terrain);
  assert.equal(route.length,1600);assert.deepEqual(route.frame(-80),route.frame(1520));
  assert.deepEqual(route.frame(1602),route.frame(2));assert.equal(route.offsets.get(c),800);
  assert.equal(motorwayRoute([a,c,d]),undefined);
  for(const direction of [-1,1]){
    const p=drivePose(route,terrain,220,direction).point;
    const {travelCenter}=motorwaySection(a.width/2);
    assert.ok(Math.abs(p[1]-(8+motorwayCrossfall(travelCenter)+.035+1.42))<1e-8);
    assert.ok(Math.abs(p[2]-direction*travelCenter)<1e-8);
  }
  assert.ok(drivePose(route,terrain,1480,1).point[1]<10);
  const trip=scenicDrive(route,terrain,cities);
  assert.equal(trip.bridge.road,a);assert.equal(trip.direction,1);
});

test("the A1 crown, paint and driver's eye follow one alignment on land and over abutments",()=>{
  // A coarse hillside can cross the whole road diagonally at a junction.
  // Neither the mesh nor the driver's camera should acquire its slope.
  const hillside={...terrain,surface:(x,z)=>11+.16*z+4*Math.sin(x/8),detailStep:()=>4};
  const crossing={...a,bridges:[[3,16]]};
  const route=motorwayRoute([crossing,b,c,d],hillside);
  const scene=motorwayDetails([crossing,b,c,d],hillside);
  function elevations(mesh,x,z){
    const hits=[];
    for(let i=0;i<mesh.indices.length;i+=3){
      const [a,b,c]=mesh.indices.slice(i,i+3).map(k=>mesh.positions.slice(3*k,3*k+3));
      const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],det=ax*bz-bx*az;
      const u=((x-a[0])*bz-bx*(z-a[2]))/det,v=(ax*(z-a[2])-az*(x-a[0]))/det;
      if(u>=-1e-8&&v>=-1e-8&&u+v<=1.00000001)hits.push(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
    }
    return hits;
  }
  const {laneDivider,travelCenter,edgeLine,shoulderStart}=motorwaySection(crossing.width/2);
  for(const x of [39,59.99,60,60.01,122,319.99,320,320.01]){
    for(const side of [-1,1]){
      for(const offset of [0,laneDivider,travelCenter,edgeLine,shoulderStart+1.25,crossing.width/2-.02]){
        const expected=8+motorwayCrossfall(offset)+.035;
        const y=elevations(scene.asphalt,x,side*offset);
        assert.ok(y.length&&y.every(h=>Math.abs(h-expected)<.00001),`asphalt at ${x}, ${side*offset}`);
      }
      assert.equal(elevations(scene.paint,x,side*edgeLine).length,0,`raised edge stripe at ${x}`);
      const pose=drivePose(route,hillside,x,side);
      const roadY=elevations(scene.asphalt,pose.point[0],pose.point[2])[0];
      assert.ok(Math.abs(pose.point[1]-roadY-1.42)<.00001,`eye at ${x}`);
    }
  }
  const s=route.sections(crossing).at(-1),next=route.sections(b)[0];
  assert.deepEqual(s,next,"sections share the same cut plane at a bend split between roads");
});

test("a third lane tapers into the connected side, keeps structures clear, and signs identify real destinations",()=>{
  const route=motorwayRoute(roads),junction=route.exits[0];
  assert.equal(route.exits.length,1);
  assert.equal(route.auxiliary(junction.station,junction.side),3.2);
  assert.equal(route.auxiliary(junction.station,-junction.side),0);
  assert.equal(route.auxiliary(junction.station+200* junction.side,junction.side),0);
  for(const s of [80,120,350,1210+130])assert.equal(route.auxiliary(s,junction.side),0);
  assert.deepEqual(signedExits(route,roads,cities)[0].served.map(city=>city.id),["cape","gardens"]);
  const signs=furnishMotorway(roads,cities,terrain);
  const faces=signs.filter(p=>p.signFace);
  const distances=faces.filter(p=>p.signFace.kind==="countdown").map(p=>p.signFace.distance);
  assert.deepEqual(distances,[300,200,100]);
  assert.equal(faces.filter(p=>p.signFace.kind==="exit").length,1);
  for(const n of [1,-1]){
    const speed=faces.find(p=>p.id.includes("A1-tunnel-0-"+n+"-limit"));
    assert.equal(speed.signFace.value,80);
    assert.ok(faces.some(p=>p.id.includes("A1-tunnel-0-"+n+"-portal")&&p.signFace.length===160));
    assert.ok(faces.some(p=>p.id.includes("A1-tunnel-0-"+n+"-release")&&p.signFace.kind==="endSpeed"));
  }
  assert.ok(signs.every(p=>p.center.every(Number.isFinite)));
  const connecting=furnishMotorway(roads,cities,terrain,[{code:"M2",roadIds:[other.id]}]);
  assert.ok(connecting.find(p=>p.signFace?.kind==="advance").signFace.destinations.includes("M2"),
    "the actual local connection gets a route number above the exit destinations");
  assert.deepEqual(furnishMotorway(roads,cities,terrain,[{code:"M3",roadIds:["other-shore"]}]),signs);
});

test("the outside gravel lip touches each hillside triangle between road stations",()=>{
  const hillside={
    detailStep:()=>4,
    surface(x,z){
      const i=Math.floor(x/4),j=Math.floor(z/4),u=x/4-i,v=z/4-j;
      const vertex=(a,b)=>3*Math.sin(a+b*b)*Math.cos(b+a*a);
      const b=vertex(i+1,j),c=vertex(i,j+1);
      if(u+v<=1)return (1-u-v)*vertex(i,j)+u*b+v*c;
      return (u+v-1)*vertex(i+1,j+1)+(1-u)*c+(1-v)*b;
    }
  };
  const mesh={positions:[],normals:[],indices:[],uvs:[]};
  const start=[545.6,7,320.4],end=[568.7,8,334.2],dx=end[0]-start[0],dz=end[2]-start[2];
  gravelVerge(mesh,[start[0],7,start[2]-1],[end[0],8,end[2]-1],start,end,hillside,new StreetFootprints());
  const edge=[];
  for(let i=0;i<mesh.positions.length;i+=3){
    const [x,y,z]=mesh.positions.slice(i,i+3);
    if(Math.abs((x-start[0])*dz-(z-start[2])*dx)<1e-6)edge.push([x,y,z]);
  }
  edge.sort((a,b)=>a[0]-b[0]);
  assert.ok(edge.length>20);
  for(let i=1;i<edge.length;i++){
    const [x,y,z]=edge[i].map((v,j)=>(v+edge[i-1][j])*.5);
    assert.ok(Math.abs(y-hillside.surface(x,z)-.001)<1e-6);
  }
});

test("the driver's bay bridge has towers outside the deck and stays above the water span",()=>{
  const {concrete}=highwayStructures(roads,terrain,cities);
  const high=[];
  for(let i=0;i<concrete.positions.length;i+=3)if(concrete.positions[i+1]>30)high.push(concrete.positions.slice(i,i+3));
  assert.ok(high.length>30);
  assert.ok(high.every(([x,,z])=>x>60&&x<380&&Math.abs(z)>=9));
});
