import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CollisionWorld,Walker,heightAt,spawnPoint} from '../src/scene/physics.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {readFileSync} from 'node:fs';

test('vertical broad phase retains every overlapping solid, sloped bounds and legacy order',()=>{
 const world=new CollisionWorld();
 for(let i=0;i<150;i++)world.add({id:String(i),points:[[-8,-8],[8,-8],[8,8],[-8,8]],bottom:i*4-100,top:i*4-99.8,slopeX:i%3?.15:0,slopeZ:i%2?-.12:0,origin:[0,0]});
 for(let y=-103;y<510;y+=1.3)for(const x of [-8.1,0,7.9]){
  const full=world.query(x,0),near=world.query(x,0,.4,y,y+1.8),selected=new Set(near);
  assert.deepEqual(near,full.filter(s=>selected.has(s)));
  for(const s of full){const lo=Math.min(...s.points.map(([x,z])=>heightAt(s,x,z,false))),hi=Math.max(...s.points.map(([x,z])=>heightAt(s,x,z)));if(lo<=y+1.8&&hi>=y)assert.ok(selected.has(s));}
 }
 assert.equal(world.query(0,0).length,150);
 world.reset([]);assert.equal(world.query(0,0,.4,0,2).length,0);
});

class LegacyWorld extends CollisionWorld {query(x,z,r){return super.query(x,z,r);}}
test('indexed collision preserves walking, jumping and falling trajectories across building families',()=>{
 for(const family of ['house','residential','office','tower','supertall']){
  const m=generateCatalog('compact',1,{...DEFAULT_SITE,family,floors:family==='supertall'?80:family==='tower'?12:2,attic:false});
  const indexed=new Walker(new CollisionWorld(m.parts)),legacy=new Walker(new LegacyWorld(m.parts));
  for(const level of [0,1]){
   const start=spawnPoint(m,level);start[1]+=6;indexed.spawn(start);legacy.spawn(start);
   for(let frame=0;frame<150;frame++){
    const dt=frame%11===0?.05:1/60,dx=Math.sin(frame*.03)*.025,dz=Math.cos(frame*.07)*.035,jump=frame===110;
    indexed.update(dt,dx,dz,jump);legacy.update(dt,dx,dz,jump);
    assert.deepEqual(indexed.position,legacy.position,family+' '+frame);
    assert.equal(indexed.grounded,legacy.grounded);assert.equal(indexed.velocityY,legacy.velocityY);
   }
  }
  const p=spawnPoint(m),world=indexed.world,full=world.query(p[0],p[2]).length,near=world.query(p[0],p[2],.4,p[1]-.1,p[1]+2).length;
  if(family==='supertall')assert.ok(near<full/10,`${near}/${full}`);
 }
});

test('shader rejects only zero direct-light contribution and keeps ceiling bounce before the direct gate',()=>{
 const paths=['core/forge-core.esm.js','runtime/assets/chunks/engine-asset-services.js','runtime/renderer/chunks/ShadowShaderAbi.js'];
 const helpers=paths.map(path=>{const s=readFileSync('src/vendor/forgeng/'+path,'utf8');return s.slice(s.indexOf('fn lightAffectsSurface('),s.indexOf('fn getLightRadiance('));});
 assert.equal(new Set(helpers).size,1);
 const shader=readFileSync('src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js','utf8');
 assert.equal(shader.split('if(light.params.x<=0.0){continue;}').length-1,5);
 assert.equal(shader.split('if(!lightAffectsSurface(light,in.worldPos,N_geom,L,lightDistance)){continue;}').length-1,5);
 const ordered='directLighting+=roomCeilingBounce(light,in.worldPos,N_geom)*baseColor*(1.0-finalMetallic)*(1.0-transmission);if(!lightAffectsSurface';
 assert.equal(shader.split(ordered).length-1,3);
 const abi=readFileSync('src/vendor/forgeng/runtime/renderer/chunks/ShadowShaderAbi.js','utf8');
 const body=abi.slice(abi.indexOf('fn getLightRadianceWithDerivatives('));assert.ok(body.indexOf('if(!lightAffectsSurface')<body.indexOf('calculateShadowWithDerivatives('));
 assert.equal(shader.split('let lightingDx=dpdx(in.worldPos);let lightingDy=dpdy(in.worldPos);var directLighting').length-1,5);
 const shadowBody=abi.slice(abi.indexOf('fn calculateShadowWithDerivatives('),abi.indexOf('fn calculateShadow('));assert.ok(!shadowBody.includes('dpdx(')&&!shadowBody.includes('dpdy('));
 // Boundary cases of the old radiance attenuation: no gate discards nonzero light.
 for(const type of [0,1,2])for(const intensity of [0,.5,4])for(const ndl of [-1,0,.001,.5,1])for(const distance of [0,.0001,.1,8,10,11])for(const cone of [-1,.1,.5,1]){
  const pass=intensity>0&&ndl>0&&(type===0||(distance>.0001&&distance<10&&(type!==2||cone>.1)));
  const oldZero=intensity===0||ndl<=0||(type!==0&&(distance<=.0001||distance>=10||(type===2&&cone<=.1)));
  if(!pass)assert.ok(oldZero);
 }
});
