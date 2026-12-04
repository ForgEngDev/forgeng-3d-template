import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import vm from "node:vm";
import {rgb,applySurface} from "../../src/scene/materials.ts";
import {setInstance} from "../../src/scene/instances.ts";
import {sidewalkConcreteColor} from "../src/proceduralFacade.ts";
import {sidewalkGuardColor} from "../src/sidewalkGuards.ts";

// Exercise the application path with the shipped engine's scalar setters and headless material stubs.
test("sector ground and curb materials receive finite linear RGBA channels",async()=>{
  const input=readFileSync(new URL("../src/sectorMaterials.ts",import.meta.url),"utf8");
  const code=stripTypeScriptTypes(input.replace(/^import .*;\r?\n/gm,"").replace(/^export /gm,""),{mode:"transform"});
  let groundApplications=0,concreteApplications=0;
  const factory=vm.runInNewContext(code+";sectorMaterials",{
    rgb,applySurface,setInstance,sidewalkConcreteColor,sidewalkGuardColor,URLSearchParams,location:{search:""},
    acquireFacadeMaterial:(_,finish)=>{assert.equal(finish,"sidewalk");return {apply:()=>concreteApplications++};},
    readIslandSoil:async()=>({}),GroundDetail:class{},
    neighborhoodMaterials:async()=>({bakeLandscape:()=>({}),applyLandscape:()=>{groundApplications++;}}),
  });
  const scene={getEngine:()=>({getDevice:()=>({})})}, colors=[];
  const mesh={setInstanceMatrix(){},setInstanceColor(index,r,g,b,a){assert.equal(index,0);colors.push([r,g,b,a]);},
    setColor(r,g,b,a){assert.deepEqual([r,g,b,a],[1,1,1,1]);},getMaterial:()=>({})};
  const api=await factory(scene,new URL("https://example.invalid/"),new AbortController().signal,{},()=>{});
  await api.apply(mesh,"terrain");
  await api.apply(mesh,"curbs");
  await api.apply(mesh,"sidewalks");
  await api.apply(mesh,"sidewalkGuards");
  assert.equal(groundApplications,1);
  assert.equal(concreteApplications,1);
  assert.deepEqual(colors,[[1,1,1,1],[...rgb("#b6bfc3"),1],[...rgb(sidewalkConcreteColor),1],[...rgb(sidewalkGuardColor),1]]);
});
