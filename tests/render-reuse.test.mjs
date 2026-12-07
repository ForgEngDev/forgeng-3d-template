import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ShadowReuse} from '../src/vendor/forgeng/core/shadow-reuse.js';
import {JoineryRenderer} from '../src/scene/joineryRenderer.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {generateJoinery} from '../src/scene/joineryData.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {DEFAULT_GROUPS} from '../src/scene/houseData.ts';
import {attachRenderStatistics} from '../src/scene/renderStatistics.ts';
test('shadow cache invalidates on camera/caster/light revision, texture, scene and failed render',()=>{
 const c=new ShadowReuse(),texture={},scene={};let draws=0;const draw=()=>draws++;
 for(let i=0;i<100;i++)c.run('stationary',texture,scene,draw);
 assert.equal(draws,1);assert.equal(c.reused,99);
 for(const key of ['camera','door','lift','lights','model'])c.run(key,texture,scene,draw);
 assert.equal(draws,6);c.run('model',{},scene,draw);c.run('model',texture,{},draw);assert.equal(draws,8);
 c.invalidate();c.run('model',texture,scene,draw);assert.equal(draws,9);
 assert.throws(()=>c.run('failed',texture,scene,()=>{throw Error('failed');}));c.run('failed',texture,scene,draw);assert.equal(draws,10);
 c.run(null,texture,scene,draw);c.run(null,texture,scene,draw);assert.equal(draws,12);
 const core=readFileSync('src/vendor/forgeng/core/forge-core.esm.js','utf8');
 // Execute the actual patched method, with only depth-pass dependencies mocked.
 const start=core.indexOf('executePass(e){const t=this.options.pass;'),end=core.indexOf('destroy(){',start);
 const execute=new Function('return ({'+core.slice(start,end)+'})')().executePass;
 let passes=0;let revision='a';const owner={shadowReuse:new ShadowReuse(),options:{pass:{measureShadowPassCost:fn=>fn(),getGlobalEntityBindGroup:()=>null,getShadowUniformBindGroups:()=>[{}]}},getResources:()=>({shadowMapTexture:texture,shadowMapLayerViews:[{}]})};
 const e={hasShadowPass:true,shadowLight:{},shadowLayerCount:1,shadowMapSize:512,instancedBatches:[],offScreenShadowBatches:[],sceneManager:{getShadowReuseKey:()=>revision,getActiveScene:()=>scene,renderShadows(){}},encoder:{beginRenderPass(){passes++;return {setViewport(){},setScissorRect(){},setBindGroup(){},end(){}};}}};
 execute.call(owner,e);execute.call(owner,e);assert.equal(passes,1);revision='b';execute.call(owner,e);assert.equal(passes,2);
 e.hasShadowPass=false;execute.call(owner,e);e.hasShadowPass=true;execute.call(owner,e);assert.equal(passes,3);
});
function mockScene(){const meshes=[];return {meshes,scene:{add:{instancedMesh(g,capacity){return {name(){return this;},skipCooperativeYield(){},async build(){const m={capacity,count:0,writes:0,colors:0,matrices:new Map(),destroyed:false,setColor(){},setInstanceCount(n){assert.ok(n<=capacity);this.count=n;},setInstanceMatrix(i,v){this.writes++;this.matrices.set(i,Array.from(v));},setInstanceColor(){this.colors++;},getMaterial:()=>({setRoughness(){},setMetallic(){},setAlbedo(){}}),destroy(){this.destroyed=true;}};meshes.push(m);return m;}};},cube(){return {setMaterialPreset(){return this;},castShadows(){return this;},name(){return this;},skipCooperativeYield(){},async build(){const m={writes:0,destroyed:false,transform:{setPosition(){m.writes++;},setScale(){},setRotation(){}},destroy(){this.destroyed=true;}};meshes.push(m);return m;}};}}}};}
test('joinery allocates for actual pieces and only uploads moving leaves; selection/style changes rebuild safely',async()=>{
 const model=generateCatalog('compact',1,{...DEFAULT_SITE,family:'house',floors:2,attic:false}),j=generateJoinery(model),state=new OpeningController(j.openings),mock=mockScene(),renderer=new JoineryRenderer();
 await renderer.build(mock.scene);await renderer.ensureCapacity(j.pieces);
 const view={finish:'warm',mode:'complete',groups:{...DEFAULT_GROUPS},separation:0,enabled:true,glass:true,level:null,selected:'',joineryMaterial:'plastic',textures:{selection:{},relief:1,active:()=>false,apply(){}}};
 renderer.render(j.openings,j.pieces,state,view);
 const opaque=mock.meshes.filter(m=>!m.destroyed&&m.capacity);assert.ok(opaque.reduce((n,m)=>n+m.capacity,0)<60000/10);
 assert.deepEqual(opaque.filter(m=>m.count).map(m=>m.count),[
  j.pieces.filter(p=>p.kind==='door'||p.kind==='sash').length,
  j.pieces.filter(p=>p.kind==='hardware').length,
 ]);
 const writes=()=>mock.meshes.reduce((n,m)=>n+m.writes,0),colors=()=>opaque.reduce((n,m)=>n+m.colors,0);
 const first=writes(),firstColors=colors();renderer.render(j.openings,j.pieces,state,view);assert.equal(writes(),first);
 const opening=j.openings.find(d=>!d.fixed);state.setAmount(opening.id,.5);renderer.render(j.openings,j.pieces,state,view);
 const moved=j.pieces.filter(p=>p.openingId===opening.id).length;assert.equal(writes()-first,moved);assert.equal(colors(),firstColors);
 // Compare every opaque instance against a fresh complete render at the same pose.
 const snapshot=opaque.map(m=>[...m.matrices]);renderer.render(j.openings,j.pieces,state,{...view,selected:'different'});assert.deepEqual(opaque.map(m=>[...m.matrices]),snapshot);
 renderer.render(j.openings,j.pieces,state,{...view,textures:{...view.textures,relief:.5}});assert.deepEqual(opaque.map(m=>[...m.matrices]),snapshot);assert.ok(colors()>firstColors);
 renderer.render(j.openings,j.pieces,state,{...view,finish:'construction'});
 assert.deepEqual(opaque.filter(m=>m.count).map(m=>m.count),['door','sash','hardware'].map(kind=>j.pieces.filter(p=>p.kind===kind).length));
 renderer.render(j.openings,j.pieces,state,{...view,enabled:false});assert.equal(renderer.visibleCount,0);renderer.destroy();assert.ok(mock.meshes.every(m=>m.destroyed));
});

test('model statistics retain the main scene counts when bloom resets the engine draw counter',t=>{
 const original=globalThis.document;
 t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
 const nodes=new Map();let plan=false,now=0;
 t.mock.method(performance,'now',()=>now);
 globalThis.document={documentElement:{lang:'en'},getElementById(id){
  if(!nodes.has(id))nodes.set(id,{textContent:'—',classList:{contains:()=>plan}});
  return nodes.get(id);
 }};
 let counts;
 const manager={render(_pass,stage){
  counts=stage==='opaque'?{drawCalls:24,triangles:19610,vertices:34096}:{drawCalls:40,triangles:19642,vertices:34160};
 }};
 const engine={getSceneManager:()=>manager,getSceneRenderCounters:()=>({...counts}),getCanvas:()=>({width:537,height:422}),render(){
  manager.render(null,'opaque');manager.render(null,'transparent');
  counts={drawCalls:2,triangles:19906,vertices:34688};
 }};
 attachRenderStatistics(engine);
 engine.render(0,0);
 assert.equal(nodes.get('render-draw-calls').textContent,'40');
 assert.equal(nodes.get('render-triangles').textContent,'19,642');
 assert.equal(engine.getSceneRenderCounters().drawCalls,2);
 plan=true;now=400;engine.render(0,0);
 assert.equal(nodes.get('render-draw-calls').textContent,'—');
});
