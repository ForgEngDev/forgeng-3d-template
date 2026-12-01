import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {frameFinishPlan,FrameFinishRenderer,isFinishedPart,isYardSurface} from '../src/scene/frameFinish.ts';
import {textureRole,exteriorWalls} from '../src/scene/textures.ts';
import {partMatrix,isPartVisible,DEFAULT_LAYERS} from '../src/scene/buildingData.ts';
import {DEFAULT_GROUPS} from '../src/scene/houseData.ts';
import {surface,rgb,joinerySurface} from '../src/scene/materials.ts';
import {addExteriorThresholds} from '../src/scene/thresholds.ts';
import {shape,overlaps} from './geometry-helpers.mjs';
const settings={family:'house',roomColumns:-1,floors:2,basement:true,attic:false,yard:true,slope:0,clearance:350};

test('actual building refresh submits every static part to exactly one renderer',()=>{
 const source=readFileSync(new URL('../src/scene/building.ts',import.meta.url),'utf8');
 const skipped=JSON.parse('['+source.match(/if\((\[[^\]]+\])\.includes\(kind\)\)continue/)[1].slice(1,-1)+']');
 const method=source.slice(source.indexOf('  refresh(): void {'),source.indexOf('  refreshJoinery():void {')).replace('refresh(): void','refresh()');
 const m=generateCatalog('compact',1,settings),counts=new Map(m.parts.map(p=>[p.id,0])),exterior=exteriorWalls(m);
 const context={isFinishedPart,exteriorWalls,textureRole,isPartVisible,partMatrix,surface,rgb,joinerySurface,applySurface:()=>{},
  setInstance:(mesh,i,matrix)=>{const p=mesh.parts.find(p=>JSON.stringify(Array.from(partMatrix(p,0)))===JSON.stringify(Array.from(matrix)));assert.ok(p);counts.set(p.id,counts.get(p.id)+1);}};
 const Refresh=vm.runInNewContext(`(class {${method}})`,context),b=new Refresh(),meshes=new Map();
 for(const p of m.parts.filter(p=>!skipped.includes(p.kind))){const role=p.kind==='frame'?textureRole(p,exterior):undefined,key=p.kind+':'+p.shape+':'+role;
  if(!meshes.has(key))meshes.set(key,{kind:p.kind,shape:p.shape,role,mesh:{parts:[],setInstanceCount:()=>{}}});meshes.get(key).mesh.parts.push(p);}
 Object.assign(b,{model:m,parts:m.parts,proxyModel:m,proxyCache:[],proxy:{render:()=>{},count:0},lod:0,canSimplify:false,
  frameFinish:{count:0,render:visible=>{for(const p of visible)counts.set(p.id,counts.get(p.id)+1);}},meshes,
  isLevelVisible:()=>true,walkingLevel:null,mode:'complete',layers:DEFAULT_LAYERS,groups:DEFAULT_GROUPS,soilSection:false,
  finish:'warm',joineryMaterial:'plastic',separation:0,textures:{active:()=>false,apply:()=>{}},refreshJoinery:()=>{}});
 b.refresh();for(const [id,count] of counts)assert.equal(count,1,id);
});

test('yard surfaces share continuous tile finish and thresholds replace floor volume without overlaps',()=>{
 const m=generateCatalog('compact',1,settings),plan=frameFinishPlan(m);
 for(const p of m.parts.filter(isYardSurface))assert.ok(plan.some(b=>b.role==='terrace'&&b.parts.includes(p)),p.id);
 const thresholds=m.parts.filter(p=>p.id.startsWith('threshold:'));
 assert.equal(thresholds.length,m.openings.filter(o=>o.type==='door'&&m.walls.find(w=>w.id===o.wallId).exterior).length);
 for(const p of thresholds){const o=m.openings.find(o=>o.id===p.openingId);assert.ok(Math.abs(p.center[1]+p.size[1]/2-o.baseY)<1e-8);assert.equal(textureRole(p,exteriorWalls(m)),'joinery');
  for(const q of m.parts)if(p!==q)assert.ok(!overlaps(shape(p),shape(q)),p.id+' / '+q.id);}
 const fixture={width:2000,depth:2000,groundElevation:0,parts:[{id:'beam',kind:'beam',variant:0,size:[2,.35,.35],center:[0,-.175,1]}],
  walls:[{id:'w',exterior:true,axis:'x',at:2000,thickness:350}],openings:[{id:'o',wallId:'w',type:'door',offset:500,width:1000,sill:0,baseY:0,level:0}]};
 const volume=ps=>ps.reduce((s,p)=>s+p.size.reduce((a,b)=>a*b,1),0),before=volume(fixture.parts);
 addExteriorThresholds(fixture);assert.ok(Math.abs(volume(fixture.parts)-before)<1e-10);
});

test('frame contacts are hidden assembled, restored exploded, and share plastic/wood with thresholds',async()=>{
 const m=generateCatalog('compact',1,settings),renderer=new FrameFinishRenderer(),meshes=[];
 const scene={add:{instancedMesh:()=>({name:()=>({build:async()=>{const calls={};const mesh={calls,count:0,setInstanceCount:n=>mesh.count=n,setInstanceMatrix:()=>{},setInstanceColor:()=>{},destroy:()=>{},
   getMaterial:()=>new Proxy({},{get:(_,key)=>(...v)=>calls[key]=v})};meshes.push(mesh);return mesh;}})})}};
 renderer.initialize(scene);const plan=await renderer.prepare(m,()=>true);renderer.commit(plan);
 assert.ok(plan.some(b=>b.contactOnly&&b.parts.some(p=>p.kind==='frame')));
 const textures={active:()=>false,apply:(mesh,role,on)=>Object.assign(mesh,{role,on})};
 for(const material of ['plastic','wood']){
  renderer.render(new Set(m.parts),'warm',textures,0,material);
  plan.forEach((b,i)=>{if(b.contactOnly)assert.equal(meshes[i].count,0);if(b.role==='joinery'&&!b.contactOnly){assert.equal(meshes[i].on,material==='wood');assert.equal(meshes[i].calls.setMetallic[0],0);}});
  renderer.render(new Set(m.parts),'warm',textures,.1,material);
  plan.forEach((b,i)=>assert.ok(meshes[i].count>0,b.key));
 }
});
