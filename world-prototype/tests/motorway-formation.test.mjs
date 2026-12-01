import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULTS} from "../src/contracts.ts";
import {motorwayCrossfall} from "../src/motorwayFormation.ts";
import {Terrain} from "../src/terrain.ts";

const x=5320,z=2711;
const bed={id:"ring-coastal",kind:"road",motorway:true,halfWidth:17,blend:44,operation:"cut-fill",
  points:[[x-140,20,z],[x+140,20,z]]};
const deck={...bed,cutOnly:true,points:[[x+140,20,z],[x+300,20,z]]};
function terrain(base,edits) {
  const t=new Terrain(DEFAULTS,edits);
  t.base=base;
  return t.enableCache();
}

test("a remote A1 has the same crowned subgrade under both travel directions and the merge lane",()=>{
  const feeder={id:"ramp",kind:"road",halfWidth:3.2,blend:10,operation:"cut-fill",
    points:[[x,30,z+47],[x,20,z]]};
  const t=terrain((x,z)=>14+Math.sin(x*.9)*1.5+Math.sin(z*.7),[bed,feeder]);
  for(let offset=-13;offset<=13;offset+=.5) {
    const h=t.height(x,z+offset);
    assert.ok(Math.abs(h-(20+motorwayCrossfall(offset)-.19))<1e-8);
    const actual=t.surface(x,z+offset);
    assert.ok(actual<20+motorwayCrossfall(offset),"terrain triangles stay beneath the pavement");
    assert.ok(Math.abs(actual-h)<.06,"the hill's coarse source cells resolve the roadbed locally");
  }
});

test("cut and fill shoulders tie back into the existing hillside within the corridor",()=>{
  for(const [ground,gradient] of [[14,-.25],[26,1/3]]) {
    const t=terrain(()=>ground,[bed]);
    for(const side of [-1,1]) {
      const near=t.height(x,z+side*22),far=t.height(x,z+side*26);
      assert.ok(Math.abs((far-near)/4-gradient)<1e-8);
      assert.equal(t.height(x,z+side*62),ground);
    }
  }
});

test("a deck excavates only high ground while the feeder below and the soil beyond the abutment keep their levels",()=>{
  const street={id:"underpass",kind:"road",halfWidth:6,blend:4,operation:"cut-fill",
    points:[[x+195,8,z-40],[x+195,8,z+40]]};
  for(const ground of [-5,12,27]) {
    const t=terrain(()=>ground,[bed,deck,street]);
    assert.equal(t.height(x+195,z),8,"underpassing road stays at its independent level");
    assert.equal(t.height(x+230,z),Math.min(ground,20-.19),"the deck only needs a cut in high ground");
    assert.equal(t.height(x+70,z),20-.19,"approach earth supports the road");
    assert.equal(t.height(x+230,z+62),ground,"ground beyond the cut stays outside the footprint");
  }
});
