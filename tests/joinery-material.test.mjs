import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {generateJoinery} from '../src/scene/joineryData.ts';
import {OpeningController} from '../src/scene/openingController.ts';
import {LiftController} from '../src/scene/lifts.ts';
import {exportGLB,exportRecipe} from '../src/scene/exporter.ts';
import {textureRole,exteriorWalls,BuildingTextures} from '../src/scene/textures.ts';

test('frames and leaves share nonmetallic finishes in both exported material choices',()=>{
 const m=generateCatalog('compact',1,{family:'house',floors:2,roomColumns:-1,attic:false,basement:false,slope:0,clearance:350,yard:true});
 const j=generateJoinery(m),c=new OpeningController(j.openings),l=new LiftController([]),exterior=exteriorWalls(m);
 const frames=m.parts.filter(p=>p.kind==='frame'&&p.openingId);assert.ok(frames.length>10);
 assert.ok(frames.every(p=>textureRole(p,exterior)==='joinery'));
 for(const choice of ['plastic','wood']) {
  const bytes=exportGLB(m,j,c,l,'warm',m.parts,true,choice),view=new DataView(bytes.buffer),doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+view.getUint32(12,true))));
  const material=id=>{const node=doc.nodes.find(n=>n.name===id);return doc.materials[doc.meshes[node.mesh].primitives[0].material];};
  const finish=material(frames[0].id).pbrMetallicRoughness;
  assert.equal(finish.metallicFactor,0);
  for(const kind of ['door','sash'])for(const p of j.pieces.filter(p=>p.kind===kind))assert.deepEqual(material(p.id).pbrMetallicRoughness,finish);
  assert.equal(material(j.pieces.find(p=>p.kind==='glass').id).alphaMode,'BLEND');
  assert.ok(material(j.pieces.find(p=>p.kind==='hardware').id).pbrMetallicRoughness.metallicFactor>.5);
  assert.equal(exportRecipe(m,j,c,l,'warm',choice).joineryMaterial,choice);
 }
});

test('wood uses local UVs on animated joinery and clears maps when switching to plastic',async()=>{
 const t=new BuildingTextures();t.initialize({getEngine:()=>({textureManager:{load:async url=>({view:{url},sampler:{}})}})});await t.prepareTimber();
 const calls={},mesh={getMaterial:()=>new Proxy({}, {get:(_,k)=>(...v)=>calls[k]=v}),setSurfaceMode:v=>calls.mode=v,refreshMaterialBindings:()=>{}};
 t.apply(mesh,'joinery');assert.equal(calls.mode,0);assert.deepEqual(calls.setUvTransform[0],[1,1]);assert.equal(calls.setParallaxSettings[0],0);assert.ok(calls.setAlbedoTexture[0]);
 t.apply(mesh,'joinery',false);assert.equal(calls.setAlbedoTexture[0],null);assert.equal(calls.setNormalTexture[0],null);
});
