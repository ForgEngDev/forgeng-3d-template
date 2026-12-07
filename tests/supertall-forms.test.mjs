import {test} from "node:test";
import assert from "node:assert/strict";
import {getBuildingAsset,getBuildingSpec} from "../src/api/buildingsApi.ts";
import {interiorLampPlan} from "../src/scene/interiorData.ts";
import {prepareLifts} from "../src/scene/lifts.ts";
import {roomSwitchPlan} from "../src/scene/roomLighting.ts";
import {compileTownModel} from "../world-prototype/src/townArchitecture.ts";

test("the supertall catalog offers Y, + and O separately from glass skyscrapers",()=>{
  assert.deepEqual(getBuildingSpec("supertall").forms,["stepped","cross","ring"]);
  const y=getBuildingAsset("supertall",1867,{floors:80});
  assert.ok(y.model.tiers.length>0);
  assert.equal(prepareLifts(y.model).length,6);
  for(const form of ["cross","ring"]){
    const glass=getBuildingAsset("tower",1867,{form,floors:16});
    assert.equal(glass.model.floorCount,16);
    assert.equal(prepareLifts(glass.model).length,2);
  }
});

for(const form of ["cross","ring"]){
  test(`supertall ${form} keeps its footprint and reachable rooms through 180 floors`,()=>{
    const {model,joinery,lod2}=getBuildingAsset("supertall",1867,{preset:"large",form,floors:180,basementFloors:6});
    assert.equal(model.storeys.length,186);
    assert.equal(model.profile.pitch,4000);
    const {axesX:x,axesZ:z}=model;
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const active=form==="cross"?i>0&&i<4||j>0&&j<4:j!==2||i===0||i===4;
      assert.equal(model.massing.filter(({rect})=>rect.x0===x[i]&&rect.z0===z[j]).length,active?180:0);
    }

    const links=new Map();
    for(const [a,b] of [...model.circulation,...model.openings.filter(o=>o.type!=="window").map(o=>o.connects)]){
      for(const [from,to] of [[a,b],[b,a]])links.set(from,[...(links.get(from)??[]),to]);
    }
    const reachable=new Set(["outside"]);
    for(const from of reachable)for(const to of links.get(from)??[])reachable.add(to);
    assert.ok(model.rooms.every(r=>reachable.has(r.id)&&r.area>0));
    assert.equal(model.stairOpenings.length,2);
    assert.deepEqual(prepareLifts(model).map(d=>[d.first,d.last]),Array(4).fill([-6,179]));
    assert.equal(interiorLampPlan(model).length,model.rooms.length);
    assert.equal(roomSwitchPlan(model).length,model.rooms.length);
    assert.ok(Object.values(Object.groupBy(model.parts,p=>p.kind)).every(parts=>parts.length<=30000));
    assert.ok(joinery.pieces.filter(p=>p.kind==="glass").length<=3200);
    const panes=joinery.openings.filter(o=>o.glazing==="curtain");
    const firstFloor=panes.filter(o=>o.levelRange[0]===1);
    assert.equal(firstFloor.length,form==="cross"?12:8);
    assert.equal(panes.filter(o=>o.levelRange[1]===179).length,firstFloor.length);
    assert.ok(lod2.length<model.parts.length/20);
  });
}

test("the ring courtyard stays open under both the preview and city roofs",()=>{
  const {model,joinery,lod2}=getBuildingAsset("supertall",1867,{preset:"family",form:"ring",floors:80});
  const {near,far,skyline}=compileTownModel(model,"plain");
  const spansCourt=p=>Math.abs(p.center[0])<p.size[0]/2&&Math.abs(p.center[2])<p.size[2]/2;
  assert.ok(!model.parts.some(p=>p.kind==="roofing"&&spansCourt(p)));
  assert.ok(!lod2.some(p=>p.id.startsWith("lod:curtain:")&&spansCourt(p)));
  assert.ok(skyline.some(p=>p.id.startsWith("crown:orthogonal:")));
  assert.ok(!far.some(p=>p.kind==="roofing"&&spansCourt(p)));
  const inner=joinery.openings.find(o=>o.glazing==="curtain"&&o.leaves[0].pivot[2]<0&&o.leaves[0].outward[2]===1&&o.leaves[0].pivot[2]>-10);
  assert.ok(inner);
  assert.ok(near.some(p=>p.id.startsWith(inner.id+"/skin-pane")&&p.face===3));
});
