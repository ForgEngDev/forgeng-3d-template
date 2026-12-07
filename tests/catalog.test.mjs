import {shape,overlaps} from "./geometry-helpers.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {generateCatalog} from "../src/scene/catalogData.ts";
import {generateJoinery,leafMatrix} from "../src/scene/joineryData.ts";
import {OpeningController} from "../src/scene/openingController.ts";
import {FAMILIES,isAuxiliary} from "../src/scene/families.ts";
import {isArchitecturalFamily} from "../src/scene/architecturalFamilies.ts";

const settings=(family,floors,seed=0)=>({family,floors,basementFloors:Math.max(FAMILIES.find(f=>f.id===family)?.belowMin??0,Math.min(FAMILIES.find(f=>f.id===family)?.belowMax??0,seed%2===0?1:0)),basement:family!=="industrial"&&seed%2===0,slope:seed%3===0?-20:seed%3===1?0:20,clearance:350,yard:seed%2===0});
const bounds=p=>({p,lo:p.center.map((v,i)=>v-p.size[i]/2),hi:p.center.map((v,i)=>v+p.size[i]/2)});
const intersects=(a,b)=>a.lo.every((v,i)=>Math.min(a.hi[i],b.hi[i])-Math.max(v,b.lo[i])>1e-6);

for(const f of FAMILIES.filter(f=>!isAuxiliary(f.id)&&!isArchitecturalFamily(f.id)&&!["house","supertall","logCabin","hut","rural"].includes(f.id)))test(`${f.id}: floor limits, room access, disjoint structure and render capacities`,()=>{
  for(const preset of ["compact","family","large"])for(const seed of [0,1,2])for(const floors of new Set([f.min,f.max])){
    const m=generateCatalog(preset,seed,settings(f.id,floors,seed));
    assert.equal(m.storeys.length,floors+(m.settings.basement?1:0));
    assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length,"unique geometry IDs");
    assert.equal(new Set(m.rooms.map(r=>r.id)).size,m.rooms.length,"unique room IDs");
    for(const p of m.parts){assert.ok(p.center.every(Number.isFinite));assert.ok(p.size.every(n=>n>0&&Number.isFinite(n)));}
    const graph=new Map();
    for(const [a,b] of [...m.openings.filter(o=>o.type!=="window").map(o=>o.connects),...m.circulation]){
      if(!graph.has(a))graph.set(a,[]);if(!graph.has(b))graph.set(b,[]);
      graph.get(a).push(b);graph.get(b).push(a);
    }
    const seen=new Set(["outside"]),queue=["outside"];
    for(const a of queue)for(const b of graph.get(a)||[])if(!seen.has(b)){seen.add(b);queue.push(b);}
    for(const r of m.rooms){assert.ok(seen.has(r.id),"unreachable "+r.id);assert.ok(r.area>0,"positive room area");}
    const solids=m.parts.filter(p=>p.kind!=="terrain").map(bounds).sort((a,b)=>a.lo[1]-b.lo[1]);
    for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length&&solids[j].lo[1]<solids[i].hi[1]-1e-6;j++)
      assert.ok(!intersects(solids[i],solids[j])||!overlaps(shape(solids[i].p),shape(solids[j].p)),`${preset}/${seed}/${floors}: ${solids[i].p.id} overlaps ${solids[j].p.id}`);
    for(const w of m.walls){assert.equal(w.thickness,w.onFrame?f.frame:f.partition);}
    for(const [kind,items] of Object.entries(Object.groupBy(m.parts,p=>p.kind)))assert.ok(items.length<=12000,kind);
    const j=generateJoinery(m);
    assert.ok(j.pieces.filter(p=>p.kind==="glass").length<=3200);
    for(const items of Object.values(Object.groupBy(j.pieces,p=>p.kind)))assert.ok(items.length<=12000);
    for(const h of m.stairOpenings)for(let level=m.settings.basement?0:1;level<floors;level++){
      const y=(m.groundElevation+level*f.pitch)/1000;
      const opening=bounds({center:[((h.x0+h.x1)/2-m.width/2)/1000,y-.1,((h.z0+h.z1)/2-m.depth/2)/1000],size:[(h.x1-h.x0)/1000,.2,(h.z1-h.z0)/1000]});
      for(const p of m.parts.filter(p=>p.level===level&&["floor","beam","joint"].includes(p.kind)))assert.ok(!intersects(opening,bounds(p)),"blocked staircase "+p.id);
    }
    if(f.id==="industrial")assert.ok(m.parts.filter(p=>p.kind==="column").every(p=>Math.abs(p.center[2])===m.depth/2000),"clear industrial span");
    if(f.id==="tower")assert.equal(m.stairOpenings.length,2);
  }
});

test("fixed curtain-wall panels reject animation and restore mutations; generation is deterministic",()=>{
  const config=settings("tower",12,1),a=generateCatalog("family",7,config),b=generateCatalog("family",7,config);
  assert.deepEqual(a,b);
  const j=generateJoinery(a),state=new OpeningController(j.openings),fixed=j.openings.find(o=>o.fixed);
  assert.ok(fixed);assert.equal(state.toggle(fixed.id).reason,"fixed");assert.equal(state.setAmount(fixed.id,.5).reason,"fixed");
  assert.equal(state.setLocked(fixed.id,false).reason,"fixed");
  const saved=state.snapshot();saved.states.find(s=>s.id===fixed.id).amount=.5;
  assert.throws(()=>state.restore(saved));assert.equal(state.getAngle(fixed.id),0);
  assert.throws(()=>generateCatalog("family",0,{...config,floors:45}));
  assert.throws(()=>generateCatalog("family",0,{...config,family:"unknown"}));
});

test("a street-facing hotel opens from the sidewalk into its reception and hall",()=>{
  const model=generateCatalog("large",292,{...settings("hotel",6,1),streetEntrance:true,form:"rectangle"});
  const reception=model.rooms.find(room=>room.name==="Recepcija"&&room.id.startsWith("L0:"));
  assert.ok(reception);
  const wall=model.walls.find(w=>w.axis==="x"&&w.at===0&&w.openings.some(o=>
    o.level===0&&o.type==="door"&&o.connects.includes(reception.id)&&o.connects.includes("outside")));
  assert.ok(wall);
  assert.ok(model.openings.some(o=>o.type==="door"&&o.connects.includes(reception.id)&&o.connects.includes("L0:hall")));
});

function leafBounds(matrix){
  return {y0:matrix[13]-matrix[5]/2,y1:matrix[13]+matrix[5]/2,points:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,z])=>[matrix[12]+matrix[0]*x+matrix[8]*z,matrix[14]+matrix[2]*x+matrix[10]*z])};
}
function hit(a,b){
  if(Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<1e-5)return false;
  for(const polygon of [a.points,b.points])for(let i=0;i<4;i++){
    const u=polygon[i],v=polygon[(i+1)%4],nx=v[1]-u[1],nz=u[0]-v[0],len=Math.hypot(nx,nz);
    const aa=a.points.map(p=>(p[0]*nx+p[1]*nz)/len),bb=b.points.map(p=>(p[0]*nx+p[1]*nz)/len);
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<1e-5)return false;
  }return true;
}
test("moving doors and casements clear the new building structures throughout their swing",()=>{
  for(const f of FAMILIES.filter(f=>!isAuxiliary(f.id)&&!isArchitecturalFamily(f.id)&&!["house","supertall","logCabin","hut","rural"].includes(f.id)))for(const seed of [0,2]){
    const m=generateCatalog("compact",seed,settings(f.id,f.min,seed)),j=generateJoinery(m);
    const solids=m.parts.filter(p=>p.kind!=="terrain").map(p=>({id:p.id,...leafBounds(new Float32Array([p.size[0],0,0,0,0,p.size[1],0,0,0,0,p.size[2],0,...p.center,1]))}));
    for(const o of j.openings)for(const leaf of o.leaves)for(const angle of (o.fixed?[0]:[0,15,30,45,60,75,90])){
      const b=leafBounds(leafMatrix(leaf,angle*Math.PI/180,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]));
      for(const solid of solids)assert.ok(!hit(b,solid),`${f.id} ${o.id} ${angle} hits ${solid.id}`);
    }
  }
});
