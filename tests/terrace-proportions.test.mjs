import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {proxyParts} from '../src/scene/lod.ts';

test('house balconies follow room bays, scale their depth and keep level access at every storey',()=>{
 for(const [preset,width,depth] of [['compact',4550,1600],['family',5150,1800],['large',5750,1900]]) {
  const m=generateCatalog(preset,1,{family:'house',floors:3,basement:false,slope:0,clearance:350,yard:true,attic:false,form:'rectangle',roomColumns:-1});
  assert.equal(m.balconies.length,2);
  for(const b of m.balconies) {
   const r=m.rooms.find(r=>r.id===`L${b.level}:living`),deck=m.parts.find(p=>p.id===`balcony:L${b.level}:deck`);
   const door=m.openings.find(o=>o.connects.includes(`balcony:L${b.level}`));
   assert.equal(b.rect.x1-b.rect.x0,width);assert.equal(b.rect.z1-b.rect.z0,depth);
   assert.equal(b.rect.x0,r.x0-m.profile.frame/2);assert.equal(b.rect.x1,r.x1+m.profile.frame/2);
   assert.ok(width>door.width+1000,'comfortable side clearance around the wide door');
   assert.ok(Math.abs(deck.center[1]+deck.size[1]/2-door.baseY)<1e-8,'step-free door threshold');
   for(const detail of [1,2]) {
    const proxy=proxyParts(m,detail).find(p=>p.id===`lod:balcony${b.level}:${b.rect.x0}`);
    assert.deepEqual(proxy.size,deck.size);assert.deepEqual(proxy.center,deck.center);
   }
  }
 }
});
