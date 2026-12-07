import assert from "node:assert/strict";
import test from "node:test";
import {quayGardens,quayStreetCanopy} from "../src/quayGardens.ts";

const site={model:0,civicParcel:"Cape North Avenue 14-2",origin:[0,10,0],yaw:0};
const model={entryHeight:.25,width:32,depth:26,skyline:[{id:"weather-roof:0",center:[0,20,0],size:[32,.2,26]}]};
const region={sites:[site],models:[model],roads:[]};

test("gardens grow from surveyed ground or a supported roof bed and reproduce after reload",()=>{
  const plan=quayGardens(region,()=>10.4);
  assert.deepEqual(quayGardens(region,()=>10.4),plan);
  assert.ok(plan.plants.some(p=>p.kind==="palm"&&p.scale>7));
  assert.ok(plan.plants.some(p=>p.kind==="oleander"&&p.origin[1]>30));
  for(const plant of plan.plants){
    const [x,y,z]=plant.origin;
    const onSoil=plan.beds[0].some(b=>{
      const dx=x-b.center[0],dz=z-b.center[2],c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      return Math.abs(y-b.center[1]-b.size[1]/2)<1e-6&&
        Math.abs(dx*c+dz*s)<=b.size[0]/2&&Math.abs(-dx*s+dz*c)<=b.size[2]/2;
    });
    assert.ok(onSoil||(Math.abs(x)>16&&Math.abs(y-10.478)<1e-6));
    if(z<-13)assert.ok(Math.abs(x)>6);
  }
  assert.ok(plan.ground.indices.length>0);
  assert.equal(plan.ground.positions.length/3,plan.ground.colors.length/4);
  assert.ok(plan.ground.indices.every(i=>i>=0&&i<plan.ground.positions.length/3));
  assert.deepEqual(quayGardens({...region,sites:[{...site,civicParcel:"Elsewhere"}]}).plants,[]);
});

test("the road and its walking margin exclude frontage planters",()=>{
  const road={points:[[-25,10,-16],[25,10,-16]],width:7};
  const plan=quayGardens({...region,roads:[road]});
  assert.ok(plan.plants.length>0);
  assert.ok(plan.plants.every(p=>p.origin[2]>-10));
});

test("the street canopy preserves roots, leaves gaps, and keeps distant vegetation intact",()=>{
  const office={...site,civicParcel:"Cape North Avenue 13-2"};
  const plants=Array.from({length:30},(_,i)=>({origin:[-150+i*10,0,-35],kind:"palm",scale:6,yaw:i}));
  const out={...plants[0],origin:[-1200,2,4]};
  const planned=quayStreetCanopy({...region,sites:[office]},[...plants,out]);
  assert.ok(planned.some(p=>p.scale>12));
  assert.ok(planned.slice(0,-1).some(p=>p.scale===6));
  assert.equal(planned.at(-1),out);
  assert.ok(plants.every((p,i)=>p.scale===6&&p.origin===planned[i].origin));
});
