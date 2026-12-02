import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {proxyParts} from '../src/scene/lod.ts';
import {shape,overlaps} from './geometry-helpers.mjs';

function assertDisjoint(m) {
  const parts=m.parts.map(p=>({p,s:shape(p)})).sort((a,b)=>a.s.y0-b.s.y0);
  for(let i=0;i<parts.length;i++)
    for(let j=i+1;j<parts.length&&parts[j].s.y0<parts[i].s.y1-1e-6;j++)
      assert.ok(!overlaps(parts[i].s,parts[j].s),parts[i].p.id+' / '+parts[j].p.id);
}

test('glass skyscrapers generate deterministic ground-floor storefronts with exterior canopies and interior props',()=>{
  const base={family:'tower',floors:14,basement:false,slope:0,clearance:350,yard:true,attic:false};
  for(const form of ['rectangle','wide','stepped']) {
    const m=generateCatalog('compact',3,{...base,form});
    const sf=m.parts.filter(p=>p.id.startsWith('storefront:'));
    assert.ok(sf.length>20,`expected storefronts on tower/${form}`);
    assert.ok(sf.every(p=>p.level===0&&p.group==='ground'));
    assert.ok(sf.some(p=>p.id.includes(':aw-step0')));
    assert.ok(sf.some(p=>p.id.includes(':fascia-board')));
    assert.ok(sf.some(p=>p.id.includes(':blade-sign')));
    assert.ok(sf.some(p=>p.id.includes(':planter')));
    assert.ok(sf.some(p=>p.id.startsWith('storefront:prop:')));
    assertDisjoint(m);

    // LOD 1 keeps exterior canopy/fascia silhouette but drops interior props; LOD 2 drops all storefront parts.
    const lod1=proxyParts(m,1),lod2=proxyParts(m,2);
    assert.ok(lod1.some(p=>p.id.startsWith('storefront:')&&p.id.includes(':aw-step0')));
    assert.ok(!lod1.some(p=>p.id.startsWith('storefront:prop:')));
    assert.ok(!lod2.some(p=>p.id.startsWith('storefront:')));
  }

  // Deterministic and explicitly toggleable for API seeding.
  const a=generateCatalog('compact',7,{...base,form:'rectangle'});
  const b=generateCatalog('compact',7,{...base,form:'rectangle'});
  assert.deepEqual(a.parts.filter(p=>p.id.startsWith('storefront:')),b.parts.filter(p=>p.id.startsWith('storefront:')));

  const off=generateCatalog('compact',7,{...base,form:'rectangle',storefronts:false});
  assert.equal(off.parts.filter(p=>p.id.startsWith('storefront:')).length,0);
});

test('office, residential and hotel buildings support opt-in ground-floor storefronts without overlaps',()=>{
  for(const family of ['office','residential','hotel']) {
    const off=generateCatalog('compact',2,{family,floors:4,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle'});
    assert.equal(off.parts.filter(p=>p.id.startsWith('storefront:')).length,0);

    const on=generateCatalog('compact',2,{family,floors:4,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle',storefronts:true});
    const sf=on.parts.filter(p=>p.id.startsWith('storefront:'));
    assert.ok(sf.length>10,`expected opt-in storefronts on ${family}`);
    assertDisjoint(on);
  }
});

test('institutional facades include stepped cornices, corbels, keystones and wrought-iron French balconies without overlaps',()=>{
  for(const style of ['classical','palatial','courtyard','campus']) {
    const m=generateCatalog('compact',5,{family:'palace',floors:3,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle',institutionStyle:style});
    const inst=m.parts.filter(p=>p.id.startsWith('institution:'));
    assert.ok(inst.some(p=>p.id.includes(':crown-lip')),style);
    assert.ok(inst.some(p=>p.id.includes(':corbel')),style);
    assert.ok(inst.some(p=>p.id.includes(':sill-corbel')),style);
    assert.ok(inst.some(p=>p.id.includes(':quoin')),style);
    assert.ok(inst.some(p=>p.id.includes(':pediment')),style);
    assert.ok(inst.some(p=>p.id.includes(':balus-rail')),style);
    assert.ok(inst.some(p=>p.id.includes(':balc-top')),style);
    assert.ok(inst.some(p=>p.id.includes(':balc-medallion')),style);
    assertDisjoint(m);
  }
});

test('urban buildings and glass skyscrapers generate disjoint facade relief',()=>{
  const tower=generateCatalog('compact',3,{family:'tower',floors:14,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle'});
  assert.ok(tower.parts.some(p=>p.id.startsWith('urban-facade:')&&p.id.endsWith(':band')));
  assert.ok(tower.parts.some(p=>p.id.startsWith('urban-facade:')&&p.id.endsWith(':cornice')));
  assertDisjoint(tower);

  const res=generateCatalog('compact',2,{family:'residential',floors:4,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle'});
  assert.ok(res.parts.some(p=>p.id.startsWith('urban-facade:')&&p.id.endsWith(':cornice')));
  assert.ok(res.parts.some(p=>p.id.startsWith('urban-facade:')&&p.id.endsWith(':band')));
  assert.ok(res.parts.some(p=>p.id.startsWith('urban-facade:')&&p.id.endsWith(':fbalc-top')));
  assertDisjoint(res);
});
