import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { spawnSync, execFileSync } from 'node:child_process';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
if (!process.env.npm_execpath) throw new Error('Run with npm run package:release');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function files(dir) {
  const result = [];
  for (const entry of (await readdir(dir, {withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await files(full));
    else if (entry.isFile()) result.push(full);
    else throw new Error(`Unsupported release input: ${full}`);
  }
  return result;
}
const sourceFiles = [];
for (const directory of ['src','css','tests','deploy','tools','public']) sourceFiles.push(...await files(join(root,directory)));
for (const file of ['index.html','package.json','package-lock.json','tsconfig.json','vite.config.ts','vite.api.config.ts','LICENSE']) sourceFiles.push(join(root,file));
const fingerprint = sha((await Promise.all(sourceFiles.sort().map(async file => `${relative(root,file).replaceAll('\\','/')}\0${sha(await readFile(file))}\n`))).join(''));
const createdAt = new Date().toISOString();
const releaseId = `${createdAt.replace(/[-:]/g,'').replace(/\.\d{3}Z/,'Z')}-${fingerprint.slice(0,12)}`;
const prefix = `/buildings/releases/${releaseId}/`;
if (!process.env.npm_execpath) throw new Error('Run with npm run package:release');
const built = spawnSync(process.execPath,[process.env.npm_execpath,'run','build','--',`--base=${prefix}`],{cwd:root,stdio:'inherit'});
if (built.status !== 0) throw new Error(`Build failed: ${built.status}`);
const builtApi = spawnSync(process.execPath,[process.env.npm_execpath,'run','build:api'],{cwd:root,stdio:'inherit'});
if (builtApi.status !== 0) throw new Error(`API build failed: ${builtApi.status}`);
const output = join(root,'.releases',releaseId);
await mkdir(join(root,'.releases'),{recursive:true});
await mkdir(output,{recursive:false});
await cp(join(root,'dist'),output,{recursive:true});
await mkdir(join(output,'api','v1'),{recursive:true});
await cp(join(root,'dist-api','buildings.esm.js'),join(output,'api','v1','buildings.esm.js'));
const apiMod = await import(new URL('../dist-api/buildings.esm.js', import.meta.url).href);
const apiCatalog = {
  apiVersion: apiMod.API_VERSION,
  releaseId,
  createdAt,
  moduleUrl: 'https://play.forgeng.dev/buildings/api/v1/buildings.esm.js',
  immutableModuleUrl: `https://play.forgeng.dev${prefix}api/v1/buildings.esm.js`,
  buildings: apiMod.BUILDING_CATALOG,
};
await writeFile(join(output,'api','v1','catalog.json'),JSON.stringify(apiCatalog,null,2)+'\n');
await cp(join(root,'LICENSE'),join(output,'LICENSE'));
await cp(join(root,'css/fonts/licenses'),join(output,'font-licenses'),{recursive:true});
const runtimeFiles = await files(output);
const metadata = {
  schemaVersion:1, project:'buildings', releaseId, createdAt, baseUrl:prefix,
  sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
  sourceDirty:!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),
  sourceTreeSha256:fingerprint, engine:'ForgeNG 3.4.2',
  files:await Promise.all(runtimeFiles.map(async file=>({path:relative(output,file).replaceAll('\\','/'),sha256:sha(await readFile(file))}))),
};
await writeFile(join(output,'release.json'),JSON.stringify(metadata,null,2)+'\n');
const sums = await Promise.all((await files(output)).map(async file=>`${sha(await readFile(file))}  ${relative(output,file).replaceAll('\\','/')}\n`));
await writeFile(join(output,'SHA256SUMS'),sums.join(''));
const archive = `${output}.tar.gz`;
execFileSync('tar',['-czf',archive,'-C',output,'.'],{cwd:root});
const receipt = {releaseId,url:'https://play.forgeng.dev/buildings/current/',versionUrl:`https://play.forgeng.dev${prefix}`,archive,archiveSha256:sha(await readFile(archive)),sourceTreeSha256:fingerprint};
await writeFile(join(root,'.releases','latest.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
