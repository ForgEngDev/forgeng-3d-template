import {test} from "node:test";
import assert from "node:assert/strict";
import {generateSite} from "../src/scene/siteData.ts";
import {generateJoinery,leafMatrix} from "../src/scene/joineryData.ts";
import {OpeningController} from "../src/scene/openingController.ts";
import {PRESETS} from "../src/scene/buildingData.ts";

function box(matrix) {
  const points=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,z])=>[matrix[12]+x*matrix[0]+z*matrix[8],matrix[14]+x*matrix[2]+z*matrix[10]]);
  return {points,y0:matrix[13]-matrix[5]/2,y1:matrix[13]+matrix[5]/2};
}
function collide(a,b) {
  if(Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<2e-6)return false;
  for(const poly of [a.points,b.points])for(let i=0;i<poly.length;i++) {
    const u=poly[i],v=poly[(i+1)%poly.length],nx=-(v[1]-u[1]),nz=v[0]-u[0],len=Math.hypot(nx,nz);
    const aa=a.points.map(p=>(p[0]*nx+p[1]*nz)/len),bb=b.points.map(p=>(p[0]*nx+p[1]*nz)/len);
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<2e-6)return false;
  }
  return true;
}
const staticBox=p=>({points:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>[p.center[0]+x*p.size[0]/2,p.center[2]+z*p.size[2]/2]),
  y0:p.center[1]-p.size[1]/2-(Math.abs(p.shearYx??0)*p.size[0]/2),y1:p.center[1]+p.size[1]/2+(Math.abs(p.shearYx??0)*p.size[0]/2)});

for(const preset of PRESETS)test(`${preset.id}: doors and windows fit frames and swing without hitting the building`,()=>{
  for(const seed of [0,7,999999]) {
    const m=generateSite(preset.id,seed),j=generateJoinery(m);
    assert.equal(j.openings.length,m.openings.filter(o=>o.type!=="passage").length);
    assert.equal(new Set(j.pieces.map(p=>p.id)).size,j.pieces.length);
    const staticParts=m.parts.filter(p=>!p.shape&&p.group!=="roof"&&p.kind!=="terrain").map(p=>({p,box:staticBox(p)}));
    for(const d of j.openings) {
      const original=m.openings.find(o=>o.id===d.id);
      assert.ok(d.leaves.length>=1&&d.leaves.length<=2);
      const width=original.width/1000-.1;
      assert.ok(Math.abs(d.leaves.reduce((a,l)=>a+l.width,0)+.004*(d.leaves.length+1)-width)<1e-7);
      for(const angle of [0,15,30,45,60,75,90])for(const leaf of d.leaves) {
        const matrix=leafMatrix(leaf,angle*Math.PI/180,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]);
        const leafBox=box(matrix);
        for(const q of staticParts)assert.ok(!collide(leafBox,q.box),`${d.id}/${angle} hits ${q.p.id}`);
        assert.ok(matrix[0]*matrix[10]-matrix[2]*matrix[8]>0,"transform must not mirror winding");
        // A point on the pivot line does not move with angle.
        const pivot=leafMatrix(leaf,angle*Math.PI/180,[0,0,0],[1,1,1]);
        for(let k=0;k<3;k++)assert.ok(Math.abs(pivot[12+k]-leaf.pivot[k])<1e-6);
      }
    }
    for(const kind of ["door","sash","glass","hardware"])assert.ok(j.pieces.filter(p=>p.kind===kind).length<=512);
    assert.deepEqual(generateJoinery(m),j);
  }
});

test("animation is time based, reversible, lockable and saveable with moving colliders",()=>{
  const defs=generateJoinery(generateSite()).openings;
  const id=defs.find(d=>d.type==="door").id;
  const a=new OpeningController(defs),b=new OpeningController(defs);
  a.setOpen(id,true);b.setOpen(id,true);
  for(let i=0;i<30;i++)a.update(1/60);
  for(let i=0;i<15;i++)b.update(1/30);
  assert.ok(Math.abs(a.getState(id).amount-b.getState(id).amount)<1e-10);
  assert.ok(a.getState(id).amount>0&&a.getState(id).amount<1);
  const mid=a.getState(id).amount;a.toggle(id);
  assert.equal(a.getState(id).amount,mid,"reversing must not jump");
  a.update(.1);assert.ok(a.getState(id).amount<mid);
  assert.equal(a.setLocked(id,true).accepted,false);
  a.update(2);assert.equal(a.getState(id).amount,0);
  assert.equal(a.setLocked(id,true).accepted,true);
  assert.equal(a.setOpen(id,true).accepted,false);
  const save=a.snapshot();b.restore(save);assert.deepEqual(a.snapshot(),b.snapshot());
  a.setLocked(id,false);a.setOpen(id,true);a.update(.3);
  b.restore(a.snapshot());a.update(.12);b.update(.12);
  assert.ok(a.getState(id).amount>0&&b.getState(id).amount>0);
  a.update(3);b.update(3);assert.equal(a.getState(id).amount,1);assert.equal(b.getState(id).amount,1);
  const before=a.getColliders();a.setOpen(id,false);a.update(3);
  const after=a.getColliders();assert.equal(before.length,after.length);
  assert.notDeepEqual(before.find(c=>c.openingId===id).matrix,after.find(c=>c.openingId===id).matrix);
  const valid=a.snapshot();assert.throws(()=>a.restore({version:1,states:[{id,amount:NaN,target:0,locked:false}]}));
  assert.deepEqual(a.snapshot(),valid,"bad restore is atomic");
  assert.throws(()=>a.update(-1));assert.throws(()=>a.setOpen("missing",true));
  a.reset(defs);assert.ok(a.snapshot().states.every(s=>s.amount===0&&!s.locked));
});
