import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {BuildingTextures,materialBaseUrl,textureRole,exteriorWalls,DEFAULT_TEXTURES} from '../src/scene/textures.ts';
import {TEXTURE_CATALOG} from '../src/scene/textureCatalog.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';

test('downloaded material catalog has valid local PBR maps and physical scales',()=>{
 assert.equal(TEXTURE_CATALOG.length,40);
 assert.equal(new Set(TEXTURE_CATALOG.map(m=>m.id)).size,40);
 for(const m of TEXTURE_CATALOG){assert.ok(m.metres.every(v=>Number.isFinite(v)&&v>0));for(const file of ['color','normal','orm','height','thumb'])assert.ok(existsSync(new URL(`../public/materials/${m.id}/${file}.webp`,import.meta.url)));}
});
test('base surface assignment excludes internal partitions, terraces and separately finished frame parts',()=>{
 const model=generateCatalog('family',1,{...DEFAULT_SITE,family:'house',floors:3}),exterior=exteriorWalls(model);
 const assigned=model.parts.filter(p=>textureRole(p,exterior)==='facade');assert.ok(assigned.length>10);
 for(const p of model.parts){const role=textureRole(p,exterior);if(['beam','column','joint'].includes(p.kind))assert.equal(role,undefined);if(p.kind==='wall'&&p.wallId&&!exterior.has(p.wallId))assert.equal(role,undefined);if(p.group==='terrace')assert.notEqual(role,'floor');}
 assert.ok(model.parts.some(p=>textureRole(p,exterior)==='roof'));
 assert.ok(model.parts.some(p=>textureRole(p,exterior)==='floor'));
});
test('late texture responses cannot overwrite the latest choice; loaded assets are reused',async()=>{
 const pending=[],calls=[],textures=new BuildingTextures();textures.initialize({getEngine:()=>({textureManager:{load:(url,options)=>{calls.push({url,options});return new Promise(resolve=>pending.push(()=>resolve({view:{url},sampler:{}})));}}})});
 const brick={...DEFAULT_TEXTURES,facade:'sexkaitb'};
 const first=textures.prepare(brick),second=textures.prepare({...DEFAULT_TEXTURES,facade:'vjqifhu'});
 assert.equal(calls.length,16);pending.forEach(f=>f());assert.equal(await first,false);assert.equal(await second,true);assert.equal(textures.selection.facade,'vjqifhu');
 await textures.prepare({...DEFAULT_TEXTURES,facade:'vjqifhu'});assert.equal(calls.length,16);
 assert.ok(calls.filter(c=>/color(?:-even)?\.webp$/.test(c.url)).every(c=>c.options.srgb));assert.ok(calls.filter(c=>!/color(?:-even)?\.webp$/.test(c.url)).every(c=>!c.options.srgb));
 const applied={},material=new Proxy({}, {get:(_,key)=>(...values)=>applied[key]=values}),mesh={getMaterial:()=>material,setSurfaceMode:v=>applied.mode=v,refreshMaterialBindings:()=>applied.refreshed=(applied.refreshed??0)+1};
 textures.apply(mesh,'facade');assert.equal(applied.mode,6);assert.deepEqual(applied.setUvTransform[0],[1/1.1,1/1.1]);assert.equal(applied.setRoughness[0],1);
 textures.relief=0;textures.apply(mesh,'facade');assert.equal(applied.setHeightScale[0],0);assert.equal(applied.setNormalStrength[0],0);assert.equal(applied.setParallaxSettings[0],0);assert.equal(applied.refreshed,1);
 textures.relief=1;textures.apply(mesh,'facade');assert.ok(applied.setHeightScale[0]>0);assert.equal(applied.setParallaxSettings[0],1);
 textures.apply(mesh,'facade',false);assert.equal(applied.mode,0);assert.equal(applied.refreshed,2);assert.equal(applied.setAlbedoTexture[0],null);
});
test('failed texture selection preserves the previously committed materials and can retry',async()=>{
 let fail=false;const textures=new BuildingTextures();textures.initialize({getEngine:()=>({textureManager:{load:async url=>{if(fail)throw Error('offline');return {view:{url},sampler:{}};}}})});
 await textures.prepare(DEFAULT_TEXTURES);fail=true;await assert.rejects(textures.prepare({...DEFAULT_TEXTURES,facade:'vjqifhu'}));assert.deepEqual(textures.selection,DEFAULT_TEXTURES);
 fail=false;await textures.prepare({...DEFAULT_TEXTURES,facade:'vjqifhu'});assert.equal(textures.selection.facade,'vjqifhu');
});
test('roof world projection avoids a zero basis for flat slabs and compensates pitch',()=>{
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 for(const owner of ['model','inst'])assert.ok(shader.includes(`((${owner}.surfaceGridEnable>2.5&&${owner}.surfaceGridEnable<3.5)||${owner}.surfaceGridEnable>6.5)&&abs(N_geom.y)>0.1&&abs(N_geom.y)<0.999`));
 assert.equal(shader.split('dot(in.worldPos.xz,downXZ)/abs(N_geom.y)').length-1,2);
});

test('versioned material URLs remain absolute through current routing and local dev',()=>{
 assert.equal(materialBaseUrl('/buildings/releases/abc/','https://play.forgeng.dev/buildings/current/?family=house','wood'),'https://play.forgeng.dev/buildings/releases/abc/materials/wood/');
 assert.equal(materialBaseUrl('./','http://localhost:3000/?family=house','wood'),'http://localhost:3000/materials/wood/');
});


test('brick atlas keeps all PBR channels synchronized and mapping independent of relief',async()=>{
 const calls=[],textures=new BuildingTextures();textures.initialize({getEngine:()=>({textureManager:{load:async(url,options)=>{calls.push({url,options});return {view:{url},sampler:{}};}}})});
 await textures.prepare({...DEFAULT_TEXTURES,facade:'sexkaitb'});
 const color=calls.find(c=>c.url.includes('/sexkaitb/brick-color.webp'));assert.ok(color?.options.srgb);
 assert.equal(calls.filter(c=>c.url.includes('/sexkaitb/')).length,4);
 for(const map of ['normal','orm','height'])assert.ok(calls.some(c=>c.url.includes('/sexkaitb/brick-'+map+'.webp')&&!c.options.srgb));
 const values={},mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>values[key]=args}),setSurfaceMode:v=>values.mode=v,refreshMaterialBindings:()=>{}};
 textures.apply(mesh,'facade');assert.equal(values.mode,5);assert.deepEqual(values.setUvTransform[0],[1/(.55*.18),1/(.55*.06)]);
 textures.relief=0;textures.apply(mesh,'facade');assert.equal(values.mode,5);assert.equal(values.setNormalStrength[0],0);
 textures.apply(mesh,'facade',false);assert.equal(values.mode,0);
 for(const m of TEXTURE_CATALOG.filter(m=>m.reduceRepeat)){assert.ok(existsSync(new URL('../public/materials/'+m.id+'/color-even.webp',import.meta.url)));assert.ok(m.roles.includes('facade'));}
});

test("island facades and pitched roofs filter the continuous photograph at its physical scale",async()=>{
 const urls=[];
 const textures=new BuildingTextures("continuous");
 textures.initialize({getEngine:()=>({textureManager:{load:async(url,options)=>{
   assert.equal(options.generateMipmaps,true);
   urls.push(url);return {view:{url},sampler:{}};
 }}})});
 await textures.prepare({facade:"uehgfgag",roof:"tlolfgwfw",floor:""});
 assert.equal(urls.length,6);
 assert.ok(urls.some(url=>url.endsWith("/uehgfgag/color-even.webp")));
 assert.ok(urls.some(url=>url.endsWith("/tlolfgwfw/color.webp")));
 const values={}, mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>values[key]=args}),setSurfaceMode:v=>values.mode=v,refreshMaterialBindings(){}};
 for(const [role,id,mode] of [["facade","uehgfgag",2],["roof","tlolfgwfw",3]]){
   textures.apply(mesh,role);
   const {metres}=TEXTURE_CATALOG.find(item=>item.id===id);
   assert.equal(values.mode,mode);
   assert.deepEqual(values.setUvTransform[0],metres.map(m=>1/(.55*m)));
   assert.deepEqual(values.setHeightTexture,[null]);
   assert.equal(values.setParallaxSettings[0],0);
 }
 textures.apply(mesh,"facade",true,true);
 const {metres}=TEXTURE_CATALOG.find(m=>m.id==="uehgfgag");
 assert.equal(values.mode,0);assert.deepEqual(values.setUvTransform[0],metres.map(m=>1/m));
});
