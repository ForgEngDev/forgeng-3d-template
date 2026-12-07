import {test} from "node:test";
import assert from "node:assert/strict";
import {generateCatalog} from "../src/scene/catalogData.ts";
import {getBuildingAsset,getBuildingSpec} from "../src/api/buildingsApi.ts";
import {overlaps,shape} from "./geometry-helpers.mjs";

const settings={family:"tower",floors:12,basement:true,basementFloors:1,slope:0,clearance:350,yard:true,attic:false};

test("cross and ring towers expose connected floor plans and real open spaces",()=>{
  assert.ok(getBuildingSpec("tower").forms.includes("cross"));
  assert.ok(getBuildingSpec("tower").forms.includes("ring"));
  for(const form of ["cross","ring"])for(const preset of ["compact","family","large"]){
    const m=generateCatalog(preset,1,{...settings,form});
    const {axesX:x,axesZ:z}=m;
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const expected=form==="cross"?i>0&&i<4||j>0&&j<4:j!==2||i===0||i===4;
      const bays=m.massing.filter(({rect})=>rect.x0===x[i]&&rect.z0===z[j]);
      assert.equal(bays.length,expected?settings.floors:0,`${form}/${i}/${j}`);
    }
    const reachable=new Set(["outside","courtyard"]),queue=[...reachable],links=[
      ...m.openings.filter(o=>o.type!=="window").map(o=>o.connects),...m.circulation,
    ];
    for(const from of queue)for(const edge of links)if(edge.includes(from))for(const to of edge){
      if(!reachable.has(to)){reachable.add(to);queue.push(to);}
    }
    assert.ok(m.rooms.every(r=>reachable.has(r.id)&&r.area>0));
    assert.equal(m.shafts.length,2);
    const entrances=m.walls.filter(w=>w.axis==="x"&&w.at===0).flatMap(w=>w.openings);
    assert.ok(entrances.some(o=>o.level===0&&o.type==="door"&&o.connects.includes("outside")));
    if(form==="ring"){
      assert.ok(m.parts.some(p=>p.id==="courtyard:slab"));
      assert.ok(!m.parts.some(p=>p.kind==="roofing"&&Math.abs(p.center[0])<.1&&Math.abs(p.center[2])<.1));
    }
  }
});

test("both shapes preserve ground-floor walls, decks and stairs without overlaps",()=>{
  for(const form of ["cross","ring"]){
    const m=generateCatalog("family",1,{...settings,form,storefronts:false});
    const level=m.parts.filter(p=>p.level===0||p.id.startsWith("courtyard:")||p.id.startsWith("forecourt:"));
    const solids=level.map(p=>[p,shape(p)]);
    for(let i=0;i<solids.length;i++)for(let j=0;j<i;j++){
      const [a,sa]=solids[i],[b,sb]=solids[j];
      assert.ok(!overlaps(sa,sb),`${form}: ${a.id} overlaps ${b.id}`);
    }
  }
});

test("tall cross and ring towers stay within geometry budgets",()=>{
  for(const form of ["cross","ring"]){
    const {model,joinery}=getBuildingAsset("tower",2,{preset:"large",form,urbanGrid:"6x4",floors:56,basementFloors:4});
    const groups=Object.values(Object.groupBy(model.parts,p=>p.kind));
    assert.ok(groups.every(parts=>parts.length<=30000),form);
    const glass=joinery.pieces.filter(p=>p.kind==="glass");
    assert.ok(glass.length<=3200,`${form}: ${glass.length} glazing panels`);
  }
});
