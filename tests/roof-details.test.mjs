import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {frameFinishPlan,worldFaces} from '../src/scene/frameFinish.ts';
import {BuildingTextures,DEFAULT_TEXTURES,ROOF_TIMBER} from '../src/scene/textures.ts';
import {TEXTURE_CATALOG} from '../src/scene/textureCatalog.ts';
import {walkingFinishPlan} from '../src/scene/walkingBatches.ts';

test('roof triangles are partitioned once: tiles above, timber on pitched edges and rafters',()=>{
 for(const attic of [true,false]){
  const m=generateCatalog('family',1,{...DEFAULT_SITE,family:'house',floors:2,attic});
  const plan=frameFinishPlan(m);
  for(const p of m.parts.filter(p=>p.kind==='roofing'||p.id.includes('rafter-'))){
   const batches=plan.filter(b=>b.parts.includes(p));
   const actual=batches.flatMap(b=>{const a=Array.from(b.geometry.indices);return Array.from({length:a.length/3},(_,i)=>a.slice(i*3,i*3+3).join(','));});
   assert.deepEqual(actual.sort(),worldFaces(p).map(f=>f.indices.join(',')).sort());
   if(p.id.includes('rafter-'))assert.ok(batches.every(b=>b.role==='timber'));
   if(p.kind==='roofing')for(const b of batches.filter(b=>b.role==='roof')){
    const a=Array.from(b.geometry.indices);
    for(const f of worldFaces(p).filter(f=>f.indices.every(i=>a.includes(i))))assert.ok(f.normal[1]>.05);
   }
  }
 }
});

test('pitched roof contacts omit covered rafter tops and panel seams',()=>{
 const rafter={id:'rafter-0',kind:'beam',group:'roof',variant:0,center:[1,.75,0],size:[4,.5,.5],shearYx:.25};
 const left={...rafter,id:'panel-left',kind:'roofing',center:[1,1.1,-.5],size:[4,.2,1]};
 const right={...left,id:'panel-right',center:[1,1.1,.5]};
 const parts=[rafter,left,right];
 const plan=frameFinishPlan({parts,width:4000,depth:2000,walls:[],rooms:[]});
 const faceShown=(batches,part,axis,sign)=>worldFaces(part)
  .filter(face=>face.normal[axis]*sign>.9)
  .every(face=>batches.some(b=>!b.contactOnly&&b.parts.includes(part)&&face.indices.every(i=>b.geometry.indices.includes(i))));
 assert.ok(!faceShown(plan,rafter,1,1));
 assert.ok(!faceShown(plan,left,2,1));
 assert.ok(faceShown(plan,rafter,1,-1));
 assert.ok(faceShown(plan,left,1,1));

 const section=walkingFinishPlan(plan,new Set([rafter,left]));
 assert.ok(faceShown(section,rafter,1,1));
 assert.ok(faceShown(section,left,2,1));
 assert.ok(section.filter(b=>b.parts.includes(rafter)).every(b=>b.role==='timber'));
});

test('domestic drainage follows both eaves without duplicating panel joints, with clear corner pipes',()=>{
 for(const attic of [true,false])for(const floors of [1,3])for(const columns of [2,6]){
  const m=generateCatalog('family',1,{...DEFAULT_SITE,family:'house',floors,attic,roomColumns:columns,roomRows:4});
  const rain=m.parts.filter(p=>p.id.startsWith('rain:'));
  assert.equal(rain.filter(p=>p.id.endsWith(':bottom')).length,2);
  const pipes=rain.filter(p=>/:pipe\d$/.test(p.id));assert.equal(pipes.length,4);
  assert.equal(new Set(rain.map(p=>p.id)).size,rain.length);
  for(const p of pipes){
   assert.ok(p.size.every(v=>v>0));
   assert.ok(Math.abs((Math.abs(p.center[0])-p.size[0]/2)-(m.width/2000+.175+.025))<1e-8,'25 mm wall clearance, independent of eaves');
   assert.ok(Math.abs(p.center[2])+p.size[2]/2<m.depth/2000,'pipe stays on the side facade, inside the corner');
   assert.ok(Math.abs(p.center[1]-p.size[1]/2-m.groundElevation/1000)<1e-8);
  }
  for(const mount of rain.filter(p=>p.id.includes(':mount')))assert.ok(Math.abs((Math.abs(mount.center[0])-mount.size[0]/2)-(m.width/2000+.175))<1e-8,'bracket touches facade');
  assert.ok(!rain.some(p=>p.id.includes('shoe')));
  assert.equal(rain.filter(p=>p.shape==='pipeElbowUp'||p.shape==='pipeElbowDown').length,8);
 }
});

test('six roof sets retain source hashes and load aligned PBR atlases; timber is independent',async()=>{
 const roofs=TEXTURE_CATALOG.filter(m=>m.roles.includes('roof'));assert.equal(roofs.length,6);
 for(const item of roofs){
  assert.ok(item.roofAtlas);const id=item.id;
  const folder=new URL('../public/materials/'+id+'/',import.meta.url),receipt=JSON.parse(readFileSync(new URL('roof-atlas.json',folder)));
  assert.deepEqual(receipt.pitchMetres,item.roofPitch);assert.ok(receipt.uniqueSourceRegions>=12);
  for(const name of ['color','normal','orm','height'])for(const [file,hash] of [[name+'.webp',receipt.sourceSha256[name]],['roof-'+name+'.webp',receipt.outputSha256[name]]])assert.equal(createHash('sha256').update(readFileSync(new URL(file,folder))).digest('hex'),hash);
  const loaded=[],t=new BuildingTextures();t.initialize({getEngine:()=>({textureManager:{load:async(url,options)=>{loaded.push({url,options});return {view:{url},sampler:{}};}}})});
  await t.prepare({...DEFAULT_TEXTURES,roof:id});await t.prepareTimber();
  const calls={},mesh={getMaterial:()=>new Proxy({}, {get:(_,key)=>(...args)=>calls[key]=args}),setSurfaceMode:v=>calls.mode=v,refreshMaterialBindings:()=>{}};
  t.apply(mesh,'roof');assert.equal(calls.mode,item.roofStagger?9:7);assert.deepEqual(calls.setUvTransform[0],item.roofPitch.map(v=>1/(.55*v)));
  assert.equal(loaded.filter(x=>x.url.includes('/'+id+'/roof-')).length,4);
  t.apply(mesh,'timber');assert.equal(calls.mode,8);assert.ok(calls.setAlbedoTexture[0].url.includes('/'+ROOF_TIMBER+'/'));
 }
});
