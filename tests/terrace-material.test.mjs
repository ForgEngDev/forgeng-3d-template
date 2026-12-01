import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {faceFinishResolver,worldFaces} from '../src/scene/frameFinish.ts';
import {BuildingTextures,TERRACE_TILES} from '../src/scene/textures.ts';

test('balcony tiles cover only the walking surface, independently of indoor parquet',async()=>{
 const m=generateCatalog('compact',1,{family:'house',floors:3,roomColumns:-1,attic:false,basement:false,slope:0,clearance:350,yard:true});
 const resolve=faceFinishResolver(m),decks=m.parts.filter(p=>p.group==='terrace'&&p.kind==='floor');
 assert.equal(decks.length,2);
 for(const p of decks)for(const f of worldFaces(p))assert.equal(resolve(p,f),f.normal[1]>.99?'terrace':'interior');
 const t=new BuildingTextures(),urls=[];
 t.initialize({getEngine:()=>({textureManager:{load:async url=>{urls.push(url);return {view:{url},sampler:{}};}}})});
 await t.prepareTerrace();assert.equal(urls.length,4);assert.ok(urls.every(url=>url.includes('/'+TERRACE_TILES+'/')));
 const calls={},mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...values)=>calls[key]=values}),setSurfaceMode:v=>calls.mode=v,refreshMaterialBindings:()=>{}};
 t.apply(mesh,'terrace');assert.equal(calls.mode,2);assert.equal(calls.setHeightScale[0],.003);
 const tiled=calls.setAlbedoTexture[0];await t.prepare({...t.selection,floor:'tjxmceco'});t.apply(mesh,'terrace');assert.equal(calls.setAlbedoTexture[0],tiled);
 t.apply(mesh,'terrace',false);assert.equal(calls.mode,0);assert.equal(calls.setAlbedoTexture[0],null);
});
