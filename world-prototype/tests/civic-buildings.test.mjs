import {test} from "node:test";
import assert from "node:assert/strict";
import plan from "../civic-cape-block-plan.json" with {type:"json"};
import {DEFAULTS} from "../src/contracts.ts";
import {applyCivicBuildings,civicBuildingModels} from "../src/civicBuildings.ts";
import {capeCoreWalkPatches,civicFloor,civicParcelAccess} from "../src/civicInfrastructure.ts";
import {indexPeninsulaPlan} from "../src/peninsulaPlan.ts";
import {sitePoint} from "../src/townPlan.ts";
import {Terrain} from "../src/terrain.ts";
import {capeParking} from "../src/capeStationParking.ts";
import {capeCivicParcels,capeCoreBlocks,capeCoreIds,capeCorePlots,capeCorePoint,capeCoreStreets} from "../src/capeCoreStreets.ts";
import {applyCapeCorePreview} from "../src/capeCorePreview.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {inside,segment} from "../src/math.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {generateCatalog} from "../../src/scene/catalogData.ts";
import {townEnvelope} from "../src/townEnvelope.ts";
import {rgb,surface} from "../../src/scene/materials.ts";

const fixture=()=>({
  settings:{...DEFAULTS},
  earthworks:[],
  region:{islandRail:{stations:[{id:"cape",access:plan.stationInterface.streetEntranceXYZ}]},
    models:[],sites:[],walks:[["ferry"]],peninsulaBlocks:plan.blocks.map(b=>({polygon:b.boundaryXZ}))},
});

test("the civic blocks install their buildings and indexed entrances once",()=>{
  const world=fixture(),sample=civicBuildingModels();
  const oldParkingPad={id:"cape-station-parking-pad",kind:"pad",points:[[6218,17.28,267]],
    halfWidth:13.14,halfDepth:7,blend:5.3,operation:"cut-fill"};
  const oldParkingWalk={id:"cape-station-parking-walk",kind:"access",points:[[6226,17.21,267],[6241,16.91,267]],
    halfWidth:2.05,blend:3.5,operation:"cut-fill"};
  world.earthworks.push(oldParkingPad,oldParkingWalk);
  assert.equal(indexPeninsulaPlan(world.region).blocks.flatMap(b=>b.buildings).length,0);
  applyCivicBuildings(world);
  applyCivicBuildings(world);
  const {sites,models,walks}=world.region;
  assert.equal(sites.length,70);
  assert.equal(models.length,19);
  const parkingIds=new Set(capeParking.earthworks.map(edit=>edit.id));
  assert.ok(!world.earthworks.includes(oldParkingPad));
  assert.ok(!world.earthworks.includes(oldParkingWalk));
  const cuts=world.earthworks.filter(edit=>!parkingIds.has(edit.id));
  assert.equal(new Set(cuts.map(edit=>edit.id)).size,cuts.length);
  assert.ok(cuts.every(edit=>edit.footprint?.length>=3&&!edit.cutOnly));
  assert.deepEqual(world.earthworks.filter(edit=>parkingIds.has(edit.id)),capeParking.earthworks);
  const pilot=indexPeninsulaPlan(world.region).blocks.filter(b=>b.district==="cape-core");
  assert.equal(pilot.length,16);
  assert.ok(pilot.every(block=>block.buildings.length===4));
  const buildings=district=>sites.filter(s=>capeCorePlots.get(s.civicParcel)?.block.district===district).map(s=>models[s.model]);
  const heights=district=>[...new Set(buildings(district).map(model=>model.floors))].sort((a,b)=>a-b);
  assert.deepEqual(heights("Core"),[16,22,28,36,44]);
  assert.deepEqual(heights("North"),[8,10,12]);
  assert.deepEqual(heights("South"),[5,7,8]);
  assert.deepEqual(heights("East"),[3,4,5,7,9]);
  for(const district of ["Core","North","South","East"]){
    assert.equal(buildings(district).length,16);
    assert.ok(buildings(district).every(model=>model.width===36.8&&model.depth===27.2&&
      Math.abs(model.envelope.footprint-1000.96)<1e-6));
  }
  assert.deepEqual(walks.at(-1),["ferry"]);
  const sidewalks=cityPavement({roads:capeCoreStreets,sites:[],models:[]}).surfaces.filter(p=>p.surveyed);
  const paving=walkFromGrid(packCityWalk([...sidewalks,...capeCoreWalkPatches(world.region.capeCoreAprons)]),true);
  for(const [i,parcel] of capeCivicParcels.entries()){
    const site=sites[i],model=models[site.model];
    assert.equal(site.civicParcel,parcel.id);
    assert.deepEqual(model,sample[site.model]);
    const [x,z]=sitePoint(site,...model.entry);
    if(capeCoreIds.has(parcel.id[0])){
      const {block}=capeCorePlots.get(parcel.id);
      const [door,walk]=walks[i],level=site.origin[1]+model.entryHeight;
      assert.deepEqual([x,level,z],door,parcel.id);
      assert.ok(Math.abs(walk[1]-level)<.27,parcel.id);
      const road=capeCoreStreets.find(r=>r.id===site.frontStreet);
      const limit=road.width/2+road.sidewalkWidth;
      const [a,b]=road.points;
      const hit=segment(x,z,a,b);
      assert.ok(hit.distance>limit+1.1&&hit.distance<limit+15,parcel.id);
      assert.ok(segment(walk[0],walk[2],a,b).distance<limit,parcel.id);
      const run=Math.hypot(x-walk[0],z-walk[2]);
      let previous;
      for(let d=.1;d<run-.34;d+=.17){
        const px=walk[0]+(x-walk[0])*d/run,pz=walk[2]+(z-walk[2])*d/run;
        const y=paving(px,pz,level);
        assert.ok(Number.isFinite(y)&&y>0,parcel.id+" walk at "+d);
        if(previous!==undefined)assert.ok(Math.abs(y-previous)<.060,parcel.id+" continuous at "+d);
        previous=y;
      }
      assert.ok(Math.abs(previous-level)<.012,parcel.id+" level entry");
      for(const plate of model.envelope.plates)
        assert.ok(plate.every(p=>inside(sitePoint(site,...p),parcel.footprintXZ)),parcel.id);
      assert.ok(model.near.some(part=>part.group==="foundation"),parcel.id);
      assert.ok([model.near,model.far,model.skyline].every(parts=>parts.filter(part=>part.id.startsWith("plinth-")).length===4),parcel.id);
      if(block.district==="Core"||block.district==="East")
        assert.ok(model.near.some(part=>part.group==="basement"),parcel.id);
      if(block.district==="Core")assert.deepEqual(model.exit,[0,-1]);
      continue;
    }
    assert.equal(model.floors,parcel.storeys);
    const door=civicParcelAccess.get(parcel.id).publicPath.at(-1);
    assert.deepEqual([x,site.origin[1]+model.entryHeight,z],door);
    assert.deepEqual(model.envelope.plates[0].map(p=>sitePoint(site,...p)),parcel.footprintXZ);
    assert.deepEqual(walks[i][0],door);
  }
  for(const block of capeCoreBlocks){
    const paths=[
      [[block.u,block.north-1],[block.u,block.south+1]],
      [[block.west-1,block.v],[block.east+1,block.v]],
    ];
    for(const [[u,v],[endU,endV]] of paths){
      let previous;
      for(let t=0;t<=1;t+=.002){
        const [x,,z]=capeCorePoint(u+t*(endU-u),v+t*(endV-v));
        const y=paving(x,z,block.level);
        assert.ok(Number.isFinite(y)&&y>0,block.id+" has continuous paving through the block");
        if(previous!==undefined)assert.ok(Math.abs(y-previous)<(block.district==="Core"?.036:.095),block.id+" has no abrupt step");
        previous=y;
      }
    }
  }
  const other=fixture();
  other.settings.seed="Another island";
  applyCivicBuildings(other);
  assert.equal(other.region.models.length,0);
});

test("the pilot uses native 6×4 floor plates with connected cores and the default facade",()=>{
  const sample=civicBuildingModels();
  const source=generateCatalog("large",921,{family:"tower",floors:16,form:"rectangle",
    urbanGrid:"6x4",slope:0,clearance:350,basement:true,attic:false,yard:false});
  const envelope=townEnvelope(source),m=sample.find(model=>model.family==="tower"&&model.floors===16);
  for(const [family,floors,form] of [["office",5,"u"],["office",7,"l"],["tower",44,"stepped"]]){
    const shaped=generateCatalog("large",921,{family,floors,form,urbanGrid:"6x4",
      slope:0,clearance:350,basement:true,attic:false,yard:false});
    const outline=townEnvelope(shaped);
    assert.equal(outline.footprint,envelope.footprint);
    assert.ok(outline.grossFloorArea<outline.footprint*floors);
    const entrance=shaped.walls.find(w=>w.exterior&&w.axis==="x"&&w.at===0&&
      w.openings.some(o=>o.type==="door"&&o.level===0));
    assert.ok(entrance,form+" street entrance");
  }
  assert.equal(envelope.footprint,m.envelope.footprint);
  assert.equal(envelope.grossFloorArea,m.envelope.grossFloorArea);
  assert.equal(m.width,36.8);
  assert.equal(m.depth,27.2);
  for(const level of [0,1,15]){
    const rooms=source.rooms.filter(r=>r.id.startsWith("L"+level+":"));
    const quarters=new Array(4).fill(0);
    for(const room of rooms.filter(r=>/:space|:core/.test(r.id))){
      const i=Number(room.id.match(/\d+$/)[0]);
      const quadrant=(i>=4?1:0)+(room.z0>=13600?2:0);
      quarters[quadrant]++;
    }
    assert.deepEqual(quarters,[6,6,6,6]);
    assert.equal(rooms.filter(r=>r.id.includes(":core")).length,2);
    const seed="L"+level+":cross-0",seen=new Set([seed]),queue=[seed];
    const openings=source.walls.flatMap(w=>w.openings).filter(o=>o.type==="door"||o.type==="passage");
    for(const room of queue)for(const o of openings)if(o.connects.includes(room)){
      for(const label of o.connects)if(!seen.has(label)&&label!=="outside"){seen.add(label);queue.push(label);}
    }
    assert.ok(rooms.every(room=>seen.has(room.id)));
  }
  assert.ok(m.skins.some(skin=>skin.finish==="entry-leaves"&&skin.geometry.indices.length));
  const wall=Float32Array.from([...rgb(surface("wall").color),1]);
  for(const model of sample.slice(6,11)){
    const label=model.floors+" storeys";
    assert.equal(model.family,"tower");
    assert.ok(model.floors>=14,label);
    assert.equal(model.facade,"plain");
    const paint=model.skins.find(skin=>skin.finish==="plain");
    assert.ok(paint?.distant.indices.length);
    assert.strictEqual(paint.geometry,paint.distant);
    assert.deepEqual(paint.geometry.colors.slice(0,4),wall);
    assert.ok(model.skins.every(skin=>["plain","metal","street-glazing","window-sashes","interior-lining","entry-leaves","entry-glazing"].includes(skin.finish)));
    const glazing=model.skins.find(skin=>skin.finish==="street-glazing");
    for(const mesh of [glazing.geometry,glazing.middle,glazing.distant]){
      const levels=new Set();
      for(let i=1;i<mesh.positions.length;i+=3)
        levels.add(Math.floor((mesh.positions[i]-model.entryHeight)/3.8));
      for(let level=0;level<model.floors;level++)assert.ok(levels.has(level),label+" floor "+level);
    }
  }
});

test("glass is present on each storey at both facade detail levels",()=>{
  for(const model of civicBuildingModels().slice(0,6)){
    assert.ok(model.opaqueStreetGlazing);
    const glazing=model.skins.find(s=>s.finish==="street-glazing");
    assert.ok(glazing && glazing.geometry.indices.length>0 && glazing.distant.indices.length>0);
    for(const mesh of [glazing.geometry,glazing.distant]){
      assert.equal(mesh.positions.length/3,mesh.uvs.length/2);
      assert.equal(mesh.positions.length/3,mesh.colors.length/4);
      const bands=new Set();
      for(let i=1;i<mesh.positions.length;i+=3)bands.add(mesh.positions[i].toFixed(2));
      assert.ok(bands.size>=2*model.floors);
      assert.ok(new Set(mesh.uvs.map(Math.floor)).size>2);
    }
    assert.ok(model.near.every(p=>p.collisionOnly));
  }
});

test("the Cape preview clears the local metro and canal while preserving other transport",()=>{
  const world=fixture(),r=world.region;
  r.roads=[...capeCoreStreets,...["cape-neighborhood","cape-inland-access","cape-core-cape-9-11",
    "cape-motorway","terraces-center"].map(id=>({id,points:[],motorway:id==="cape-motorway"}))];
  Object.assign(r,{plazas:[],gardens:[],markings:[],trees:[],furniture:[]});
  const cape=r.islandRail.stations[0];
  cape.metro=true;
  const terraces={id:"terraces",metro:true};
  r.islandRail.stations.push(terraces);
  const lines=[{id:"regional",kind:"regional"},{id:"terraces-metro",kind:"metro"}];
  r.islandRail.lines=[...lines];
  r.transit={station:[5800,54,90],reaches:[{
    track:[[5800,54,90],[5880,53,110]],outline:[[5800,60],[5880,80],[5880,100],[5800,80]],level:48,bridges:[],
  }]};
  r.furniture.push(...["metro-0-viaduct","metro-0-quay","storm-outfall-throat","cape-core-lamp"].map(id=>({id,center:[5800,54,90]})));
  r.sites.push({origin:[5000,10,300],frontStreet:"cape-neighborhood",model:0},
    {origin:[7500,10,300],frontStreet:"terraces-center",model:0});
  r.walks.unshift(["removed"],["terraces"]);
  applyCivicBuildings(world);
  applyCapeCorePreview(world);
  applyCapeCorePreview(world);
  assert.deepEqual(r.roads.map(r=>r.id),[...capeCoreStreets.map(r=>r.id),"cape-motorway","terraces-center"]);
  assert.equal(r.sites.filter(s=>s.civicParcel).length,64);
  assert.equal(r.sites.length,65);
  assert.equal(r.transit,undefined);
  assert.equal(cape.metro,false);
  assert.equal(terraces.metro,true);
  assert.deepEqual(r.islandRail.lines,lines);
  assert.ok(!r.furniture.some(p=>/^(metro-|storm-)/.test(p.id)));
  assert.ok(r.furniture.some(p=>p.id==="cape-core-lamp"));
  assert.equal(r.walks.length,66);
  assert.deepEqual(r.walks[0],["terraces"]);
  assert.deepEqual(r.walks.at(-1),["ferry"]);
  assert.ok(!world.earthworks.some(e=>/^cape-civic-grade-(?:A|B|F|square)/.test(e.id)));
  assert.ok(world.earthworks.some(e=>e.id==="cape-station-forecourt-court"));
  assert.ok(world.earthworks.some(e=>e.id==="cape-station-forecourt-parking"));
  assert.ok(world.earthworks.some(e=>e.id.startsWith("cape-core-terrace-D-plot-")));
  assert.ok(r.furniture.some(p=>p.id.includes("-bench-")&&p.kind==="wall"));
});

test("public and delivery paving reaches both thresholds, with no step off the public sidewalk",()=>{
  for(const [id,{publicPath,deliveryPath}] of civicParcelAccess){
    if(capeCoreIds.has(id[0]))continue;
    for(const path of [publicPath,deliveryPath]){
      const door=path.at(-1);
      const from=path.at(-2);
      const [x,y,z]=door.map((v,i)=>v+(from[i]-v)*.012);
      assert.ok(Math.abs(civicFloor(x,z,y)-door[1])<.02,id);
    }
    for(let part=1;part<publicPath.length;part++){
      const [a,b]=publicPath.slice(part-1,part+1),run=Math.hypot(b[0]-a[0],b[2]-a[2]);
      assert.ok(Math.abs(a[1]-b[1])/run<=.047,id);
      let previous;
      for(let i=1;i<100;i++){
        const [x,y,z]=a.map((v,j)=>v+(b[j]-v)*i/100);
        const h=civicFloor(x,z,y);
        assert.ok(Number.isFinite(h),id);
        if(previous!==undefined)assert.ok(Math.abs(h-previous)<.08,id);
        previous=h;
      }
    }
  }
});

test("parcel grading beds its walkway into a local cut or embankment",()=>{
  const world=fixture();
  applyCivicBuildings(world);
  const grade=world.earthworks.find(e=>e.id==="cape-civic-grade-B1-walk");
  const [x,level,z]=grade.points[0];
  const hill=new Terrain(DEFAULTS,[grade]);
  hill.base=()=>level+4;
  assert.equal(hill.height(x,z),level);
  assert.equal(hill.height(x+60,z),level+4);
  hill.base=()=>level-2;
  assert.equal(hill.height(x,z),level);
  assert.equal(hill.height(x+60,z),level-2);
});

test("a hillside parapet follows the pavement continuously across its panel joints",()=>{
  const world=fixture();
  world.region.furniture=[];
  applyCivicBuildings(world);
  const caps=world.region.furniture.filter(p=>p.id.startsWith("civic-return-"));
  const byId=new Map(caps.map(p=>[p.id,p]));
  assert.ok(caps.some(p=>Math.abs(p.shearYx)>.05));
  for(const p of caps){
    const cut=p.id.lastIndexOf("-");
    const q=byId.get(p.id.slice(0,cut+1)+(Number(p.id.slice(cut+1))+1));
    if(!q)continue;
    const top=(v,end)=>v.center[1]+.5*(v.size[1]+end*v.shearYx*v.size[0]);
    assert.ok(Math.abs(top(p,1)-top(q,-1))<.001,p.id);
  }
});
