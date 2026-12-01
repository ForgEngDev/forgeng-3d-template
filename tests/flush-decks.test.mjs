import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {FAMILIES} from '../src/scene/families.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
const close=(a,b)=>Math.abs(a-b)<1e-6;
const top=p=>p.center[1]+p.size[1]/2,bottom=p=>p.center[1]-p.size[1]/2;
test('structural slab profiles match beam depth across building families',()=>{
 for(const f of FAMILIES){
  assert.equal(f.slab,f.frame,f.id);
  const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:f.id,floors:f.min,attic:false,basement:f.belowMin>0,basementFloors:f.belowMin,slope:0,roomColumns:-1,form:'rectangle'});
  assert.equal(m.profile.slab,m.profile.frame,f.id);
  for(const p of m.parts.filter(p=>p.kind==='floor'&&p.group!=='terrace'&&/deck|panel-base|floor-base|wing:.*:floor/.test(p.id)))assert.ok(close(p.size[1],f.frame/1000),f.id+': '+p.id);
 }
});
test('house floor and ceiling infills meet adjacent beams on both faces, including basement and loft',()=>{
 for(const attic of [false,true])for(const floors of [1,2,3])for(const form of ['rectangle','l','u']){
  const m=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors,attic,slope:0,roomColumns:-1,form});
  const panels=m.parts.filter(p=>['floor','ceiling'].includes(p.kind)&&p.group!=='terrace');
  let checked=0;
  for(const p of panels){
   const peers=m.parts.filter(b=>b.kind==='beam'&&!b.shearYx&&close(top(b),top(p))&&[0,2].some((axis,i)=>{
    const other=[2,0][i];return close(Math.abs(b.center[axis]-p.center[axis]),(b.size[axis]+p.size[axis])/2)&&Math.abs(b.center[other]-p.center[other])<(b.size[other]+p.size[other])/2-1e-6;
   }));
   for(const b of peers){
    // A flush threshold replaces only the top 12 mm; the beam remains below
    // its narrow side fragments as a single structural assembly.
    const base=b.id.split(':sill-cut-')[0],siblings=m.parts.filter(q=>q.kind==='beam'&&q.id.split(':sill-cut-')[0]===base);
    assert.ok(close(bottom(p),Math.min(...siblings.map(bottom))),`${p.id} / ${b.id}`);checked++;
   }
  }
  assert.ok(checked>12,`${floors}/${attic}/${form}: checked ${checked} connections`);
 }
});
