import {test} from "node:test";
import assert from "node:assert/strict";
import {cachedRegionalWorld as generateRegionalWorld} from "./worldFixture.mjs";
import {motorwayRoute} from "../src/motorwayNetwork.ts";
import {roadCrossings} from "../src/islandRing.ts";
import {airportRoadConflict} from "../src/islandAir.ts";
import {isSignPanel} from "../src/motorwaySign.ts";
import {regionalRoadPlaces} from "../src/regionalRoadViews.ts";
import {highwayCollision} from "../src/highwayStructures.ts";
import {Terrain} from "../src/terrain.ts";
import {cityPavement,isCityStreet} from "../src/cityPavement.ts";
import {segment} from "../src/math.ts";

test("A1 has four signed movements through the Peninsula Interchange to Bay Avenue",()=>{
  const {region,settings,earthworks}=generateRegionalWorld();
  const roads=new Map(region.roads.map(r=>[r.id,r]));
  assert.equal(roads.size,region.roads.length);
  const a1=motorwayRoute(region.roads);
  assert.ok(a1 && a1.length>36_000);
  const roadRoute=region.regionalRoutes.find(r=>r.id==="bay-approach");
  assert.ok(roadRoute);
  const collector=roadRoute.roadIds.map(id=>roads.get(id));
  const nodes=new Set([roadRoute.from]);
  let node=roadRoute.from;
  for(const road of collector){
    assert.ok(road.from===node||road.to===node,road.id);
    assert.ok(road.width>=7.4,road.id);
    node=road.from===node?road.to:road.from;
    nodes.add(node);
  }
  assert.equal(node,roadRoute.to);
  assert.ok(collector.at(-1).id.endsWith("-avenue"));
  assert.ok(collector.some(r=>r.bridges?.length));
  const painted=cityPavement(region).laneDashes;
  for(const road of collector.filter(r=>isCityStreet(r.id)&&r.width<10&&r.points.length===2)){
    const [a,b]=road.points;
    if(Math.hypot(b[0]-a[0],b[2]-a[2])<=34)continue;
    assert.ok(painted.some(([p])=>{
      const line=segment(...p,a,b);
      return line.distance<.1 && line.t>.1 && line.t<.9;
    }),road.id);
  }
  const exits=a1.exits.filter(e=>e.road.motorwayRamp?.destination?.code==="M2");
  assert.equal(exits.length,4);
  const terrain=new Terrain(settings,earthworks).enableCache();
  const drivingSurface=highwayCollision(region.roads,terrain,[]);
  for(const side of [-1,1])for(const leaving of [false,true]){
    const ramp=exits.find(e=>e.side===side&&e.road.motorwayRamp.entering===leaving)?.road;
    assert.ok(ramp);
    assert.ok(nodes.has(leaving?ramp.to:ramp.from));
    assert.ok(ramp.maxGrade<=.065);
    const [x,y,z]=leaving?ramp.points.at(-1):ramp.points[0];
    const street=terrain.surface(x,z)+.035;
    assert.ok(Math.abs(drivingSurface.floor(x,z,y,street)-street)<.001,ramp.id);
  }
  const signs=region.furniture.filter(isSignPanel);
  assert.equal(signs.filter(s=>s.signFace.kind==="exit"&&s.signFace.route==="M2").length,2);
  assert.equal(signs.filter(s=>s.signFace.kind==="yield").length,2);
  assert.ok(regionalRoadPlaces(region).some(p=>p.id==="road-bay-approach"));
  const rail=region.islandRail.lines.map(l=>({points:l.points,width:18}));
  for(const road of [...collector,...exits.map(e=>e.road)]){
    assert.deepEqual(roadCrossings(road.points,rail,false),[],road.id);
    assert.ok(!region.airports.airports.some(a=>airportRoadConflict(a,road)),road.id);
  }
});
