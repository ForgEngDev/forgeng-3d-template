import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {generateJoinery} from '../src/scene/joineryData.ts';
import {architecturalGeometry} from '../src/scene/architecturalGeometry.ts';
import {INSTITUTION_STYLES} from '../src/scene/families.ts';
import {proxyParts} from '../src/scene/lod.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const settings={family:'house',floors:3,basement:false,slope:0,clearance:350,yard:true,attic:true,form:'rectangle'};
function disjoint(m) {
 const parts=m.parts.map(p=>({p,s:shape(p)})).sort((a,b)=>a.s.y0-b.s.y0);
 for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length&&parts[j].s.y0<parts[i].s.y1-1e-6;j++)assert.ok(!overlaps(parts[i].s,parts[j].s),parts[i].p.id+' / '+parts[j].p.id);
}
test('6x2 and 6x4 houses have connected room grids and living-room terraces at every upper floor',()=>{
 for(const rows of [2,4])for(const seed of [1,7]) {
  const m=generateCatalog('family',seed,{...settings,roomColumns:6,roomRows:rows}),j=generateJoinery(m);
  for(let level=0;level<3;level++)assert.equal(m.rooms.filter(r=>r.id.startsWith(`L${level}:`)&&!r.corridor).length,6*rows);
  assert.deepEqual(m.balconies.map(b=>b.level),[1,2]);
  for(const b of m.balconies) {
   const door=m.openings.find(o=>o.connects.includes(`balcony:L${b.level}`));
   assert.ok(door.glazed);assert.equal(door.width,2400);assert.ok(door.connects.includes(`L${b.level}:living`));
   const opening=j.openings.find(o=>o.id===door.id);assert.equal(opening.leaves.length,2);assert.ok(!opening.fixed);
   assert.equal(j.pieces.filter(p=>p.openingId===door.id&&p.kind==='glass').length,2);
  }
  const seen=new Set(['outside']),edges=[...m.openings.filter(o=>o.type!=='window').map(o=>o.connects),...m.circulation];
  for(let i=0;i<m.rooms.length;i++)for(const [a,b] of edges){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}
  for(const r of m.rooms)assert.ok(seen.has(r.id),r.id);
  disjoint(m);
 }
});
test('seeded room counts and dimensions vary, explicit counts remain reproducible',()=>{
 const models=Array.from({length:8},(_,seed)=>generateCatalog('family',seed,settings));
 assert.equal(new Set(models.map(m=>`${m.settings.roomColumns}x${m.settings.roomRows}`)).size,8);
 const fixed={...settings,roomColumns:6,roomRows:4};
 assert.deepEqual(generateCatalog('family',11,fixed),generateCatalog('family',11,fixed));
 assert.notDeepEqual(generateCatalog('family',11,fixed).axesX,generateCatalog('family',12,fixed).axesX);
 assert.ok(generateCatalog('large',11,fixed).width>generateCatalog('compact',11,fixed).width);
});
test('institution styles change the actual silhouette, preserve their LOD crowns and avoid intersections',()=>{
 const signatures=new Set();
 for(const style of INSTITUTION_STYLES.filter(s=>s.id!=='auto')) {
  const m=generateCatalog('compact',3,{...settings,family:'assembly',attic:false,form:'auto',institutionStyle:style.id});
  assert.ok(m.width>40000);assert.ok(m.parts.some(p=>p.id==='institution:portico:pediment'||p.id==='institution:entry:canopy'));
  const crown=m.parts.filter(p=>p.id.startsWith('institution:')&&p.group==='roof');
  signatures.add(JSON.stringify(crown.map(p=>[p.id,p.size,p.shape])));
  const lod=proxyParts(m);for(const p of crown)assert.ok(lod.some(q=>q.id===p.id));
  disjoint(m);
 }
 assert.equal(signatures.size,6);
});
test('architectural meshes are closed, nondegenerate and consistently wound',()=>{
 for(const name of ['roundColumn','dome','arch','vault']) {
  const g=architecturalGeometry(name),edges=new Map();
  const point=i=>g.positions.slice(i*3,i*3+3),key=p=>p.map(v=>Math.round(v*1e7)).join(',');
  for(let i=0;i<g.indices.length;i+=3) {
   const ids=g.indices.slice(i,i+3),p=ids.map(point),a=p[1].map((v,j)=>v-p[0][j]),b=p[2].map((v,j)=>v-p[0][j]);
   const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
   assert.ok(Math.hypot(...n)>1e-9,name);assert.ok(n.reduce((s,v,j)=>s+v*g.normals[ids[0]*3+j],0)>0,name);
   for(let j=0;j<3;j++){const a=key(p[j]),b=key(p[(j+1)%3]),k=[a,b].sort().join('/'),v=edges.get(k)||[0,0];v[0]++;v[1]+=a<b?1:-1;edges.set(k,v);}
  }
  for(const [count,winding] of edges.values()){assert.equal(count,2,name);assert.equal(winding,0,name);}
 }
});
