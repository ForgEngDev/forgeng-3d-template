import test from "node:test";
import assert from "node:assert/strict";
import { WorldCamera } from "../src/camera.ts";
import { testCamera } from "./testCamera.mjs";

test("a bookmarked tour pose is applied once and a live tour yields to free flight", () => {
  const controller = new WorldCamera(testCamera([0,0,0], [0,0,-1]));
  controller.focus(20,40,"riva-tour");
  assert.equal(controller.acceptTourPose("#t=0",false),true);
  assert.equal(controller.acceptTourPose("#t=0",false),false);
  controller.keys.add("w");
  controller.update(.05);
  controller.keys.clear();
  assert.equal(controller.acceptTourPose("#t=0",false),false);
  assert.equal(controller.acceptTourPose("#t=10",false),true);
  assert.equal(controller.acceptTourPose("",false),true);
  assert.equal(controller.acceptTourPose("",false),true);
  controller.keys.add("d");
  controller.update(.05);
  controller.keys.clear();
  assert.equal(controller.acceptTourPose("",false),false);
  assert.equal(controller.acceptTourPose("#t=0",true),true);
  controller.focus(20,40,"riva-tour");
  assert.equal(controller.acceptTourPose("#t=0",false),true);
  controller.destroy();
});

test("free flight starts at the preset eye, turns in place and translates on three independent axes", () => {
  const camera = testCamera([0,0,0], [0,0,-1]);
  const controller = new WorldCamera(camera);
  const originalWindow = globalThis.window;
  globalThis.window = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: new EventTarget(), focus() {}, setPointerCapture() {},
  });
  const send = (target, type, data) => target.dispatchEvent(Object.assign(new Event(type), data));
  const key = (type, key) => send(window, type, {key});
  const eye = () => Array.from(camera.position);
  try {
    controller.attach(canvas);
    controller.target = [1,9,7];
    controller.distance = 100;
    controller.yaw = controller.pitch = 0;
    controller.update(0);
    const start = eye();
    send(canvas, "pointerdown", {pointerType:"mouse", button:0, pointerId:1, clientX:0, clientY:0});
    send(canvas, "pointermove", {pointerId:1, clientX:120, clientY:-95});
    send(canvas, "pointerup", {pointerId:1});
    controller.update(.016);
    assert.deepEqual(eye(), start);
    assert.ok(camera.target[0] > start[0] && camera.target[1] > start[1]);
    for (const [forward, reverse] of [["w","s"], ["d","a"]]) {
      const before = eye();
      key("keydown", forward); controller.update(.05); key("keyup", forward);
      assert.equal(eye()[1], before[1]);
      assert.ok(eye()[0] > before[0]);
      assert.equal(eye()[2] > before[2], forward === "d");
      key("keydown", reverse); controller.update(.05); key("keyup", reverse);
      assert.ok(eye().every((v,i) => Math.abs(v-before[i]) < .0001));
    }
    key("keydown", "e"); controller.update(.05); key("keyup", "e");
    assert.ok(eye()[1] > start[1]);
    assert.equal(eye()[0], start[0]); assert.equal(eye()[2], start[2]);
    key("keydown", "q"); controller.update(.05);
    assert.ok(eye()[1] < start[1]+.001);
    send(window,"blur",{});
    const stopped = eye();
    controller.update(.05); assert.deepEqual(eye(), stopped);
    controller.focus(40,60);
    controller.update(0);
    assert.deepEqual(Array.from(camera.target), controller.target);
    assert.notDeepEqual(eye(), stopped);
  } finally {
    controller.destroy();
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test("the detailed world takes over a moving overview camera at the same pose", () => {
  const camera=testCamera([0,0,0],[0,0,-1]);
  const controller=new WorldCamera(camera);
  assert.equal(controller.retainFlight(),undefined);
  controller.openIsland();
  controller.keys.add("w");controller.update(.05);
  const eye=[...camera.position],yaw=controller.yaw,pitch=controller.pitch;
  const resume=controller.retainFlight();
  controller.focus(10,30,"harbor");
  resume();controller.update(0);
  assert.deepEqual([...camera.position],eye);
  assert.equal(controller.yaw,yaw);assert.equal(controller.pitch,pitch);
  assert.ok(controller.keys.has("w"));
  controller.update(.05);
  assert.notDeepEqual([...camera.position],eye);
  controller.destroy();
});
