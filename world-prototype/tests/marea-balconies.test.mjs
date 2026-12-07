import assert from "node:assert/strict";
import test from "node:test";
import {mareaGeometry,mareaTour} from "../src/mareaBalconies.ts";
import {quayElevations} from "../src/quayVista.ts";
import {districtElevations} from "../src/quayDistrict.ts";

const model={skyline:[{id:"weather-roof:0",center:[0,36.22,0],size:[36.8,.26,27.2]}],width:36.8,depth:27.2,floors:10};
const site={origin:[6028,16,-225],yaw:.262,model:0,civicParcel:"Cape North Avenue 14-2"};
const other={...site,origin:[6060,16,-225],civicParcel:"Cape North Avenue 14-3"};
const region={sites:[site,other],models:[model]};
test("only the hotel's nine front and side galleries supply contact shading and bronze caps",()=>{
  const groups=[...quayElevations(region),...districtElevations(region)];
  assert.equal(groups.flat().filter(box=>box.balcony).length,9*4);
  const {stone,metal,pose}=mareaGeometry(region,groups);
  assert.deepEqual([...pose.slice(12,15)],site.origin);
  for(const mesh of [stone,metal]){
    assert.ok(mesh.indices.length>0);
    assert.ok(Math.max(...mesh.indices)<mesh.positions.length/3);
    for(let i=0;i<mesh.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(i,i+3))-1)<.00001);
    for(let i=1;i<mesh.positions.length;i+=3)assert.ok(mesh.positions[i]>3);
  }
  assert.equal(Math.min(...stone.uvs),0);assert.equal(Math.max(...stone.uvs),1);
  assert.equal(mareaGeometry({...region,sites:[other]},groups),undefined);
});
test("lateral camera clamps both ends and crosses the east corner",()=>{
  const camera=mareaTour(region);
  assert.deepEqual(camera(-1),camera(0));assert.deepEqual(camera(20),camera(12));
  assert.ok(camera(12).eye[0]-camera(0).eye[0]>17);
});
