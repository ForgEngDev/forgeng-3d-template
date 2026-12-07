import assert from "node:assert/strict";
import test from "node:test";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {DEFAULTS,ISLAND_MODELS_FORMAT,VERSION} from "../src/contracts.ts";
import {readIslandPreset} from "../src/islandPreset.ts";

test("baked models and neighborhood finishes load without the Buildings module",async t=>{
  const url="https://example.invalid/release/island-plan.bin";
  const pack=new Packr({structuredClone:true});
  const packet=value=>new Response(gzipSync(pack.pack(value)));
  const world={version:VERSION,settings:DEFAULTS,region:{models:[]}};
  const models=[{name:"A"}];
  const positions=new Float32Array([0,1,-0]);
  const center=[-0,1,2];
  const finishes={shells:[{geometry:{positions}}],groups:[{parts:[{center}]}],panes:[],glass:[],litRooms:[],drapes:[]};
  let includeFinishes=true,planReads=0;
  t.mock.method(globalThis,"fetch",async resource=>{
    if(String(resource)===url)return packet({format:1,world,modelCount:1,signedZeros:[]});
    const finishPacket=includeFinishes?{finishes,finishSignedZeros:[[center,"0"]]}:{};
    return packet({format:ISLAND_MODELS_FORMAT,modelCount:1,models,...finishPacket});
  });
  const read=()=>readIslandPreset(url,DEFAULTS,()=>assert.fail("Baked models should not request the Buildings module"),()=>{planReads++;});
  const baked=await read();
  assert.deepEqual(baked.world.region.models,models);
  assert.deepEqual(baked.finishes,finishes);
  includeFinishes=false;
  const legacy=await read();
  assert.deepEqual(legacy.world.region.models,models);
  assert.equal(legacy.finishes,undefined);
  assert.equal(planReads,2);
});

test("the model fallback keeps the garage and housing variants referenced by the Garden Courts plan",async t=>{
  const url="https://example.invalid/release/island-plan.bin";
  const pack=new Packr({structuredClone:true});
  const sites=[{civicParcel:"cape-garden-courts-test",model:28}];
  const world={version:VERSION,settings:DEFAULTS,region:{models:[],sites}};
  t.mock.method(globalThis,"fetch",async resource=>String(resource)===url
    ?new Response(gzipSync(pack.pack({format:1,world,modelCount:33,signedZeros:[]})))
    :new Response(null,{status:404}));
  const {world:result}=await readIslandPreset(url,DEFAULTS,async()=>{},()=>{});
  assert.equal(result.region.models[28].family,"garageRow");
  assert.ok(result.region.models[28].near.every(part=>!part.id.startsWith("vehicle:approach:")));
  assert.ok(result.region.models.slice(29).every(model=>model.family==="residential"&&model.entries.length));
});
