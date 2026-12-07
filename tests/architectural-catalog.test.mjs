import {test} from "node:test";
import assert from "node:assert/strict";
import {getBuildingAsset,getBuildingSpec} from "../src/api/buildingsApi.ts";
import {ARCHITECTURAL_FAMILIES} from "../src/scene/architecturalFamilies.ts";
import {CollisionWorld,spawnPoint,Walker} from "../src/scene/physics.ts";

const landmarks={
  coastalVilla:"pool-basin",
  sportsArena:"arena-roof",
  aquaticCentre:"aquatics-roof",
  stadium:"stadium-west-roof",
  marketHall:"market-clerestory",
  airportTerminal:"terminal-roof",
  airportHangar:"hangar-door",
  controlTower:"tower-cab",
  railShelter:"roofing",
  ferryShelter:"shelter-roof",
  marketStall:"stall-counter",
};

test("map architecture is selectable through the public generator at every preset",()=>{
  for(const {id,floors} of ARCHITECTURAL_FAMILIES){
    assert.deepEqual(getBuildingSpec(id).forms,["rectangle"]);
    for(const preset of ["compact","family","large"]){
      const {model,lod1,lod2}=getBuildingAsset(id,1,{preset,slope:preset==="large"?-20:0});
      const shape=id==="railStation"
        ? model.parts.find(p=>p.id.startsWith(preset==="compact"?"hall-front-window":"hall-nave-roof"))?.id
        : landmarks[id];
      assert.ok(shape,id);
      assert.equal(model.family,id);
      assert.equal(model.storeys.length,floors);
      assert.ok(model.parts.some(p=>p.id===shape),id);
      assert.ok(lod1.some(p=>p.id===shape),id);
      assert.ok(lod2.length>0&&lod2.length<=lod1.length,id);
      assert.equal(new Set(model.parts.map(p=>p.id)).size,model.parts.length,id);
      for(const p of model.parts){
        assert.ok(p.center.every(Number.isFinite),p.id);
        assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0),p.id);
      }
      const walker=new Walker(new CollisionWorld(model.parts));
      const start=spawnPoint(model);
      walker.spawn(start);
      for(let i=0;i<30;i++)walker.update(1/60,0,0,false);
      assert.ok(walker.grounded,id);
      assert.ok(Math.abs(walker.position[1]-start[1])<.1,id);
    }
  }
});

test("variant controls select the same distinct sizes used on the map",()=>{
  const villas=[0,1,2].map(seed=>getBuildingAsset("coastalVilla",seed).metrics.widthM);
  assert.equal(new Set(villas).size,3);
  const terminals=["compact","family","large"].map(preset=>getBuildingAsset("airportTerminal",1,{preset}).metrics.widthM);
  assert.ok(terminals[0]<terminals[1]&&terminals[1]<terminals[2]);
  const compact=getBuildingAsset("railStation",1,{preset:"compact"}).model;
  const main=getBuildingAsset("railStation",1,{preset:"large"}).model;
  assert.ok(main.height>compact.height);
  assert.ok(main.parts.some(p=>p.id.startsWith("hall-nave-roof")));
});
