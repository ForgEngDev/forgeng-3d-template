import test from "node:test";
import assert from "node:assert/strict";
import {hotelArrivalCamera,quayHotel} from "../src/quayHotel.ts";
import {cabAssets,cabChoreography,doorPose} from "../src/quayCab.ts";
import {getVehicleAsset} from "../src/vendor/vehicles/vehicles.esm.js";

function waterfront(){
  const skin={positions:new Float32Array([-4,.4,-13,-3,.4,-13,-3,3,-13, 9,.4,-13,10,.4,-13,10,3,-13]),
    indices:Uint32Array.of(0,1,2,3,4,5),normals:new Float32Array(18),colors:new Float32Array(24),uvs:new Float32Array(12)};
  const model={entry:[0,-13],entryHeight:.35,skins:[{finish:"street-glazing",geometry:skin}]};
  const site={origin:[6028,16,-225],yaw:0,model:0,civicParcel:"Cape North Avenue 14-2",frontStreet:"quay"};
  const road={id:"quay",width:7.2,points:[[6000,15,-252],[6060,18,-252]]};
  return {roads:[],region:{sites:[site,{...site,civicParcel:"Neighbour"}],models:[model],roads:[road]}};
}
test("only the hotel frontage switches to transparent close glazing, retaining distant and neighbouring windows",()=>{
  const world=waterfront(),hotel=quayHotel(world),original=world.region.models[0].skins[0];
  assert.ok(hotel);
  const near=hotel.solidRegion.models.at(-1).skins[0];
  assert.deepEqual([...near.geometry.indices],[3,4,5]);
  assert.deepEqual([...near.middle.indices],[3,4,5]);
  assert.equal(near.distant,original.geometry);
  const glass=hotel.glassRegion.models.at(-1).skins.find(s=>s.finish==="entry-glazing").geometry;
  assert.deepEqual([...glass.positions],Array.from(original.geometry.positions.slice(0,9)));
  assert.ok(glass.uvs.every(x=>x===-1));
  assert.equal(hotel.solidRegion.sites[1],world.region.sites[1]);
  assert.equal(original.geometry.indices.length,6);
});
test("the guest starts on the passenger side of the surveyed road and crosses the entrance to reception",()=>{
  const hotel=quayHotel(waterfront()),start=hotel.step(14).position,threshold=hotel.point(0,0,0),end=hotel.step(32).position;
  assert.ok(Math.abs(hotel.taxiPose[13]-(15+(hotel.taxiPose[12]-6000)*.05+.055))<.001);
  assert.ok(start[2]>hotel.taxiPose[14]&&start[2]<threshold[2]);
  assert.ok(end[2]>threshold[2]+1&&end[0]<threshold[0]-1);
  hotel.step(55);
  assert.equal(hotel.motion.visible,false);
  assert.deepEqual(hotel.step(70).position,start);
  assert.deepEqual(hotel.step(22).position,hotel.step(78).position);
});

test("the cab stops before the passenger door opens and leaves after the case is collected",()=>{
  assert.ok(cabChoreography(3).travel<0);
  for(const t of [8,9.8,11.6,14.5,18])assert.equal(Math.abs(cabChoreography(t).travel),0);
  assert.equal(cabChoreography(9.8).opening,1);
  assert.equal(cabChoreography(11.7).emerge,1);
  assert.equal(cabChoreography(13.5).grab,1);
  assert.equal(cabChoreography(15).opening,0);
  assert.ok(cabChoreography(25).travel>0&&cabChoreography(25).lane<0);
});

test("the arrival camera follows the guest, adjacent businesses and the physical bus stop",()=>{
  const world=waterfront(),region=world.region;
  region.sites[1]={...region.sites[0],origin:[5980,16,-225],civicParcel:"Cape North Avenue 14-1"};
  region.streetFixtures={stops:[{roadId:"cape-core-0--2_1--2",origin:[5858.46,12,-250],yaw:.25}]};
  const hotel=quayHotel(world),camera=hotelArrivalCamera(region);
  assert.equal(hotel.actors.length,5);
  assert.equal(hotel.street.signs.length,4);
  for(const t of [5,10,13,22,35,43,48])assert.ok([...camera(t).eye,...camera(t).look].every(Number.isFinite));
  assert.ok(camera(35).look[0]>camera(43).look[0]);
  assert.ok(Math.abs(camera(48).look[0]-5858.46)<1);
  const barista=hotel.street.actors[0],shopper=hotel.street.actors[1];
  hotel.step(2);const former=barista.position;
  hotel.step(6);assert.notDeepEqual(barista.position,former);assert.ok(shopper.moving);
});

test("the taxi door keeps the stock geometry area and rotates around a fixed hinge",()=>{
  const stock=getVehicleAsset("taxi",11,{mode:"hero",animateWheels:true});
  const [body,door]=cabAssets(stock);
  assert.equal(body.wheels,stock.wheels);
  assert.equal(door.wheels.length,0);
  function area(mesh){
    const {positions:p,indices}=mesh;
    assert.equal(mesh.normals.length,p.length);
    assert.equal(mesh.uvs.length,2*p.length/3);
    assert.equal(mesh.colors.length,4*p.length/3);
    let total=0;
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.subarray(i,i+3).map(v=>3*v);
      const ab=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]];
      const ac=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]];
      total+=Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])/2;
    }
    return total;
  }
  for(const part of ["details","paint","glass"]){
    const leaf=area(door.body[part]);
    assert.ok(leaf>0,part);
    assert.ok(Math.abs(area(stock.body[part])-area(body.body[part])-leaf)<1e-4,part);
  }
  const pose=Float32Array.of(0,.1,-1,0,0,1,0,0,1,0,0,0,12,4,20,1);
  assert.deepEqual(doorPose(pose,0),pose);
  const open=doorPose(pose,1);
  for(let i=0;i<3;i++){
    const hinge=m=>m[12+i]-.04*m[i]+.92*m[8+i];
    assert.ok(Math.abs(hinge(open)-hinge(pose))<1e-5);
  }
});
