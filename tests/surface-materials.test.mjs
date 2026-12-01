import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {TEXTURE_CATALOG} from '../src/scene/textureCatalog.ts';
import {BuildingTextures,DEFAULT_TEXTURES} from '../src/scene/textures.ts';
const ids=['uehgfgag','vcwhagu','tgzpcj3bw','uizjbdpew','tgshdjwk'];

test('explicit floor materials are excluded from facades in both catalogs',()=>{
 const source=JSON.parse(readFileSync(new URL('../public/materials/catalog.json',import.meta.url)));
 for(const item of source.filter(m=>m.sourceArchive.toLowerCase().includes('floor'))){
  assert.deepEqual(item.roles,['floor']);
  assert.deepEqual(TEXTURE_CATALOG.find(m=>m.id===item.id).roles,item.roles);
 }
});

test('Castle floor rejects facade assignment and keeps synchronized stochastic PBR relief on floors',async()=>{
 const id='tdblbcyt',item=TEXTURE_CATALOG.find(m=>m.id===id),loaded=[],textures=new BuildingTextures();
 assert.ok(item.stochasticStone);assert.equal(item.masonryAtlas,false);
 textures.initialize({getEngine:()=>({textureManager:{load:async(url,options)=>{loaded.push({url,options});return {view:{url},sampler:{}};}}})});
 await assert.rejects(textures.prepare({...DEFAULT_TEXTURES,facade:id}),/Materijal ne odgovara/);
 assert.equal(loaded.length,0);
 await textures.prepare({...DEFAULT_TEXTURES,floor:id});
 const maps=loaded.filter(m=>m.url.includes('/'+id+'/'));
 assert.deepEqual(maps.map(m=>m.url.split('/').pop()),['color.webp','normal.webp','orm.webp','height.webp']);
 assert.deepEqual(maps.map(m=>m.options.srgb),[true,false,false,false]);
 assert.ok(maps.every(m=>m.options.generateMipmaps));
 const calls={},mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>calls[key]=args}),setSurfaceMode:v=>calls.mode=v,refreshMaterialBindings:()=>{}};
 textures.apply(mesh,'floor');assert.equal(calls.mode,6);
 assert.deepEqual(calls.setUvTransform[0],item.metres.map(v=>1/(.55*v)));
 assert.ok(calls.setHeightScale[0]>0);assert.equal(calls.setParallaxSettings[0],1);
 textures.relief=0;textures.apply(mesh,'floor');assert.equal(calls.mode,6);assert.equal(calls.setHeightScale[0],0);
});
test('all five requested regular surfaces load synchronized atlases at their measured physical pitch',async()=>{
 for(const id of ids){
  const item=TEXTURE_CATALOG.find(m=>m.id===id);assert.ok(item.masonryAtlas);assert.ok(item.atlasPitch.every(v=>v>0));
  const folder=new URL('../public/materials/'+id+'/',import.meta.url),receipt=JSON.parse(readFileSync(new URL('brick-atlas.json',folder)));
  assert.deepEqual(receipt.pitchMetres,item.atlasPitch);assert.equal(receipt.sourceBounds.length,64);assert.ok(receipt.uniqueSourceRegions>=20);
  for(const name of ['color','normal','orm','height'])for(const [file,expected] of [[name+'.webp',receipt.sourceSha256[name]],['brick-'+name+'.webp',receipt.outputSha256[name]]])assert.equal(createHash('sha256').update(readFileSync(new URL(file,folder))).digest('hex'),expected);
  const loaded=[],textures=new BuildingTextures();textures.initialize({getEngine:()=>({textureManager:{load:async(url,options)=>{loaded.push({url,options});return {view:{url},sampler:{}};}}})});
  await textures.prepare({...DEFAULT_TEXTURES,facade:id});
  const calls={},mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>calls[key]=args}),setSurfaceMode:v=>calls.mode=v,refreshMaterialBindings:()=>{}};
  textures.apply(mesh,'facade');assert.equal(calls.mode,5);assert.deepEqual(calls.setUvTransform[0],item.atlasPitch.map(v=>1/(.55*v)));
  assert.equal(loaded.filter(m=>m.url.includes('/'+id+'/brick-')).length,4);
 }
});
test('irregular stone uses one height-aware blend for every PBR channel and mip-aware POM sampling',()=>{
 const item=TEXTURE_CATALOG.find(m=>m.id==='vjqifhu');assert.ok(item.stochasticStone);assert.equal(item.masonryAtlas,false);
 const helper=readFileSync(new URL('../tools/surface-sampling.wgsl',import.meta.url),'utf8');
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 assert.ok(shader.includes(helper.trim().split(/\s+/).join(' ')));
 assert.ok(helper.includes('1.0-dot(blend.heights,blend.weights)'));
 assert.ok(helper.includes('textureSampleGrad(tex,materialSampler,blend.b,dx,dy)'));
 assert.ok(!helper.includes('distToCamera')); // No distance-driven layout switching.
 for(const owner of ['model','inst'])assert.ok(shader.includes('pomUvScale,'+owner+'.surfaceGridEnable,heightLod)'));
});
