import {rockSurface,rockMatrix} from "../src/outcrops.ts";
import {corridorDistance,trailMask} from "../src/woodland.ts";
import {ruralAlignment} from "../src/ruralAlignment.ts";
import {sitePoint} from "../src/townPlan.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {cachedRegionalWorld as generateRegionalWorld} from "./worldFixture.mjs";
import {grade,inside,polygonsOverlap,segment} from "../src/math.ts";
import {Terrain, WEST,EAST,MAP_HALF,CORE_NORTH,CORE_SIZE,CORE_WEST} from "../src/terrain.ts";
import {WorldCamera} from "../src/camera.ts";
import {cityBusLines} from "../src/harborBus.ts";
import {transportPlaces} from "../src/transportMap.ts";
import {motorwayRoute,drivePose} from "../src/motorwayNetwork.ts";
import {motorwayGores} from "../src/motorwayGores.ts";
import {motorwayDesign} from "../src/motorwayProfile.ts";
import {indexPeninsulaPlan,planUses} from "../src/peninsulaPlan.ts";
import {metroCentre,metroBand} from "../src/metroZoning.ts";
import {lakeReserveAt} from "../src/peninsulaLake.ts";
import {growthUseAt} from "../src/peninsulaGrowth.ts";
import {airportRoadConflict} from "../src/islandAir.ts";
import {roadCrossings} from "../src/islandRing.ts";
import {roadSections} from "../src/highwayStructures.ts";

for(const settings of [{},{seed:"coast"},{seed:"ridge",maxRoadGrade:.08}]) {
  test("town streets, buildings and woodland paths connect on dry land: "+(settings.seed??"default"),()=>{
    const world=generateRegionalWorld(settings);
    const region=world.region, t=new Terrain(world.settings,world.earthworks).enableCache();
    const roadGraph=[...world.roads,...region.roads];
    for(const field of region.airports.airports){
      assert.ok(roadGraph.some(road=>road.id===field.accessRoadId));
      assert.deepEqual(roadGraph.filter(road=>airportRoadConflict(field,road)).map(road=>road.id),[],
        "the complete paved network stays on the public side of "+field.id);
    }
    const belt=region.roads.filter(r=>r.motorway&&!r.motorwayCode);
    const junctions=new Map(),adjacent=new Map();
    let circumference=0;
    for(const road of roadGraph){
      const length=road.points.slice(1).reduce((sum,p,k)=>sum+Math.hypot(p[0]-road.points[k][0],p[2]-road.points[k][2]),0);
      for(const [from,to] of [[road.from,road.to],[road.to,road.from]]){
        const arcs=adjacent.get(from)??[];arcs.push([to,length]);adjacent.set(from,arcs);
        if(belt.includes(road))junctions.set(from,(junctions.get(from)??0)+1);
      }
      if(belt.includes(road))circumference+=length;
    }
    assert.ok(circumference>30000 && [...junctions.values()].every(degree=>degree===2),"closed coastal motorway");
    const sectorRun=includes=>belt.reduce((total,r)=>total+r.points.slice(1).reduce((s,p,i)=>
      s+(includes(p)?Math.hypot(p[0]-r.points[i][0],p[2]-r.points[i][2]):0),0),0);
    assert.ok(sectorRun(p=>p[2]<CORE_NORTH)>10000,"the main motorway serves the northern massif");
    assert.ok(sectorRun(p=>p[0]>CORE_WEST+CORE_SIZE)>3500,"the main motorway reaches the eastern peninsula");
    const arterial=region.roads.filter(r=>r.id.startsWith("island-link-cross-island"));
    assert.ok(motorwayRoute(region.roads).exits.every(e=>e.road.motorwayRamp),"A1 only connects to motorway slip roads");
    const a4=arterial.find(r=>r.motorwayCode==="A4");
    if(a4){
      const ramps=region.roads.filter(r=>r.motorwayRamp),a1=motorwayRoute(region.roads);
      const railway=region.islandRail.lines.map(l=>({id:l.id,points:l.points,width:12}));
      const a4Ramps=ramps.filter(r=>[a4.from,a4.to].some(node=>r.from===node||r.to===node));
      assert.equal(a4Ramps.length,8);
      const {gores}=motorwayGores(region.roads,a1);
      assert.equal(gores.length,ramps.length+4,"each A1 ramp and each A4 fork has a painted nose");
      for(const {slices} of gores){
        assert.ok(slices[0].width<.15);
        assert.equal(slices.at(-1).width,6);
        for(let i=1;i<slices.length;i++)assert.ok(slices[i].s>slices[i-1].s);
      }
      for(const {side,station} of a1.exits.filter(e=>e.road.motorwayRamp)){
        for(let along=-120;along<=120;along+=2){
          const s=station+along,f=a1.frame(s);
          if(f.elevated)continue;
          for(const fraction of [.25,.75,.99]){
            const offset=side*fraction*(f.halfWidth+a1.auxiliary(s,side));
            const ground=t.surface(f.p[0]-f.dz*offset,f.p[2]+f.dx*offset);
            assert.ok(ground<f.p[1]-.025*Math.abs(offset)+.035,"clear asphalt across the A1 junction approach");
          }
        }
      }
      for(const terminal of [a4.from,a4.to]){
        const arms=ramps.filter(r=>r.from===terminal||r.to===terminal);
        assert.equal(arms.length,4);
        assert.equal(new Set(arms.map(r=>r.motorwayRamp.side+"/"+r.motorwayRamp.entering)).size,4);
        for(const r of arms){
          assert.ok(junctions.has(r.from===terminal?r.to:r.from));
          const end=r.from===terminal?r.points[0]:r.points.at(-1);
          const centre=terminal===a4.from?a4.points[0]:a4.points.at(-1);
          const offset=Math.hypot(end[0]-centre[0],end[2]-centre[2]);
          assert.ok(Math.min(Math.abs(offset-2.675),Math.abs(offset-6.425))<.001);
          assert.ok(r.maxGrade<=.06501);
          const nose=r.motorwayRamp.entering?r.points[0]:r.points.at(-1);
          const exit=a1.exits.find(e=>e.road===r);
          assert.ok(exit);
          const f=a1.frame(exit.station);
          const off=(nose[2]-f.p[2])*f.dx-(nose[0]-f.p[0])*f.dz;
          assert.ok(Math.abs(off*exit.side-(f.halfWidth-1))<.01,"ramp meets its own shoulder");
          for(const c of roadCrossings(r.points,[...region.roads.filter(v=>v!==r),...railway],false))
            assert.ok(Math.abs(c.height-r.points[c.station][1])>=7.5,r.id+" crosses "+c.road.id);
        }
      }
    }else assert.ok(!arterial.some(r=>junctions.has(r.from)||junctions.has(r.to)));
    assert.ok(arterial.slice(1).every((r,i)=>r.from===arterial[i].to),"airport connections keep the arterial continuous");
    // Audit the rendered sections, in the exact order used by the chart.
    // Sharing a node name alone does not guarantee that two ends physically meet.
    const roadsById=new Map(region.roads.map(r=>[r.id,r]));
    assert.equal(roadsById.size,region.roads.length);
    for(const route of region.regionalRoutes){
      assert.equal(new Set(route.roadIds).size,route.roadIds.length,route.code+" cannot double back up a spur");
      let node=route.from,previous,metres=0;
      for(const id of route.roadIds){
        const road=roadsById.get(id);
        assert.ok(road&&(!road.motorway||road.motorwayCode===route.code)&&!id.startsWith("ring-ramp-"),route.code+" on "+id);
        const forward=road.from===node;
        assert.ok(forward||road.to===node,route.code+" disconnected at "+node);
        const p=forward?road.points[0]:road.points.at(-1);
        if(previous)assert.ok(Math.hypot(...previous.map((v,i)=>v-p[i]))<.01,route.code+" gap at "+node);
        previous=forward?road.points.at(-1):road.points[0];
        node=forward?road.to:road.from;
        for(let i=1;i<road.points.length;i++){
          const a=road.points[i-1],b=road.points[i];
          metres+=Math.hypot(a[0]-b[0],a[2]-b[2]);
        }
      }
      assert.equal(node,route.to);
      assert.ok(Math.abs(metres-route.length)<.01);
    }
    if(!settings.seed){
      const eastShorePaths=region.plazas.filter(p=>p.some(([x,z])=>x>6720&&x<6810&&z>-605&&z<-195));
      assert.deepEqual(eastShorePaths,[],"the beach beside the A1 has no generated promenade or access paving");
      const across=region.regionalRoutes.find(r=>r.code==="A4");
      const quarter=region.settlements.find(s=>s.id==="bay")?.neighborhoods?.find(n=>n.id==="bay-meadows");
      assert.ok(quarter,"a surveyed town quarter on the estuary's eastern bank");
      const blocks=region.peninsulaBlocks.filter(p=>p.district===quarter.id);
      assert.ok(blocks.length>=2 && blocks.every(p=>p.polygon.length===4));
      for(const junction of ["bay-meadows-junction-a","bay-meadows-junction-b"]){
        const at=region.roads.filter(r=>r.from===junction||r.to===junction);
        assert.ok(at.some(r=>r.id.startsWith("bay-meadows-street-")));
        const endpoint=r=>r.from===junction?r.points[0]:r.points.at(-1);
        for(const r of at) assert.deepEqual(endpoint(r),endpoint(at[0]));
      }
      const frontages=region.sites.filter(s=>s.frontStreet?.startsWith(quarter.id+"-street-"));
      assert.ok(frontages.length>=8);
      for(const s of frontages){
        const m=region.models[s.model],p=sitePoint(s,...m.entry);
        assert.ok(Math.abs(s.origin[1]+m.entryHeight-t.surface(...p)-.07)<.005,"entrance meets finished ground");
      }
      assert.deepEqual(across.roadIds,[a4.id]);
      assert.ok(across.length>3500&&across.from===a4.from&&across.to===a4.to);
    }
    // Sample the physical driver's lane as well as the survey axis: re-draping
    // onto the terrain used to create steep ten-metre pitches on both sides.
    const loop=motorwayRoute(belt,t);
    for(let i=0,n=loop.points.length-1;i<n;i++){
      const a=loop.points[(i+n-1)%n],p=loop.points[i],b=loop.points[i+1];
      const x=p[0]-a[0],z=p[2]-a[2],dx=b[0]-p[0],dz=b[2]-p[2];
      const previous=Math.hypot(x,z),next=Math.hypot(dx,dz);
      const turn=Math.atan2(Math.abs(x*dz-z*dx),x*dx+z*dz);
      const gradeIn=(p[1]-a[1])/previous,gradeOut=(b[1]-p[1])/next;
      const curvature=2*Math.abs(gradeIn-gradeOut)/(previous+next);
      assert.ok(turn<1.2*Math.PI/180,"A1 polygonal horizontal corner at "+loop.stations[i]);
      assert.ok(Math.abs(gradeOut)<=motorwayDesign.maxGrade+1e-7);
      assert.ok(curvature<=.01/motorwayDesign.minVerticalK+1e-8,"A1 vertical curve at "+loop.stations[i]);
    }
    for(const direction of [-1,1]){
      let p=drivePose(loop,t,0,direction).point;
      for(let m=10;m<loop.length+10;m+=10){
        const q=drivePose(loop,t,m,direction).point;
        assert.ok(grade(p,q)<.05,"A1 driving lane at "+m+" m, direction "+direction);
        p=q;
      }
    }
    for(let i=0;i<belt.length;i++)assert.deepEqual(belt[i].points.at(-1),belt[(i+1)%belt.length].points[0]);
    // Multi-source shortest paths from the mainline to each actual town entrance.
    const costs=new Map([...junctions.keys()].map(id=>[id,0])),queue=[...costs.keys()];
    while(queue.length){
      queue.sort((a,b)=>costs.get(b)-costs.get(a));
      const from=queue.pop();
      for(const [to,length] of adjacent.get(from)??[]){
        const cost=costs.get(from)+length;
        if(cost<(costs.get(to)??Infinity)){costs.set(to,cost);queue.push(to);}
      }
    }
    for(const road of region.roads.filter(r=>r.motorway||r.motorwayRamp))
      assert.ok(costs.has(road.from)&&costs.has(road.to),road.id+" connects to A1");
    if(!settings.seed){
      const locations=transportPlaces(world);
      const {blocks}=indexPeninsulaPlan(region);
      const capital=metroCentre(region);
      const bands={core:[],urban:[],outer:[]};
      for(const b of blocks){
        const p=b.polygon.reduce((s,q)=>[s[0]+q[0]/b.polygon.length,s[1]+q[1]/b.polygon.length],[0,0]);
        bands[metroBand(capital,p)].push(...b.buildings.map(v=>v.family));
      }
      assert.ok(bands.core.filter(f=>["tower","supertall","office"].includes(f)).length>bands.core.length*.62);
      assert.ok(bands.core.includes("assembly")&&bands.core.includes("university"));
      assert.ok(bands.urban.filter(f=>f==="residential").length>bands.urban.length*.55);
      assert.ok(bands.outer.filter(f=>f==="house").length>bands.outer.length*.53);
      const industry=blocks.filter(b=>b.use==="employment").flatMap(b=>b.buildings);
      assert.ok(industry.some(b=>b.family==="industrial")&&industry.some(b=>b.family==="warehouse"));
      assert.ok(industry.every(b=>!["house","residential"].includes(b.family)));
      // Keep the existing infill floor with room to retire the 117 provisional
      // hillside houses. The independent dwelling target still protects capacity.
      assert.ok(blocks.reduce((sum,b)=>sum+b.buildings.length,0)>3395-117);
      assert.ok(blocks.reduce((sum,b)=>sum+b.dwellings,0)>32979);
      const towers=id=>blocks.filter(b=>b.district===id).flatMap(b=>b.buildings).filter(m=>m.floors>=15);
      const centre=towers("cape"),pair=centre.filter(m=>m.floors===44);
      assert.equal(centre.filter(m=>m.family==="supertall"&&m.floors===80).length,1);
      assert.equal(pair.length,2);
      assert.equal(pair[0].site.frontStreet,pair[1].site.frontStreet);
      assert.ok(centre.filter(m=>m.floors===32).length>=2);
      for(const id of ["bay-lowlands","bay-south-shore"])
        assert.ok(towers(id).length>=2,id+" has a secondary skyline after the final entrance survey");
      const districts=new Set(blocks.map(b=>b.district));
      for(const id of ["cape","east","gardens","bay","bay-meadows"])assert.ok(districts.has(id),id);
      const wards=["east-estuary","east-uplands","gardens-lakeside","bay-lowlands","bay-south-shore","cape-inland"];
      const growth=blocks.filter(b=>wards.includes(b.district));
      assert.ok(growth.filter(b=>b.buildings.length>0).length>180,"the growth districts have actual frontages");
      assert.ok(growth.every(b=>b.buildings.length>0||b.use==="park"),"unbuilt blocks are identified as public green space");
      for(const ward of wards){
        assert.ok(growth.some(b=>b.district===ward),ward);
        const streets=region.roads.filter(r=>r.id.startsWith(ward+"-"));
        assert.ok(streets.length>0 && streets.every(r=>adjacent.get(r.from).length+adjacent.get(r.to).length>2),ward+" retains its local streets");
      }
      const points=blocks.filter(b=>b.buildings.length).flatMap(b=>b.polygon);
      for(const [axis,min] of [[0,3000],[1,4000]]){
        const coords=points.map(p=>p[axis]);
        assert.ok(Math.max(...coords)-Math.min(...coords)>min,"occupation spans the peninsula");
      }
      assert.ok(blocks.every(b=>b.area>0&&planUses[b.use]&&b.footprint<=b.area));
      assert.ok(blocks.some(b=>b.dwellings>0&&b.buildings.length>1&&b.grossFloorArea>b.footprint));
      assert.ok(region.peninsulaLake&&region.peninsulaLake.shore.length>=32);
      assert.ok(!region.sites.some(s=>lakeReserveAt(region.peninsulaLake,s.origin[0],s.origin[2])),"no lots in the lakeshore reserve");
      assert.ok(region.peninsulaGrowth?.hectares.every(ha=>ha>0),"all three future land uses have surveyed sites");
      const [lx,,lz]=region.peninsulaLake.focus;
      assert.equal(growthUseAt(region.peninsulaGrowth,lx,lz),0);
      for(const airfield of region.airports.airports)assert.equal(growthUseAt(region.peninsulaGrowth,airfield.center[0],airfield.center[2]),0);
      assert.equal(new Set(locations.map(p=>p.id)).size,locations.length,"destination links resolve unambiguously");
      for(const id of ["airport","airfield","rail-cape","rail-terraces"])assert.ok(locations.some(m=>m.id===id),id);
      assert.equal(cityBusLines(region).length,2,"both city ferry terminals have a street bus connection");
      const original=region.settlements.slice(0,6).map(s=>[s.id,s.center[0],s.center[2]]);
      assert.deepEqual(original,[["cape",5796,-156],["gardens",6228,1140],["south",1620,2580],
        ["east",4932,1284],["bay",4788,2724],["north",756,-2460]],"existing places keep their surveyed coordinates");
      assert.ok(!region.roads.some(r=>r.id.startsWith("ring-ramp-")&&!r.motorwayRamp));
      for(const field of region.airports.airports){
        const approach=roadsById.get(field.accessRoadId);
        assert.ok(adjacent.get(approach.from).length>1,"landside access at "+field.id);
      }
      assert.ok(belt.some(road=>road.tunnels.some(([a,b])=>road.points.slice(a+1,b).some(([x,y,z])=>t.height(x,z)-y>6))),
        "tunnel with terrain over the bore");
    }
    for(const r of region.roads) for(let i=1;i<r.points.length;i++){
      assert.ok(grade(r.points[i-1],r.points[i])<=world.settings.maxRoadGrade+1e-7);
      if(r.bridges?.some(([a,b])=>i>a&&i<b))assert.ok(r.points[i][1]>t.waterLevel(r.points[i][0],r.points[i][2]));
      else assert.ok(t.surface(r.points[i][0],r.points[i][2])>world.settings.water);
    }
    const cape=region.settlements.find(s=>s.id==="cape");
    assert.ok(cape?.count>90,"metropolis on a connected headland");
    if(!settings.seed){
      const terraces=region.settlements.find(s=>s.id==="terraces");
      assert.deepEqual([cape.center[0],cape.center[2]],[5796,-156],"original cape keeps its surveyed position");
      assert.ok(terraces.center[2]<cape.center[2]-1200 && terraces.count>400,"substantial city on the other side of the eastern inlet");
      assert.equal(terraces.neighborhoods.length,3);
      const sites=region.sites.filter(site=>site.frontStreet?.startsWith("terraces-"));
      assert.equal(sites.length,terraces.count);
      const northing=sites.map(s=>s.origin[2]);
      assert.ok(Math.max(...northing)-Math.min(...northing)>3600,"the northern city reaches the inland employment district");
      for(const city of [cape,terraces]){
        const streetSamples=[];
        for(const road of region.roads.filter(r=>r.id.startsWith(city.id+"-"))){
          const a=road.points[0],b=road.points.at(-1);
          for(const f of [0,.25,.5,.75,1]){
            const x=a[0]+f*(b[0]-a[0]),z=a[2]+f*(b[2]-a[2]);
            streetSamples.push(Math.abs(t.surface(x,z)-t.base(x,z)));
          }
        }
        streetSamples.sort((a,b)=>a-b);
        assert.ok(streetSamples[Math.floor(.95*streetSamples.length)]<4,
          "most street grades follow the natural bay relief in "+city.name);
        assert.ok(streetSamples.at(-1)<8,"a waterfront block must not create a raised bluff");
        const extension=region.roads.filter(r=>r.id.startsWith(city.id+"-extension-"));
        assert.ok(extension.length>5 && extension.some(r=>!r.from.includes("~")||!r.to.includes("~")),"new streets continue the original junctions");
        assert.ok(region.roads.some(r=>r.id.startsWith(city.id+"-")&&r.width>=17),"a primary boulevard serves each city");
      }
      assert.ok(sites.some(s=>s.frontStreet.startsWith("terraces-works-") && region.models[s.model].family==="industrial"));
      assert.ok(sites.some(s=>region.models[s.model].family==="industrial") && sites.some(s=>region.models[s.model].family==="university"));
      for(const [district,family] of [["cape","university"],["east","theater"]]){
        const addresses=region.sites.filter(s=>s.frontStreet?.startsWith(district+"-") && region.models[s.model].family===family);
        assert.equal(addresses.length,1,district+" has one planned "+family);
        const [building]=addresses,walk=region.walks[region.sites.indexOf(building)];
        assert.ok(grade(walk[1],walk[2])<=.05001,"the public entrance connects to its street");
        assert.ok(region.peninsulaBlocks.some(b=>b.district===district && b.use==="civic" &&
          inside([building.origin[0],building.origin[2]],b.polygon)),"the actual institution occupies its civic parcel");
      }
      assert.ok(Math.max(...terraces.neighborhoods.map(n=>n.focus[1]))-Math.min(...terraces.neighborhoods.map(n=>n.focus[1]))>20);
      for(const n of terraces.neighborhoods){
        const roads=region.roads.filter(r=>r.from.startsWith(n.id+"-")&&r.to.startsWith(n.id+"-"));
        assert.ok(roads.length>35 && roads.every(r=>r.maxGrade<.08),"graded, connected urban streets in "+n.name);
        assert.ok(roads.some(r=>adjacent.get(r.from).length>1));
      }
      const piers=region.ferry?.terminals;
      assert.ok(piers?.some(p=>p.roadId.startsWith("terraces-")) && piers?.some(p=>p.roadId.startsWith("cape-")),"passenger ferry connects the two real street networks");
    }
    assert.ok(region.streetFixtures.stops.length>=2,"the highway-connected city has a pair of bus stops");
    assert.ok(region.streetFixtures.signals.length>=3,"the boulevard controls at least one complete junction");
    assert.ok(new Set(cape.runs.map(run=>run.first)).size>1 && new Set(cape.runs.map(run=>run.last)).size>1,
      "both sides of the waterfront adapt to available land");
    for(const city of region.settlements){
      const {yaw,spacing,cols,rows}=city,c=Math.cos(yaw),sn=Math.sin(yaw);
      for(const {first,last,row} of city.runs)for(let i=first;i<=last;i++){
        for(const [du,dv] of [[0,0],[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]]){
          const u=(i+.5+du-cols/2)*spacing,v=(row+.5+dv-rows/2)*spacing;
          const x=city.center[0]+c*u-sn*v,z=city.center[2]+sn*u+c*v;
          assert.ok(t.base(x,z)>t.waterLevel(x,z),"natural land under the urban block");
        }
      }
    }
    assert.ok(region.settlements.length>=4,"regional settlement network");
    const villas=region.vipCoast?.hardscape.length??0;
    assert.equal(region.sites.length,29+villas+region.settlements.reduce((n,s)=>n+s.count,0));
    assert.ok(region.models.every(m=>m.near.length>0&&m.far.length>0));
    assert.ok(region.walks.length>=region.sites.length);
    const lots=region.sites.map(s=>{
      const m=region.models[s.model],w=m.width/2+.6,d=m.depth/2+.6;
      return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z])=>sitePoint(s,x,z));
    });
    const bounds=lots.map(p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),
      Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))]);
    const approaches=corridorDistance(region.roads.map(r=>({points:r.points.slice(0,2),width:r.width})),2);
    lots.forEach((lot,i)=>{
      const [west,north,east,south]=bounds[i];
      for(let j=0;j<i;j++){
        const b=bounds[j];
        if(east<=b[0]||south<=b[1]||west>=b[2]||north>=b[3])continue;
        assert.ok(!polygonsOverlap(lot,lots[j]),"overlap "+i+","+j);
      }
      for(const [x,z] of lot)assert.ok(approaches(x,z)>=.75,"road approach setback at lot "+i);
      const [,lead,end]=region.walks[i];
      assert.ok(Math.hypot(end[0]-lead[0],end[2]-lead[2])>.1,"missing access "+i);
    });
    assert.ok(region.models.filter(m=>m.family==="tower").every(m=>m.far.some(p=>p.finish==="glass")&&m.near.some(p=>p.finish==="metal")));
    assert.ok(region.models.filter(m=>m.family==="residential").every(m=>m.far.some(p=>p.id.includes("balcony"))));
    const clearance=corridorDistance([...world.roads,...region.roads],20);
    assert.ok(region.trails.length>=2);
    assert.deepEqual(region.trails[0].at(-1),region.trails[1].at(-1));
    const ascent=region.trails[region.lookoutTrailIndex];
    assert.ok(ascent && ascent.at(-1)[1]-ascent[0][1]>70,"reachable mountain lookout");
    assert.deepEqual(ascent[0],region.trails[0].at(-1));
    assert.ok(region.meadow && Math.min(...ascent.map(p=>Math.hypot(p[0]-region.meadow[0],p[2]-region.meadow[2])))<23);
    const ford=t.landscape.ford;
    const crossing=new WorldCamera({setFOV(){},setClipping(){}});
    crossing.fit(world,t);
    if(world.settings.seed==="ForgeNG-42"){
      const v=region.vipCoast;
      assert.ok(v,"the bay-facing hillside must accommodate the reference development");
      assert.equal(v.terraces.length,3);
      assert.ok(v.terraces.every(band=>band.lots.length>=2));
      const road=region.roads.find(r=>r.id===v.roadId);
      const connection=region.roads.find(r=>r!==road&&(r.from===road.from||r.to===road.from));
      assert.deepEqual(road.points[0],connection.from===road.from?connection.points[0]:connection.points.at(-1));
      assert.ok(road.maxGrade<.116&&v.minRadius>=15&&road.width>=7);
      for(const {p,nx,nz} of roadSections(road.points).slice(14,-5))for(const offset of [-3.3,0,3.3]){
        assert.ok(Math.abs(t.surface(p[0]+nx*offset,p[2]+nz*offset)-p[1])<.08,"both lane edges follow the same formed road");
      }
      assert.ok(v.outlook[1]>road.points.at(-1)[1]+25);
      assert.ok(v.trail.every(p=>crossing.canWalk(p[0],p[2])),"the lookout is accessible from the road");
      const walker=crossing.walker,[x,,z]=v.trail[0];
      walker.spawn([x,crossing.walkingHeight(x,z),z]);
      for(const [tx,,tz] of v.trail.slice(1)){
        const distance=()=>Math.hypot(tx-walker.position[0],tz-walker.position[2]);
        for(let frame=0;frame<65&&distance()>.10;frame++){
          const stride=Math.min(.075,distance())/distance();
          walker.update(.024,(tx-walker.position[0])*stride,(tz-walker.position[2])*stride,false,[],crossing.groundAt);
        }
        assert.ok(distance()<=.10,"a player can walk around the railing and reach the deck");
      }
      const positions=v.hardscape.map(({site})=>site.origin),zs=positions.map(p=>p[2]);
      assert.ok(Math.min(...zs)>-1560&&Math.max(...zs)-Math.min(...zs)>480,"housing follows the exposed cliff, beyond the city approach");
      assert.ok(positions.every(([x,,z])=>t.landscape.coreCoastDistance(x,z)>21),"the original beach stays clear of the villas");
      assert.ok(region.furniture.some(p=>p.id.startsWith("vip-lookout-tread-")));
      for(const {site,access} of v.hardscape){
        assert.ok(region.models[site.model].far.some(p=>p.id==="pool-water"));
        const [x,y,z]=access[0];
        assert.ok(Math.abs(crossing.walkingHeight(x,z)-y)<.12,"villa landing keeps the surveyed entry height");
        let previous;
        for(let i=1;i<access.length;i++){
          const a=access[i-1],b=access[i],samples=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/.5);
          for(let j=0;j<=samples;j++){
            const u=j/samples,x=a[0]+u*(b[0]-a[0]),z=a[2]+u*(b[2]-a[2]);
            assert.ok(crossing.canWalk(x,z),"villa access clears the walls, lamps and guardrails");
            const height=crossing.walkingHeight(x,z);
            if(previous!==undefined)assert.ok(Math.abs(height-previous)<.23,"villa driveway meets the road without a rise in the paving");
            previous=height;
          }
        }
      }
    }
    for(let metres=-ford.width-12;metres<=ford.width+12;metres+=.5){
      const x=ford.x+metres*ford.dz,z=ford.z-metres*ford.dx;
      assert.ok(crossing.canWalk(x,z),"continuous wading depth across the ford");
    }
    for(const path of region.trails){
      if(path!==ascent)assert.ok(clearance(path[0][0],path[0][2])<5,"starts at a verge");
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i];
        assert.ok(b[0]>WEST && b[0]<EAST && Math.abs(b[2])<MAP_HALF);
        assert.equal(b[1],t.surface(b[0],b[2]));
        for(let j=0;j<=10;j++){
          const x=a[0]+(b[0]-a[0])*j/10,z=a[2]+(b[2]-a[2])*j/10;
          assert.ok(t.surface(x,z)>world.settings.water && clearance(x,z)>1.9);
        }
      }
    }
    assert.ok(region.rocks.length>0);
    const tracks=corridorDistance(region.trails.map(points=>({points,width:3.6})),17);
    for(const r of region.rocks){
      const [x,y,z]=r.origin;
      assert.ok(r.source[1]-y>2,"talus lies below its source face");
      assert.ok(Math.hypot(r.dx,r.dz)/.45<=.48,"talus settles on a gentler slope");
      assert.ok(clearance(x,z)>r.length+1 && tracks(x,z)>r.length+1);
    }
    const camera=new WorldCamera({setFOV(){},setClipping(){}});
    camera.fit(world,t);
    for(const site of region.sites){
      if(site.frontStreet===region.vipCoast?.roadId&&region.vipCoast)continue; // Villa approaches were checked using their surveyed paths.
      const m=region.models[site.model],[x,z]=sitePoint(site,...m.entry);
      const address=m.family+" "+(site.frontStreet??"town")+" at "+Math.round(x)+","+Math.round(z);
      assert.ok(camera.canWalk(...sitePoint(site,m.entry[0]+m.exit[0]*1.5,m.entry[1]+m.exit[1]*1.5)),address+" approach");
      assert.ok(camera.canWalk(x,z),address+" entry");
    }
  });
}

test("the rural road detours around a ridge and maintains a smooth dry formation",()=>{
  const ground=(x,z)=>10+22*Math.exp(-((x-300)**2/4000+z*z/2000));
  const options={start:{point:[0,ground(0,0),0],direction:[1,0]},
    end:{point:[600,ground(600,0),0],direction:[1,0]},ground,water:0,limit:.1};
  const {points,maxGrade}=ruralAlignment(options);
  assert.deepEqual(points[0],options.start.point);
  assert.deepEqual(points.at(-1),options.end.point);
  assert.ok(Math.max(...points.map(p=>Math.abs(p[2])))>35);
  assert.ok(Math.max(...points.map(([x,y,z])=>Math.abs(y-ground(x,z))))<2);
  assert.ok(maxGrade<.08);
  assert.ok(points.slice(1,-1).every((b,i)=>{
    const a=points[i],c=points[i+2],ab=Math.hypot(b[0]-a[0],b[2]-a[2]),bc=Math.hypot(c[0]-b[0],c[2]-b[2]);
    const turn=Math.acos(Math.min(1,((b[0]-a[0])*(c[0]-b[0])+(b[2]-a[2])*(c[2]-b[2]))/(ab*bc)));
    return turn<.13 && Math.abs((b[1]-a[1])/ab-(c[1]-b[1])/bc)<.02;
  }));
  assert.equal(ruralAlignment({...options,water:30}),undefined);
});

test("detailed trail coverage feathers into the same soil across a tile boundary",()=>{
  const paths=[[[9,2,0],[9,3,10],[9,5,20]]], size=64;
  const left=trailMask(paths,0,0,16,size),right=trailMask(paths,0,16,16,size);
  assert.ok(left[63*size+36]>245 && right[36]>245);
  assert.ok(left[32*size+44]===0);
  assert.ok(Array.from(left).some(v=>v>20 && v<220));
});

test("a rotated tilted rock supports the walker on its actual crest",()=>{
  const rock={origin:[30,14,-10],dx:.3,dz:-.25,yaw:.61,length:5,width:2,height:3,variant:1};
  const surface=rockSurface([rock]),matrix=rockMatrix(rock);
  const x=matrix[0]*.12+matrix[8]*-.04+matrix[12],z=matrix[2]*.12+matrix[10]*-.04+matrix[14];
  const y=matrix[1]*.12+matrix[5]*.92+matrix[9]*-.04+matrix[13];
  assert.ok(Math.abs(y-surface(x,z))<.00001);
  assert.equal(surface(x+20,z),-Infinity);
});

