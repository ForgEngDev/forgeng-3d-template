import assert from "node:assert/strict";
import test from "node:test";
import {highwayCollision,highwayStructures,tunnelBores} from "../src/highwayStructures.ts";
import {excavation,cutTerrain} from "../src/excavationMesh.ts";
import {exteriorVisibleFrom} from "../src/surfacePatches.ts";
import {heightAt} from "../../src/scene/physics.ts";

const road={id:"ring-fixture",from:"a",to:"b",width:18,motorway:true,maxGrade:0,
  points:[[-30,0,0],[0,0,0],[30,0,0],[60,0,0],[90,0,0],[120,0,0]],tunnels:[[0,2]],bridges:[[3,5]]};
const terrain={surface:(x,z)=>Math.abs(x)<20?16:x>62&&x<118?-8:0};
test("a vertical railway retaining wall is cut at the tunnel while the wall above and below survives",()=>{
  const bore=tunnelBores([road],terrain)[0];
  const mesh={positions:[-15,-4,-3,-15,-4,3,-15,13,3,-15,13,-3],
    indices:[0,1,2,0,2,3],normals:Array(12).fill(0),uvs:[0,0,1,0,1,1,0,1]};
  cutTerrain(mesh,[excavation(bore.outline,bore)],true);
  const ys=mesh.indices.map(i=>mesh.positions[i*3+1]);
  assert.ok(ys.includes(-4)&&ys.includes(13));
  for(let i=0;i<ys.length;i+=3){
    const face=ys.slice(i,i+3);
    assert.ok(Math.max(...face)<=bore.roof-7.5+1e-7||Math.min(...face)>=bore.roof-1e-7);
  }
});
test("buried shell has no outside faces, exposed roof is only visible from above",()=>{
  const buried=highwayStructures([road],{surface:()=>55}).exterior;
  assert.equal(buried.indices.length,0);
  const visible=exteriorVisibleFrom({positions:[0,7,0,0,7,4,4,7,0],indices:[0,1,2]});
  assert.equal(visible([2,1.5,2]),false);
  assert.equal(visible([2,9,2]),true);
});
test("the terrain above a bore and the road below a flyover remain independently walkable",()=>{
  const structure=highwayCollision([road],terrain);
  assert.ok(Math.abs(structure.floor(0,0,0,16)-.035)<1e-7);
  assert.equal(structure.floor(0,0,16,16),16);
  assert.equal(structure.floor(90,0,-8,-8),-8);
  assert.ok(Math.abs(structure.floor(90,0,0,-8)-.035)<1e-7);
  const meshes=highwayStructures([road],terrain);
  for(const m of Object.values(meshes)){
    assert.ok(m.positions.every(Number.isFinite));
    assert.ok(m.indices.every(i=>i<m.positions.length/3));
  }
  assert.ok(meshes.lights.indices.length>0);
});
test("portal excavation removes terrain below clearance and preserves the hillside roof",()=>{
  const cuts=tunnelBores([road],terrain).map(b=>excavation(b.outline,b));
  function clippedArea(h){
    const mesh={positions:[-20,h,-16,-20,h,16,20,h,-16,20,h,16],indices:[0,1,2,2,1,3],normals:Array(12).fill(0),uvs:Array(8).fill(0)};
    cutTerrain(mesh,cuts);
    let area=0;
    for(let i=0;i<mesh.indices.length;i+=3){
      const [a,b,c]=mesh.indices.slice(i,i+3).map(k=>mesh.positions.slice(k*3,k*3+3));
      area+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
    }
    return area;
  }
  assert.ok(Math.abs(clippedArea(16)-40*32)<1e-6);
  assert.ok(Math.abs(clippedArea(3)-40*(32-2*10.17))<1e-6);
});

test("pedestrian and deck collision follow both paved crossfalls through approaches, portals and bridges",()=>{
  const structures=highwayCollision([road],terrain);
  for(const z of [-7,7]){
    const pavement=.035-7*.025;
    for(const x of [0,30,45,60,90]){
      assert.ok(Math.abs(structures.floor(x,z,0,-8)-pavement)<1e-6);
    }
    const deck=structures.solids(90,z).filter(s=>s.points.some(p=>p[0]===90)&&
      s.points.every(p=>p[1]*z>=0)&&s.top<.1);
    assert.ok(deck.some(s=>Math.abs(heightAt(s,90,z)-pavement)<1e-6));
    assert.equal(structures.floor(90,z,-8,-8),-8);
    assert.equal(structures.floor(28,z,12,12),12,"approach cannot swallow adjacent tunnel roof");
    assert.equal(structures.floor(45,z*2,3,3),3,"outside pavement");
  }
});
test("on a bend the two pieces of a concrete divider share their surface normal and texture at the join",()=>{
  const road={from:"ring-km0",to:"exit",id:"ring-bend",width:21.8,motorway:true,
    points:[[0,7,0],[30,7,0],[60,7,8],[90,7,26],[126,7,49]]};
  const {divider}=highwayStructures([road],terrain);
  const nx=-26/Math.hypot(60,26),nz=60/Math.hypot(60,26);
  const joint=[60-.32*nx,7+.16,8-.32*nz],uv=[];
  for(let i=0;i<divider.positions.length;i+=3){
    if(Math.hypot(...joint.map((v,k)=>v-divider.positions[i+k]))>1e-6 || Math.abs(divider.normals[i+1])>.01)continue;
    assert.ok(Math.hypot(divider.normals[i]+nx,divider.normals[i+2]+nz)<1e-6);
    uv.push(divider.uvs.slice(i/3*2,i/3*2+2));
  }
  assert.equal(uv.length,2);
  assert.deepEqual(uv[0],uv[1]);
});

test("emergency walks stay clear of the paved shoulder and match collision at both levels",()=>{
  const collision=highwayCollision([road],terrain),edge=.035-9*.025;
  for(const side of [-1,1]){
    for(const [x,lateral,rise] of [[0,9.55,.03],[90,9.9,.15]]){
      assert.ok(Math.abs(collision.floor(x,side*lateral,0,-12)-(edge+rise))<1e-6);
      assert.ok(Math.abs(collision.floor(x,side*8.9,0,-12)-(.035-8.9*.025))<1e-6);
    }
    assert.equal(collision.floor(90,side*9.9,-12,-12),-12);
    assert.equal(collision.floor(0,side*9.55,16,16),16);
    assert.ok(collision.solids(90,side*9.9).some(s=>s.points.every(p=>side*p[1]>=10.49)&&s.top>1));
  }
});
