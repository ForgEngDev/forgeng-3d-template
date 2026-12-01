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
 const writes=()=>mock.meshes.reduce((n,m)=>n+m.writes,0),colors=()=>opaque.reduce((n,m)=>n+m.colors,0);
 const first=writes(),firstColors=colors();renderer.render(j.openings,j.pieces,state,view);assert.equal(writes(),first);
 const opening=j.openings.find(d=>!d.fixed);state.setAmount(opening.id,.5);renderer.render(j.openings,j.pieces,state,view);
 const moved=j.pieces.filter(p=>p.openingId===opening.id).length;assert.equal(writes()-first,moved);assert.equal(colors(),firstColors);
 // Compare every opaque instance against a fresh complete render at the same pose.
 const snapshot=opaque.map(m=>[...m.matrices]);renderer.render(j.openings,j.pieces,state,{...view,selected:'different'});assert.deepEqual(opaque.map(m=>[...m.matrices]),snapshot);
 renderer.render(j.openings,j.pieces,state,{...view,textures:{...view.textures,relief:.5}});assert.deepEqual(opaque.map(m=>[...m.matrices]),snapshot);assert.ok(colors()>firstColors);
 renderer.render(j.openings,j.pieces,state,{...view,enabled:false});assert.equal(renderer.visibleCount,0);renderer.destroy();assert.ok(mock.meshes.every(m=>m.destroyed));
});
