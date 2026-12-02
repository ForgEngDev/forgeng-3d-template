import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {DEFAULT_GROUPS} from '../src/scene/houseData.ts';
import {generateJoinery,leafMatrix,visiblePaneSlice} from '../src/scene/joineryData.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {surface,rgb,joinerySurface} from '../src/scene/materials.ts';
import {proxyParts} from '../src/scene/lod.ts';
import {CURTAIN_WALL} from '../src/scene/curtainWall.ts';

const settings={...DEFAULT_SITE,family:'supertall',floors:80,slope:0};
const tower=generateCatalog('compact',1,settings);
const engine=readFileSync(new URL('../src/vendor/forgeng/core/forge-core.esm.js',import.meta.url),'utf8');
// Exercise the pinned runtime's real Transform/compose, not an assumed Euler convention.
const Transform=vm.runInNewContext(engine.slice(engine.indexOf('function $('),engine.indexOf('function Y('))+
 engine.slice(engine.indexOf('class X{'),engine.indexOf('const K=class'))+';X',{i:(o,k,v)=>o[k]=v});
const source=readFileSync(new URL('../src/scene/joineryRenderer.ts',import.meta.url),'utf8');
const Renderer=vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+';JoineryRenderer',{
 optimizeRendering:true,surface,rgb,joinerySurface,leafMatrix,visiblePaneSlice,CURTAIN_WALL,applySurface(){},setInstance(){},
});
const view={finish:'warm',mode:'complete',groups:DEFAULT_GROUPS,separation:0,enabled:true,glass:true,selected:'',level:null,joineryMaterial:'plastic',textures:{active:()=>false,apply(){}}};
function pane(){const material={calls:0,setAlbedo(...v){this.albedo=v;this.calls++;},setRoughness(v){this.roughness=v;},setMetallic(v){this.metallic=v;},setTransmission(v){this.transmission=v;},setIOR(v){this.ior=v;}};return {transform:new Transform,getMaterial:()=>material,material};}

test('actual glass transforms match leaf geometry for every Y wing, hub and animated house window',()=>{
 for(const model of [tower,generateCatalog('family',1,{...settings,family:'house',floors:2})]){
  const j=generateJoinery(model),controller=new OpeningController(j.openings),r=new Renderer;
  r.panes=j.pieces.filter(p=>p.kind==='glass').map(pane);
  for(const phase of [0,.37,1]){
   for(const d of j.openings)if(!d.fixed)controller.setAmount(d.id,phase);
   r.render(j.openings,j.pieces,controller,view);
   for(const [i,p] of j.pieces.filter(p=>p.kind==='glass').entries()){
    const d=j.openings.find(d=>d.id===p.openingId),leaf=d.leaves.find(l=>l.id===p.leafId),expected=leafMatrix(leaf,controller.getAngle(d.id),p.local,p.size),actual=r.panes[i].transform.getLocalMatrix();
    for(let k=0;k<16;k++)assert.ok(Math.abs(actual[k]-expected[k])<2e-5,`${d.id} matrix[${k}] at ${phase}: ${actual[k]} vs ${expected[k]}`);
   }
  }
 }
});

test('reused pane switches curtain glass back to house clear glass without per-frame material churn',()=>{
 const j=generateJoinery(tower),d=j.openings.find(d=>d.glazing==='curtain'),p=j.pieces.find(p=>p.openingId===d.id),r=new Renderer;r.panes=[pane()];
 const state=new OpeningController([d]),mat=r.panes[0].material;
 r.render([d],[p],state,view);assert.equal(mat.albedo[3],CURTAIN_WALL.opacity);assert.equal(mat.transmission,CURTAIN_WALL.transmission);
 r.render([d],[p],state,view);assert.equal(mat.calls,1);
 r.render([{...d,glazing:undefined}],[p],state,view);assert.deepEqual(Array.from(mat.albedo),[.10,.15,.19,.68]);assert.equal(mat.roughness,.17317);assert.equal(mat.metallic,.121);assert.equal(mat.transmission,.38);
 r.render([d],[p],state,view);assert.equal(mat.calls,3);assert.ok(mat.albedo[3]<1&&mat.transmission>0);
});

test('Y facade hides slab edges, preserves vision areas, and is identical in exterior LOD',()=>{
 const bands=tower.parts.filter(p=>p.id.startsWith('curtain:')&&p.id.includes(':spandrel:'));
 assert.equal(bands.length,12*tower.floorCount);
 for(const p of bands){assert.equal(p.kind,'frame');assert.equal(p.tint,CURTAIN_WALL.spandrel);assert.ok(Math.abs(p.size[1]-.84)<1e-9);const top=tower.groundElevation/1000+(p.level+1)*4;assert.ok(Math.abs(p.center[1]+p.size[1]/2-top)<1e-8);assert.ok(p.center[1]-p.size[1]/2>top-1);}
 const exterior=proxyParts(tower,1),far=proxyParts(tower,2),skin=tower.parts.filter(p=>p.id.startsWith('curtain:'));
 for(const p of skin)assert.ok(exterior.includes(p),'share geometry rather than independently estimate facade coordinates');
 assert.deepEqual(far.filter(p=>p.id.startsWith('curtain:')),bands.filter(p=>p.level%2===0));
});

test('transparent chunks remain bounded and ground-floor entrance gaps stay open',()=>{
 const j=generateJoinery(tower);
 for(const d of j.openings.filter(d=>d.fixed)){
  assert.equal(d.glazing,'curtain');assert.ok(d.leaves[0].height<=16);assert.ok(d.leaves[0].height>0);assert.ok(d.levelRange[1]-d.levelRange[0]<4);
 }
 for(let w=0;w<3;w++){
  const d=j.openings.find(d=>d.id===`glass:W${w}:0:tip`);assert.equal(d.levelRange[0],1);assert.ok(d.leaves[0].pivot[1]>=tower.groundElevation/1000+4);
  assert.ok(j.openings.some(d=>d.id===`entry:${w}`&&!d.fixed));
 }
});

test('all tower sizes and setback phases fit renderer budgets while retaining an exterior LOD saving',()=>{
 for(const preset of ['compact','family','large'])for(const floors of [80,160,180])for(const seed of [0,1,2]){
  const m=generateCatalog(preset,seed,{...settings,floors}),proxy=proxyParts(m,1),j=generateJoinery(m);
  assert.ok(proxy.length<12000,`${preset}/${floors}/${seed} proxy capacity`);
  assert.ok(proxy.length<m.parts.length/8,'8x exterior-only reduction');
  assert.ok(j.pieces.filter(p=>p.kind==='glass').length<=1800);
  for(const kind of new Set(m.parts.map(p=>p.kind)))assert.ok(m.parts.filter(p=>p.kind===kind).length<=30000,`${kind} capacity`);
 }
});

test('proxy renderer uses separate facade metal and glass groups and clears them on return to a house',async()=>{
 const code=readFileSync(new URL('../src/scene/partRenderer.ts',import.meta.url),'utf8');
 const Proxy=vm.runInNewContext(stripTypeScriptTypes(code.replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+';PartRenderer',{
  surface,rgb,CURTAIN_WALL,prismGeometry:()=>({}),partMatrix:()=>[],setInstance(){},applySurface(mesh,s){mesh.surface=s;},
 });
 const slots=[],scene={add:{instancedMesh(){const mesh={setColor(){},setInstanceCount(n){this.count=n;}};slots.push(mesh);return {async build(){return mesh;}};}}};
 const renderer=new Proxy;await renderer.build(scene,12000,['cube','hexSolid'],true);const proxy=proxyParts(tower,1).filter(p=>!p.shape||p.shape==='hexSolid');renderer.render(proxy,'warm',true);
 assert.equal(slots.reduce((n,m)=>n+m.count,0),proxy.length);
 assert.ok(renderer.meshes.get('cube:curtain').count>0);assert.equal(renderer.meshes.get('cube:curtain').surface.metallic,surface('frame').metallic);
 assert.ok(renderer.meshes.get('hexSolid:glass').count>0);assert.equal(renderer.meshes.get('cube:glass').surface.roughness,CURTAIN_WALL.roughness);
 renderer.render([{id:'house',kind:'wall',size:[1,1,1],center:[0,0,0],variant:0}],'warm',true);
 assert.equal(slots.reduce((n,m)=>n+m.count,0),1);assert.equal(renderer.meshes.get('cube:curtain').count,0);assert.equal(renderer.meshes.get('cube:glass').count,0);assert.equal(renderer.meshes.get('hexSolid:glass').count,0);
});
