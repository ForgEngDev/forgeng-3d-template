import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {interiorFloorZones,floorPolygons,interiorLampPlan,roomFloor} from '../src/scene/interiorData.ts';
import {frameFinishPlan} from '../src/scene/frameFinish.ts';
const settings={...DEFAULT_SITE,family:'house',floors:2,roomColumns:-1,attic:false,slope:0};
test('compact circulation gives priority to the living room and all occupied rooms stay reachable',()=>{
 for(const preset of ['compact','family','large'])for(const seed of [1,7,18]) {
  const m=generateCatalog(preset,seed,settings),r=id=>m.rooms.find(r=>r.id==='L0:'+id);
  assert.ok(r('living').area>25);assert.ok(r('bathroom').area<8);assert.ok(r('hall').area<r('living').area/3);
  const seen=new Set(['outside']),edges=[...m.openings.filter(o=>o.type!=='window').map(o=>o.connects),...m.circulation];
  for(let i=0;i<m.rooms.length;i++)for(const [a,b] of edges){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}
  for(const r of m.rooms)assert.ok(seen.has(r.id),r.id);
  assert.ok(m.parts.some(p=>p.id.startsWith('B:handrail-out-rail')));
  assert.ok(m.parts.some(p=>p.id.startsWith('handrail-return-rail')));
 }
});
test('room floor clipping preserves area and assigns both wet and utility surfaces',()=>{
 const m=generateCatalog('compact',1,settings),zones=interiorFloorZones(m),plan=frameFinishPlan(m);
 const bath=m.rooms.find(r=>r.id==='L0:bathroom'),technical=m.rooms.find(r=>r.id==='B:study');
 assert.equal(roomFloor(bath),'wetFloor');assert.equal(roomFloor(technical),'utilityFloor');
 for(const role of ['floor','wetFloor','utilityFloor'])assert.ok(plan.some(b=>b.role===role));
 const tri=[[-4,.35,-3],[4,.35,-3],[4,.35,3]],pieces=floorPolygons(tri,zones.filter(z=>z.y===.35));
 const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[2]-b[0]*a[2];},0))/2;
 assert.ok(Math.abs(pieces.reduce((s,p)=>s+area(p.poly),0)-area(tri))<1e-8);
 for(const p of pieces.filter(p=>p.role==='wetFloor'))for(const v of p.poly){const z=zones.find(z=>z.y===.35&&z.role==='wetFloor');assert.ok(v[0]>=z.x0-1e-8&&v[0]<=z.x1+1e-8&&v[2]>=z.z0-1e-8&&v[2]<=z.z1+1e-8);}
});
test('ceiling fixtures have fixed room positions and avoid the stair void',()=>{
 const m=generateCatalog('compact',1,settings),lamps=interiorLampPlan(m);
 assert.equal(lamps.length,m.rooms.length);assert.deepEqual(lamps,interiorLampPlan(m));
 for(const l of lamps){const r=m.rooms.find(r=>r.id===l.id),x=l.position[0]*1000+m.width/2,z=l.position[2]*1000+m.depth/2;
  assert.ok(x>r.clear.x0&&x<r.clear.x1&&z>r.clear.z0&&z<r.clear.z1);
  if(l.id.endsWith(':foyer')){const h=m.stairOpening;assert.ok(x<h.x0||x>h.x1||z<h.z0||z>h.z1);}
  assert.ok(l.range>2.65&&l.intensity>0);
 }
});
