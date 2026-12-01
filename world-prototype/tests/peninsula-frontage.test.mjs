import assert from "node:assert/strict";
import test from "node:test";
import {buildPeninsulaBlock,peninsulaFrontagePlan} from "../src/peninsulaFrontage.ts";
import {residentialCourt,streetFrontage} from "../src/urbanFrontage.ts";
import {polygonsOverlap} from "../src/math.ts";
import {townEnvelope} from "../src/townEnvelope.ts";
import {clearTowerApproaches,quarterSkyline} from "../src/peninsulaSkyline.ts";

const models=[["house",2],["residential",4],["office",6],["tower",16],["hotel",5]]
  .map(([family,floors])=>({family,floors,width:14,depth:12,entry:[0,-6],exit:[0,-1],entryHeight:0}));
function block(x,z,id="",rank=12){
  const corners=[[x,z],[x+100,z],[x+100,z+88],[x,z+88]].map(([a,b])=>({id:id+a+","+b,point:[a,2,b]}));
  const streets=corners.map((a,i)=>{
    const b=corners[(i+1)%4];return {id:[a.id,b.id].sort().join("/"),from:a.id,to:b.id,width:i===0?rank:7,points:[a.point,b.point]};
  });
  return {center:[x+50,z+44],corners,streets};
}

test("station intensity follows connected walking distance, including a nearby disconnected bank",()=>{
  const wards=Array.from({length:8},(_,i)=>block(100*i,0)),across=block(0,-94,"other/");
  const plan=peninsulaFrontagePlan("cape",[...wards,across],wards[0],undefined,models);
  assert.equal(plan.zone(wards[1]),"station-mixed");
  assert.equal(plan.zone(wards[7]),"residential");
  assert.equal(plan.zone(across),"residential");
  assert.equal(peninsulaFrontagePlan("south",wards,wards[0],wards[0],models),undefined);
});

test("companion towers take surveyed collector frontages around the landmark within the same floor-area budget",()=>{
  const catalogue=[...models.filter(m=>m.family!=="tower"),...[15,18,22,24].map(floors=>({...models[3],floors}))];
  const wards=Array.from({length:5},(_,i)=>block(i*100,0));
  wards[0].landmark=true;
  const bank=block(0,-95,"far-bank/"),plan=peninsulaFrontagePlan("cape",[...wards,bank],undefined,undefined,catalogue);
  function build(ward){
    const lots={sites:[],walks:[],foundations:[]};
    const frontage=streetFrontage("cape",true,false,ward.corners,ward.streets,catalogue,()=>2,lots,undefined,()=>2,.05);
    plan.build(ward,frontage);
    const built=lots.sites.map((s,i)=>{
      assert.ok(ward.streets.some(road=>road.id===s.frontStreet));
      assert.ok(lots.walks[i].length===3);
      return catalogue[s.model];
    });
    assert.ok(built.reduce((sum,m)=>sum+m.floors*m.width*m.depth,0)<=4.6*8800);
    return built.filter(m=>m.family==="tower").map(m=>m.floors);
  }
  const near=build(wards[1]);assert.equal(near.length,1);assert.ok(near[0]>=22);
  const middle=build(wards[2]);assert.equal(middle.length,1);assert.ok(middle[0]>=18&&middle[0]<=22);
  assert.deepEqual(build(wards[4]),[]);
  assert.deepEqual(build(bank),[]);
});

test("station parcels have actual sidewalk entries, footprint limits, and a clear courtyard passage",()=>{
  const ward=block(0,0),lots={sites:[],walks:[],foundations:[]};
  const frontage=streetFrontage("cape",true,false,ward.corners,ward.streets,models,()=>2,lots,undefined,()=>2,.05);
  buildPeninsulaBlock(ward,"station-mixed",models,frontage);
  assert.ok(lots.sites.length>=8);
  assert.ok(lots.sites.every(s=>ward.streets.some(r=>r.id===s.frontStreet)));
  assert.equal(lots.walks.length,lots.sites.length);
  const area=100*88,footprint=14*12*lots.sites.length,gfa=lots.sites.reduce((sum,s)=>sum+14*12*models[s.model].floors,0);
  assert.ok(footprint<=.50*area&&gfa<=3.3*area);
  const beds=[],paving=[];
  residentialCourt(ward.center,ward.corners,ward.streets,frontage.occupied,beds,paving,[]);
  assert.equal(paving.length,1);
  assert.ok(frontage.occupied.every(lot=>[...beds,...paving].every(p=>!polygonsOverlap(lot,p))));
});

test("the landmark district grants one pair of matched towers with separate entrances and footprints",()=>{
  const catalogue=[...models,...[32,44].map(floors=>({...models[3],floors}))];
  const wards=Array.from({length:4},(_,i)=>block(i*100,0));
  wards[0].landmark=true;
  const plan=peninsulaFrontagePlan("cape",wards,undefined,undefined,catalogue);
  const twins=[];
  for(const ward of wards.slice(1)){
    const lots={sites:[],walks:[],foundations:[]};
    const frontage=streetFrontage("cape",true,false,ward.corners,ward.streets,catalogue,()=>2,lots,undefined,()=>2,.05);
    plan.build(ward,frontage);
    const built=lots.sites.filter(s=>catalogue[s.model].floors===44);
    if(!built.length)continue;
    assert.equal(built.length,2);
    assert.equal(built[0].frontStreet,built[1].frontStreet);
    assert.equal(built[0].yaw,built[1].yaw);
    assert.ok(Math.hypot(built[0].origin[0]-built[1].origin[0],built[0].origin[2]-built[1].origin[2])>=30);
    twins.push(...built);
  }
  assert.equal(twins.length,2);
});

test("a pair rejected by a protected second parcel restores paths and ground edits",()=>{
  const ward=block(0,0),lots={sites:[],walks:[],foundations:[]};
  const frontage=streetFrontage("cape",true,false,ward.corners,ward.streets,models,()=>2,lots,undefined,()=>2,.05);
  frontage.reserve([[63,6],[88,6],[88,42],[63,42]]);
  assert.equal(frontage.placePair(3,[0,.26,8],[0,.74,8]),false);
  assert.deepEqual(lots,{sites:[],walks:[],foundations:[]});
  assert.equal(frontage.occupied.length,0);
  assert.equal(frontage.place(3,0,.26,8),true);
});

test("secondary groups use collector blocks linked by actual streets",()=>{
  const front=(x,z,id="",district=3)=>({...block(x,z,id,13),district});
  const lowlands=Array.from({length:5},(_,i)=>front(100*i,0));
  const shore=Array.from({length:4},(_,i)=>front(100*i,800,"shore/",4));
  const isolated=front(200,-95,"other-bank/");
  const selected=quarterSkyline([...lowlands,...shore,isolated],[[100,2,45]]);
  assert.ok(!selected.has(isolated));
  for(const group of [lowlands,shore]){
    const staged=group.filter(b=>selected.has(b));
    assert.ok(staged.length>=2);
    assert.equal(staged.filter(b=>selected.get(b).floors===(group===lowlands?32:24)).length,1);
  }
});

test("district towers clear the approaches at both ends of a rotated airstrip",()=>{
  const airfield={center:[0,0,0],yaw:Math.PI/2,width:18,length:420};
  for(const z of [-640,640])assert.equal(clearTowerApproaches(block(-50,z),[airfield]),false);
  assert.equal(clearTowerApproaches(block(450,650),[airfield]),true);
});

test("a ground-floor access that needs a steep ramp is rejected at the peninsula design grade",()=>{
  const ward=block(0,0),lots={sites:[],walks:[],foundations:[]},grade=()=>3.1;
  const place=limit=>streetFrontage("cape",true,false,ward.corners,ward.streets,models,()=>1,lots,undefined,grade,limit)
    .place(1,0,.5,5);
  assert.equal(place(.05),false);
  assert.equal(place(.15),true);
});

test("development intensity counts recessed wings and the actual occupied storeys",()=>{
  const bay=(x0,z0,x1,z1,bottom,top)=>({rect:{x0,z0,x1,z1},bottom,top});
  const envelope=townEnvelope({width:20000,depth:20000,groundElevation:0,floorCount:2,profile:{pitch:3000},massing:[
    bay(0,0,10000,10000,0,3000),bay(10000,0,20000,10000,0,3000),bay(0,10000,10000,20000,0,3000),
    bay(0,0,10000,10000,3000,6000)]});
  assert.equal(envelope.footprint,300);
  assert.equal(envelope.grossFloorArea,400);
  assert.equal(envelope.plates.length,2);
});

test("the housing program counts planned apartments and excludes guest rooms",()=>{
  const model={width:10000,depth:10000,floorCount:2,groundElevation:0,rooms:[
    {id:"L0:stan0-1:main"},{id:"L0:stan0-1:bath"},{id:"L0:stan0-1:entry"},{id:"L1:stan0-1:main"}]};
  assert.equal(townEnvelope({...model,family:"residential"}).dwellings,2);
  assert.equal(townEnvelope({...model,family:"hotel"}).dwellings,0);
  assert.equal(townEnvelope({...model,family:"house"}).dwellings,1);
});
