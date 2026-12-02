import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const expected = JSON.parse(await readFile('.releases/latest.json','utf8'));
const base = expected.url;
const get = async url => {
  for(let attempt=0;attempt<3;attempt++){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(30000),cache:'no-store'});
      if(attempt===2||response.status<500&&response.status!==429)return response;
      await response.body?.cancel();
    }catch(error){if(attempt===2)throw error;}
    await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
  }
};
const report = {url:base,releaseId:expected.releaseId,checks:[],files:[]};
// The edge proxy and origin both set nosniff. Accept repeated identical values,
// while still rejecting missing or different directives.
const assertNosniff = (response, path = base) => {
  const values = (response.headers.get('x-content-type-options') || '').split(',').map(v=>v.trim());
  assert.ok(values.length > 0 && values.every(v=>v === 'nosniff'), path);
};
const current = await get(base);
assert.equal(current.status,200);
assert.match(current.headers.get('cache-control'),/no-store/);
assertNosniff(current);
const html = await current.text();
assert.ok(html.includes(`/buildings/releases/${expected.releaseId}/assets/`));
assert.ok(!html.includes('src="./assets/'));
report.checks.push('current HTML: 200, no-store, nosniff and immutable asset URLs');
const manifestResponse = await get(new URL('release.json',base));
assert.equal(manifestResponse.status,200);
assert.match(manifestResponse.headers.get('cache-control'),/no-store/);
const manifest = await manifestResponse.json();
assert.equal(manifest.releaseId,expected.releaseId);
assert.equal(manifest.sourceTreeSha256,expected.sourceTreeSha256);
report.checks.push('current metadata matches the packaged source fingerprint');
const checksumsResponse = await get(new URL('SHA256SUMS',expected.versionUrl));
assert.equal(checksumsResponse.status,200);
const entries = (await checksumsResponse.text()).trim().split('\n').map(line=>line.split('  '));
const verifyFile = async ([sha,path])=>{
  const response=await get(new URL(path,expected.versionUrl));
  assert.equal(response.status,200,path);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,path);
  assert.match(response.headers.get('cache-control'),/immutable/,path);
  const mime=response.headers.get('content-type');
  assertNosniff(response,path);
  if(path.endsWith('.js'))assert.match(mime,/javascript/,path);
  if(path.endsWith('.css'))assert.match(mime,/text\/css/,path);
  if(path.endsWith('.svg'))assert.match(mime,/image\/svg\+xml/,path);
  if(path.endsWith('.png'))assert.match(mime,/image\/png/,path);
  if(path.endsWith('.webp'))assert.match(mime,/image\/webp/,path);
  if(path.endsWith('.json'))assert.match(mime,/application\/json/,path);
  if(path.endsWith('.wav'))assert.match(mime,/audio\/(x-)?wav(?:e)?(?:;|$)/,path);
  return {path,bytes:bytes.length,sha256:sha,contentType:mime,cache:response.headers.get('cache-control')};
};
// Avoid a cold CDN burst of hundreds of simultaneous image/audio downloads.
// Every checksum/header assertion still has to pass; retries cover transport only.
for(let offset=0;offset<entries.length;offset+=8){
  const results=await Promise.allSettled(entries.slice(offset,offset+8).map(verifyFile));
  for(const result of results){if(result.status==='rejected')throw result.reason;report.files.push(result.value);}
}
report.checks.push('Every immutable release file matches SHA256SUMS; cache and runtime MIME verified');
for(const path of ['/buildings?debug=1','/buildings/','/buildings/current']){
  const response=await fetch(new URL(path,base),{redirect:'manual',signal:AbortSignal.timeout(20000)});
  assert.equal(response.status,302,path);
  assert.equal(response.headers.get('location'),base+(path.includes('?')?'?debug=1':''));
}
report.checks.push('Canonical redirects preserve query parameters');
const apiCatalogResponse = await get(new URL('/buildings/api/v1/catalog.json', base));
assert.equal(apiCatalogResponse.status, 200, '/buildings/api/v1/catalog.json');
assert.match(apiCatalogResponse.headers.get('cache-control'), /no-store/);
assert.equal(apiCatalogResponse.headers.get('access-control-allow-origin'), '*');
const apiCatalog = await apiCatalogResponse.json();
assert.equal(apiCatalog.releaseId, expected.releaseId);
assert.equal(apiCatalog.immutableModuleUrl, `${expected.versionUrl}api/v1/buildings.esm.js`);
assert.ok(Array.isArray(apiCatalog.buildings) && apiCatalog.buildings.length >= 28);
const apiModuleResponse = await get(new URL('/buildings/api/v1/buildings.esm.js', base));
assert.equal(apiModuleResponse.status, 200, '/buildings/api/v1/buildings.esm.js');
assert.match(apiModuleResponse.headers.get('content-type'), /javascript/);
assert.equal(apiModuleResponse.headers.get('access-control-allow-origin'), '*');
report.checks.push('Buildings Delivery API v1 catalog.json and buildings.esm.js verified with CORS');
report.passed=true;
await mkdir('docs/deployment',{recursive:true});
await writeFile('docs/deployment/http.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,filesVerified:report.files.length,files:undefined},null,2));
