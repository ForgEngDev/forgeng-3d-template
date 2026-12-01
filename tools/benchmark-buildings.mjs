import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {generateCatalog} from '../src/scene/catalogData.ts';
import {FAMILIES} from '../src/scene/families.ts';
import {DEFAULT_SITE} from '../src/scene/siteData.ts';
import {prepareLifts} from '../src/scene/lifts.ts';
import {frameFinishPlan,instanceCapacity} from '../src/scene/frameFinish.ts';
import {compileStaticBatches,shouldUseStaticBatches,staticBatchBytes} from '../src/scene/staticBatches.ts';

// CPU preparation and submitted geometry counts, NOT GPU frame-time or FPS.
const out=process.argv[2]??'.releases/performance/current.json',runs=Number(process.env.BENCH_RUNS??3),rows=[];
for(const f of FAMILIES){
 const samples=[];let metrics;
 for(let run=0;run<runs+1;run++){
  const start=performance.now(),m=generateCatalog('family',1,{...DEFAULT_SITE,family:f.id,floors:f.floors,form:'rectangle',attic:false,slope:0,basementFloors:Math.min(1,f.belowMax),basement:f.belowMax>0});prepareLifts(m);
  const generated=performance.now(),plan=frameFinishPlan(m),end=performance.now(),compiled=compileStaticBatches(plan),compiledAt=performance.now(),useCompiled=shouldUseStaticBatches(plan,compiled);
  const active=plan.filter(b=>!b.contactOnly),rawTriangles=plan.reduce((n,b)=>n+b.geometry.indices.length/3*b.parts.length,0),triangles=active.reduce((n,b)=>n+b.geometry.indices.length/3*b.parts.length,0);
  metrics={family:f.id,floors:f.floors,parts:m.parts.length,batches:plan.length,activeDraws:useCompiled?compiled.length:active.length,path:useCompiled?'compiled':'instanced',triangles,rawTriangles,compiledBytes:useCompiled?staticBatchBytes(compiled):0,allocatedInstances:plan.reduce((n,b)=>n+instanceCapacity(b.parts.length),0)+(useCompiled?compiled.length:0)};
  if(run)samples.push({generateMs:generated-start,planMs:end-generated,compileMs:compiledAt-end,prepareMs:compiledAt-generated});
 }
 const median=key=>samples.map(s=>s[key]).sort((a,b)=>a-b)[Math.floor(samples.length/2)];
 const row={...metrics,generateMs:median('generateMs'),planMs:median('planMs'),compileMs:median('compileMs'),prepareMs:median('prepareMs'),samples};rows.push(row);console.log(JSON.stringify(row));
}
writeFileSync(out,JSON.stringify({version:1,measuredAt:new Date().toISOString(),node:process.version,method:'one warm-up + median of repeated Node CPU runs; submitted opaque finish geometry only, not GPU time',preset:'family',seed:1,form:'rectangle',rows},null,2)+'\n');
