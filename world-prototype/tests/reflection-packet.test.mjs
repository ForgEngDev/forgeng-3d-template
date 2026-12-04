import assert from "node:assert/strict";
import test from "node:test";
import {gzipSync} from "node:zlib";
import {Packr} from "msgpackr";
import {REFLECTION_SIZE} from "../src/reflectionField.ts";
import {tryBakedReflection} from "../src/reflectionPacket.ts";

test("the full renderer only adopts a compatible, successfully uploaded baked reflection", async t => {
  const data = new Uint8Array(REFLECTION_SIZE * REFLECTION_SIZE * 4);
  const field = {size: REFLECTION_SIZE, data};
  const release = {field, volumes: data.slice()};
  const url = new URL("https://example.invalid/island-reflection.bin");
  const packer = new Packr({structuredClone: true});
  let packet = release;
  t.mock.method(globalThis, "fetch", async () => new Response(gzipSync(packer.pack(packet))));
  let uploads = 0;
  const upload = async () => ++uploads;
  assert.equal(await tryBakedReflection(url, upload), 1);
  for (packet of [
    {}, {field: {...field, size: REFLECTION_SIZE / 2}, volumes: release.volumes},
    {field: {...field, data: data.subarray(4)}, volumes: release.volumes},
    {field, volumes: data.subarray(4)}, {field, volumes: new Float32Array(data.buffer)},
  ]) {
    assert.equal(await tryBakedReflection(url, upload), undefined);
  }
  assert.equal(uploads, 1);
  packet = release;
  assert.equal(await tryBakedReflection(url, async () => { throw Error("GPU upload failed"); }), undefined);
});
