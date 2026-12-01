import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {frameFinishPlan} from '../src/scene/frameFinish.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const settings={...DEFAULT_SITE,family:'house',floors:2,attic:false,slope:0,roomColumns:-1,roomRows:2};
test('compact house retains connected bedroom balcony and disjoint exterior details across wings and floors',()=>{
 for(const floors of [1,2,3])for(const form of ['rectangle','l','u']){
  const m=generateCatalog('compact',1,{...settings,floors,form});
  assert.equal(m.width,9000);assert.equal(m.depth,7200);assert.equal(m.balconies.length,floors-1);
  assert.ok(m.parts.some(p=>p.id==='entry:canopy'));
  assert.ok(m.parts.some(p=>p.id.startsWith('ridge:')));
  assert.equal(m.parts.filter(p=>p.id.startsWith('sill:')).length,m.openings.filter(o=>o.type==='window').length);
  for(const b of m.balconies)assert.ok(m.openings.some(o=>o.glazed&&o.connects.includes(`balcony:L${b.level}`)&&o.connects.includes(`L${b.level}:living`)));
  const s=m.parts.map(p=>({p,s:shape(p)})).sort((a,b)=>a.s.y0-b.s.y0);
  for(let i=0;i<s.length;i++)for(let j=i+1;j<s.length&&s[j].s.y0<s[i].s.y1-1e-6;j++)assert.ok(!overlaps(s[i].s,s[j].s),`${floors}/${form}: ${s[i].p.id} / ${s[j].p.id}`);
  if(form!=='rectangle'){
   const membrane=m.parts.filter(p=>p.roofFinish==='membrane'&&p.id.startsWith('wing:'));
   assert.ok(membrane.some(p=>p.shearYx===.02));
   assert.ok(m.parts.some(p=>p.id.endsWith(':wall-flashing')));
   for(const batch of frameFinishPlan(m).filter(b=>b.parts.some(p=>membrane.includes(p))))assert.notEqual(batch.role,'roof');
  }
 }
});
test('large explicit and random layouts remain available beside compact mode',()=>{
 for(const rows of [2,4]){
  const m=generateCatalog('compact',1,{...settings,roomColumns:6,roomRows:rows});
  assert.ok(m.width>20000);assert.equal(m.rooms.filter(r=>r.id.startsWith('L0:')&&!r.corridor).length,6*rows);
 }
 assert.ok(generateCatalog('compact',3,{...settings,roomColumns:0,roomRows:0}).width>9000);
});
