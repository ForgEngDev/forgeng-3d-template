import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {generateJoinery,leafMatrix} from '../src/scene/joineryData.ts';
import {frameFinishPlan} from '../src/scene/frameFinish.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};

test('house facade heads align and a larger entrance stays clear throughout its swing',()=>{
 for(const preset of ['compact','family','large']) {
  const m=generateCatalog(preset,1,settings),j=generateJoinery(m);
  for(const o of m.openings.filter(o=>o.level>=0&&m.walls.find(w=>w.id===o.wallId).exterior))assert.equal(o.sill+o.height,2300);
  const entry=m.openings.find(o=>o.type==='door'&&!o.glazed&&o.level===0&&o.connects.includes('outside'));
  assert.ok(entry.width>=1200);assert.equal(entry.height,2300);
  const moving=j.openings.filter(o=>o.id===entry.id||m.openings.find(p=>p.id===o.id).glazed);
  const solids=m.parts.filter(p=>p.kind!=='terrain').map(p=>({p,s:shape(p)}));
  for(const d of moving)for(const leaf of d.leaves)for(const angle of [0,15,30,45,60,75,90]) {
   for(const p of j.pieces.filter(p=>p.leafId===leaf.id&&p.kind!=='hardware')) {
    const mat=leafMatrix(leaf,angle*Math.PI/180,p.local,p.size);
    const s=shape({center:[mat[12],mat[13],mat[14]],size:p.size,yaw:Math.atan2(mat[2],mat[0])});
    for(const q of solids)assert.ok(!overlaps(s,q.s),`${preset}/${d.id}/${angle}/${p.id}: ${q.p.id}`);
   }
  }
  assert.ok(j.pieces.some(p=>p.openingId===entry.id&&p.id.includes('raised-panel')));
 }
 for(const columns of [2,6]) {
  const m=generateCatalog('compact',1,{...settings,roomColumns:columns,roomRows:2});
  const entry=m.openings.find(o=>o.type==='door'&&!o.glazed&&o.level===0&&o.connects.includes('outside'));
  assert.equal(entry.width,1400);assert.equal(entry.height,2300);
 }
});

test('ground living terrace has flush tiled access, disjoint paving and guards on steep ground',()=>{
 for(const slope of [-20,0,20]) {
  const m=generateCatalog('compact',1,{...settings,slope}),r=m.livingPatio;
  assert.equal(r.x1-r.x0,4550);assert.equal(r.z1-r.z0,3000);
  const door=m.openings.find(o=>o.level===0&&o.glazed&&o.connects.includes('L0:living'));
  assert.ok(door.connects.includes('outside'));assert.equal(door.sill,0);assert.equal(door.width,2400);
  const slabs=m.parts.filter(p=>p.id.startsWith('yard-patio-slab'));
  assert.ok(Math.abs(slabs.reduce((s,p)=>s+p.size[0]*p.size[2],0)-13.65)<1e-7);
  for(const p of slabs)assert.ok(Math.abs(p.center[1]+p.size[1]/2-m.groundElevation/1000)<1e-7);
  const plan=frameFinishPlan(m).filter(b=>b.parts.some(p=>slabs.includes(p)));
  assert.ok(plan.some(b=>b.role==='terrace'));assert.ok(plan.every(b=>['terrace','interior'].includes(b.role)));
  const solids=m.parts.map(p=>({p,s:shape(p)})).sort((a,b)=>a.s.y0-b.s.y0);
  for(let i=0;i<solids.length;i++)for(let k=i+1;k<solids.length&&solids[k].s.y0<solids[i].s.y1-1e-6;k++)assert.ok(!overlaps(solids[i].s,solids[k].s),`${slope}: ${solids[i].p.id}/${solids[k].p.id}`);
  if(slope)assert.ok(m.parts.some(p=>p.id.startsWith('yard-rail')&&Math.abs(p.center[2]-(r.z1-m.depth/2)/1000)<.03));
 }
 const plain=generateCatalog('compact',1,{...settings,yard:false});
 assert.equal(plain.livingPatio,undefined);assert.ok(!plain.openings.some(o=>o.level===0&&o.glazed));
});
