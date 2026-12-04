import assert from "node:assert/strict";
import test from "node:test";
import {GroundDetail} from "../src/groundDetail.ts";

const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  let time = 0, pending;
  const bakes = [], bound = new Map(), destroyed = [];
  t.mock.method(performance, "now", () => time);
  const overview = {fields: {}, name: "overview"};
  const materials = {
    loadForestDetail: async () => ({}),
    applyLandscape: (mesh, ground) => bound.set(mesh, ground.name),
    bakeLandscape(_cover, _geology, _paths, _forest, [left,top]) {
      const name = left + "," + top;
      bakes.push(name);
      return {name, destroy() { destroyed.push(name); }};
    },
  };
  const device = {queue: {onSubmittedWorkDone: () => pending?.promise ?? Promise.resolve()}};
  const detail = new GroundDetail(materials, new Uint8Array(), new Uint8Array(), [], overview, device);
  for (const x of [0,256,512]) for (const z of [0,256]) detail.add(x+","+z, x, z, 256);
  function move(x, z, driving = true) {
    time += 100;
    detail.update([x,2,z], true, 0, driving ? [x,z] : undefined);
  }
  t.after(() => detail.destroy());
  return {move,bakes,bound,destroyed,hold: () => (pending = Promise.withResolvers())};
}

test("driving bakes the occupied tile first, then the first boundary reached in the vehicle's travel direction", async t => {
  const f = fixture(t);
  f.move(190,190);
  await settle();
  f.move(193,191);
  await settle();
  assert.deepEqual(f.bakes, ["0,0"]);
  f.move(196,192);
  await settle();
  assert.deepEqual(f.bakes, ["0,0","256,0"]);
  assert.equal(f.bound.get("256,0"), "256,0");
  assert.equal(f.bound.has("0,256"), false);
  f.move(196,192);
  assert.equal(f.bound.get("256,0"), "256,0");
  // The driver is still about 60 m from the boundary. An ordinary walker uses the existing 20 m radius.
  f.move(196,192,false);
  await settle();
  assert.equal(f.bound.get("256,0"), "overview");
});

test("teleporting discards a pending road detail bake and samples motion again at the destination", async t => {
  const f = fixture(t);
  f.move(180,100);
  await settle();
  f.move(183,100);
  await settle();
  const upload = f.hold();
  f.move(186,100);
  assert.deepEqual(f.bakes, ["0,0","256,0"]);
  f.move(600,180);
  upload.resolve();
  await settle();
  assert.deepEqual(f.destroyed, ["256,0"]);
  assert.equal(f.bound.has("256,0"), false);
  f.move(600,180);
  await settle();
  assert.equal(f.bound.get("512,0"), "512,0");
  f.move(600,183);
  await settle();
  f.move(600,186);
  await settle();
  assert.equal(f.bound.get("512,256"), "512,256");
});
