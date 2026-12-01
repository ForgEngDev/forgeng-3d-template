import test from "node:test";
import assert from "node:assert/strict";
import {islandRailBores,islandRailFloor,islandRailMeshes,railGuardBlocks} from "../src/islandRailMesh.ts";
import {regionalRunningOffset,regionalTrackOffset} from "../src/regionalRailTrack.ts";
import {trackbedMips} from "../src/regionalTrackbedMaterial.ts";

function line(kind,terrain){
  const points=Array.from({length:61},(_,i)=>[i*6,10,0]);
  return {kind:"regional",points,stops:[5,55],stations:["a","b"],structures:points.slice(1).map(()=>kind),
    ground:points.map(p=>terrain.surface(p[0],0)),leftFoot:points.map(p=>terrain.surface(p[0],-5.55)),
    rightFoot:points.map(p=>terrain.surface(p[0],5.55)),piers:points.map(()=>true)};
}
const verts=mesh=>Array.from({length:mesh.positions.length/3},(_,i)=>mesh.positions.slice(i*3,i*3+3));

test("R1 uses daylighted earth on moderate fills and keeps concrete spans over water and tunnels under intact terrain",()=>{
  const low={surface:()=>5.6},hill={surface:()=>24},flat={surface:()=>9.3};
  const build=(kind,t)=>({stations:[],lines:[line(kind,t)]});
  const embankment=build("formation",low),meshes=islandRailMeshes(embankment,low);
  const middle=m=>verts(m).filter(p=>p[0]>160&&p[0]<190);
  assert.equal(middle(meshes.concrete).length,0);
  assert.ok(middle(meshes.earth).some(p=>Math.abs(p[2])>12.4&&Math.abs(p[1]-5.6)<.12));
  assert.equal(islandRailBores(embankment,low).length,0);
  assert.equal(islandRailBores(build("formation",flat),flat).length,0);
  for(const axis of [-regionalTrackOffset,regionalTrackOffset])for(const gauge of [-.7175,.7175])
    assert.ok(middle(meshes.steel).some(p=>Math.abs(p[2]-(axis+gauge))<.041&&p[1]===10));
  assert.ok(middle(meshes.overhead).some(p=>Math.abs(p[1]-15.25)<.04));
  const bridge=islandRailMeshes(build("viaduct",low),low);
  assert.ok(middle(bridge.concrete).some(p=>p[1]<5.6),"pier meets bed");
  assert.equal(bridge.earth.positions.length,0);
  const bore=build("tunnel",hill),tube=islandRailMeshes(bore,hill);
  assert.ok(middle(tube.concrete).some(p=>Math.abs(p[1]-16.2)<.01));
  assert.ok(islandRailBores(bore,hill).every(b=>Math.abs(b.x-180)>40),"deep hill stays intact");
  const cutting=build("cut",{surface:()=>12});
  assert.ok(islandRailBores(cutting,{surface:()=>12}).some(b=>b.outline.some(p=>p[1]>8)));
});

test("both directions berth on the same terminal track and traverse a physical crossover when departing",()=>{
  for(const [first,last] of [[40,4040],[40,240]]){
    assert.equal(regionalRunningOffset(first,true,first,last),regionalRunningOffset(first,false,first,last));
    assert.equal(regionalRunningOffset(last,false,first,last),regionalRunningOffset(last,true,first,last));
    const mid=(first+last)/2;
    assert.equal(regionalRunningOffset(mid,true,first,last),regionalTrackOffset);
    assert.equal(regionalRunningOffset(mid,false,first,last),-regionalTrackOffset);
  }
  const t={surface:()=>9.3},l=line("formation",t),mesh=islandRailMeshes({stations:[],lines:[l]},t);
  const x=90,axis=regionalRunningOffset(x,true,30,330);
  assert.ok(verts(mesh.steel).some(([u,y,v])=>u===x&&y===10&&Math.abs(v-(axis+.7175))<.041));
  assert.deepEqual(trackbedMips().map(m=>m.size),[256,128,64,32,16,8,4,2,1]);
});

test("a high bank wraps around the bridge seat down to the natural ground and reserves the actual highway below",()=>{
  const abutment=180;
  function approach(roads){
    const terrain={surface:()=>-2,edits:roads},l=line("formation",terrain);
    for(let k=30;k<l.structures.length;k++)l.structures[k]="viaduct";
    return islandRailMeshes({lines:[l],stations:[]},terrain);
  }
  const free=approach([]),soil=verts(free.earth);
  assert.ok(soil.some(([x,y,z])=>x===abutment&&y<-1.9&&Math.abs(z)>27),
    "full side slope at the abutment instead of a narrow raised polygon");
  assert.ok(soil.some(([x,y,z])=>x>abutment+20&&y<-1.9&&Math.abs(z)<1),
    "the end slopes longitudinally under the first span");
  assert.ok(!verts(free.concrete).some(([x,y,z])=>Math.abs(x-abutment)<.8&&Math.abs(z)>5.6&&y<4),
    "no tall radial concrete walls on unconstrained terrain");
  const highway=approach([{kind:"road",points:[[197,-2,-80],[197,-2,80]],halfWidth:4}]);
  assert.ok(verts(highway.earth).every(([x])=>x<=192.4),"fill stays clear of the pavement");
});

test("straight overhead spans keep both contact wires above the pantographs on a curving alignment",()=>{
  const points=Array.from({length:250},(_,k)=>[k*5,10,42*Math.sin(k*5/83)]);
  const t={surface:()=>9},l={kind:"regional",points,stops:[5,244],stations:["a","b"],
    structures:points.slice(1).map(()=>"formation"),ground:points.map(()=>9),leftFoot:points.map(()=>9),
    rightFoot:points.map(()=>9),piers:points.map(()=>true)};
  const mesh=islandRailMeshes({lines:[l],stations:[]},t).overhead,chords=[];
  for(let k=0;k<mesh.positions.length;k+=12){
    const p=mesh.positions.slice(k,k+12);
    if(![1,4,7,10].every(i=>Math.abs(p[i]-15.25)<.001)||mesh.normals[k+1]<.99)continue;
    chords.push([[.5*(p[0]+p[3]),.5*(p[2]+p[5])],[.5*(p[6]+p[9]),.5*(p[8]+p[11])]]);
  }
  assert.ok(chords.some(([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1])>25),"contact wire spans multiple survey points");
  for(let i=40;i<210;i++)for(const side of [-1,1]){
    const dx=points[i+1][0]-points[i-1][0],dz=points[i+1][2]-points[i-1][2],len=Math.hypot(dx,dz);
    const px=points[i][0]-side*dz/len*regionalTrackOffset,pz=points[i][2]+side*dx/len*regionalTrackOffset;
    const nearest=Math.min(...chords.map(([[ax,az],[bx,bz]])=>{
      const x=bx-ax,z=bz-az,f=Math.max(0,Math.min(1,((px-ax)*x+(pz-az)*z)/(x*x+z*z)));
      return Math.hypot(px-ax-f*x,pz-az-f*z);
    }));
    assert.ok(nearest<.37,"wire stays within the collection width of each pantograph");
  }
});

test("passengers can walk between both R1 platforms above the contact wire",()=>{
  for(const side of [-1,1]){
    const station={id:"a",doubleTrack:true,direction:[1,0],point:[0,10,0],platform:[0,11.02,3.2*side],
      access:[0,10,14*side],side},rail={stations:[station],lines:[]};
    const step=(x,z,h)=>{
      assert.ok(Math.abs(islandRailFloor(rail,x,z*side,h)-h)<.19);
      assert.equal(railGuardBlocks(rail,x,z*side,h,.31),false);
    };
    for(const v of [4.26,-4.3-4.26]){
      for(let k=0;k<=38;k++)step(-18.2+13.8*k/38,v,11.02+6.35*k/38);
      step(-3.63,v,17.37);
    }
    for(let v=-8.50;v<=4.26;v+=.21)step(-3.63,v,17.37);
    step(5,-7.8,11.02);
  }
});
