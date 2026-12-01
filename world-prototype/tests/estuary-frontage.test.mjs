import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULTS} from "../src/contracts.ts";
import {addEstuaryFrontage} from "../src/estuaryFrontage.ts";
import {inside} from "../src/math.ts";
import {Terrain} from "../src/terrain.ts";
import {sitePoint} from "../src/townPlan.ts";

test("the empty side of a connected street accepts homes with real entrances and keeps a parallel railway clear",()=>{
  const ground=new Terrain(DEFAULTS,[]),x=3700,z=2410;
  const polygon=[[x,z],[x+90,z],[x+90,z+70],[x,z+70]];
  const road={id:"east-estuary-a",from:"a",to:"b",width:7,points:polygon.slice(0,2).map(([u,v])=>[u,ground.base(u,v),v])};
  function build(rail){
    const world={settings:DEFAULTS,earthworks:[{kind:"road",operation:"cut-fill",id:road.id,points:road.points,halfWidth:7,blend:4}],
      roads:[],region:{roads:[road],sites:[],walks:[],trails:[],rocks:[],settlements:[{id:"east",count:0,center:road.points[0],yaw:0,halfWidth:90,halfDepth:70}],
        models:[{family:"house",width:10,depth:12,entry:[0,-6],exit:[0,-1],entryHeight:0,floors:2}],
        peninsulaBlocks:[{district:"east-estuary",use:"residential",polygon}]}};
    if(rail)world.region.islandRail={lines:[{points:road.points.map(([u,y,v])=>[u,y,v-20])}]};
    addEstuaryFrontage(world);
    return world;
  }
  const world=build(false),r=world.region,terrain=new Terrain(DEFAULTS,world.earthworks);
  assert.ok(r.sites.length>=2);
  assert.deepEqual(r.roads,[road]);assert.equal(r.settlements[0].count,r.sites.length);
  assert.equal(r.peninsulaBlocks.length,2);
  for(const [i,s] of r.sites.entries()){
    const m=r.models[s.model],entry=sitePoint(s,...m.entry);
    assert.equal(s.frontStreet,road.id);
    assert.ok(inside([s.origin[0],s.origin[2]],r.peninsulaBlocks[1].polygon)&&s.origin[2]<z);
    assert.ok(Math.abs(terrain.surface(...entry)+.07-(s.origin[1]+m.entryHeight))<.001);
    assert.deepEqual([r.walks[i][0][0],r.walks[i][0][2]],entry);
  }
  addEstuaryFrontage(world);assert.equal(r.peninsulaBlocks.length,2);
  assert.equal(build(true).region.sites.length,0);
});

test("an eastern lakeside frontage develops the opposite curb and respects a public garden",()=>{
  const t=new Terrain(DEFAULTS,[]),x=5580,z=2540;
  const polygon=[[x,z],[x+90,z],[x+90,z+70],[x,z+70]];
  const road={id:"gardens-lakeside-frontage",from:"a",to:"b",width:7,points:polygon.slice(0,2).map(([u,v])=>[u,t.base(u,v),v])};
  function lots(gardens){
    const region={roads:[road],sites:[],walks:[],trails:[],rocks:[],gardens,
      settlements:[{id:"gardens",count:0,center:road.points[0],yaw:0,halfWidth:90,halfDepth:70}],
      models:[{family:"house",width:10,depth:12,entry:[0,-6],exit:[0,-1],entryHeight:0,floors:2}],
      peninsulaBlocks:[{district:"gardens-lakeside",use:"garden",polygon}]};
    addEstuaryFrontage({settings:DEFAULTS,roads:[],region,earthworks:[{kind:"road",operation:"cut-fill",id:road.id,points:road.points,halfWidth:7,blend:4}]});
    return region.sites;
  }
  const built=lots([]);
  assert.ok(built.length>=2&&built.every(s=>s.frontStreet===road.id&&s.origin[2]<z));
  assert.equal(lots([[[x,z-45],[x+90,z-45],[x+90,z-3],[x,z-3]]]).length,0);
});
