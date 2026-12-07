import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {roadPaintSurfaceMode,setRoadPaintDepth} from "../src/roadPaintDepth.ts";
import {roadPaintDepth} from "../tools/road-paint-depth.ts";

test("only separate street paint uses the depth offset",()=>{
  const modes=[];
  const mesh={setSurfaceMode(mode){modes.push(mode);}};
  for(const name of ["terrain","roads","motorwayAsphalt","marks","cityCrossings","sportsPaint"])
    setRoadPaintDepth(mesh,name);
  assert.deepEqual(modes,[roadPaintSurfaceMode,roadPaintSurfaceMode]);
});

test("camera depth and color passes apply the same paint offset without changing shadow passes",()=>{
  for(const [name,count] of [["shader-stack",4],["embedded-wgsl",1]]){
    const raw=readFileSync(new URL("../../src/vendor/forgeng/runtime/renderer/forge-pipeline-"+name+".esm.js",import.meta.url),"utf8");
    const transformed=roadPaintDepth(raw,name==="shader-stack");
    const bias=transformed.match(/let bias=min\([^;]+;/g).filter(line=>line.includes("abs(eyeClipZ)"));
    assert.equal(bias.length,count);
    for(const expr of bias)assert.match(expr,/\.w\*1\.9073486e-6,abs\(eyeClipZ\)\*\.45\/max/);
    const shadows=s=>[...s.matchAll(/@vertex fn vs_shadow[^\"]+/g)].map(m=>m[0]);
    assert.deepEqual(shadows(transformed),shadows(raw));
  }
});
