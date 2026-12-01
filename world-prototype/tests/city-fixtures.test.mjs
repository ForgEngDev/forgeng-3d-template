import test from "node:test";
import assert from "node:assert/strict";
import {planCityStreetFixtures,signalColor} from "../src/cityStreetFixtures.ts";
import {fixtureMesh,fixtureCollision} from "../src/cityFixtureMeshes.ts";
import {buildCityFixtureRenderer} from "../src/cityFixtureRenderer.ts";
import {cityPavement} from "../src/cityPavement.ts";

function arterialJunction(){
  const roads=[[82,0,14],[0,81,6.3],[-83,0,14],[0,-79,6.3]].map(([x,z,width],i)=>({
    id:"cape-arm-"+i,from:"cape-center",to:"cape-"+i,width,points:[[0,2,0],[x,2,z]],maxGrade:0,
  }));
  return {roads,trees:[],walks:[],sites:[],models:[],settlements:[{id:"cape",center:[0,2,0],focus:[0,2,0]}]};
}
const ground={surface:()=>2};

test("a new peninsula neighbourhood and the original centre both retain their traffic fixtures",()=>{
  const region=arterialJunction();
  const extension=region.roads.map(road=>({...road,id:road.id.replace("cape-","cape-inland-"),
    from:"peninsula-node-8-12",to:road.to.replace("cape-","survey-"),
    points:road.points.map(([x,y,z])=>[x+550,y,z])}));
  region.roads.push(...extension);
  region.settlements[0].neighborhoods=[{id:"cape-inland",focus:[550,2,0]}];
  const {signals,stops}=planCityStreetFixtures(region,ground);
  assert.equal(signals.filter(s=>s.junction==="cape-center").length,4);
  assert.equal(signals.filter(s=>s.junction==="peninsula-node-8-12").length,4);
  assert.equal(stops.length,4);
  const paving=cityPavement(region);
  assert.ok(paving.surfaces.some(p=>p.kind==="walk" && p.x>500));
});

test("boarding curbs respect building approaches at the far end of a long district",()=>{
  const region=arterialJunction();
  region.settlements[0].center=region.settlements[0].focus=[1450,2,0];
  region.walks=[[[ -90,2,8.55],[90,2,8.55]],[[-90,2,-8.55],[90,2,-8.55]]];
  assert.equal(planCityStreetFixtures(region,ground).stops.length,0);
});

test("traffic heads occupy the approaching right curb and never give conflicting movements green",()=>{
  const region=arterialJunction(),{signals,stops}=planCityStreetFixtures(region,ground);
  assert.equal(signals.length,4);
  assert.equal(stops.length,2);
  assert.equal(stops[0].roadId,stops[1].roadId);
  assert.ok(Math.cos(stops[0].yaw-stops[1].yaw)<-.999);
  for(const h of signals){
    const road=region.roads.find(r=>r.id===h.roadId),c=Math.cos(h.yaw),s=Math.sin(h.yaw);
    assert.ok(Math.abs(-h.origin[0]*s+h.origin[2]*c+road.width/2+.76)<1e-5);
    assert.ok(h.origin[0]*c+h.origin[2]*s>10);
    assert.equal(h.origin[1],2.15);
    assert.deepEqual(new Set(Array.from({length:60},(_,t)=>signalColor(h,t))),new Set(["red","green","amber"]));
  }
  let allRed=0;
  for(let t=0;t<44;t++){
    const active=signals.filter(h=>signalColor(h,t)!=="red");
    if(!active.length)allRed++;
    else{assert.equal(active.length,2);assert.ok(Math.cos(active[0].yaw-active[1].yaw)<-.999);}
  }
  assert.equal(allRed,4);
  const colliders=fixtureCollision({stops,signals});
  assert.ok(colliders.some(p=>p.id==="street-stop" && p.size[1]>.9));
});

test("fixture triangles have outward normals and complete non-overlapping signal faces",()=>{
  for(const kind of ["signal","stop","lens"]){
    const m=fixtureMesh(kind);
    assert.equal(m.colors.length,m.positions.length/3*4);
    for(let i=0;i<m.indices.length;i+=3){
      const [a,b,c]=m.indices.slice(i,i+3).map(v=>m.positions.slice(3*v,3*v+3));
      const u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]),k=m.indices[i]*3;
      const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      assert.ok(cross.reduce((sum,n,j)=>sum+n*m.normals[k+j],0)>1e-8,kind);
    }
  }
});

test("signals share emissive materials, cull outside the district and update stationary phases",async()=>{
  const fixtures=planCityStreetFixtures(arterialJunction(),ground),batches=[];
  const make=async(_geometry,capacity,shadow)=>{
    const mat={setEmissive(){},setBloomEnabled(){},setEmissiveColor(){}};
    const b={count:0,capacity,shadow,writes:0,mesh:{getMaterial:()=>mat,setInstanceMatrix(){b.writes++;},setInstanceColor(){}}};
    batches.push(b);return b;
  };
  const update=await buildCityFixtureRenderer({getEngine:()=>({})},fixtures,make,()=>{});
  assert.equal(batches.length,5);
  update([10,4,0],0);
  assert.equal(batches[0].count,4);assert.equal(batches[1].count,2);
  assert.equal(batches.slice(2).reduce((s,b)=>s+b.count,0),4);
  const writes=batches.reduce((s,b)=>s+b.writes,0);
  update([10,4,0],.25);
  assert.equal(batches.reduce((s,b)=>s+b.writes,0),writes);
  update([10,4,0],22);
  assert.ok(batches.reduce((s,b)=>s+b.writes,0)>writes);
  update([10,750,0],22);
  assert.ok(batches.every(b=>b.count===0));
});
