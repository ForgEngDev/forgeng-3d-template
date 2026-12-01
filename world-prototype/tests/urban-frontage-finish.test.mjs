import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULTS} from "../src/contracts.ts";
import {CAPE_WALK_LIFT} from "../src/cityPavement.ts";
import {Terrain} from "../src/terrain.ts";
import {applyUrbanFrontages,urbanFrontageFloor,urbanFrontagePatches} from "../src/urbanFrontageFinish.ts";

const entryModel={width:6,depth:6,entry:[0,-3],entryHeight:.2,exit:[0,-1]};
const ordinaryRoad={id:"cape-test-street",from:"left",to:"right",width:7,maxGrade:0,
  points:[[4,50,-12],[60,50,-12]]};

function fixture(sites){
  const walks=sites.map(site=>[[site.origin[0],51,site.origin[2]],[site.origin[0],50,-7]]);
  return {settings:{...DEFAULTS},earthworks:[{id:"cape-test-land",kind:"pad",points:[[32,50,4]],
    halfWidth:32,halfDepth:32,blend:4,operation:"cut-fill"}],region:{roads:[ordinaryRoad],models:[entryModel],
      sites,walks,gardens:[],trees:[],settlements:[{id:"cape",count:sites.length}]}};
}

test("a doorway and the finished sidewalk share the same surveyed, playable approach",()=>{
  const site={origin:[28,50.2,1],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([site]);
  assert.equal(applyUrbanFrontages(world).fitted,1);
  const [door,curb]=site.frontage.points;
  const ground=new Terrain(world.settings,world.earthworks);
  assert.equal(door[1],site.origin[1]+entryModel.entryHeight);
  assert.equal(curb[1],ground.surface(curb[0],curb[2])+CAPE_WALK_LIFT);
  assert.ok(Math.abs(door[1]-curb[1])<=.05*Math.hypot(door[0]-curb[0],door[2]-curb[2])+1e-9);
  assert.equal(urbanFrontagePatches([site]).length,1);
  const height=urbanFrontageFloor([site]);
  const middle=door.map((v,i)=>(v+curb[i])/2);
  assert.ok(Math.abs(height(middle[0],middle[2])-middle[1])<1e-10);
  const edits=world.earthworks.length;
  assert.equal(applyUrbanFrontages(world).fitted,1);
  assert.equal(world.earthworks.length,edits);
});

test("an ordinary lot can turn toward a different usable frontage",()=>{
  const site={origin:[36,50.10,3],yaw:Math.PI,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([site]);
  assert.equal(applyUrbanFrontages(world).fitted,1);
  assert.ok(Math.abs(site.yaw)<1e-8);
  assert.equal(site.frontage.points[0][2],0);
});

test("a fallback turn cannot swing the rear corner into a higher side street's sidewalk",()=>{
  const site={origin:[28,50.1,1],yaw:Math.PI,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([site]);
  world.region.models=[{...entryModel,width:15.2}];
  world.region.roads.push({id:"cape-uphill-side",from:"north",to:"south",width:8,maxGrade:0,
    points:[[14,53,-30],[14,53,38]]});
  applyUrbanFrontages(world);
  // The unsafe turn put the western wall at x=20.4, inside the raised public footway.
  if(world.region.sites.includes(site)){
    for(const u of [-7.6,7.6])for(const v of [-3,3]){
      const x=site.origin[0]+Math.cos(site.yaw)*u-Math.sin(site.yaw)*v;
      assert.ok(x>=14+4+3.2+.12);
    }
  }else assert.equal(world.region.gardens.length,1);
});

test("withholding an unreachable parcel preserves both site and walk indexing",()=>{
  const first={origin:[20,50.1,1],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const stranded={origin:[84,50.1,48],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const last={origin:[44,50.1,1],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([first,stranded,last]);
  assert.deepEqual(applyUrbanFrontages(world),{fitted:2,examined:3,withheld:1});
  assert.deepEqual(world.region.sites,[first,last]);
  assert.deepEqual(world.region.walks,[first.frontage.points,last.frontage.points]);
  assert.equal(world.region.settlements[0].count,2);
  assert.deepEqual(world.region.trees,[[84,48]]);
});

test("an interrupted public sidewalk is regraded across the whole walking band",()=>{
  const site={origin:[28,50.2,1],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([site]);
  world.earthworks.push({id:"cape-sidewalk-hollow",kind:"pad",points:[[28,49.1,-7.8]],halfWidth:1.35,
    halfDepth:.5,blend:.38,gradient:[0,0],surfaceStep:1,operation:"cut-fill"});
  const rough=new Terrain(world.settings,world.earthworks.slice());
  assert.ok(rough.surface(28,-7)<50&&rough.surface(28,-8)<49.5);
  applyUrbanFrontages(world);
  const landings=world.earthworks.filter(e=>e.id.endsWith("-public-landing"));
  assert.equal(landings.length,1);
  const ground=new Terrain(world.settings,world.earthworks);
  for(const x of [27.1,28,28.9])for(const z of [-8.15,-7.55,-6.95,-6.35,-5.75,-5.3])
    assert.ok(Math.abs(ground.surface(x,z)-50)<.025);
  assert.equal(ground.surface(28,-12),rough.surface(28,-12));
  assert.equal(ground.surface(38,-7.5),rough.surface(38,-7.5));
  assert.equal(site.frontage.points.at(-1)[1],ground.surface(28,-5.3)+CAPE_WALK_LIFT);
});

test("a sidewalk correction lowers the attached plinth with the doorstep",()=>{
  const site={origin:[28,51.3,1],yaw:0,model:0,frontStreet:ordinaryRoad.id};
  const world=fixture([site]);
  world.earthworks.push({id:"cape-sidewalk-bank",kind:"pad",points:[[28,51.1,-5.4]],halfWidth:2,
    halfDepth:1.5,blend:.55,gradient:[0,0],surfaceStep:1,operation:"cut-fill"});
  applyUrbanFrontages(world);
  assert.equal(world.earthworks.filter(e=>e.id.endsWith("-public-landing")).length,1);
  const sill=site.frontage.points[0][1],ground=new Terrain(world.settings,world.earthworks);
  assert.ok(sill<50.5);
  assert.ok(Math.abs(ground.surface(28,1)-(sill-.075))<.03);
  assert.ok(Math.abs(ground.surface(25,-2)-(sill-.075))<.10);
});
