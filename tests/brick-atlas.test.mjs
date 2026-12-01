import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=new URL('../public/materials/sexkaitb/',import.meta.url);
const hash=name=>createHash('sha256').update(readFileSync(new URL(name,dir))).digest('hex');
test('brick atlas contains 64 distinct aligned source regions with intact originals and output hashes',()=>{
 const receipt=JSON.parse(readFileSync(new URL('brick-atlas.json',dir)));
 assert.equal(receipt.sourceBounds.length,64);assert.equal(new Set(receipt.sourceBounds.map(b=>b.join(','))).size,64);
 for(const [x0,y0,x1,y1] of receipt.sourceBounds){assert.ok(x0>=0&&y0>=0&&x1<=1024&&y1<=1024);assert.ok(x1-x0>80&&x1-x0<100&&y1-y0>50&&y1-y0<70);}
 for(const name of ['color','normal','orm','height']){assert.equal(hash(name+'.webp'),receipt.sourceSha256[name]);assert.equal(hash('brick-'+name+'.webp'),receipt.outputSha256[name]);}
 assert.deepEqual(receipt.pitchMetres,[.18,.06]);assert.deepEqual(receipt.grid,[8,8]);assert.equal(receipt.paddingPixels,4);
});
test('both mesh paths sample the same chosen brick for color, normal, roughness and AO with explicit mip gradients',()=>{
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 for(const owner of ['model','inst'])for(const name of ['albedo','normal','metallicRoughness','ao','emissive'])assert.ok(shader.includes('sampleSurfaceMap('+name+'Texture,surfaceBlend,surfaceUvDx,surfaceUvDy,'+owner+'.surfaceGridEnable)'));
 for(const owner of ['model','inst'])assert.ok(shader.includes('let surfaceBlend=makeSurfaceBlend(uv,'+owner+'.surfaceGridEnable,heightLod)'));
 assert.ok(shader.includes('textureSampleLevel(heightTexture,materialSampler,masonryUv(uv,mode),lod)'));
 assert.ok(shader.includes('row-2.0*floor(row*0.5)')); // half-brick bond also at negative world coordinates
 assert.ok(shader.includes('let index=masonryHash(cell)&63u'));
});
