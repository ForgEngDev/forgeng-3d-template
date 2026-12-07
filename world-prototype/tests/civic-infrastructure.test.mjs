import {test} from "node:test";
import assert from "node:assert/strict";
import plan from "../civic-cape-block-plan.json" with {type:"json"};
import {DEFAULTS} from "../src/contracts.ts";
import {applyCivicInfrastructure,capeCoreWalkPatches,civicFloor,civicMeshes,civicParcelAccess,hasCivicInfrastructure} from "../src/civicInfrastructure.ts";
import {CollisionWorld,Walker} from "../../src/scene/physics.ts";
import {capeParking} from "../src/capeStationParking.ts";
import {capeCivicParcels,capeCoreBlocks,capeCoreIds,capeCoreLocal,capeCoreOpenSpaces,capeCorePoint,capeCoreStreets,capeCrownSquare,layOutCapeCore,replacedCoreRoads} from "../src/capeCoreStreets.ts";
import {applyCapeCoreBlock} from "../src/capeCoreTerraces.ts";
import {inside,segment} from "../src/math.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {packCityWalk,walkFromGrid} from "../src/cityWalkGrid.ts";
import {Terrain} from "../src/terrain.ts";
import {streetLayout} from "../src/streetFootprints.ts";

test("only civic paving beside the square and real parcel approaches remain",()=>{
  for(const leg of plan.stationWalk.legs.slice(0,2)){
    const [a,b]=leg.xyz;
    for(let sample=1;sample<20;sample++){
      const [x,y,z]=a.map((v,j)=>v+(b[j]-v)*sample/20);
      assert.ok(Math.abs(civicFloor(x,z,y)-y)<.4,leg.name);
    }
  }
  assert.equal(civicFloor(6111,259,38.1),undefined,"the old garden lift landing is gone");
  const [a,b]=plan.stationWalk.legs.find(leg=>leg.name==="Exchange Terrace").xyz.slice(2,4);
  const [ex,ey,ez]=a.map((value,index)=>(value+b[index])/2);
  assert.equal(civicFloor(ex,ez,ey),undefined,"there is no raised cross-district path");
  assert.equal(civicFloor(6273,252,16.424),undefined,"old footway must clear the station concourse");
  assert.equal(plan.stationWalk.legs.some(leg=>leg.name==="Station Gardens"),false);
  assert.equal(civicFloor(6195,242,23.55),undefined,"the old garden promenade is gone");
  const {layers,terrainCuts}=civicMeshes({surface:()=>18.6});
  assert.ok(terrainCuts.length>0);
  for(const type of ["roads","sidewalks","plazas","cityCrossings","curbs"])
    assert.ok(layers[type].indices.length>0,type);
});

test("the parking drive and the step-free route to the station share the drawn surface",()=>{
  const {drive,walk,bays}=capeParking;
  assert.equal(bays.length,12);
  assert.equal(bays.filter(bay=>bay.accessible).length,1);
  const [junctionU]=capeCoreLocal([capeParking.streetJunction[0],capeParking.streetJunction[2]]);
  for(const {outline} of bays){
    const offsets=outline.map(p=>capeCoreLocal(p)[0]-junctionU);
    assert.ok(Math.min(...offsets)>capeParking.crossWidth/2 || Math.max(...offsets)<-capeParking.crossWidth/2);
  }
  for(let lateral=-capeParking.crossEdge+.1;lateral<capeParking.crossEdge;lateral+=.2){
    const [x,y,z]=capeParking.crossPoint(lateral);
    assert.ok(Math.abs(civicFloor(x,z,y)-y)<.012,"continuous transverse access");
  }
  for(const path of [drive,walk])for(let i=1;i<path.length;i++){
    const [a,b]=[path[i-1],path[i]];
    const grade=Math.abs(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]);
    assert.ok(grade<=(path===walk?.05:.095)+.0001,"parking grades");
    for(let j=1;j<40;j++){
      const [x,y,z]=a.map((v,k)=>v+(b[k]-v)*j/40);
      assert.ok(Math.abs(civicFloor(x,z,y)-y)<.055,`continuous parking at ${x}, ${z}`);
    }
  }
});

test("the station forecourt and both sidewalks meet the parking lot at grade",()=>{
  const {surfaces,point}=capeParking;
  const plane=surfaces.find(surface=>surface.finish==="plazas");
  assert.ok(plane,"the forecourt is paved");
  const height=(x,z)=>plane.h+(x-plane.x)*plane.gx+(z-plane.z)*plane.gz;

  for(let station=5.1;station<31.7;station+=.5){
    for(const side of [-1,1])for(const offset of [-.2,.2]){
      const [x,y,z]=point(station,side*(8.4+offset));
      assert.ok(Math.abs(civicFloor(x,z,y)-y)<.012,`paving on both sides of the parking seam at ${x}, ${z}`);
    }
  }
  for(const [x,z] of [[6231.5,264],[6231.5,273],[6237,263],[6237,273]])
    assert.ok(Math.abs(civicFloor(x,z,height(x,z))-height(x,z))<.012,
      `paving off the former narrow path at ${x}, ${z}`);
  assert.ok(Math.abs(height(6244.60,267.57)-16.98)<.012,"paving meets the station threshold");
  assert.ok(Math.hypot(plane.gx,plane.gz)<.025,"only a shallow drainage slope");
  assert.ok(!capeParking.earthworks.some(work=>work.id==="cape-station-parking-walk"));
});

test("the walker can follow the bespoke civic entrances in both directions",()=>{
  for(const [id,{publicPath:path}] of civicParcelAccess)if(!capeCoreIds.has(id[0]))for(const route of [[...path],[...path].reverse()]){
    const walker=new Walker(new CollisionWorld());
    // The shared outline has no area exactly over the outermost threshold edge.
    const inset=(a,b)=>a.map((v,i)=>v+.005*(b[i]-v));
    route[0]=inset(route[0],route[1]);
    route[route.length-1]=inset(route.at(-1),route.at(-2));
    walker.spawn(route[0]);
    for(let i=1;i<route.length;i++){
      const a=route[i-1],b=route[i];
      const steps=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/.045);
      for(let j=1;j<=steps;j++){
        const [x,y,z]=a.map((v,k)=>v+(b[k]-v)*j/steps);
        walker.update(1/60,x-walker.position[0],z-walker.position[2],false,[],
          (px,pz)=>civicFloor(px,pz,walker.position[1])??-100);
        assert.ok(Math.abs(walker.position[1]-y)<.4,`walk clearance at ${x}, ${z}`);
      }
    }
    assert.ok(Math.abs(walker.position[1]-route.at(-1)[1])<.1);
  }
});

test("prepared islands replace old sites and their paths exactly once",()=>{
  const site={origin:[...plan.parcels[0].publicDoorXYZ]};
  const elsewhere={origin:[0,0,0]};
  const station={id:"cape",access:plan.stationInterface.streetEntranceXYZ};
  const street={id:plan.streets[0].id};
  const region={islandRail:{stations:[station]},sites:[site,elsewhere],walks:[["old"],["keep"],["ferry"]],
    roads:[street],plazas:[],gardens:[],trees:[],rocks:[],furniture:[]};
  const world={settings:{...DEFAULTS},region,earthworks:[{id:"cape-pad-1",points:[site.origin]}]};
  assert.equal(hasCivicInfrastructure({...world,settings:{...DEFAULTS,seed:"Other island"}}),false);
  applyCivicInfrastructure(world);
  applyCivicInfrastructure(world);
  assert.deepEqual(region.sites,[elsewhere]);
  assert.deepEqual(region.walks,[["keep"],["ferry"]]);
  assert.equal(world.earthworks.length,0);
  assert.equal(street.sidewalkWidth,3);
  assert.equal(region.trees.length,plan.publicRealm.squareTreesXZ.length);
});


test("all sixteen blocks front the connected two-way street grid",()=>{
  const surfaces=cityPavement({roads:capeCoreStreets,sites:[],models:[]}).surfaces;
  const walk=walkFromGrid(packCityWalk(surfaces.filter(p=>p.surveyed)));
  const parcels=capeCivicParcels.filter(p=>capeCoreIds.has(p.id[0]));
  assert.equal(parcels.length,64);
  for(const block of capeCoreBlocks){
    const lots=parcels.filter(p=>p.id[0]===block.id);
    assert.equal(lots.length,4);
    assert.equal(new Set(lots.map(p=>p.frontageRoad)).size,2);
    for(const lot of lots){
      const road=capeCoreStreets.find(r=>r.id===lot.frontageRoad);
      const [a,b,c,d]=lot.footprintXZ;
      const first=[b[0]-a[0],b[1]-a[1]],second=[c[0]-b[0],c[1]-b[1]];
      assert.ok(Math.abs(first[0]*second[0]+first[1]*second[1])<1e-8);
      assert.ok(Math.abs((d[0]+first[0])-c[0])<1e-8&&Math.abs((d[1]+first[1])-c[1])<1e-8);
      const [sx,sy,sz]=lot.frontPathXYZ[0],[x,y,z]=lot.publicDoorXYZ;
      assert.ok(Math.abs(segment(x,z,...road.points).distance-road.width/2-road.sidewalkWidth-5)<1e-8);
      assert.equal(y,block.level);
      const peek=(n,p)=>n+.06*(n-p);
      assert.ok(Math.abs(walk(peek(sx,x),peek(sz,z))-sy)<.025,lot.id+" sidewalk level");
    }
  }
});

test("both lanes approach the wide Crown junction on a continuous grade",()=>{
  const roads=plan.streets.filter(street=>replacedCoreRoads.has(street.id));
  const world={settings:{...DEFAULTS},region:{roads,trees:[],furniture:[],gardens:[]},earthworks:[]};
  assert.ok(layOutCapeCore(world));
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const road=world.region.roads.find(r=>r.id==="cape-core-west-cross-0");
  const [a,b]=road.points,run=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run;
  for(const offset of [-.4,0,.4].map(f=>f*road.width)){
    let previous;
    for(let d=-28;d<=8;d+=.25){
      const height=terrain.surface(b[0]+d*dx-offset*dz,b[2]+d*dz+offset*dx);
      if(previous!==undefined)
        assert.ok(Math.abs(height-previous)<.07,`grade jump at ${d} m, lane offset ${offset}`);
      previous=height;
    }
  }
});

test("later earthworks cannot bury the corners of a surveyed building plinth",()=>{
  const block=capeCoreBlocks.find(b=>b.id==="C"),{u,v}=block;
  const corners=[[-8,-18],[8,-18],[8,-8],[-8,-8]];
  const footprints=[corners.map(([du,dv])=>{
    const [x,,z]=capeCorePoint(u+du,v+dv);
    return [x,z];
  })];
  const level=block.level-2;
  const world={settings:{...DEFAULTS},region:{capeCoreAprons:[]},earthworks:[]};
  applyCapeCoreBlock(world,block,[{door:capeCorePoint(u,v-18,level),footprints}]);
  world.earthworks.push({id:"adjacent-fill",kind:"pad",points:[capeCorePoint(u,v-13,level+3)],
    halfWidth:20,blend:4,operation:"cut-fill"});
  const terrain=new Terrain(world.settings,world.earthworks).enableCache();
  const paving=capeCoreWalkPatches(world.region.capeCoreAprons);
  for(const [du,dv] of corners){
    const [x,,z]=capeCorePoint(u+du+Math.sign(du)*.35,v+dv+Math.sign(dv+13)*.35);
    assert.ok(terrain.surface(x,z)<=level-.07,`exposed corner at ${du}, ${dv}`);
  }
  for(const [du,dv] of [[-8-.35,-14],[8+.35,-14],[2,-18-.35],[2,-8+.35]]){
    const [x,,z]=capeCorePoint(u+du,v+dv);
    const surfaces=paving.filter(p=>inside([x,z],p.polygon));
    assert.ok(surfaces.length,`pavement along facade at ${du}, ${dv}`);
    assert.ok(surfaces.every(p=>Math.abs(p.h-level)<1e-8&&Math.hypot(p.gx,p.gz)<1e-8),
      `level and exposed facade platform at ${du}, ${dv}`);
  }
});

test("small differences between the plinths and the central passage share one running grade",()=>{
  const block={id:"test",u:0,v:0,west:-23,east:23,north:-20,south:20,
    westInset:7.2,northInset:7.2,southInset:7.2};
  const sites=[[-16,-3,20.36],[3,16,19.94]].map(([left,right,height])=>({
    door:capeCorePoint((left+right)/2,-11,height),
    footprints:[[[left,-11],[right,-11],[right,-3],[left,-3]].map(([u,v])=>{
      const [x,,z]=capeCorePoint(u,v);
      return [x,z];
    })],
  }));
  const world={settings:{...DEFAULTS},region:{capeCoreAprons:[]},earthworks:[]};
  applyCapeCoreBlock(world,block,sites,()=>20);
  const floor=walkFromGrid(packCityWalk(capeCoreWalkPatches(world.region.capeCoreAprons)),true);
  const height=u=>{
    const [x,,z]=capeCorePoint(u,-7);
    return floor(x,z);
  };
  assert.ok(Math.abs(height(-2.95)-20.36)<1e-8);
  assert.ok(Math.abs(height(2.95)-19.94)<1e-8);
  for(let u=-2.95;u<2.9;u+=.05){
    assert.ok(Math.abs(height(u+.05)-height(u))<.015,`continuous passage at ${u}`);
  }
});

test("a low shop platform meets its facade while a higher public sidewalk remains continuous",()=>{
  const block=capeCoreBlocks.find(b=>b.id==="N"),{west,north}=block;
  const outline=[[west+.51,north+9],[west+16,north+9],[west+16,north+28],[west+.51,north+28]];
  const footprints=[outline.map(([u,v])=>{
    const [x,,z]=capeCorePoint(u,v);
    return [x,z];
  })];
  const level=28,axis=west-block.westInset;
  const road={id:"cape-core-local-shop",from:"north",to:"south",width:7.2,sidewalkWidth:3.6,
    surveyedSidewalk:true,points:[capeCorePoint(axis,north-8,34),capeCorePoint(axis,block.south+8,34)]};
  const world={roads:[],settings:{...DEFAULTS},region:{roads:[road],sites:[],models:[],civicBlocks:[],capeCoreAprons:[]},earthworks:[]};
  applyCapeCoreBlock(world,block,[{door:capeCorePoint(west+8,north+9,level),footprints}],()=>34);
  const [x,,z]=capeCorePoint(west+.23,north+17);
  const aprons=capeCoreWalkPatches(world.region.capeCoreAprons);
  assert.equal(walkFromGrid(packCityWalk(aprons),true)(x,z),level);
  const sidewalk=streetLayout(world,{surface:()=>34}).city.surfaces;
  assert.ok(!sidewalk.some(p=>inside([x,z],p.polygon)),"the road-level sidewalk stops at the lot line");
  const walk=walkFromGrid(packCityWalk(sidewalk.filter(p=>p.continuous)),true);
  for(let d=.05;d<3.35;d+=.1){
    const [u,,v]=capeCorePoint(west-d,north+17);
    assert.ok(Math.abs(walk(u,v)-34.15)<1e-7,"the high sidewalk spans the whole public right of way");
  }
});

test("sidewalk guards stop a fall at a retaining edge and leave a joined ramp open",()=>{
  const slab=(x0,x1,z0,z1,a,b=a)=>[[x0,a,z0],[x1,a,z0],[x1,b,z1],[x0,b,z1]];
  const aprons=[slab(0,10,0,4,10),slab(0,5,4,12,8),slab(5,10,4,12,10,9.5)];
  const ground=(x,z)=>z<=4?10:x<=5?8:10-(z-4)*.5/8;
  const {guardMesh,guardColliders}=civicMeshes({surface:ground},[],false,aprons);
  assert.ok(guardMesh.indices.length>0);
  assert.ok(guardColliders.some(p=>Math.abs(p.center[2]-3.895)<.01&&p.center[0]<5));
  assert.ok(!guardColliders.some(p=>Math.abs(p.center[2]-3.895)<.01&&p.center[0]>5));
  const walker=new Walker(new CollisionWorld(guardColliders));
  walker.spawn([2,10,3.2]);
  for(let i=0;i<60;i++)walker.update(1/60,0,.045,false,[],ground);
  assert.ok(walker.grounded&&walker.position[2]<3.9,"rail collider holds the pedestrian on the high side");
  walker.spawn([8,10,3.2]);
  for(let i=0;i<60;i++)walker.update(1/60,0,.045,false,[],ground);
  assert.ok(walker.grounded&&walker.position[2]>5.8,"same-height ramp remains passable");
});

test("the Cape frontage extends the surveyed sidewalk and retains a separate level platform only behind it",()=>{
  const y=x=>22+.04*x;
  const road={id:"cape-core-frontage-probe",from:"west",to:"east",width:7.2,sidewalkWidth:3.6,
    surveyedSidewalk:true,points:[[0,y(0),0],[70,y(70),0]]};
  const planArea=[[12,7.2],[32,7.2],[32,9.7],[12,9.7]];
  const apron=planArea.map(([x,z])=>[x,24,z]);
  const landing=[[12,24,17],[32,24,17],[32,24,19],[12,24,19]];
  const region={roads:[road],sites:[],walks:[],models:[],civicBlocks:[],capeCoreAprons:[apron,landing],
    islandRail:{stations:[{id:plan.stationInterface.id,groundPlatforms:true}]}};
  const world={region,settings:{...DEFAULTS},earthworks:[{id:"cape-core-terrace-probe-plot-1",
    footprint:planArea}]};
  const {civic}=streetLayout(world,{surface:y});
  const floor=walkFromGrid(packCityWalk(civic.walks),true);
  for(let x=12.1;x<32;x+=.31){
    const sidewalk=floor(x,6.9);
    for(let z=7.1;z<9.69;z+=.18)assert.ok(Math.abs(floor(x,z)-sidewalk)<1e-7,
      `one sidewalk grade crosses the former platform edge at ${x}, ${z}. Found ${floor(x,z)}`);
  }
  assert.equal(floor(22,18),24,"a separate necessary landing stays horizontal");
  assert.ok(civic.guardColliders.every(p=>Math.abs(p.center[2]-7.2)>.12),"the former seam no longer needs a rail");
  const original=streetLayout({...world,earthworks:[]},{surface:y}).civic;
  assert.equal(civic.terrainCuts.length,original.terrainCuts.length,"the strip subdivisions do not split the terrain mask");
  const court={...world,earthworks:[[0,1,2],[0,2,3]].map((indices,i)=>({
    id:"cape-garden-courts-0-street-paving-"+i,footprint:indices.map(index=>planArea[index]),
  }))};
  const courtFloor=walkFromGrid(packCityWalk(streetLayout(court,{surface:y}).civic.walks),true);
  for(let x=12.1;x<32;x+=.31){
    assert.ok(Math.abs(courtFloor(x,7.25)-courtFloor(x,6.9))<1e-7,"court paving follows the public sidewalk");
    assert.equal(courtFloor(x,18),24,"the separate landing keeps its surveyed height");
  }
});

test("a solid facade replaces a guard while an open edge still stops a fall",()=>{
  const apron=[[0,10,0],[10,10,0],[10,10,4],[0,10,4]];
  const {guardColliders}=civicMeshes({surface:()=>8},[],false,[apron],[],undefined,undefined,[],
    undefined,undefined,undefined,[],[],[],[],(x,z,[nx,nz])=>z<.01&&nz>.99&&x<5);
  assert.ok(!guardColliders.some(p=>p.center[2]<.13&&p.center[0]<4.7));
  assert.ok(guardColliders.some(p=>p.center[2]<.13&&p.center[0]>5));
  assert.ok(guardColliders.some(p=>p.center[2]>3.8));
});

test("a retaining face follows the lower paving plane through every grade break",()=>{
  const deck=[[0,15,0],[8,15,0],[8,15,3],[0,15,3]];
  const lower=[[[0,10,3],[4,12,3],[4,12,7],[0,10,7]],[[4,12,3],[8,11,3],[8,11,7],[4,12,7]]];
  const {layers}=civicMeshes({surface:()=>8},[],false,[deck,...lower]);
  const curb=layers.curbs;
  const contact=[...curb.indices].flatMap(index=>{
    const [x,y,z]=curb.positions.slice(index*3,index*3+3),nz=curb.normals[index*3+2];
    return z===3&&nz>.99&&y<14.99?[[x,y]]:[];
  });
  for(const [x,height] of [[0,10],[4,12],[8,11]])
    assert.ok(contact.some(([u,y])=>Math.abs(u-x)<.012&&Math.abs(y-(height-.025))<.012),"face embeds in the adjoining paving");
});

test("buried terrain heights do not project new walls above a finished sidewalk",()=>{
  const slab=[[0,10,0],[6,10,0],[6,10,3],[0,10,3]];
  const {layers}=civicMeshes({surface:()=>18},[],false,[slab]);
  const curb=layers.curbs.positions;
  for(let i=0;i<curb.length;i+=3)if(curb[i]>=0&&curb[i]<=6&&curb[i+2]>=0&&curb[i+2]<=3)
    assert.ok(curb[i+1]<=10,"wall geometry must stay below its owner's finished surface");
});

test("the compact street survey is rectangular and removes the former inner roads and formation",()=>{
  const roads=plan.streets.filter(street=>replacedCoreRoads.has(street.id)).map(street=>{
    const [from,to]=street.id.split("_");
    return {id:street.id,from,to,points:street.centreXYZ};
  });
  const world={region:{roads,trees:[],furniture:[],gardens:[]},earthworks:roads.map(road=>({id:road.id,points:road.points}))};
  assert.equal(layOutCapeCore(world),true);
  assert.equal(layOutCapeCore(world),false);
  const crown=world.region.roads.filter(r=>r.id.startsWith("cape-core-crown-"));
  assert.equal(crown.length,48);
  assert.ok(crown.every(r=>r.maxGrade<.08));
  assert.equal(crown.filter(r=>r.boulevard?.medianWidth===3&&r.width===18.6).length,20);
  assert.equal(crown.filter(r=>r.width===7.2).length,28);
  const west=world.region.roads.filter(r=>r.id.startsWith("cape-core-west-"));
  const outer=west.filter(r=>r.id.startsWith("cape-core-west-outer-"));
  assert.equal(west.length,26);
  assert.equal(outer.length,13);
  assert.ok(west.every(r=>r.maxGrade<.14));
  assert.equal(west.filter(r=>r.width===18.6).length,6);
  for(const [side,v] of [["north",-263.2],["south",263.2]]){
    const flank=road=>road.points.every(([x,,z])=>Math.abs(capeCoreLocal([x,z])[1]-v)<1e-8);
    const boulevard=world.region.roads.filter(road=>road.boulevard&&flank(road))
      .sort((a,b)=>capeCoreLocal([a.points[0][0],a.points[0][2]])[0]-capeCoreLocal([b.points[0][0],b.points[0][2]])[0]);
    const local=world.region.roads.filter(r=>r.id.startsWith("cape-core-"+side+"-avenue-"));
    assert.equal(boulevard.length,9);
    assert.ok(boulevard.every(r=>r.width===18.6&&r.boulevard.medianWidth===3));
    for(let i=1;i<boulevard.length;i++){
      assert.equal(boulevard[i-1].to,boulevard[i].from);
      assert.deepEqual(boulevard[i-1].points[1],boulevard[i].points[0]);
    }
    assert.equal(local.length,37);
    assert.ok(local.every(r=>r.maxGrade<.145));
    assert.equal(local.filter(r=>r.width===18.6).length,7);
    const junctions=new Set([...boulevard.map(road=>road.from),boulevard.at(-1).to]);
    const branchRoads=local.filter(road=>/avenue-cross-\d+$/.test(road.id));
    assert.equal(branchRoads.length,8);
    assert.ok(branchRoads.every(road=>junctions.has(road.from)));
    const westReturn=local.find(road=>road.id.endsWith("-west-return"));
    const westConnector=local.find(road=>road.id.endsWith("-west-connector"));
    assert.equal(westConnector.from,boulevard[0].from);
    assert.equal(westConnector.to,westReturn.from);
    assert.equal(westReturn.to,branchRoads[0].to);
    for(const i of [2,5]){
      const inner=local.find(road=>road.id.endsWith("avenue-cross-"+i));
      const extension=local.find(road=>road.id.endsWith("avenue-extension-cross-"+i));
      assert.equal(inner.to,extension.from);
      assert.deepEqual(inner.points[1],extension.points[0]);
      assert.ok([inner,extension].every(road=>road.width===18.6&&road.boulevard.medianWidth===3));
    }
  }
  assert.equal(world.region.roads.length,194);
  assert.ok(world.region.roads.every(r=>[7.2,8.2,18.6].includes(r.width)&&r.sidewalkWidth===3.6&&r.surveyedSidewalk));
  assert.ok(world.region.roads.every(r=>r.markCentreLine));
  assert.ok(world.earthworks.every(e=>!replacedCoreRoads.has(e.id)));
  const axis=road=>road.points.every(([x,,z])=>Math.abs(capeCoreLocal([x,z])[1])<1e-8);
  const avenue=world.region.roads.filter(road=>axis(road)&&(road.boulevard||road.id.startsWith("cape-core-station-avenue-")));
  assert.equal(avenue.length,12);
  const approach=avenue.slice(-4);
  assert.ok(avenue.slice(0,-4).some(road=>road.to===approach[0].from));
  for(let i=1;i<approach.length;i++){
    assert.equal(approach[i-1].to,approach[i].from);
    assert.deepEqual(approach[i-1].points.at(-1),approach[i].points[0]);
  }
  assert.ok(approach.every(road=>road.maxGrade<.15));
  assert.deepEqual(approach.at(-1).points.at(-1),capeParking.avenue.end);
  assert.equal(approach[0].boulevard.taper.endWidth,8.2);
  assert.ok([...avenue.flatMap(road=>road.points),...capeParking.drive].every(([x,,z])=>Math.abs(capeCoreLocal([x,z])[1])<1e-8));
  const [east,south]=capeCoreStreets.slice(0,2).map(r=>r.points[1].map((n,i)=>n-r.points[0][i]));
  assert.ok(Math.abs(east[0]*south[0]+east[2]*south[2])<1e-8);
});

test("four divided approaches are continuous to the Crown square on their own axes",()=>{
  const local=([x,,z])=>capeCoreLocal([x,z]);
  const isAligned=(a,b)=>Math.abs(a-b)<1e-8;
  const all=capeCoreStreets.filter(road=>road.boulevard&&!road.boulevard.taper);
  const {u:squareU}=capeCrownSquare;
  const axes=[
    {axis:0,along:1,center:squareU,start:-463.2,end:-91.2},
    {axis:0,along:1,center:squareU,start:91.2,end:463.2},
    {axis:1,along:0,center:0,start:-721.7,end:-371.7},
    {axis:1,along:0,center:0,start:-241.7,end:300},
  ];
  const {carriageways}=cityPavement({roads:capeCoreStreets,sites:[],models:[]});
  for(const {axis,along,center,start,end} of axes){
    const edges=all.filter(road=>road.points.every(p=>{
      const uv=local(p);
      return isAligned(uv[axis],center)&&uv[along]>=start-1e-8&&uv[along]<=end+1e-8;
    })).map(road=>{
      const forward=local(road.points[0])[along]<local(road.points[1])[along];
      return forward?{from:road.from,to:road.to,points:road.points}:
        {from:road.to,to:road.from,points:[...road.points].reverse()};
    }).sort((a,b)=>local(a.points[0])[along]-local(b.points[0])[along]);
    assert.ok(edges.length>=3);
    assert.ok(isAligned(local(edges[0].points[0])[along],start));
    assert.ok(isAligned(local(edges.at(-1).points[1])[along],end));
    for(let i=1;i<edges.length;i++){
      assert.equal(edges[i-1].to,edges[i].from);
      assert.deepEqual(edges[i-1].points[1],edges[i].points[0]);
    }
    for(let at=start+.5;at<end;at+=.5)for(const offset of [-7,7]){
      const [u,v]=axis===0?[center+offset,at]:[at,center+offset];
      const [x,,z]=capeCorePoint(u,v);
      assert.ok(carriageways.some(p=>inside([x,z],p)),`${u},${v}`);
    }
  }
});

test("the avenue fits four marked lanes and tapers continuously into the station parking",()=>{
  const {carriageways,medians,laneDashes,surfaces,medianTrees,medianLamps}=cityPavement({roads:capeCoreStreets,sites:[],models:[]});
  const at=(u,v)=>{const [x,,z]=capeCorePoint(u,v);return [x,z];};
  const contains=(polygons,u,v)=>polygons.filter(p=>inside(at(u,v),p)).length;
  assert.ok(medianTrees.length>=20&&medianLamps.length>=10);
  assert.ok(medianTrees.every(tree=>medians.some(p=>inside(tree,p))));
  assert.ok(medianLamps.every(lamp=>medians.some(p=>inside(lamp.point,p))));
  for(const road of capeCoreStreets.filter(r=>r.boulevard&&!r.boulevard.taper)){
    const [[u,v],[a,b]]=road.points.map(([x,,z])=>capeCoreLocal([x,z]));
    assert.ok(Math.abs((road.width-road.boulevard.medianWidth)/4-3.9)<1e-8);
    assert.equal(contains(medians,(u+a)/2,(v+b)/2),1);
    const alongU=Math.abs(v-b)<1e-8;
    const dash=(side)=>alongU?at(u+25*Math.sign(a-u),v+side*5.4):at(u-side*5.4,v+33*Math.sign(b-v));
    assert.ok(laneDashes.some(d=>inside(dash(1),d)));
    assert.ok(laneDashes.some(d=>inside(dash(-1),d)));
  }
  const taper=capeCoreStreets.find(r=>r.boulevard?.taper);
  const walk=walkFromGrid(packCityWalk(surfaces.filter(p=>p.surveyed)));
  for(let u=7.52;u<75;u+=.5){
    const t=taper.boulevard.taper;
    const width=18.6+(t.endWidth-18.6)*Math.max(0,Math.min(1,(u-t.start)/(t.end-t.start)));
    assert.equal(contains(carriageways,300+u,0),1);
    assert.equal(contains(carriageways,300+u,width/2-.2),1);
    assert.equal(contains(carriageways,300+u,width/2+.2),0);
    assert.ok(walk(...at(300+u,width/2+1.7))>17);
  }
});

test("each block has one pedestrian axis in each direction",()=>{
  assert.equal(capeCoreOpenSpaces.length,16);
  assert.equal(capeCoreBlocks.filter(b=>b.district==="North"&&b.south<0).length,4);
  assert.ok(capeCoreBlocks.every(b=>b.i>=0));
  for(const {id,passages} of capeCoreOpenSpaces){
    assert.equal(passages.length,2);
    const {west,east,north,south}=capeCoreBlocks.find(block=>block.id===id);
    const expectedLengths=[south-north-10,east-west-8];
    const lanes=passages.map(([a,b,c],i)=>{
      assert.ok(Math.abs(Math.hypot(b[0]-a[0],b[2]-a[2])-5.6)<1e-8);
      assert.ok(Math.abs(Math.hypot(c[0]-b[0],c[2]-b[2])-expectedLengths[i])<1e-8);
      return [c[0]-b[0],c[2]-b[2]];
    });
    assert.ok(Math.abs(lanes[0][0]*lanes[1][0]+lanes[0][1]*lanes[1][1])<1e-8);
  }
});
