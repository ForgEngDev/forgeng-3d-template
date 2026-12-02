import test from "node:test";
import assert from "node:assert/strict";
import {cachedRegionalWorld as generateRegionalWorld} from "./worldFixture.mjs";
import {airportClearance} from "../src/islandAir.ts";
import {islandRailBores,islandRailFloor,islandRailMeshes,railGuardBlocks,terminalBuffers} from "../src/islandRailMesh.ts";
import {islandRailService} from "../src/islandRailService.ts";
import {stationCirculation,stationSlabs} from "../src/islandRailStation.ts";
import {inside,segment} from "../src/math.ts";
import {roadCrossings} from "../src/islandRing.ts";
import {RailPassenger} from "../src/railPassenger.ts";
import {offset,unit,xz} from "../src/islandRailAlignment.ts";
import {civicFacilities,civicFacilityFloor} from "../src/civicFacilities.ts";
import {CollisionWorld,circleContact,heightAt} from "../../src/scene/physics.ts";
import {transportPlaces} from "../src/transportMap.ts";
import {streetLamps} from "../src/streetLighting.ts";
import {Terrain} from "../src/terrain.ts";
import {regionalDeckHalfWidth,viaductSoffitDepth} from "../src/regionalRailTrack.ts";
import {regionalRailHeadwalls} from "../src/regionalRailMesh.ts";

test("island railway connects both cities, towns, airport and actual metro platforms at passenger gradients",()=>{
  const w=generateRegionalWorld({}),r=w.region,{lines,stations}=r.islandRail;
  const trunk=lines.find(l=>l.kind==="regional"),metro=lines.find(l=>l.kind==="metro");
  assert.equal(trunk.structures.length,trunk.points.length-1);
  let total=0,viaduct=0,sweeping=0,lastGrade=0,lastLength=0;
  for(let i=1;i<trunk.points.length;i++){
    const a=trunk.points[i-1],b=trunk.points[i],d=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const grade=(b[1]-a[1])/d;total+=d;
    if(trunk.structures[i-1]==="viaduct")viaduct+=d;
    assert.ok(Math.abs(grade)<.030001);
    if(i>1){
      const c=trunk.points[i-2],cross=Math.abs((a[0]-c[0])*(b[2]-a[2])-(a[2]-c[2])*(b[0]-a[0]));
      const radius=d*lastLength*Math.hypot(b[0]-c[0],b[2]-c[2])/(2*cross);
      assert.ok(radius>150,"published island mainline cannot fold back sharply at a station");
      if(radius>1200)sweeping+=d;
      assert.ok(Math.abs(grade-lastGrade)/((d+lastLength)/2)<1/2000,"crest and sag curves");
    }
    lastGrade=grade;lastLength=d;
  }
  // The East Station extension adds a short span beside RE1. Keep the total
  // elevated share of R1 near the existing 40 percent target.
  assert.ok(100*viaduct/total<=41);
  assert.ok(sweeping>total*.60);
  const ids=r.settlements.map(q=>q.id);
  assert.deepEqual(new Set(trunk.stations),new Set([...ids,"town","north-gate",r.airports.airports.find(a=>a.id==="airport").id]));
  assert.ok(metro.stations.length>=3);
  const cape=stations.find(s=>s.id==="cape");
  assert.equal(cape.metro,true);
  assert.equal(cape.groundPlatforms,true);
  assert.equal(cape.platform[1],cape.access[1]);
  const capeStop=trunk.stops[trunk.stations.indexOf(cape.id)];
  assert.equal(trunk.points[capeStop][1]+1.02,cape.platform[1]);
  const capeCrossings=roadCrossings(trunk.points,r.roads,false)
    .filter(c=>Math.hypot(...xz(trunk.points[c.station]).map((v,i)=>v-xz(cape.point)[i]))<220);
  const motorway=capeCrossings.find(c=>c.road.id==="ring-coastal");
  const avenue=capeCrossings.find(c=>c.road.id==="cape-13-10_cape-14-10-avenue");
  for(const crossing of [motorway,avenue]){
    assert.ok(crossing,"a grade-separated road crossing must remain");
    assert.ok(crossing.road.bridges?.some(([a,b])=>a<crossing.index&&crossing.index<=b));
    assert.ok(crossing.height-trunk.points[crossing.station][1]>8.08,"bridge clears the track and catenary");
  }
  const a=cape.access;
  const capeDistance=Math.min(...[r.transit.reaches[0],r.transit.reaches[Math.floor(r.transit.reaches.length/2)],r.transit.reaches.at(-1)].map(({track:[p,q]})=>Math.hypot(a[0]-(p[0]+q[0])/2,a[2]-(p[2]+q[2])/2)));
  assert.ok(capeDistance<150,"transfer reaches a metro station block");
  const ter=stations.find(s=>s.id==="terraces").access;
  assert.ok(stations.filter(s=>metro.stations.includes(s.id)).some(s=>Math.hypot(s.access[0]-ter[0],s.access[2]-ter[2])<150));
  for(const local of [metro.points,[r.transit.reaches[0].track[0],...r.transit.reaches.map(q=>q.track[1])]]){
    let crossings=0;
    for(const p of trunk.points)for(let i=1;i<local.length;i++){
      const a=local[i-1],b=local[i];
      if(p[0]<Math.min(a[0],b[0])-6||p[0]>Math.max(a[0],b[0])+6||p[2]<Math.min(a[2],b[2])-6||p[2]>Math.max(a[2],b[2])+6)continue;
      const d=segment(p[0],p[2],a,b);
      if(d.distance>=6)continue;
      crossings++;assert.ok(Math.abs(d.height-p[1])>6.3,"independent train services need headroom at crossings");
    }
    assert.ok(crossings>0);
  }
  for(const l of lines){
    assert.ok(l.points.length>20);
    const buffers=terminalBuffers(l);
    assert.equal(buffers.length,l.turnout?1:2);
    const terminals=l.turnout?(l.turnoutAtStart?[l.stops.at(-1)]:[l.stops[0]]):[l.stops[0],l.stops.at(-1)];
    for(const [end,stop] of terminals.entries()){
      const buffer=buffers[end],parked=l.points[stop],dx=parked[0]-buffer.point[0],dz=parked[2]-buffer.point[2];
      assert.ok(dx*buffer.direction[0]+dz*buffer.direction[1]>(l.kind==="regional"?20:15),"buffer faces the stopped train beyond its nose");
    }
    for(let i=1;i<l.points.length;i++){
      const a=l.points[i-1],b=l.points[i],d=Math.hypot(a[0]-b[0],a[2]-b[2]);assert.ok(d>0);
      assert.ok(Math.abs(b[1]-a[1])/d<(l.kind==="regional"?.03201:.04801));
      assert.equal(airportClearance(r.airports.airports,b[0],b[2],2),false);
    }
    const train=islandRailService(l);
    assert.equal(train.position(0),train.position(6));assert.equal(train.position(0),train.position(train.period));
    assert.ok(train.matrices(24).every(m=>m.every(Number.isFinite)));
  }
  for(const station of stations){
    const access=station.access,platform=station.platform;
    // A grade-separated interchange can carry a local viaduct and the
    // regional deck above it. A neighbourhood platform needs only one level.
    assert.ok(platform[1]-access[1]>-5&&platform[1]-access[1]<(station.approach?32:station.metro?23:16),station.name+" access height");
    assert.equal(islandRailFloor(r.islandRail,access[0],access[2],access[1]),access[1]);
    assert.equal(islandRailFloor(r.islandRail,platform[0],platform[2],platform[1]),platform[1]);
    for(const slab of stationSlabs(station)){
      const x=(slab.a[0]+slab.b[0])/2,z=(slab.a[1]+slab.b[1])/2;
      const floor=islandRailFloor(r.islandRail,x,z,slab.top);
      assert.ok(floor!==undefined&&floor>=slab.top-.01&&floor<slab.top+.35);
    }
  }
  assert.ok(islandRailBores(r.islandRail).length>0);
  const meshes=islandRailMeshes(r.islandRail);
  for(const mesh of Object.values(meshes)){
    assert.ok(mesh.indices.length>0);assert.equal(mesh.positions.length,mesh.normals.length);
    assert.equal(mesh.uvs.length*3,mesh.positions.length*2);
    assert.ok(mesh.indices.every(k=>k>=0&&k<mesh.positions.length/3));
  }
  const branch=lines.find(l=>l.id==="west-inlet");
  assert.deepEqual(branch.stations,["north","westgate-market","north-gate"]);
  assert.equal(branch.singleTrack,true);
  assert.ok(branch.turnout?.length>20);
  assert.deepEqual(branch.turnout[0],branch.points.at(-1));
  const crossings=roadCrossings(branch.points,[...w.roads,...r.roads],false);
  assert.ok(crossings.length>10 && crossings.every(c=>branch.points[c.station][1]-c.height>=8.09));
  assert.equal(roadCrossings(branch.points,[{...trunk,width:12}],false).length,0);

  const facility=civicFacilities(w);
  const idsOfLifts=facility.lifts.map(l=>l.id);
  assert.equal(new Set(idsOfLifts).size,idsOfLifts.length);
  for(const id of ["north-street","north-gate-street","north-gate-near","north-gate-far"]){
    const lift=facility.lifts.find(l=>l.id===id);
    assert.ok(lift,id);
    for(const {point:[x,y,z]} of lift.stops){
      assert.equal(civicFacilityFloor(facility,x,z,y),y,id);
      assert.equal(railGuardBlocks(r.islandRail,x,z,y,.25),false,id);
    }
  }
  const gate=stations.find(s=>s.id==="north-gate"),street=gate.access[1];
  const landing=id=>facility.lifts.find(l=>l.id==="north-gate-"+id).stops;
  const at=(u,v)=>{
    const [x,z]=offset(xz(gate.point),gate.direction,u,gate.side*v);
    return [x,street,z];
  };
  const walkway=[gate.access,at(-8,9.54),at(16.2,9.54),at(16.2,5.05),at(14,5.5),landing("street")[0].point];
  const bridge=[landing("near")[1].point,landing("far")[1].point];
  const obstacles=new CollisionWorld(facility.parts);
  const poles=streetLamps(w,new Terrain(w.settings,w.earthworks).enableCache());
  for(const [id,expectedRise] of [["westgate-market",.6],["lower-terrace",0]]){
    const station=stations.find(s=>s.id===id),entrance=station.access[1],platform=station.platform[1];
    assert.equal(station.streetHall,true,id);
    assert.ok(Math.abs(platform-entrance-expectedRise)<.025,id);
    assert.ok(Math.abs(platform-station.approach[0][1])<=1.6,id+" street-to-platform rise");
    assert.ok(facility.parts.some(p=>p.id.startsWith(id+"-civic-hall-windows")),id+" passenger hall");
    assert.ok(poles.every(({base:[x,,z]})=>station.approach.slice(1).every((q,i)=>
      segment(x,z,station.approach[i],q).distance>1.6)),id+" clear lamp posts");
    const {ramps}=stationCirculation(station);
    const place=(u,v,y)=>{
      const [x,z]=offset(xz(station.point),station.direction,u,station.side*v);
      return [x,y,z];
    };
    const route=[...station.approach,station.access];
    if(ramps.length){
      const [{a,b}]=ramps,run=Math.hypot(b[0]-a[0],b[2]-a[2]);
      assert.ok(Math.abs(b[1]-a[1])/run<=.051);
      route.push(place(-8,10.2,entrance),a,b,place(-8+run,3.65,platform));
    }else{
      route.push(place(-8,3.55,platform));
    }
    route.push(station.platform);
    for(let i=1;i<route.length;i++)for(let j=0;j<=32;j++){
      const [x,y,z]=route[i-1].map((v,k)=>v+(route[i][k]-v)*j/32);
      assert.ok(Math.abs(islandRailFloor(r.islandRail,x,z,y)-y)<.10,id+" continuous floor");
      assert.equal(railGuardBlocks(r.islandRail,x,z,y,.22),false,id+" clear guard");
      assert.ok(!obstacles.query(x,z,.22,y+.28,y+1.78).some(p=>
        heightAt(p,x,z)>y+.28&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.22)),id+" clear entrance");
    }
  }
  for(const path of [walkway,bridge])for(let i=1;i<path.length;i++)for(let j=0;j<=80;j++){
    const [x,y,z]=path[i-1].map((v,k)=>v+(path[i][k]-v)*j/80);
    const floor=civicFacilityFloor(facility,x,z,y)??islandRailFloor(r.islandRail,x,z,y);
    assert.ok(Math.abs(floor-y)<.08);
    assert.equal(railGuardBlocks(r.islandRail,x,z,y,.22),false);
    assert.ok(!obstacles.query(x,z,.22,y+.28,y+1.78).some(p=>
      heightAt(p,x,z)>y+.28&&heightAt(p,x,z,false)<y+1.78&&circleContact(p.points,x,z,.22)));
  }
  const train=islandRailService(branch),started=10;
  const passenger=new RailPassenger(stations,[{train,code:"RB3",singleTrack:true,offset:0,calls:branch.stations}]);
  passenger.elapsed(started);
  const north=stations.find(s=>s.id==="north");
  const board=xz(north.point),v=north.transfer.spacing-2.15-1.72-.57;
  const [x,z]=offset(board,north.direction,0,north.side*(-4.30-v));
  assert.match(passenger.action([x,north.platform[1],z],started),/RB3/);
  assert.ok(passenger.use([x,north.platform[1],z],started));
  assert.ok(passenger.view(started+30).point.every(Number.isFinite));
  assert.equal(passenger.use([x,north.platform[1],z],started+30),undefined);
  const arrive=Array.from({length:Math.ceil(train.period)},(_,i)=>i).find(i=>train.motion(i).stop==="north-gate");
  const exit=passenger.use([x,north.platform[1],z],started+arrive);
  assert.equal(exit.station.name,"North Gate Junction");
  const [u,h,t]=exit.exit;
  assert.equal(islandRailFloor(r.islandRail,u,t,h),h);
  const waiting=new RailPassenger(stations,[{train,code:"RB3",singleTrack:true,offset:30,calls:branch.stations}]);
  waiting.elapsed(started);
  assert.equal(waiting.action([x,north.platform[1],z],started),"Sačekaj · RB3");
  assert.ok(waiting.use([x,north.platform[1],z],started).waiting);
  assert.match(waiting.action([x,north.platform[1],z],started+8),/Ukrcaj/);

  const eastern=lines.find(l=>l.id==="lower-terrace"),platform=stations.find(s=>s.id===eastern.stations[0]);
  assert.deepEqual(eastern.stations,["north-gate-platform-4","lower-terrace"]);
  assert.ok(eastern.turnoutAtStart&&eastern.turnout.length>25);
  assert.deepEqual(eastern.turnout[0],eastern.points[0]);
  const easternCrossings=roadCrossings(eastern.points,[...w.roads,...r.roads],false);
  assert.ok(easternCrossings.length>4);
  assert.ok(easternCrossings.every(c=>eastern.points[c.station][1]-c.height>8.3));
  assert.equal(roadCrossings(eastern.points,[{...trunk,width:12},{...branch,width:7}],false).length,0);
  assert.equal(eastern.reservedStop.name,"Bay Trail");
  assert.ok(!eastern.stops.includes(eastern.reservedStop.index));
  const places=transportPlaces(w);
  assert.equal(places.find(p=>p.id==="rail-north-gate").name,"R1 / RB3 / RB4 · North Gate Junction");
  assert.equal(places.find(p=>p.id==="rail-lower-terrace").name,"RB4 · Lower Terrace");
  assert.ok(!places.some(p=>p.id==="rail-north-gate-platform-4"||p.name.includes("Bay Trail")));

  const gateLevel=gate.platform[1],along=gate.platformLink.along;
  const start=at(along,3.8);start[1]=gateLevel;
  const [pX,pZ]=offset(xz(platform.point),platform.direction,along,platform.side*3.65);
  const transfer=[pX,gateLevel,pZ];
  for(let i=0;i<=100;i++){
    const [x,y,z]=start.map((v,k)=>v+(transfer[k]-v)*i/100);
    assert.ok(Math.abs(islandRailFloor(r.islandRail,x,z,y)-y)<.03);
    assert.equal(railGuardBlocks(r.islandRail,x,z,y,.22),false);
  }
  const eastTrain=islandRailService(eastern);
  const [bx,bz]=offset(xz(platform.point),platform.direction,0,platform.side*2.7);
  const boarding=[bx,gateLevel,bz];
  const passenger4=new RailPassenger(stations,[{train:eastTrain,code:"RB4",singleTrack:true,offset:0,calls:eastern.stations}]);
  assert.equal(passenger4.action(boarding,0),"Ukrcaj se · RB4");
  assert.ok(passenger4.use(boarding,0));
  const arrival=eastTrain.nextStop(0,"lower-terrace");
  assert.ok(arrival>60&&arrival<180);
  const exit4=passenger4.use(boarding,arrival+.1);
  assert.equal(exit4.station.name,"Lower Terrace");
  assert.equal(islandRailFloor(r.islandRail,exit4.exit[0],exit4.exit[2],exit4.exit[1]),exit4.exit[1]);

  const works=lines.find(l=>l.id==="works"),east=stations.find(s=>s.id==="east");
  assert.deepEqual(works.stations,["east","works-district"]);
  assert.equal(east.transfer.line,works.id);
  assert.ok(!("junction" in works)&&!works.turnout,"RE1 has a separate track at the passenger interchange");
  assert.equal(roadCrossings(works.points,[{...trunk,width:12}],false).length,0);
  const worksCrossings=roadCrossings(works.points,[...w.roads,...r.roads],false);
  assert.ok(worksCrossings.length>=2&&worksCrossings.every(c=>works.points[c.station][1]-c.height>=8.09));
  assert.equal(places.find(p=>p.id==="rail-east").name,"R1 / RE1 · East Station");
  assert.equal(places.find(p=>p.id==="rail-works-district").name,"RE1 · Works District");
  const [streetEntry]=east.approach;
  assert.ok(r.roads.some(road=>!road.motorway&&!road.motorwayRamp&&road.points.slice(1).some((p,i)=>
    segment(streetEntry[0],streetEntry[2],road.points[i],p).distance<road.width/2+1.1)),
  "East Station has a footway from a retained street");
  assert.ok(!r.roads.some(road=>road.from.startsWith("peninsula-contour-")||road.to.startsWith("peninsula-contour-")));
  assert.ok(!w.earthworks.some(edit=>edit.id.includes("peninsula-contour-")));
  assert.ok(!r.sites.some(site=>site.frontStreet?.includes("peninsula-contour-")));
  assert.ok(!r.roads.some(road=>road.id==="island-link-gardens-urban-leg-1"));
  for(const id of ["east-street","east-near","east-far","works-district-street"]){
    const lift=facility.lifts.find(l=>l.id===id);
    for(const {point:[x,y,z]} of lift.stops){
      assert.equal(civicFacilityFloor(facility,x,z,y),y,id);
      assert.equal(railGuardBlocks(r.islandRail,x,z,y,.22),false,id);
    }
  }
  const worksTrain=islandRailService(works);
  const local=new RailPassenger(stations,[{train:worksTrain,code:"RE1",singleTrack:true,offset:0,calls:works.stations}]);
  const [eastX,eastZ]=offset(xz(east.point),east.direction,0,east.side*(-4.30-(east.transfer.spacing-2.15-1.72-.57)));
  const eastBoarding=[eastX,east.platform[1],eastZ];
  assert.match(local.action(eastBoarding,0),/Ukrcaj se · RE1/);
  assert.ok(local.use(eastBoarding,0));
  const worksArrival=worksTrain.nextStop(0,"works-district");
  assert.ok(worksArrival>0&&Math.abs(worksArrival-worksTrain.period/2)<.001);
  assert.equal(worksTrain.motion(worksArrival-.1).stop,undefined);
  const worksExit=local.use(eastBoarding,worksArrival+.1);
  assert.equal(worksExit.station.name,"Works District");
  assert.equal(islandRailFloor(r.islandRail,worksExit.exit[0],worksExit.exit[2],worksExit.exit[1]),worksExit.exit[1]);

  const ground=new Terrain(w.settings,w.earthworks).enableCache(),bores=islandRailBores(r.islandRail,ground);
  const eastStop=trunk.stops[trunk.stations.indexOf("east")],firstSpan=eastStop+8;
  assert.ok(trunk.retainingAbutments.includes(firstSpan));
  assert.equal(trunk.structures[firstSpan-1],"formation");
  assert.ok(trunk.structures.slice(firstSpan,eastStop+25).every(kind=>kind==="viaduct"));
  for(let i=firstSpan;i<eastStop+25;i++){
    const p=trunk.points[i],tangent=unit(xz(trunk.points[i-1]),xz(trunk.points[i+1]));
    for(const side of [-regionalDeckHalfWidth,regionalDeckHalfWidth]){
      const [x,z]=offset(xz(p),tangent,0,side);
      assert.ok(ground.surface(x,z)<p[1]-viaductSoffitDepth,"the new deck sits above the terrain");
      const distance=Math.min(...works.points.slice(1).map((end,k)=>segment(x,z,works.points[k],end).distance));
      assert.ok(distance>2.35,"the upper deck stays out of the lower track's clearance");
    }
  }
  const below=easternCrossings.find(c=>c.road.motorway&&c.road.tunnels?.some(([a,b])=>a<c.index&&b>=c.index));
  assert.ok(below,"RB4 crosses above a motorway bore");
  assert.equal(eastern.structures[below.station],"tunnel","RB4 still needs its own bore through the hillside");
  let openCuts=0;
  for(const [i,kind] of branch.structures.entries()){
    if(kind!=="viaduct")continue;
    const [x,y,z]=branch.points[i].map((v,k)=>(v+branch.points[i+1][k])/2);
    if(ground.surface(x,z)<=y-.16)continue;
    assert.ok(bores.some(b=>b.openCut&&inside([x,z],b.outline)),"terrain clears the RB3 deck");
    openCuts++;
  }
  assert.ok(openCuts>0);

  const spineTrack=sign=>trunk.points.map((p,i)=>{
    const direction=unit(xz(trunk.points[Math.max(0,i-1)]),xz(trunk.points[Math.min(trunk.points.length-1,i+1)]));
    const [x,z]=offset(xz(p),direction,0,sign*2.15);
    return [x,p[1],z];
  });
  for(const [connector,parents] of [
    [branch.turnout,[spineTrack(-1)]],
    [eastern.turnout,[spineTrack(1)]],
  ])for(const [x,y,z] of connector){
    for(const track of parents)for(let i=1;i<track.length;i++){
      const a=track[i-1],b=track[i];
      if(x<Math.min(a[0],b[0])-1.5||x>Math.max(a[0],b[0])+1.5||
        z<Math.min(a[2],b[2])-1.5||z>Math.max(a[2],b[2])+1.5)continue;
      const mate=segment(x,z,a,b);
      if(mate.t>0&&mate.t<1&&mate.distance<1.5)
        assert.ok(Math.abs(y-mate.height)<.22,"switch rails stay level with the adjacent running rails");
    }
  }

  const {earth,concrete}=islandRailMeshes(r.islandRail,ground);
  const stub=works.points[0],stubDirection=unit(xz(stub),xz(works.points[1]));
  const portalEnd=trunk.points.find((p,i)=>trunk.structures[i-1]==="tunnel"&&trunk.structures[i]!=="tunnel"&&
    Math.hypot(p[0]-stub[0],p[2]-stub[2])<18);
  assert.ok(portalEnd,"the East Station portal borders the RE1 cut end");
  const portalCut=bores.find(b=>b.openCut&&b.x===portalEnd[0]&&b.z===portalEnd[2]);
  assert.ok(portalCut&&!inside(xz(stub),portalCut.outline),"the portal excavation stays clear of the adjacent buffer");
  function wallTriangles(origin,direction){
    const triangles=[];
    for(let i=0;i<concrete.indices.length;i+=3){
      const vertices=concrete.indices.slice(i,i+3).map(k=>concrete.positions.slice(3*k,3*k+3));
      const local=vertices.map(([x,y,z])=>{
        const dx=x-origin[0],dz=z-origin[2];
        return [dx*direction[0]+dz*direction[1],-dx*direction[1]+dz*direction[0],y-origin[1]];
      });
      if(local.every(p=>Math.abs(p[0])<.001))triangles.push(local.map(p=>p.slice(1)));
    }
    return triangles;
  }
  const deadEndWall=wallTriangles(stub,stubDirection);
  for(const lateral of [-1.5,-.7,0,.7,1.5])for(const height of [0,1,2,3])
    assert.ok(deadEndWall.some(triangle=>inside([lateral,height],triangle)),"the buffer retaining wall closes the excavated track end");
  const tie=regionalRailHeadwalls(lines,ground).find(({base:[a,b]})=>
    Math.hypot(a[0]-portalEnd[0],a[2]-portalEnd[2])<7&&Math.hypot(b[0]-stub[0],b[2]-stub[2])<3);
  assert.ok(tie,"the two East Station retaining walls share a closed return");
  const [jamb,bufferSide]=tie.base,across=unit(xz(jamb),xz(bufferSide));
  const seamWall=wallTriangles(jamb,[across[1],-across[0]]),span=Math.hypot(bufferSide[0]-jamb[0],bufferSide[2]-jamb[2]);
  for(const fraction of [.1,.5,.9])for(const height of [.3,2,4])
    assert.ok(seamWall.some(triangle=>inside([span*fraction,height],triangle)),"the common retaining return blocks oblique sight through the hillside");
  const tieCenter=tie.edge.reduce(([x,z],p)=>[x+p[0]/4,z+p[2]/4],[0,0]);
  assert.ok(bores.some(b=>b.openCut&&b.x===jamb[0]&&b.z===jamb[2]&&inside(tieCenter,b.outline)),"the return roof replaces the native surface at the seam");
  for(const [line,first,last,offsets] of [[works,1,14,[0]],[branch,34,50,[0]],[works,33,46,[-3,-2.45,-2.21]]])
  for(let i=first;i<=last;i++)for(const lateral of offsets){
    const a0=line.points[i],b0=line.points[i+1],heading=unit(xz(a0),xz(b0)),y=(a0[1]+b0[1])/2;
    const [x,z]=offset([(a0[0]+b0[0])/2,(a0[2]+b0[2])/2],heading,0,lateral);
    for(let k=0;k<earth.indices.length;k+=3){
      const [a,b,c]=earth.indices.slice(k,k+3).map(v=>earth.positions.slice(v*3,v*3+3));
      if(x<Math.min(a[0],b[0],c[0])||x>Math.max(a[0],b[0],c[0])||z<Math.min(a[2],b[2],c[2])||z>Math.max(a[2],b[2],c[2]))continue;
      const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],det=ux*vz-uz*vx;
      if(Math.abs(det)<1e-6)continue;
      const u=((x-a[0])*vz-(z-a[2])*vx)/det,v=(ux*(z-a[2])-uz*(x-a[0]))/det;
      if(u<0||v<0||u+v>1)continue;
      const height=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      assert.ok(height<y-.15||height>y+5.7,line.id+" has no earth inside the running envelope");
    }
  }
});

test("guardrails protect flights, landings and platform ends while leaving a continuous boarding route",()=>{
  for(const [ground,platform,side] of [[10,31,1],[18,15,-1]]){
    const station={id:"test",direction:[1,0],point:[0,platform-1.02,0],access:[0,ground,14*side],platform:[0,platform,3.2*side],side};
    const rail={stations:[station],lines:[]};
    const blocked=(u,v,h)=>railGuardBlocks(rail,u,v*side,h,.31);
    const walk=(a,b)=>{
      for(let i=0;i<=32;i++){const f=i/32,q=a.map((n,k)=>n+f*(b[k]-n));
        assert.equal(blocked(...q),false,"handrail blocks the walking line at "+q);
      }
    };
    const flights=Math.ceil(Math.abs(platform-ground)/2.75),rise=platform-ground;
    walk([0,14,ground],[-6.25,10.49,ground]);walk([-6.25,10.49,ground],[-6.25,8.64,ground]);walk([-6.25,8.64,ground],[-5.2,8.64,ground]);
    for(let i=0;i<flights;i++){
      const sign=i%2?-1:1,v=i%2?6.95:8.64,nextV=i%2?8.64:6.95;
      const from=ground+rise*i/flights,to=ground+rise*(i+1)/flights;
      walk([-sign*5.2,v,from],[sign*5.2,v,to]);walk([sign*5.2,v,to],[sign*5.9,v,to]);
      for(const edge of [-1,1])assert.equal(blocked(0,v+edge*.735,(from+to)/2),true);
      assert.equal(blocked(sign*6.575,7.8,to),true);
      if(i<flights-1){walk([sign*5.9,v,to],[sign*5.9,nextV,to]);walk([sign*5.9,nextV,to],[sign*5.2,nextV,to]);}
      else walk([sign*5.9,v,to],[sign*5.9,3.4,to]);
    }
    assert.equal(blocked(0,5.29,platform),true);
    assert.equal(blocked(19.94,3.6,platform),true);
    walk([0,3.4,platform],[0,1.6,platform]);
    assert.equal(blocked(0,5.29,platform+3),false);
  }
});
