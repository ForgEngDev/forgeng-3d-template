import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {CollisionWorld,Walker,spawnPoint} from '../src/scene/physics.ts';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
class LegacyWorld extends CollisionWorld {query(x,z,r){return super.query(x,z,r);}}
const rows=[];
for(const family of ['house','residential','office','tower','supertall']){
 const m=generateCatalog('compact',1,{...DEFAULT_SITE,family,floors:family==='supertall'?80:family==='tower'?12:family==='house'?2:4,attic:false});
 const origin=spawnPoint(m),legacy=new Walker(new LegacyWorld(m.parts)),indexed=new Walker(new CollisionWorld(m.parts));
 const samples={legacy:[],indexed:[]};
 for(let run=0;run<5;run++)for(const key of run%2?['indexed','legacy']:['legacy','indexed']){
  const walker=key==='legacy'?legacy:indexed;walker.spawn(origin);const start=performance.now();
  for(let n=0;n<600;n++)walker.update(1/60,0,0,false);
  if(run)samples[key].push((performance.now()-start)/600);
 }
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
 rows.push({family,legacyMs:median(samples.legacy),indexedMs:median(samples.indexed),legacyCandidates:legacy.world.query(origin[0],origin[2]).length,indexedCandidates:indexed.world.query(origin[0],origin[2],.4,origin[1]-.1,origin[1]+2).length,samples});
}
const result={method:'CPU collision update only; same process, 600 stationary updates per run, one warmup and four alternating measured runs. Not GPU/FPS.',rows};
console.log(JSON.stringify(result,null,2));if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
