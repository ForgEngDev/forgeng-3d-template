import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateSuperTall,towerLengths} from '../src/scene/superTallData.ts';
import {partMatrix} from '../src/scene/buildingData.ts';
import {leafMatrix,visiblePaneSlice} from '../src/scene/joineryData.ts';
import {DEFAULT_GROUPS} from '../src/scene/houseData.ts';
import {prismGeometry} from '../src/scene/shapes.ts';
import {subtractPolygon,signedArea} from '../src/scene/polygonData.ts';
const settings=(floors=80)=>({family:'supertall',floors,basement:true,slope:0,clearance:350,yard:true});
const polygon=(m,points=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]])=>({y0:m[13]-m[5]/2,y1:m[13]+m[5]/2,points:points.map(([x,z])=>[m[12]+m[0]*x+m[8]*z,m[14]+m[2]*x+m[10]*z])});
function hit(a,b){
 if(Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)<.0001)return false;
 for(const p of [a.points,b.points])for(let i=0;i<p.length;i++){
  const u=p[i],v=p[(i+1)%p.length],nx=v[1]-u[1],nz=u[0]-v[0],len=Math.hypot(nx,nz);
  const aa=a.points.map(q=>(q[0]*nx+q[1]*nz)/len),bb=b.points.map(q=>(q[0]*nx+q[1]*nz)/len);
  if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<.0001)return false;
 }return true;
}
const solid=p=>({...polygon(partMatrix(p,0),p.shape==='triFloor'?[[-1/3,-1/3],[2/3,-1/3],[-1/3,2/3]]:undefined),id:p.id});

test('supertall: limits, deterministic setbacks, connected floors and GPU capacities',()=>{
 for(const preset of ['compact','family','large'])for(const floors of [80,180])for(const seed of [0,1,2]){
  const m=generateSuperTall(preset,seed,settings(floors));
  assert.equal(m.storeys.length,floors+1);assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length);
  for(const p of m.parts){assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0));assert.ok(p.center.every(Number.isFinite));}
  for(const [kind,items] of Object.entries(Object.groupBy(m.parts,p=>p.kind)))assert.ok(items.length<=30000,`${kind} capacity: ${items.length}`);
  assert.ok(m.customJoinery.pieces.filter(p=>p.kind==='glass').length<1800);
  for(let i=1;i<m.tiers.length;i++)assert.ok(m.tiers[i].lengths.every((v,j)=>v<=m.tiers[i-1].lengths[j]));
  assert.equal(m.tiers.at(-1).lengths[0],10800);assert.ok(m.tiers.length>20);
  const graph=new Map();for(const [a,b] of m.circulation){if(!graph.has(a))graph.set(a,[]);if(!graph.has(b))graph.set(b,[]);graph.get(a).push(b);graph.get(b).push(a);}
  const queue=['outside'],seen=new Set(queue);for(const a of queue)for(const b of graph.get(a)||[])if(!seen.has(b)){seen.add(b);queue.push(b);}
  for(const r of m.rooms){assert.ok(seen.has(r.id),r.id);assert.ok(r.area>0);assert.ok(r.polygon.length>=4);}
 }
 assert.deepEqual(towerLengths(160,100,40800,2),towerLengths(160,100,40800,2));
 assert.throws(()=>generateSuperTall('family',0,settings(181)));assert.throws(()=>generateSuperTall('family',0,settings(79)));
});

test('supertall: rotated wing frame and partitions do not intersect; stair openings stay clear',()=>{
 const m=generateSuperTall('large',2,settings());
 for(const n of [0,24,79]){
  const wing=m.parts.filter(p=>p.level===n&&p.id.startsWith(`L${n}:W0`)&&!p.shape).map(solid);
  for(let i=0;i<wing.length;i++)for(let j=i+1;j<wing.length;j++)assert.ok(!hit(wing[i],wing[j]),`${wing[i].id} intersects ${wing[j].id}`);
  if(n===0)continue;
  const R=13,ap=R*Math.sqrt(3)/2,y=.35+n*4,hole=polygon(new Float32Array([4.28,0,0,0,0,.3,0,0,0,0,2.4,0,ap+3.14,y-.15,-R/2+2.25,1]));
  for(const p of m.parts.filter(p=>p.level===n&&p.id.startsWith(`L${n}:W0:deck`)&&['floor','beam','joint'].includes(p.kind)))assert.ok(!hit(hole,solid(p)),'blocked stairs: '+p.id);
 }
});

test('supertall: entrance and room doors swing clear of structure',()=>{
 const m=generateSuperTall('compact',1,settings());
 for(const n of [0,1,24,79]){
  const solids=m.parts.filter(p=>(p.level===n||p.level===undefined)&&!p.shape&&p.kind!=='terrain').map(solid);
  for(const o of m.customJoinery.openings.filter(o=>!o.fixed&&o.level===n))for(const leaf of o.leaves)for(const angle of [0,15,30,45,60,75,90]){
   const b=polygon(leafMatrix(leaf,angle*Math.PI/180,[leaf.width/2,leaf.height/2,0],[leaf.width,leaf.height,leaf.thickness]));
   for(const p of solids)assert.ok(!hit(b,p),`${o.id} at ${angle} hits ${p.id}`);
  }
 }
});

test('convex plaza subtraction conserves area and produces disjoint pieces',()=>{
 const square=[[-10,-10],[10,-10],[10,10],[-10,10]],cut=[[-2,-2],[2,-2],[2,2],[-2,2]];
 const out=subtractPolygon(square,cut);assert.equal(out.reduce((s,p)=>s+Math.abs(signedArea(p)),0),384);
 const volumes=out.map(points=>({points,y0:0,y1:1}));
 for(let i=0;i<volumes.length;i++){assert.ok(!hit(volumes[i],{points:cut,y0:0,y1:1}));for(let j=i+1;j<volumes.length;j++)assert.ok(!hit(volumes[i],volumes[j]));}
});

test('supertall: chunked glazing clips to selected floors and storey groups',()=>{
 const m=generateSuperTall('family',0,settings());
 for(const n of [0,1,24,79]){
  const d=m.customJoinery.openings.find(o=>o.id.startsWith('glass:hub1:')&&o.levelRange[0]<=n&&o.levelRange[1]>=n),leaf=d.leaves[0],p=m.customJoinery.pieces.find(p=>p.openingId===d.id);
  const slice=visiblePaneSlice(d,leaf,p,n,DEFAULT_GROUPS),matrix=leafMatrix(leaf,0,slice.local,slice.size);
  assert.ok(Math.abs(matrix[13]-matrix[5]/2-(.35+n*4+.03))<.0001);
  assert.ok(Math.abs(slice.size[1]-3.94)<.0001);
 }
 const d=m.customJoinery.openings.find(o=>o.id==='glass:hub1:0'),leaf=d.leaves[0],p=m.customJoinery.pieces.find(p=>p.openingId===d.id);
 assert.equal(visiblePaneSlice(d,leaf,p,80,DEFAULT_GROUPS),null);
 assert.equal(visiblePaneSlice(d,leaf,p,null,{...DEFAULT_GROUPS,ground:false,upper:false}),null);
 assert.ok(Math.abs(visiblePaneSlice(d,leaf,p,null,{...DEFAULT_GROUPS,upper:false}).size[1]-3.94)<1e-8);
 assert.equal(visiblePaneSlice(d,leaf,p,0,{...DEFAULT_GROUPS,ground:false}),null);
});

test('supertall: mitred shaft walls are disjoint and roots reach below sloped terrain',()=>{
 for(const basement of [true,false])for(const slope of [-20,0,20]){
  const m=generateSuperTall('compact',0,{...settings(),slope,basement});
  assert.ok(m.minY<m.terrainMin);
  const walls=m.parts.filter(p=>p.id.startsWith('L0:shaft')).map(solid);
  for(let i=0;i<walls.length;i++)for(let j=i+1;j<walls.length;j++)assert.ok(!hit(walls[i],walls[j]),`${walls[i].id} intersects ${walls[j].id}`);
  for(const wing of [0,1,2]){
   const threshold=m.parts.find(p=>p.id===`entry:landing${wing}`);
   const support=m.parts.find(p=>p.id===(basement?`L-1:W${wing}:retaining-tip`:`root:edge-tip${wing}`));
   assert.ok(!hit(solid(threshold),solid(support)));
  }
 }
});

test('hexagonal slabs, crown and triangular plaza meshes have non-degenerate consistent faces',()=>{
 for(const shape of ['hexRing','hexSolid','hexTaper','triFloor']){
  const g=prismGeometry(shape);assert.ok(g.positions.every(Number.isFinite));
  for(let i=0;i<g.indices.length;i+=3){
   const [a,b,c]=g.indices.slice(i,i+3).map(j=>g.positions.slice(j*3,j*3+3)),u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],normal=g.normals.slice(g.indices[i]*3,g.indices[i]*3+3);
   assert.ok(Math.hypot(...n)>1e-8);assert.ok(n.reduce((s,v,k)=>s+v*normal[k],0)>0,shape+' winding');
  }
 }
});
