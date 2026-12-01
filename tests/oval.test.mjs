import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {partSolids,CollisionWorld,Walker,spawnPoint,heightAt} from '../src/scene/physics.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {leafMatrix} from '../src/scene/joineryData.ts';
import {matrixSolid} from '../src/scene/physics.ts';
import {FAMILIES,isCivic} from '../src/scene/families.ts';
import {prepareLifts,LiftController} from '../src/scene/lifts.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {exportGLB} from '../src/scene/exporter.ts';
import {proxyParts} from '../src/scene/lod.ts';
import validator from 'gltf-validator';
const config={family:'assembly',floors:2,basement:false,basementFloors:0,slope:0,clearance:350,form:'oval',yard:true};
const bound=s=>({...s,x0:Math.min(...s.points.map(p=>p[0])),x1:Math.max(...s.points.map(p=>p[0])),z0:Math.min(...s.points.map(p=>p[1])),z1:Math.max(...s.points.map(p=>p[1]))});
function hit(a,b){
 if(Math.min(a.top,b.top)-Math.max(a.bottom,b.bottom)<.0001||Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)<.0001||Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)<.0001)return false;
 for(const poly of [a.points,b.points])for(let i=0;i<poly.length;i++){
  const u=poly[i],v=poly[(i+1)%poly.length],n=[v[1]-u[1],u[0]-v[0]],len=Math.hypot(...n);if(len<1e-9)continue;
  const aa=a.points.map(p=>(p[0]*n[0]+p[1]*n[1])/len),bb=b.points.map(p=>(p[0]*n[0]+p[1]*n[1])/len);
  if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<.0001)return false;
 }return true;
}
test('oval and circular institutions have connected occupied sectors, continuous decks and disjoint solids',()=>{
 for(const form of ['oval','rotunda'])for(const seed of [4,5]) {
  const m=generateCatalog('compact',seed,{...config,form,basementFloors:1});
  assert.equal(m.storeys.length,3);assert.equal(m.rooms.length,51);
  assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length);
  const seen=new Set(['outside']);for(let i=0;i<m.rooms.length;i++)for(const [a,b] of m.circulation){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}
  for(const r of m.rooms)assert.ok(seen.has(r.id)&&r.area>0,r.id);
  assert.equal(m.customJoinery.openings.filter(o=>o.type==='door'&&o.exterior).length,seed%2?2:4);
  const solids=m.parts.filter(p=>p.kind!=='terrain').flatMap(partSolids).map(bound).sort((a,b)=>a.bottom-b.bottom);
  for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length&&solids[j].bottom<solids[i].top-.0001;j++)assert.ok(!hit(solids[i],solids[j]),solids[i].id+' / '+solids[j].id);
  for(const o of m.customJoinery.openings)for(const leaf of o.leaves)for(const angle of o.fixed?[0]:[0,30,60,90]){
   const s=bound(matrixSolid(leaf.id,leafMatrix(leaf,angle*Math.PI/180,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness])));
   for(const p of solids)assert.ok(!hit(s,p),leaf.id+' at '+angle+' / '+p.id);
  }
 }
});
test('curved profiles respect limits, capacities, seeded selection and circular LOD silhouettes',()=>{
 for(const f of FAMILIES.filter(f=>isCivic(f.id)))for(const form of ['oval','rotunda']){
  const m=generateCatalog('large',5,{...config,family:f.id,floors:f.max,basementFloors:f.belowMax,form,slope:-20});
  for(const p of m.parts)assert.ok(p.size.every(n=>n>0&&Number.isFinite(n)),p.id);
  for(const ps of Object.values(Object.groupBy(m.parts,p=>p.kind)))assert.ok(ps.length<30000);
  assert.ok(m.customJoinery.pieces.filter(p=>p.kind==='glass').length<1800);
  assert.equal(prepareLifts(m)[0].first,-f.belowMax);
  const lod=proxyParts(m);assert.ok(lod.length<m.parts.length/10);assert.ok(lod.some(p=>p.shape==='triFloor'));for(const p of m.parts.filter(p=>p.id.startsWith('oval:roof:')))assert.ok(lod.some(q=>q.id===p.id));
 }
 assert.equal(generateCatalog('compact',4,{...config,form:'auto'}).settings.form,'oval');
 assert.equal(generateCatalog('compact',5,{...config,form:'auto'}).settings.form,'rotunda');
 assert.deepEqual(generateCatalog('compact',4,config),generateCatalog('compact',4,config));
 assert.throws(()=>generateCatalog('compact',4,{...config,family:'house'}));
});
test('curved floor supports a walker; sloped triangular soil agrees with rendered transforms',()=>{
 const m=generateCatalog('compact',4,{...config,slope:20}),w=new Walker(new CollisionWorld(m.parts));
 w.spawn(spawnPoint(m));for(let i=0;i<120;i++)w.update(1/60,0,0,false);
 assert.ok(Math.abs(w.position[1]-m.groundElevation/1000)<.03);
 const stair=m.parts.filter(p=>p.id.startsWith('oval:L0:stair:')).sort((a,b)=>(a.center[1]+a.size[1]/2)-(b.center[1]+b.size[1]/2));
 w.spawn([stair[0].center[0],stair[0].center[1]+stair[0].size[1]/2,stair[0].center[2]]);
 for(const p of stair.slice(1)){
  const n=Math.ceil(Math.hypot(p.center[0]-w.position[0],p.center[2]-w.position[2])/.025);
  for(let i=0;i<n;i++){const dx=p.center[0]-w.position[0],dz=p.center[2]-w.position[2],d=Math.hypot(dx,dz);w.update(1/60,d?dx/d*Math.min(.025,d):0,d?dz/d*Math.min(.025,d):0,false);}
 }assert.ok(w.position[1]>stair.at(-1).center[1]-.2,'generated stair is traversable');
 for(const p of m.parts.filter(p=>p.kind==='terrain')){
  const matrix=partMatrix(p,0),s=partSolids(p)[0];
  for(const [x,z] of s.points)assert.ok(Math.abs(heightAt(s,x,z)+.2*x+.02)<.0001,p.id);
  assert.ok(Number.isFinite(matrix[9]));
 }
});
test('oval GLB retains curved wall meshes and operable entrances without validation errors',async()=>{
 const m=generateCatalog('compact',5,config),j=m.customJoinery,lifts=new LiftController(prepareLifts(m));
 const bytes=exportGLB(m,j,new OpeningController(j.openings),lifts,'warm');
 const report=await validator.validateBytes(bytes,{maxIssues:20});assert.equal(report.issues.numErrors,0,JSON.stringify(report.issues.messages));
});

test('curved architectural styles have distinct crowns without intersecting colonnades',()=>{
 const signatures=new Set();
 for(const style of ['classical','palatial','courtyard','fortress','expressive','campus']){
  const m=generateCatalog('compact',4,{...config,floors:1,institutionStyle:style});
  signatures.add(JSON.stringify(m.parts.filter(p=>p.id.startsWith('oval:roof:')).map(p=>[p.id,p.shape,p.size])));
  const solids=m.parts.filter(p=>p.kind!=='terrain').flatMap(partSolids).map(bound).sort((a,b)=>a.bottom-b.bottom);
  for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length&&solids[j].bottom<solids[i].top-.0001;j++)assert.ok(!hit(solids[i],solids[j]),style+': '+solids[i].id+' / '+solids[j].id);
 }assert.equal(signatures.size,6);
});
