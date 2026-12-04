import test from "node:test";
import assert from "node:assert/strict";
import {applyCapeTraffic,capeTrafficService,vehicleTrafficLength} from "../src/capeTraffic.ts";
import {capeCoreStreets} from "../src/capeCoreStreets.ts";
import {capeLaneAllows,capeLaneLayout,capeStopBeforeCrossing} from "../src/capeRoadRules.ts";
import {cityPavement} from "../src/cityPavement.ts";
import {fixtureCollision,fixtureMesh} from "../src/cityFixtureMeshes.ts";
import {buildCityFixtureRenderer} from "../src/cityFixtureRenderer.ts";
import {pedestrianSignal,planCapeJunctions,signalColor,signalCycle,signalGreenWindow} from "../src/cityStreetFixtures.ts";
import {coordinateCitySignals} from "../src/signalCoordination.ts";
import {inside} from "../src/math.ts";
import {capeSignalControl} from "../src/capeSignalControl.ts";
import {DEFAULTS} from "../src/contracts.ts";

const ground=()=>12;
function junction(widths){
  return [[80,0],[0,80],[-80,0],[0,-80]].slice(0,widths.length).map(([x,z],i)=>({
    id:"cape-core-arm-"+i,from:"junction",to:"corner-"+i,points:[[0,12,0],[x,12,z]],
    width:widths[i],boulevard:widths[i]===18.6?{medianWidth:3}:undefined,
    maxGrade:0,markCentreLine:true,
  }));
}

test("a passenger car turns right from the main street without stopping for through cars opposite",()=>{
  for(const distance of [8,16,24,32,40]){
    const {traffic,mainRight,oppositeMain}=throughJunction(false);
    mainRight.d=mainRight.lane.length-13;mainRight.speed=7;
    oppositeMain.d=oppositeMain.lane.length-distance;oppositeMain.speed=9.5;
    const follower={...oppositeMain,d:oppositeMain.d-12};
    traffic.cars.splice(0,traffic.cars.length,mainRight,oppositeMain,follower);
    for(let i=0;i<=210&&!mainRight.crossings;i++){
      traffic.tick(i*.025);
      assert.ok(mainRight.speed>5.5,"continuous approach and turn on the priority road");
      assertSeparateBodies(traffic,mainRight,oppositeMain);
      assertSeparateBodies(traffic,mainRight,follower);
    }
    assert.equal(mainRight.crossings,1);
  }
});

test("the right turn keeps the vehicle body on the carriageway and waits for exit space",()=>{
  for(const [kind,width] of [["sedan",1.98],["boxTruck",2.55],["bus",2.55]]){
    const {mainRight,traffic}=throughJunction(false);
    mainRight.kind=kind;mainRight.d=mainRight.lane.length-13;mainRight.speed=7;
    const roads=[...new Set(traffic.routes.flatMap(route=>route.legs.map(leg=>leg.right.road)))];
    const {carriageways}=cityPavement({roads,sites:[],models:[],streetFixtures:{signals:[],stops:[]}},[],ground);
    const blocker={...mainRight,kind:"sedan",lane:mainRight.trip.legs[1].right,edge:1,d:2,speed:0,pace:0};
    traffic.cars.splice(0,traffic.cars.length,mainRight,blocker);
    let frame=0;
    for(;frame<120;frame++){
      traffic.tick(frame*.04);
      assert.ok(!mainRight.reserved);
    }
    assert.ok(mainRight.speed<.12);
    traffic.cars.splice(1,1);
    let observed=0;
    for(;frame<420&&!mainRight.crossings;frame++){
      traffic.tick(frame*.04);
      if(!mainRight.turning)continue;
      const m=traffic.matrix(mainRight);
      for(const side of [-1,1])for(let i=0;i<=12;i++){
        // Check both side edges of the body and each end, including overhangs.
        const end=side*vehicleTrafficLength[kind]/2,flank=side*width/2,f=i/6-1;
        for(const [x,z] of [[end,f*width/2],[f*vehicleTrafficLength[kind]/2,flank]]){
          const point=[m[12]+m[0]*x+m[8]*z,m[14]+m[2]*x+m[10]*z];
          assert.ok(carriageways.some(polygon=>inside(point,polygon)),kind+" crossed the curb while turning right");
        }
      }
      observed++;
    }
    assert.ok(observed>10);
    assert.equal(mainRight.crossings,1);
  }
});

test("divided avenues show legal lane arrows and stop bars clear of the median",()=>{
  const roads=junction([18.6,18.6,18.6,18.6]);
  const streetFixtures={...planCapeJunctions(roads,ground),stops:[]};
  const {markings,laneDashes}=cityPavement({roads,streetFixtures,sites:[],models:[]},[],ground);
  const approach=streetFixtures.capeApproaches.find(a=>a.roadId===roads[0].id);
  assert.deepEqual(new Set(approach.turns),new Set(["left","through","right"]));
  const {inner,outer,divider}=capeLaneLayout(roads[0],true);
  const stop=approach.crossing+capeStopBeforeCrossing;
  const bar=markings.find(p=>p.every(([x,z])=>Math.abs(x-stop)<=.21&&z<0));
  assert.ok(bar.some(([,z])=>z<-outer+.25));
  assert.ok(bar.some(([,z])=>z>-inner-.2));
  assert.ok(laneDashes.some(p=>p.every(([x,z])=>x>=stop-1e-8&&x<=stop+10+1e-8&&Math.abs(z+divider)<.09)));
  const arrows=markings.filter(p=>p.every(([x,z])=>x>stop+3&&x<stop+8&&z<0));
  assert.ok(arrows.some(p=>p.some(([,z])=>Math.abs(z+3.45-1.16)<.001)),"left arrow points toward the median");
  assert.ok(arrows.some(p=>p.some(([,z])=>Math.abs(z+7.35+1.16)<.001)),"right arrow points toward the curb");
  assert.equal(approach.turns.filter(t=>capeLaneAllows("left",t)).includes("right"),false);
  assert.equal(approach.turns.filter(t=>capeLaneAllows("right",t)).includes("left"),false);
});

test("the pedestrian phase excludes vehicle movements and waits for a junction to clear",async()=>{
  const fixtures={...planCapeJunctions(junction([18.6,18.6,18.6,18.6]),ground),stops:[]};
  const crossing=fixtures.pedestrianCrossings[0],head=fixtures.signals[0];
  assert.equal(fixtures.pedestrianCrossings.length,4);
  assert.equal(crossing.landings[0][0],crossing.landings[1][0]);
  assert.ok(crossing.landings[0][2]<-9.3&&crossing.landings[1][2]>9.3);
  const cycleStart=-head.offset,walk=cycleStart+88;
  assert.equal(signalColor(head,cycleStart,"left"),"green");
  assert.equal(signalColor(head,cycleStart+16,"right"),"green");
  assert.equal(signalColor(head,cycleStart+16,"through"),"green");
  assert.equal(signalColor(head,cycleStart+16,"left"),"red");
  for(let second=cycleStart;second<cycleStart+120;second++){
    if(pedestrianSignal(crossing,second)==="stop")continue;
    for(const signal of fixtures.signals)for(const turn of signal.turns)
      assert.equal(signalColor(signal,second,turn),"red");
  }
  assert.equal(pedestrianSignal(crossing,walk,true),"stop");
  assert.equal(pedestrianSignal(crossing,walk+10),"clearance");
  let occupied=true;
  const batches=[];
  const render=await buildCityFixtureRenderer({getEngine:()=>({})},fixtures,async geometry=>{
    const material={setEmissive(){},setBloomEnabled(){},setEmissiveColor(){}};
    const batch={count:0,geometry,mesh:{getMaterial:()=>material,setInstanceMatrix(){},setInstanceColor(){}}};
    batches.push(batch);
    return batch;
  },()=>{},()=>occupied);
  const walkMesh=fixtureMesh("walk");
  const walkLamps=batches.find(b=>b.geometry.positions.join()===walkMesh.positions.join());
  render([0,12,0],walk);
  assert.equal(walkLamps.count,0);
  occupied=false;
  render([0,12,0],walk+1);
  assert.equal(walkLamps.count,8);
});

test("local junctions reserve STOP for the side streets and mark an oblique merge with YIELD",()=>{
  const roads=junction([7.2,7.2,7.2,7.2]);
  const local={...planCapeJunctions(roads,ground),stops:[]};
  assert.deepEqual(local.capeApproaches.map(a=>a.control),["priority","stop","priority","stop"]);
  assert.equal(fixtureCollision(local).filter(p=>p.id==="street-stop-sign").length,2);
  assert.equal(local.signs.filter(s=>s.kind==="crossing").length,4);
  assert.equal(local.signs.filter(s=>s.kind==="priority").length,2);
  const pavement=cityPavement({roads,streetFixtures:local,sites:[],models:[]},[],ground);
  const stopBar=(p,axis)=>p.length===4&&p.every(v=>Math.abs(v[axis])>=6)&&
    Math.abs(p[0][axis]-p[1][axis]-.4)<.001;
  assert.ok(pavement.markings.some(p=>stopBar(p,1)));
  assert.ok(!pavement.markings.some(p=>stopBar(p,0)));

  const merge=junction([11,7.2,11]);
  merge[1].points[1]=[70,12,65];
  const yieldAtMerge={...planCapeJunctions(merge,ground),stops:[]};
  assert.deepEqual(yieldAtMerge.capeApproaches.map(a=>a.control),["priority","yield","priority"]);
  const mergePaving=cityPavement({roads:merge,streetFixtures:yieldAtMerge,sites:[],models:[]},[],ground);
  assert.ok(mergePaving.markings.some(p=>p.length===3&&p.every(([x,z])=>x>2&&z>4)));
});

test("successive avenue lights let the released queue reach the next green in both directions",()=>{
  const link=(name,from,to,[x,z],[a,b],width)=>({
    id:"cape-core-"+name,from,to,points:[[x,12,z],[a,12,b]],width,
    boulevard:width===18.6?{medianWidth:3}:undefined,
  });
  const corridor=link("middle","a","b",[0,0],[62,0],18.6);
  const west=link("west","w","a",[-90,0],[0,0],18.6);
  const east=link("east","b","e",[62,0],[160,0],18.6);
  const roads=[west,corridor,east,...[[0,"a"],[62,"b"]].flatMap(([x,n])=>
    [-1,1].map(side=>link(n+side,n,n+side,[x,0],[x,side*90],7.2)))];
  const fixtures={...planCapeJunctions(roads,ground),stops:[]};
  for(const s of [...fixtures.signals,...fixtures.pedestrianCrossings])s.offset=s.junction==="a"?0:60;
  const head=(road,node)=>fixtures.signals.find(s=>s.roadId===road.id&&s.junction===node);
  const pairs=[[head(west,"a"),head(corridor,"b")],[head(east,"b"),head(corridor,"a")]];
  const arrival=(from,to,elapsed)=>signalColor(to,signalGreenWindow(from,"through")[0]-from.offset+elapsed+62/11.2+2.5);
  assert.ok(pairs.every(([from,to])=>arrival(from,to,4)==="red"));
  coordinateCitySignals(roads,fixtures);
  for(const [from,to] of pairs){
    assert.equal(signalGreenWindow(from,"through")[1]-signalGreenWindow(from,"through")[0],22);
    for(const depart of [3,5,7])assert.equal(arrival(from,to,depart),"green");
  }
  for(const crossing of fixtures.pedestrianCrossings){
    const heads=fixtures.signals.filter(s=>s.junction===crossing.junction);
    assert.ok(heads.every(s=>s.offset===crossing.offset));
    for(let second=0;second<120;second++)if(pedestrianSignal(crossing,second)!=="stop")
      assert.ok(heads.every(s=>s.turns.every(turn=>signalColor(s,second,turn)==="red")));
  }
});

test("Cape signals skip empty turns and change to a waiting side street after clearing",()=>{
  const fixtures={...planCapeJunctions(junction([18.6,7.2,18.6,7.2]),ground),stops:[]};
  const main=fixtures.signals.find(h=>h.group===0),side=fixtures.signals.find(h=>h.group===1);
  const walk=fixtures.pedestrianCrossings[0];
  for(const item of [...fixtures.signals,...fixtures.pedestrianCrossings])item.offset=0;
  const control=capeSignalControl(fixtures);
  let amberAt,redAt,sideAt,walkAt;
  for(let second=0;second<=120;second+=.2){
    control.update(second,request=>{
      if(second<4)request(main,"through",1);
      if(second>=7&&second<22)request(side,"through",0);
    },()=>second>=11&&second<15);
    const mainColor=control.vehicleColor(main,second);
    const sideColor=control.vehicleColor(side,second);
    assert.equal(control.vehicleColor(main,second,"left"),"red");
    assert.equal(control.vehicleColor(side,second,"left"),"red");
    if(mainColor==="amber")amberAt??=second;
    if(amberAt!==undefined&&mainColor==="red")redAt??=second;
    if(sideColor==="green")sideAt??=second;
    if(control.crossingColor(walk,second)==="walk"){
      walkAt??=second;
      assert.equal(mainColor,"red");
      assert.equal(sideColor,"red");
    }
  }
  assert.ok(amberAt>=7&&amberAt<8);
  assert.ok(redAt-amberAt>=3&&sideAt-redAt>=2);
  assert.ok(sideAt>=15&&sideAt<16,"a lone car gets green as soon as the junction is clear");
  assert.ok(walkAt>=88&&walkAt<95);
});

function throughJunction(avenue,scale=1){
  const roads=junction([avenue?18.6:7.2,7.2,avenue?18.6:7.2,7.2]);
  const stub=(id,from,to,[x,z],[a,b])=>({
    id:"cape-core-"+id,from,to,points:[[x,12,z],[a,12,b]],width:7.2,
  });
  roads.push(
    stub("east","corner-0","east-north",[80,0],[80,80]),
    stub("northeast","east-north","corner-1",[80,80],[0,80]),
    stub("northwest","corner-1","west-north",[0,80],[-80,80]),
    stub("west","west-north","corner-2",[-80,80],[-80,0]),
    stub("southwest","corner-2","west-south",[-80,0],[-80,-80]),
    stub("south","west-south","corner-3",[-80,-80],[0,-80]),
  );
  const [east,north,west,south,toNE,fromNE,toNW,fromNW,toSW,fromSW]=roads;
  const loop=(name,lanes)=>({name,lanes,calls:[]});
  const capeTraffic={routes:[
    loop("main",[west.id+"<",east.id+">",toNE.id+">",fromNE.id+">",toNW.id+">",fromNW.id+">"]),
    loop("side",[south.id+"<",north.id+">",toNW.id+">",fromNW.id+">",toSW.id+">",fromSW.id+">"]),
    loop("left",[east.id+"<",north.id+">",fromNE.id+"<",toNE.id+"<"]),
    loop("main-right",[west.id+"<",north.id+">",toNW.id+">",fromNW.id+">"]),
    loop("stop-left",[north.id+"<",west.id+">",fromNW.id+"<",toNW.id+"<"]),
    loop("west-left",[west.id+"<",south.id+">",fromSW.id+"<",toSW.id+"<"]),
    loop("opposite-main",[east.id+"<",west.id+">",fromNW.id+"<",toNW.id+"<",fromNE.id+"<",toNE.id+"<"]),
  ]};
  for(const road of roads)road.points=road.points.map(([x,y,z])=>[x*scale,y,z*scale]);
  const streetFixtures={...planCapeJunctions(roads,ground),stops:[]};
  const traffic=capeTrafficService({roads,capeTraffic,streetFixtures},ground);
  const sedan=name=>{
    const trip=traffic.routes.find(r=>r.name===name);
    const car=traffic.cars.find(c=>c.trip===trip&&c.kind==="sedan")??traffic.cars[0];
    return {...car,trip,kind:"sedan"};
  };
  const main=sedan("main"),side=sedan("side"),left=sedan("left"),mainRight=sedan("main-right"),stopLeft=sedan("stop-left");
  const westLeft=sedan("west-left"),oppositeMain=sedan("opposite-main");
  for(const car of [main,side,left,mainRight,stopLeft,westLeft,oppositeMain]){
    car.edge=0;car.lane=car.trip.legs[0].right;car.pace=10.4;car.speed=10.4;
  }
  return {main,side,left,mainRight,stopLeft,westLeft,oppositeMain,traffic};
}

function assertSeparateBodies(traffic,car,other){
  const a=traffic.matrix(car),b=traffic.matrix(other);
  const width=kind=>kind==="scooter"?.8:kind==="bus"||kind==="boxTruck"?2.55:kind==="van"?2.15:1.98;
  const radius=(pose,kind,x,z)=>(vehicleTrafficLength[kind]*Math.abs(x*pose[0]+z*pose[2])+
    width(kind)*Math.abs(x*pose[8]+z*pose[10]))/2;
  const axes=[[a[0],a[2]],[a[8],a[10]],[b[0],b[2]],[b[8],b[10]]];
  assert.ok(axes.some(([x,z])=>Math.abs((a[12]-b[12])*x+(a[14]-b[14])*z)>
    radius(a,car.kind,x,z)+radius(b,other.kind,x,z)),"vehicle footprints overlap");
}

test("a through car carries its speed across a clear green light",()=>{
  const {main,traffic}=throughJunction(true);
  traffic.cars.splice(0,traffic.cars.length,main);
  main.d=main.lane.length-24;
  const start=17-main.lane.signal.offset;
  assert.equal(signalColor(main.lane.signal,start),"green");
  for(let frame=0;frame<220&&main.crossings===0;frame++){
    traffic.tick(start+frame*.05);
    assert.ok(main.speed>=10.3,"an open green does not brake to the stop line or turn speed");
  }
  assert.equal(main.crossings,1);
});

test("a stopped side street yields to a moving priority street",()=>{
  const {main,side,traffic}=throughJunction(false);
  traffic.cars.splice(0,traffic.cars.length,side,main);
  main.d=main.lane.length-49;main.speed=9.5;
  side.d=side.lane.length-vehicleTrafficLength[side.kind]/2-.35;
  side.speed=0;
  for(let frame=0;frame<150&&main.crossings===0;frame++){
    traffic.tick(frame*.05);
    assert.ok(!side.turning,"side street waited for the through vehicle");
    assert.ok(main.speed>=9.45,"the main-street car keeps moving through the intersection");
  }
  assert.equal(main.crossings,1);
  for(let frame=150;frame<300&&side.crossings===0;frame++)traffic.tick(frame*.05);
  assert.ok(side.crossings>0);
});

test("after a full stop the side-street left turn can start alongside a compatible right turn",()=>{
  const {mainRight,stopLeft,traffic}=throughJunction(false);
  traffic.cars.splice(0,traffic.cars.length,mainRight,stopLeft);
  assert.equal(mainRight.trip.legs[0].turn,"right");
  assert.equal(stopLeft.trip.legs[0].turn,"left");
  assert.equal(stopLeft.lane.control,"stop");
  mainRight.d=mainRight.lane.length-9;
  mainRight.speed=4.5;
  stopLeft.d=stopLeft.lane.length-vehicleTrafficLength[stopLeft.kind]/2-.35;
  stopLeft.speed=0;
  let shared=false;
  for(let frame=0;frame<220&&stopLeft.crossings===0;frame++){
    const now=frame*.05;
    traffic.tick(now);
    if(now<.45)assert.ok(!stopLeft.reserved);
    if(mainRight.turning&&stopLeft.reserved)shared=true;
    if(mainRight.turning&&stopLeft.turning){
      const a=traffic.matrix(mainRight),b=traffic.matrix(stopLeft);
      assert.ok(Math.hypot(a[12]-b[12],a[14]-b[14])>3);
    }
  }
  assert.ok(shared,"the blue car need not leave the whole junction before red can enter");
  assert.equal(stopLeft.crossings,1);
});

test("STOP opens only after the rear of a conflicting through car clears the left-turn path",()=>{
  const {main,stopLeft,traffic}=throughJunction(false);
  traffic.cars.splice(0,traffic.cars.length,main,stopLeft);
  main.kind="boxTruck";main.d=main.lane.length-7;main.speed=8.5;
  stopLeft.d=stopLeft.lane.length-vehicleTrafficLength[stopLeft.kind]/2-.35;
  stopLeft.speed=0;
  let sharedAfterClearance=false;
  for(let frame=0;frame<220&&stopLeft.crossings===0;frame++){
    traffic.tick(frame*.05);
    const pose=traffic.matrix(main);
    if(main.crossings===0&&pose[12]-vehicleTrafficLength.boxTruck/2<1.6){
      assert.ok(!stopLeft.reserved,"the blue truck still occupies or is approaching the conflict");
    }
    if(main.turning&&stopLeft.reserved)sharedAfterClearance=true;
  }
  assert.ok(sharedAfterClearance,"admission is based on the conflicting area rather than the far crosswalk");
  assert.equal(stopLeft.crossings,1);
});

test("a left turn waits inside the intersection while approaching traffic keeps moving",()=>{
  const {main,left,side,traffic}=throughJunction(false);
  assert.equal(left.trip.legs[0].turn,"left");
  main.d=main.lane.length-32;main.speed=9.5;
  const follower={...main,d:main.d-14};
  traffic.cars.splice(0,traffic.cars.length,left,main,follower,side);
  left.d=left.lane.length-vehicleTrafficLength[left.kind]/2-.35;
  left.speed=0;
  side.d=side.lane.length-vehicleTrafficLength[side.kind]/2-.35;side.speed=0;
  let waitedInside=false,frame=0;
  for(;frame<180&&follower.crossings===0;frame++){
    traffic.tick(frame*.05);
    if(follower.crossings===0){
      assert.equal(left.crossings,0);
      const rear=traffic.matrix(follower)[12]-vehicleTrafficLength[follower.kind]/2;
      if(left.turning&&rear<-.5)assert.ok(left.stagingLeft,"the waiting car must stay on its own side");
      if(rear<-.5)assert.ok(!side.turning,"a side-street vehicle must stay out while its path is occupied");
    }
    if(left.stagingLeft&&left.turning&&left.speed<.12&&left.d>7){
      waitedInside=true;
      const pose=traffic.matrix(left);
      assert.ok(pose[12]>0&&pose[12]<1.1&&pose[14]<-1,
        "the vehicle is past the crosswalk and stays on its side of the centre line");
      assert.ok(Math.abs(traffic.wheelMotion(left).curvature)<1e-6);
      assert.ok(traffic.junctionOccupied(left.lane.to));
    }
    assert.ok(main.speed>=9.45&&follower.speed>=8.8);
  }
  assert.equal(follower.crossings,1);
  assert.ok(waitedInside);
  for(;frame<400&&left.crossings===0;frame++)traffic.tick(frame*.05);
  assert.equal(left.crossings,1);
});

test("a driver turning left commits on approach when the opposing priority road is clear",()=>{
  const {left,traffic}=throughJunction(false);
  left.d=left.lane.length-26;left.speed=8;
  traffic.cars.splice(0,traffic.cars.length,left);
  let reservedBeforeEntry=false;
  for(let i=0;i<300&&!left.crossings;i++){
    traffic.tick(i*.04);
    if(!left.reserved)continue;
    if(!left.turning)reservedBeforeEntry=true;
    assert.ok(!left.stagingLeft,"a driver already facing a clear turn need not prepare to halt at the refuge");
    assert.ok(left.speed>4);
  }
  assert.ok(reservedBeforeEntry&&left.crossings);
});

test("the next left turn advances into the refuge as the previous through driver clears it",()=>{
  const {oppositeMain:leader,left,main:oncoming,traffic}=throughJunction(false);
  leader.d=leader.lane.length-5;leader.speed=8;
  left.d=leader.d-12;left.speed=7;
  oncoming.d=oncoming.lane.length-34;oncoming.speed=9.5;
  const follower={...oncoming,d:oncoming.d-14};
  traffic.cars.splice(0,traffic.cars.length,leader,left,oncoming,follower);
  let enteredBehindLeader=false,promptRelease=false;
  for(let i=0;i<450&&!left.crossings;i++){
    traffic.tick(i*.04);
    if(leader.turning&&left.reserved&&left.stagingLeft)enteredBehindLeader=true;
    if(follower.turning&&left.turning&&!left.stagingLeft)promptRelease=true;
    assertSeparateBodies(traffic,left,leader);
    assertSeparateBodies(traffic,left,oncoming);
    assertSeparateBodies(traffic,left,follower);
  }
  assert.ok(enteredBehindLeader,"the far half of the junction may remain occupied after the refuge opens");
  assert.ok(promptRelease,"the left turn can proceed before the opposing car reaches the far sidewalk");
  assert.equal(left.crossings,1);
});

test("a left turn stays outside the junction while the exit is blocked",()=>{
  const {left,traffic}=throughJunction(false);
  left.d=left.lane.length-20;
  left.speed=5;
  const blocker={...left,edge:1,lane:left.trip.legs[1].right,d:2,speed:0,pace:0};
  traffic.cars.splice(0,traffic.cars.length,left,blocker);
  let frame=0;
  for(;frame<140;frame++){
    traffic.tick(frame*.05);
    assert.ok(!traffic.junctionOccupied(left.lane.to)&&!left.turning);
  }
  assert.ok(left.speed<.12);
  traffic.cars.splice(1,1);
  for(;frame<420&&left.crossings===0;frame++)traffic.tick(frame*.05);
  assert.equal(left.crossings,1);
});

test("a bus serves the stop when a queue holds it a few centimetres short",()=>{
  const {main,traffic}=throughJunction(false);
  const stop=25;
  const blocker={...main,d:stop+.04+(vehicleTrafficLength.bus+vehicleTrafficLength[main.kind])/2+2.35,speed:0,pace:0};
  main.kind="bus";main.d=stop-.05;main.speed=0;main.served=false;
  main.trip.calls.set(main.lane.id,stop);
  traffic.cars.splice(0,traffic.cars.length,main,blocker);
  for(let frame=0;frame<160&&main.stopsServed===0;frame++)traffic.tick(frame*.05);
  assert.equal(main.stopsServed,1);
  assert.ok(main.d>=stop-.15&&main.d<=stop);
});

test("a main-street platoon follows through at speed while side vehicles wait",()=>{
  const {main,side,traffic}=throughJunction(false);
  main.d=main.lane.length-26;main.speed=9.5;
  const follower={...main,d:main.d-14};
  side.d=side.lane.length-vehicleTrafficLength[side.kind]/2-.35;side.speed=0;
  traffic.cars.splice(0,traffic.cars.length,side,main,follower);
  for(let frame=0;frame<180&&follower.crossings===0;frame++){
    traffic.tick(frame*.05);
    assert.ok(main.speed>=9.45&&follower.speed>=8.8,
      JSON.stringify({frame,main:[main.speed,main.d,main.reserved,main.turning,main.edge],
        follower:[follower.speed,follower.d,follower.reserved,follower.turning,follower.edge],length:main.lane.length}));
    assert.ok(!side.turning);
  }
  assert.equal(follower.crossings,1);
});

test("a queue turning right shares the curve with enough space behind the lead vehicle",()=>{
  const {mainRight,traffic}=throughJunction(false);
  mainRight.kind="boxTruck";mainRight.d=mainRight.lane.length-8;mainRight.speed=5;
  const follower={...mainRight,kind:"sedan",d:mainRight.d-13,speed:6};
  traffic.cars.splice(0,traffic.cars.length,mainRight,follower);
  let shared=false;
  for(let i=0;i<300&&follower.crossings===0;i++){
    traffic.tick(i*.05);
    assertSeparateBodies(traffic,mainRight,follower);
    if(mainRight.turning&&follower.turning)shared=true;
  }
  assert.ok(shared,"the second vehicle enters while the truck is still completing its turn");
  assert.equal(follower.crossings,1);
});

test("a through driver can follow a right turn once the lead car clears the shared path",()=>{
  const {main,mainRight,traffic}=throughJunction(false);
  mainRight.d=mainRight.lane.length-8;mainRight.speed=5;
  main.d=mainRight.d-13;main.speed=8;
  traffic.cars.splice(0,traffic.cars.length,mainRight,main);
  let released=false;
  for(let i=0;i<300&&main.crossings===0;i++){
    traffic.tick(i*.05);
    if(mainRight.turning&&main.reserved)released=true;
    assertSeparateBodies(traffic,mainRight,main);
  }
  assert.ok(released,"the driver need not wait for the lead car to leave the intersection");
  assert.equal(main.crossings,1);
});

test("the rear swing of a right-turning truck clears oncoming through traffic on a narrow priority road",()=>{
  for(const offset of [12,17,22,27,32,37,42,47]){
    const {mainRight,oppositeMain,traffic}=throughJunction(false);
    mainRight.kind="boxTruck";mainRight.d=mainRight.lane.length-14;mainRight.speed=5;
    oppositeMain.d=oppositeMain.lane.length-offset;oppositeMain.speed=9.5;
    traffic.cars.splice(0,traffic.cars.length,mainRight,oppositeMain);
    for(let i=0;i<550&&(!mainRight.crossings||!oppositeMain.crossings);i++){
      traffic.tick(i*.04);
      assertSeparateBodies(traffic,mainRight,oppositeMain);
    }
    assert.ok(mainRight.crossings&&oppositeMain.crossings);
  }
});

test("the left-turn waiting pocket leaves room for the tail of an oncoming right-turning truck",()=>{
  for(const offset of [23,30,37,44,51]){
    const {mainRight,left,traffic}=throughJunction(false);
    mainRight.kind="boxTruck";mainRight.d=mainRight.lane.length-offset;mainRight.speed=6;
    left.d=left.lane.length-vehicleTrafficLength.sedan/2-.35;left.speed=0;
    traffic.cars.splice(0,traffic.cars.length,left,mainRight);
    for(let i=0;i<650&&(!left.crossings||!mainRight.crossings);i++){
      traffic.tick(i*.04);
      assertSeparateBodies(traffic,left,mainRight);
      if(left.stagingLeft&&left.turning&&left.speed<.12)
        assert.ok(left.d>capeStopBeforeCrossing+1.45+vehicleTrafficLength.sedan/2);
    }
    assert.ok(left.crossings&&mainRight.crossings);
  }
});

test("the oncoming right turn can release a staged left with a through queue behind it",()=>{
  const {left,oppositeMain,mainRight,traffic}=throughJunction(false);
  left.kind="scooter";left.d=left.lane.length-vehicleTrafficLength.scooter/2-.35;left.speed=0;
  oppositeMain.d=left.d-7;oppositeMain.speed=0;
  mainRight.kind="boxTruck";mainRight.d=mainRight.lane.length-42;mainRight.speed=5;
  traffic.cars.splice(0,traffic.cars.length,left,mainRight,oppositeMain);
  let staged=false;
  for(let i=0;i<900&&!oppositeMain.crossings;i++){
    traffic.tick(i*.04);
    if(left.turning&&left.stagingLeft)staged=true;
    assertSeparateBodies(traffic,left,mainRight);
    assertSeparateBodies(traffic,oppositeMain,mainRight);
  }
  assert.ok(staged&&left.crossings&&mainRight.crossings&&oppositeMain.crossings);
});

test("opposing protected left turns can use separate paths on the same green arrow",()=>{
  const {left,westLeft,traffic}=throughJunction(true,2);
  for(const car of [left,westLeft]){
    car.lane=car.trip.legs[0].left;
    car.d=car.lane.length-9;car.speed=5;
  }
  traffic.cars.splice(0,traffic.cars.length,left,westLeft);
  const start=2-left.lane.signal.offset;
  for(const car of [left,westLeft])assert.equal(signalColor(car.lane.signal,start,"left"),"green");
  let shared=false;
  for(let i=0;i<400&&(!left.crossings||!westLeft.crossings);i++){
    traffic.tick(start+i*.05);
    if(left.turning&&westLeft.turning)shared=true;
    assertSeparateBodies(traffic,left,westLeft);
  }
  assert.ok(shared);
  assert.ok(left.crossings&&westLeft.crossings);
});

test("a faster avenue car passes on the left between junctions and returns to the right",()=>{
  const {main,traffic}=throughJunction(true,2);
  main.d=11;
  const slower={...main,d:31,pace:4.2,speed:4.2};
  traffic.cars.splice(0,traffic.cars.length,slower,main);
  let usedLeft=false;
  for(let frame=0;frame<190;frame++){
    traffic.tick(frame*.05);
    if(main.lane.side==="left")usedLeft=true;
    if(usedLeft&&main.lane.side==="right"&&!main.change)break;
  }
  assert.ok(usedLeft);
  assert.equal(main.lane.side,"right",JSON.stringify({
    fast:[main.d,main.speed,main.lane.length,main.change?.target.side,main.change?.end],
    slow:[slower.d,slower.speed,slower.lane.side],
  }));
  assert.ok(main.d>slower.d+7);
  assert.equal(slower.lane.side,"right");
});

test("an avenue left turn moves left early and waits for its own arrow",()=>{
  const {left,traffic}=throughJunction(true,2);
  traffic.cars.splice(0,traffic.cars.length,left);
  const signal=left.lane.signal;
  const start=17-signal.offset;
  left.d=left.lane.length-50;
  assert.equal(signalColor(signal,start,"through"),"green");
  assert.equal(signalColor(signal,start,"left"),"red");
  for(let frame=0;frame<220;frame++){
    traffic.tick(start+frame*.05);
    assert.ok(!left.turning&&left.crossings===0);
  }
  assert.equal(left.lane.side,"left");
  assert.ok(left.speed<.12);
  const next=signalCycle(signal)-signal.offset;
  for(let frame=0;frame<450&&left.crossings===0;frame++)traffic.tick(next+frame*.05);
  assert.ok(left.crossings>0);
});

test("vehicles needing to swap avenue lanes leave space before the solid line",()=>{
  const {westLeft,mainRight,traffic}=throughJunction(true);
  westLeft.kind="bus";westLeft.lane=westLeft.trip.legs[0].right;
  mainRight.lane=mainRight.trip.legs[0].left;
  for(const car of [westLeft,mainRight]){car.d=8;car.speed=4;car.pace=8;}
  traffic.cars.splice(0,traffic.cars.length,westLeft,mainRight);
  let firstMerged=false,secondMerged=false;
  for(let i=0;i<1200&&(!firstMerged||!secondMerged);i++){
    traffic.tick(i*.05);
    for(const car of [westLeft,mainRight])if(car.change)
      assert.ok(car.change.end<=car.lane.length-10+1e-6,"the manoeuvre finishes before the solid line");
    if(westLeft.lane===westLeft.trip.legs[0].left)firstMerged=true;
    if(mainRight.lane===mainRight.trip.legs[0].right)secondMerged=true;
    assertSeparateBodies(traffic,westLeft,mainRight);
  }
  assert.ok(firstMerged&&secondMerged,"an adjacent bus and car must both reach their turn lane");
});

test("a scooter already merging behind a stopped driver leaves the driver's turn lane usable",()=>{
  const {mainRight,traffic}=throughJunction(true);
  const {left,right}=mainRight.trip.legs[0];
  const mergeEnd=left.length-10;
  mainRight.lane=left;mainRight.speed=0;
  mainRight.d=mergeEnd-7-Math.min(14,(mergeEnd-14)/2);
  const d=mainRight.d-(vehicleTrafficLength.sedan+vehicleTrafficLength.scooter)/2-2.35;
  const scooter={...mainRight,kind:"scooter",d,change:{target:right,start:d-1,end:d+6}};
  traffic.cars.splice(0,traffic.cars.length,scooter,mainRight);
  for(let i=0;i<300&&scooter.lane===left;i++){
    traffic.tick(i*.05);
    assertSeparateBodies(traffic,scooter,mainRight);
  }
  assert.equal(mainRight.lane,right);
  assert.equal(scooter.lane,right);
});

test("a van merging behind a stopped driver can complete a reciprocal lane change",()=>{
  const {mainRight,westLeft,traffic}=throughJunction(true);
  const {left,right}=mainRight.trip.legs[0];
  const mergeEnd=left.length-10;
  mainRight.lane=left;mainRight.speed=0;
  mainRight.d=mergeEnd-7-Math.min(14,(mergeEnd-14)/2);
  westLeft.kind="van";westLeft.lane=right;westLeft.speed=0;
  westLeft.d=mainRight.d-(vehicleTrafficLength.sedan+vehicleTrafficLength.van)/2-2.35;
  westLeft.change={target:left,start:westLeft.d-2,end:westLeft.d+5};
  traffic.cars.splice(0,traffic.cars.length,westLeft,mainRight);
  for(let i=0;i<300&&westLeft.lane===right;i++){
    traffic.tick(i*.05);
    assertSeparateBodies(traffic,westLeft,mainRight);
  }
  assert.equal(mainRight.lane,right);
  assert.equal(westLeft.lane,left);
});

test("Cape vehicles use both lanes, complete legal movements, and keep serving bus stops",()=>{
  const region={capeCorePreview:true,roads:structuredClone(capeCoreStreets),trees:[]};
  const world={region,settings:DEFAULTS,earthworks:[]};
  applyCapeTraffic(world);
  const original=region.streetFixtures.stops.length;
  applyCapeTraffic(world);
  assert.equal(region.streetFixtures.stops.length,original);
  let blocker;
  const traffic=capeTrafficService(region,ground,undefined,(roadId,forward,side)=>
    blocker&&roadId===blocker.roadId&&forward===blocker.forward&&side===blocker.side?[blocker]:[]);
  assert.ok(traffic.cars.length>80);
  const queued=traffic.cars.find(c=>c.kind==="sedan"&&c.lane.road.boulevard&&c.lane.length-c.d>25);
  const lane=queued.lane,initial=queued.d;
  blocker={roadId:lane.road.id,forward:lane.from===lane.road.from,side:lane.side,
    station:lane.start+initial+10,speed:0,length:4.55};
  for(let frame=0;frame<32;frame++)traffic.tick(frame*.25);
  const gap=blocker.station-lane.start-queued.d;
  assert.equal(queued.lane,lane);
  assert.ok(gap>=6.90&&queued.speed<.15,"the Cape fleet respects a vehicle stopped on the guided route");
  blocker=undefined;
  const moves=new Set();
  for(let frame=32;frame<3000;frame++){
    traffic.tick(frame*.25);
    for(const car of traffic.cars){
      if(!car.turning||!car.lane.road.boulevard)continue;
      const {turn}=car.trip.legs[car.edge];
      assert.ok(capeLaneAllows(car.lane.side,turn));
      moves.add(car.lane.side+"/"+turn);
      assert.ok(traffic.junctionOccupied(car.lane.to));
    }
  }
  for(const move of ["left/left","left/through","right/right","right/through"])assert.ok(moves.has(move),move);
  assert.ok(traffic.cars.every(car=>car.crossings>0),
    JSON.stringify(traffic.cars.filter(c=>!c.crossings).map(c=>({
      route:c.trip.name,road:c.lane.id,side:c.lane.side,d:c.d,speed:c.speed,
      turning:c.turning,staging:c.stagingLeft,reserved:c.reserved,turn:c.trip.legs[c.edge].turn,
      change:c.change?.target.side,call:c.trip.calls.get(c.lane.id),length:c.lane.length,
      laneContext:c.trip.legs[c.edge].left&&["right","left"].map(side=>
        [...c.trip.legs[c.edge][side].cars].map(o=>[o.kind,o.d,o.speed,o.trip.legs[o.edge].turn,o.reserved])),
    }))));
  const buses=traffic.cars.filter(car=>car.kind==="bus");
  assert.ok(buses.length>0&&buses.every(car=>car.stopsServed>0),
    JSON.stringify(buses.filter(c=>!c.stopsServed).map(c=>({
      route:c.trip.name,road:c.lane.id,side:c.lane.side,d:c.d,speed:c.speed,
      turning:c.turning,reserved:c.reserved,turn:c.trip.legs[c.edge].turn,
      change:c.change?.target.side,call:c.trip.calls.get(c.lane.id),length:c.lane.length,
      ahead:[...c.lane.cars].map(o=>[o.kind,o.d,o.speed,o.reserved]),
    }))));
});
