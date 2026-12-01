import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rgb,srgbToLinear} from '../src/scene/materials.ts';
import {TEXTURE_CATALOG} from '../src/scene/textureCatalog.ts';

test('palette and texture colors enter PBR in the same linear color space',()=>{
 assert.deepEqual(rgb('#000000'),[0,0,0]);assert.deepEqual(rgb('#ffffff'),[1,1,1]);
 assert.ok(Math.abs(srgbToLinear(.5)-.21404114048)<1e-10);
 assert.ok(Math.abs(rgb('#808080')[0]-.21586050011)<1e-10);
 assert.ok(Math.abs(srgbToLinear(.02)-.02/12.92)<1e-12);
});
test('height metadata preserves scan depth and avoids displacement on smooth parquet',()=>{
 for(const m of TEXTURE_CATALOG)assert.ok(Number.isFinite(m.heightMetres)&&m.heightMetres>=0&&m.heightMetres<=.12,m.id);
 const byId=id=>TEXTURE_CATALOG.find(m=>m.id===id);
 assert.equal(byId('sexkaitb').heightMetres,.043);
 assert.equal(byId('ucsmdjiew').heightMetres,.09);
 assert.equal(byId('thxkdinl').heightMetres,.001);
});
test('both static shader paths keep relief density in world metres and refine the depth interval',()=>{
 const shader=readFileSync(new URL('../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js',import.meta.url),'utf8');
 assert.equal(shader.split('pomUvScale=abs(material.advanced2.xy)*worldUvScale').length-1,2);
 assert.equal(shader.split('surfaceTangentW,material.advanced3.z,pomUvScale').length-1,2);
 assert.ok(shader.includes('let denom=min((afterDepth-beforeDepth),-0.00001)'));
 assert.ok(shader.includes('lo=mid;loDepth=midLayerDepth'));
 assert.ok(shader.includes('hi=mid;hiDepth=midLayerDepth'));
 assert.ok(shader.includes('sampleHeight<rayHeight-0.055'));
 assert.equal(shader.split('normalMapTS.y=-normalMapTS.y').length-1,2);
});
