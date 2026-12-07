import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {gzipSync,gunzipSync} from "node:zlib";
import {Packr,Unpackr} from "msgpackr";
import {neighborhoodContactGroups} from "../src/buildingFinishes.ts";
import {bakeTownContacts} from "../src/townContacts.ts";

const [manifestPath,sourceDir,target]=process.argv.slice(2);
if(!target)throw Error("Usage: node tools/transfer-contact-geometry.mjs RELEASE_JSON BAKED_DIR OUTPUT_MODELS");
const release=JSON.parse(readFileSync(manifestPath,"utf8"));
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const unpack=new Unpackr();
function verifiedPacket(name){
  const data=readFileSync(join(sourceDir,name));
  assert.equal(sha(data),release.files.find(file=>file.path===name)?.sha256,name);
  return unpack.unpack(gunzipSync(data));
}
const plan=verifiedPacket("island-plan.bin"),archive=verifiedPacket("island-models.bin");
const {world}=plan;
assert.equal(world.version,release.worldVersion);
assert.equal(plan.modelCount,archive.models.length);
for(const [owner,key] of plan.signedZeros??[])owner[key]=-0;
for(const [owner,key] of archive.finishSignedZeros??[])owner[key]=-0;

let outside=0,inside=0,partsChanged=0;
const pop=mask=>mask.toString(2).replaceAll("0","").length;
for(const model of archive.models){
  model.near=bakeTownContacts(model.near);
  for(const part of model.near){
    if(!part.contactMasks)continue;
    partsChanged++;
    if(!part.indoor)outside+=2*(6-pop(part.contactMasks[0]));
    inside+=2*(6-pop(part.contactMasks[1]));
  }
}
const old=archive.finishes;
const groups=neighborhoodContactGroups(world,old.groups);
assert.ok(groups.length&&groups.length<=old.groups.length);
archive.finishes={...old,groups};
const triangleCount=groups=>groups.reduce((sum,g)=>sum+g.parts.length*(g.geometry==="cube"?12:g.geometry.indices.length/3),0);
const summary={models:archive.models.length,partsChanged,outside,inside,neighborhoodBefore:triangleCount(old.groups),neighborhoodAfter:triangleCount(archive.finishes.groups)};
assert.ok(summary.neighborhoodAfter<=summary.neighborhoodBefore);

const fields=[],seen=new Set();
function collectSignedZeros(value){
  if(!value||typeof value!=="object"||seen.has(value)||ArrayBuffer.isView(value))return;
  seen.add(value);
  for(const [key,item] of Object.entries(value)){
    if(Object.is(item,-0))fields.push([value,key]);
    else collectSignedZeros(item);
  }
}
collectSignedZeros(archive.finishes);
archive.finishSignedZeros=fields;
writeFileSync(target,gzipSync(new Packr({structuredClone:true}).pack(archive),{level:6}));
console.log(JSON.stringify(summary));
