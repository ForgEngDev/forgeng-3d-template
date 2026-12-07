import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {familyProfile,FAMILIES} from '../src/scene/families.ts';
import {isArchitecturalFamily} from '../src/scene/architecturalFamilies.ts';
import {generateJoinery} from '../src/scene/joineryData.ts';
import {prepareLifts} from '../src/scene/lifts.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const config=(family,extra={})=>({family,floors:familyProfile(family).floors,basement:false,basementFloors:0,slope:10,clearance:350,yard:true,attic:false,...extra});
function valid(m,geometry=true) {
  assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length,'duplicate part IDs');
  assert.equal(new Set(m.rooms.map(p=>p.id)).size,m.rooms.length,'duplicate room IDs');
  for(const p of m.parts){assert.ok(p.center.every(Number.isFinite),p.id);assert.ok(p.size.every(v=>v>0&&Number.isFinite(v)),p.id);}
  const edges=[...m.openings.filter(o=>o.type!=='window').map(o=>o.connects),...m.circulation],seen=new Set(['outside']);
  for(let n=0;n<m.rooms.length;n++)for(const [a,b] of edges){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}
  for(const r of m.rooms)assert.ok(seen.has(r.id),'unreachable '+r.id);
  const j=generateJoinery(m);assert.ok(j.openings.length>0);
  if(geometry){
    const solids=m.parts.map(p=>({p,s:shape(p)})).sort((a,b)=>a.s.y0-b.s.y0);
    for(let i=0;i<solids.length;i++){
      const si=solids[i].s;
      for(let k=i+1;k<solids.length&&solids[k].s.y0<si.y1-1e-6;k++){
        const sk=solids[k].s;
        if(si.x1<=sk.x0+1e-7||sk.x1<=si.x0+1e-7||si.z1<=sk.z0+1e-7||sk.z1<=si.z0+1e-7)continue;
        assert.ok(!overlaps(si,sk),solids[i].p.id+' / '+solids[k].p.id);
      }
    }
  }
}
for(const family of ['house','logCabin','hut','rural'])test(family+': floor counts, optional loft, wings and roots',()=>{
  const f=familyProfile(family);
  for(const preset of ["compact","family","large"])for(const seed of [0,2])for(const floors of new Set([f.min,f.max]))for(const attic of [false,true])for(const form of ['rectangle','l','u']){
    const m=generateCatalog(preset,seed,config(family,{floors,attic,form,basementFloors:f.belowMax}));
    assert.equal(m.storeys.length,floors+f.belowMax+(attic?1:0));
    assert.equal(m.parts.some(p=>p.group==='attic'),attic);
    assert.ok(m.parts.some(p=>p.kind==='roofing'));
    valid(m);
  }
});
for(const family of ['residential','office','tower','hotel','theater','opera','assembly'])test(family+': irregular plans, setbacks and multiple basements',()=>{
  const f=familyProfile(family);
  for(const form of ['l','u','wide','stepped']) {
    const m=generateCatalog('family',2,config(family,{floors:f.min,form,basementFloors:f.belowMax}));
    assert.equal(m.storeys.length,f.min+f.belowMax);valid(m);
    const lifts=prepareLifts(m);for(const lift of lifts)assert.equal(lift.first,-f.belowMax);
    assert.ok(m.openings.filter(o=>o.level===0&&o.type==='door'&&o.connects.includes('outside')).length>=2);
  }
});
test('profiles reject both upper and lower floor limits; all variants are deterministic',()=>{
  for(const f of FAMILIES){
    assert.throws(()=>generateCatalog('family',1,config(f.id,{floors:f.min-1})));
    assert.throws(()=>generateCatalog('family',1,config(f.id,{floors:f.max+1})));
    assert.throws(()=>generateCatalog('family',1,config(f.id,{basementFloors:f.belowMax+1})));
  }
  const a=generateCatalog('family',3,config('tower',{form:'auto'}));
  assert.deepEqual(a,generateCatalog('family',3,config('tower',{form:'auto'})));
});

test('maximum profiles fit renderer capacities, including basements and wide bases',()=>{
  for(const f of FAMILIES) {
    const form=isArchitecturalFamily(f.id)?'rectangle':'wide';
    const m=generateCatalog('large',4,config(f.id,{floors:f.max,basementFloors:f.belowMax,form}));
    for(const [kind,parts] of Object.entries(Object.groupBy(m.parts,p=>p.kind)))assert.ok(parts.length<=30000,f.id+' '+kind+' '+parts.length);
    const j=generateJoinery(m);assert.ok(j.pieces.filter(p=>p.kind==='glass').length<=3200,f.id+' glass capacity');
    if(f.id==='supertall'){assert.equal(m.storeys.length,f.max+f.belowMax);for(const lift of prepareLifts(m))assert.equal(lift.first,-f.belowMax);}
  }
});
