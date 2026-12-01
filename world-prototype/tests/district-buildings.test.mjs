import assert from "node:assert/strict";
import test from "node:test";
import {districtBuildings} from "../src/districtBuildings.ts";
import {employmentFrontier,metroBand,metroRadii,terminalRailReserve} from "../src/metroZoning.ts";
import {historicFrontage} from "../src/historicFrontage.ts";
import {inside,polygonsOverlap} from "../src/math.ts";
import {buildPeninsulaBlock} from "../src/peninsulaFrontage.ts";
import {sitePoint} from "../src/townPlan.ts";
import {streetFrontage} from "../src/urbanFrontage.ts";

test("metropolitan land use follows the landmark, local access and the estuary freight feeder",()=>{
  const families=["house","residential","office","industrial","warehouse","workshop","hotel","garageRow"];
  const models=families.map(family=>({family,floors:family==="residential"?5:1,width:16,depth:14}));
  const centre=[740,320],program=districtBuildings(models,centre);
  const street={id:"cape-test",width:12,points:[[720,2,330],[760,2,330]]};
  assert.equal(metroBand(centre,[740+metroRadii.core,320]),"core");
  assert.equal(metroBand(centre,[740+metroRadii.urban+.1,320]),"outer");
  assert.equal(program("cape",street,4,true,"business",centre)[0].family,"office");
  assert.equal(program("east",street,4,true,"residential",[1840,320])[0].family,"residential");
  assert.equal(program("bay",{...street,width:7},4,false,"garden",[3740,320])[0].family,"house");
  const freight=employmentFrontier([{...street,id:"island-link-regional-bay",points:[[800,2,2200],[1100,2,2200]]}],centre);
  assert.ok(freight("east-estuary",[1020,2260]));
  assert.equal(freight("east-estuary",[1020,2900]),false);
  assert.equal(freight("bay",[1020,2260]),false);
  assert.ok(program("east-estuary",street,4,true,"employment",[1020,2260]).every(m=>!["house","residential"].includes(m.family)));
});

test("the regional rail approach follows the actual bearing of the interchange",()=>{
  const local=[[0,0],[100,0],[100,80],[0,80]];
  for(const angle of [0,.85,2.1]){
    const at=([x,z])=>[640+x*Math.cos(angle)-z*Math.sin(angle),-320+x*Math.sin(angle)+z*Math.cos(angle)];
    const corners=local.map(q=>{const [x,z]=at(q);return {point:[x,14,z]};});
    const corridor=terminalRailReserve({corners,streets:[]});
    assert.ok(inside(at([20,-120]),corridor));
    assert.ok(inside(at([20,64]),corridor));
    assert.equal(inside(at([57,-120]),corridor),false);
  }
});

test("quarter programmes build distinct street-facing premises on the same available land",()=>{
  const catalogue=[["house",1],["residential",3],["residential",5],["office",5],
    ["industrial",1],["warehouse",1],["garageRow",1],["workshop",1],["hotel",4]]
    .map(([family,floors])=>({family,floors,width:16,depth:14,entry:[0,-7],exit:[0,-1],entryHeight:0}));
  const program=districtBuildings(catalogue);
  function build(district){
    const families=new Set();
    for(let i=0;i<16;i++){
      const corners=[[0,0],[86,0],[86,75],[0,75]].map(([x,z],j)=>({id:"n"+j,point:[x,0,z]}));
      const streets=corners.map((a,j)=>({id:"district-road-"+i+"-"+j,width:j===0?13:7,points:[a.point,corners[(j+1)%4].point]}));
      const lots={sites:[],walks:[],foundations:[]};
      const frontage=streetFrontage(district,true,false,corners,streets,catalogue,()=>0,lots,undefined,()=>0,.05);
      buildPeninsulaBlock({corners,streets,center:[43,37.5]},"high-street",catalogue,frontage,undefined,
        (road,key,main)=>program(district,road,key,main));
      for(const [j,s] of lots.sites.entries()){
        assert.ok(streets.some(r=>r.id===s.frontStreet)&&lots.walks[j].length===3);
        families.add(catalogue[s.model].family);
      }
    }
    return [...families].sort();
  }
  assert.deepEqual(build("east-estuary"),["garageRow","industrial","office","residential","warehouse","workshop"]);
  assert.deepEqual(build("east-uplands"),["house","residential"]);
  assert.deepEqual(build("bay-lowlands"),["office","residential","workshop"]);
  assert.deepEqual(build("bay-south-shore"),["hotel","residential"]);
  assert.deepEqual(build("gardens-lakeside"),["house","residential"]);
  assert.deepEqual(build("cape-inland"),["office","residential"]);
});

test("new buildings on a historic block retain the existing house, public garden and plot-ratio allowance",()=>{
  const polygon=[[0,0],[96,0],[96,85],[0,85]],garden=[[50,5],[84,5],[84,28],[50,28]];
  const roads=polygon.map((a,i)=>({id:"cape-old-"+i,width:i?7:12,points:[a,polygon[(i+1)%4]].map(([x,z])=>[x,2,z])}));
  const models=[{family:"residential",floors:3,width:14,depth:12,entry:[0,-6],exit:[0,-1],entryHeight:0}];
  const original={origin:[24,2,20],model:0,yaw:0,frontStreet:roads[0].id};
  const region={models,sites:[original],walks:[[[24,2,14],[24,2,11],[24,2,7]]],gardens:[garden],plazas:[],
    peninsulaBlocks:[{district:"cape",use:"residential",polygon}]};
  const survey=()=>historicFrontage({region},{base:()=>2,surface:()=>2},
    a=>roads[polygon.indexOf(a)],()=>Infinity,districtBuildings(models));
  const [{lots}]=survey();
  assert.ok(lots.sites.length>=2);
  const rectangle=s=>[[-7,-6],[7,-6],[7,6],[-7,6]].map(([x,z])=>sitePoint(s,x,z));
  assert.deepEqual(region.sites,[original]);
  for(const s of lots.sites){
    assert.ok(!polygonsOverlap(rectangle(s),rectangle(original))&&!polygonsOverlap(rectangle(s),garden));
    assert.ok(roads.some(r=>r.id===s.frontStreet));
  }
  models[0].envelope={plates:[[[-7,-6],[7,-6],[7,6],[-7,6]]],footprint:168,grossFloorArea:16000};
  assert.deepEqual(survey(),[]);
});
