import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWorld } from "../src/world.ts";
import { cachedWorld } from "./worldFixture.mjs";
import { MAP_SIZE, CORE_SIZE, CORE_NORTH, CORE_WEST, NORTH, SOUTH, WEST, EAST, CHUNK_SIZE, terrainStep, CHUNKS_PER_SIDE, Terrain } from "../src/terrain.ts";
import { terrainTiles, terrainBatches, ribbon, prepareSurfaces, waterSurface } from "../src/geometry.ts";
import {streetLayout} from "../src/streetFootprints.ts";
import { WorldCamera } from "../src/camera.ts";
import {
  polygonsOverlap,
  grade,
  seedOf,
  transform,
  inside,
} from "../src/math.ts";
import { adaptBuilding } from "../src/buildingAdapter.ts";
import { partMatrix } from "../../src/scene/buildingData.ts";
const near = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const canonical = (w) => JSON.stringify({ ...w, timings: {} });
const fixture = cachedWorld();

test("the expanded world keeps dry inland relief and is surrounded by sea", () => {
  const t = new Terrain(fixture.settings);
  const first = t.chunk(0,0,false), last = t.chunk(CHUNKS_PER_SIDE-1,CHUNKS_PER_SIDE-1,false);
  assert.equal(first.positions[0], WEST);
  assert.equal(last.positions[(CHUNK_SIZE/terrainStep(EAST-1))*3], EAST);
  let dry=0,outerDry=0,total=0,highest=-Infinity;
  for (let z=NORTH+8;z<SOUTH;z+=16) for(let x=WEST+8;x<EAST;x+=16) {
    const h=t.base(x,z);
    if (h>t.settings.water){
      dry++;
      if(x>=CORE_WEST+CORE_SIZE || z<CORE_NORTH)outerDry++;
    }
    highest=Math.max(highest,h);
    total++;
  }
  assert.equal(MAP_SIZE,12288);
  assert.ok(dry/total>.48 && dry/total<.67);
  assert.ok(outerDry*16**2>35e6,"more than 35 square kilometres of new land outside the original domain");
  for(let offset=0;offset<=MAP_SIZE;offset+=8){
    for(const inset of [0,160])
      for(const [x,z] of [[WEST+offset,NORTH+inset],[WEST+offset,SOUTH-inset],[WEST+inset,NORTH+offset],[EAST-inset,NORTH+offset]])
        assert.ok(t.surface(x,z)<-2,"open sea surrounds the entire island even at low tide");
  }
  assert.ok(highest>50);
});

test("the eastern sound opens to sea between two dry headlands",()=>{
  for(const seed of ["ForgeNG-42","coast","ridge"]){
    const t=new Terrain({...fixture.settings,seed});
    const at=(u,v)=>t.base(CORE_WEST+u*CORE_SIZE,CORE_NORTH+v*CORE_SIZE);
    for(const [u,v] of [[.715,.409],[.76,.355],[.82,.336],[.90,.338],[.97,.34]])
      assert.ok(at(u,v)<-2,seed+" eastern inlet");
    for(const [u,v] of [[.83,.23],[.85,.45]])assert.ok(at(u,v)>2,seed+" headland");
    const sheet=(u,v)=>t.base(WEST+u*MAP_SIZE,NORTH+v*MAP_SIZE);
    for(let i=0;i<20;i++)assert.ok(sheet(.65+i*.017,.562+i*.005)<-2,seed+" open passage from the bay into the eastern sea");
    assert.ok(sheet(.65,.22)>180 && sheet(.35,.26)>140,seed+" northern drainage divides");
  }
  const apron=waterSurface([],2);
  assert.equal(apron.indices.length,24);
  for(let i=0;i<apron.indices.length;i+=3){
    const [a,b,c]=apron.indices.slice(i,i+3).map(k=>apron.positions.slice(k*3,k*3+3));
    assert.equal(a[1],2);
    assert.ok((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0);
  }
});

test("the enlarged overview batches each original and outer terrain tile exactly once",()=>{
  const tiles=Array.from({length:CHUNKS_PER_SIDE**2},(_,k)=>({
    positions:Float32Array.of(WEST+(k%CHUNKS_PER_SIDE)*CHUNK_SIZE,k,NORTH+Math.floor(k/CHUNKS_PER_SIDE)*CHUNK_SIZE),
    normals:Float32Array.of(0,1,0),uvs:Float32Array.of(0,0),indices:new Uint32Array()}));
  const seen=new Set();
  let count=0,area=0;
  for(const {tile,span} of terrainBatches(tiles)){
    count++;area+=span**2;
    for(let i=1;i<tile.positions.length;i+=3){
      assert.ok(!seen.has(tile.positions[i]));seen.add(tile.positions[i]);
    }
  }
  assert.equal(area,MAP_SIZE**2);assert.equal(seen.size,tiles.length);
  assert.ok(count<400,"km sectors bound the outer terrain draw count");
});

test("western bays, high summit and connected downhill watercourses survive regeneration",()=>{
  for(const settings of [{},{seed:"ridge",relief:1.5,water:-2},{seed:"coast",relief:.5,water:2}]){
    const t=new Terrain({...fixture.settings,...settings}).enableCache();
    for(const z of [-420,655])assert.ok(t.base(40,z)<-2,"open western cove");
    assert.ok(t.base(40,0)>2,"the populated headland stays dry");
    const [main,...forks]=t.landscape.channels;
    assert.equal(forks.length,2);
    for(const channel of [main,...forks]){
      const mesh=waterSurface([],settings.water??0,[channel]);
      const start=mesh.positions.length/3-channel.length*3;
      for(let i=mesh.indices.length-(channel.length-1)*12;i<mesh.indices.length;i+=3){
        const [a,b,c]=mesh.indices.slice(i,i+3).map(k=>mesh.positions.slice(k*3,k*3+3));
        assert.ok((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0,"river ribbon folds on a bend");
      }
      for(let i=0;i<channel.length;i++){
        const p=channel[i];
        assert.ok(p.level>t.surface(p.x,p.z),"water stays above the rendered bed");
        if(i)assert.ok(p.level<=channel[i-1].level,"downstream grade");
        for(let lane=0;lane<3;lane++){
          const y=(start+3*i+lane)*3+1;
          assert.equal(mesh.positions[y],p.level);
          if(i)assert.ok(mesh.positions[y]<=mesh.positions[y-9],"drawn river edge runs uphill");
        }
      }
    }
    for(const fork of forks){
      const end=fork.at(-1);
      assert.ok(main.some(p=>p.x===end.x && p.z===end.z && p.level===end.level));
      for(const p of fork.slice(-3)) assert.equal(p.level,end.level,"confluence water surfaces disagree");
    }
    assert.ok(main.at(-1).level<-2 && t.base(main.at(-1).x,main.at(-1).z)<-2);
    if(!settings.seed){
      assert.ok(t.surface(3436,-1308)>640 && t.surface(3436,-1308)<720);
      // Broad cliffs used to occupy entire mountain flanks. Measure a ten-metre
      // baseline, so the test captures the landform rather than individual rocks.
      let highGround=0, cliff=0;
      for(let z=-2568;z<-88;z+=40)for(let x=1972;x<4932;x+=40){
        if(t.surface(x,z)<100)continue;
        highGround++;
        const dx=t.surface(x+5,z)-t.surface(x-5,z);
        const dz=t.surface(x,z+5)-t.surface(x,z-5);
        if(Math.hypot(dx,dz)/10>Math.tan(65*Math.PI/180))cliff++;
      }
      assert.ok(highGround>300 && cliff/highGround<.07,"persistent cliffs should be localized");
      for(const r of fixture.roads.filter(r=>r.id.startsWith("approach")))
        assert.ok(Math.abs(r.points.at(-1)[2])>=1024 && r.points.every(([x,,z])=>t.base(x,z)>0));
    }
  }
});

test("house terraces connect the street stair to the door and dry basements retain their own storey", () => {
  const camera = new WorldCamera({ setFOV() {}, setClipping() {} });
  camera.fit(fixture, new Terrain(fixture.settings, fixture.earthworks).enableCache());
  const houses = fixture.buildings.filter(b => b.family === "house");
  assert.ok(houses.some(b => b.excavation) && houses.some(b => !b.excavation));
  for (const house of houses) {
    const parcel = fixture.parcels.find(p => p.id === house.parcelId);
    const yard = house.parts.filter(p => p.group === "yard");
    assert.ok(yard.some(p => p.id.includes("yard-patio-slab")));
    assert.ok(house.parts.some(p => p.group === "attic"));
    assert.equal(house.parts.some(p => p.group === "basement" && p.kind === "stairs"), !!house.excavation);
    assert.deepEqual(parcel.street.pedestrian.entry, house.approach);
    const yaw = house.yaw;
    const distance = Math.hypot(house.approach[0]-house.entrance[0],house.approach[2]-house.entrance[2]);
    let lastHeight = house.approach[1];
    // Check the approach up to the outside face of the wall.
    const halfWidth = Math.hypot(house.footprint[2][0]-house.footprint[1][0],house.footprint[2][1]-house.footprint[1][1])/2;
    const frontX = (house.approach[0]-house.origin[0])*Math.cos(yaw) - (house.approach[2]-house.origin[2])*Math.sin(yaw);
    const apronLength = frontX - halfWidth;
    assert.ok(apronLength > 1 && distance > apronLength && distance-apronLength < 0.4);
    for (let along = 0.04; along < apronLength; along += 0.08) {
      const x = house.approach[0]-along*Math.cos(yaw);
      const z = house.approach[2]+along*Math.sin(yaw);
      const h = camera.walkingHeight(x,z);
      assert.ok(camera.canWalk(x,z));
      assert.ok(h >= lastHeight-0.01 && h-lastHeight <= 0.18);
      lastHeight = h;
    }
    near(lastHeight,house.floorElevation);
  }
});

test("terrain triangles cover exactly the map outside the excavated footprints", () => {
  const cuts = fixture.buildings.flatMap(b => b.excavation ? [b.excavation] : []);
  const t=new Terrain(fixture.settings,fixture.earthworks).enableCache(),layout=streetLayout(fixture,t);
  const tiles=terrainTiles(fixture,t,layout);
  // When roads are hidden, the removable roadbeds complete the terrain.
  const bed=prepareSurfaces(fixture,t,layout).streetBed;
  let area = 0,roundoff=0;
  for (const data of [...tiles.map(tile=>tile.data),bed]) {
    for (let i=0;i<data.indices.length;i+=3) {
      const [a,b,c] = data.indices.slice(i,i+3).map(j => [data.positions[3*j],data.positions[3*j+2]]);
      const signed = ((b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1]))/2;
      assert.ok(signed >= -1e-9);
      const corrected=signed-roundoff,next=area+corrected;
      roundoff=(next-area)-corrected;area=next;
      const centre = [(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];
      if (signed > 1e-8) assert.ok(cuts.every(polygon => !inside(centre,polygon)));
    }
  }
  const removed = cuts.reduce((sum,[a,b,c]) => sum +
    Math.hypot(b[0]-a[0],b[1]-a[1])*Math.hypot(c[0]-b[0],c[1]-b[1]),0);
  near(area,MAP_SIZE*MAP_SIZE-removed,1e-6);
});

test("catalog wings, roof directions, access routes and basement cuts follow each placed house", () => {
  for (const world of [fixture,generateWorld({seed:"coast"})]) {
    const houses = world.buildings.filter(b => b.family === "house");
    const angles = [];
    assert.ok(new Set(houses.map(b => b.form)).size >= 3);
    for (const b of houses) {
      const parcel = world.parcels.find(p => p.id === b.parcelId);
      angles.push((b.yaw-parcel.coordinates.yaw)*180/Math.PI);
      assert.equal(b.wings.length, {rectangle:0,l:1,u:2,wide:2}[b.form]);
      const roof = b.parts.find(p => p.kind === "roofing" && p.group === "roof" && p.shearYx);
      near(Math.cos(roof.yaw+b.yaw),1);
      for (const wing of b.wings) {
        assert.ok(wing.every(v => inside(v,parcel.buildable)));
        if (b.excavation) assert.equal(polygonsOverlap(wing,b.excavation),false);
      }
      for (const route of [parcel.street.pedestrian,parcel.street.vehicle]) {
        for (let i=1;i<route.points.length;i++) {
          const a = route.points[i-1], end = route.points[i];
          for (let j=0;j<=20;j++) {
            const t = j/20, point = [a[0]+(end[0]-a[0])*t,a[2]+(end[2]-a[2])*t];
            assert.ok(![b.footprint,...b.wings].some(polygon => inside(point,polygon)));
          }
        }
      }
    }
    assert.ok(Math.max(...angles)-Math.min(...angles)>45);
  }
});

test("same seed/version/settings yields byte-identical world data; building stream is isolated", () => {
  assert.equal(canonical(fixture), canonical(generateWorld()));
  assert.notEqual(seedOf("a", "terrain"), seedOf("a", "roads"));
  const p = fixture.parcels.find(
      (p) => p.validation.accepted && p.use === "house",
    ),
    before = canonical(fixture),
    changed = adaptBuilding({
      ...p,
      buildingSeed: (p.buildingSeed + 1) % 1000000,
    });
  assert.notEqual(changed.seed, p.buildingSeed);
  assert.equal(canonical(fixture), before);
  assert.equal(
    canonical(generateWorld({ seed: "different" })) === before,
    false,
  );
});

test("all terrain chunks share identical edge positions, heights and normals", () => {
  const tiles = terrainTiles(fixture);
  assert.equal(tiles.length, CHUNKS_PER_SIDE**2);
  for (let z = 0; z < CHUNKS_PER_SIDE; z++)
    for (let x = 0; x < CHUNKS_PER_SIDE; x++)
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
      ]) {
        if (x + dx >= CHUNKS_PER_SIDE || z + dz >= CHUNKS_PER_SIDE) continue;
        const a = tiles[z * CHUNKS_PER_SIDE + x].data,
          b = tiles[(z + dz) * CHUNKS_PER_SIDE + x + dx].data;
        const cols=CHUNK_SIZE/terrainStep(a.positions[0]), rows=CHUNK_SIZE/terrainStep(a.positions[2]);
        const nextStride=CHUNK_SIZE/terrainStep(b.positions[0])+1;
        for (let i = 0; i <= (dx ? rows : cols); i++) {
          const ai = dx ? i*(cols+1)+cols : rows*(cols+1)+i,
            bi = dx ? i*nextStride : i;
          for (let k = 0; k < 3; k++) {
            near(a.positions[ai * 3 + k], b.positions[bi * 3 + k]);
            near(a.normals[ai * 3 + k], b.normals[bi * 3 + k]);
          }
        }
      }
  const t = new Terrain(fixture.settings, fixture.earthworks);
  for (const [x, z] of [
    [1.3, 5.7],
    [-64.2, 64.9],
    [0, 0],
  ]) {
    const h = t.surface(x, z);
    assert.ok(Number.isFinite(h));
    assert.ok(
      Math.abs(t.normal(x, z).reduce((s, v) => s + v * v, 0) - 1) < 1e-10,
    );
  }
});

test("relief, shore and local earthworks preserve the landscape", () => {
  const t = new Terrain(fixture.settings, fixture.earthworks);
  let min = Infinity,
    max = -Infinity,
    water = 0,
    changed = 0,
    total = 0;
  const biomes = new Set();
  for (let z = -128; z <= 128; z += 4)
    for (let x = -128; x <= 128; x += 4) {
      const s = t.sample(x, z);
      min = Math.min(min, s.height);
      max = Math.max(max, s.height);
      water += Number(s.water);
      biomes.add(s.biome);
      changed += Number(Math.abs(s.height - t.base(x, z)) > 0.01);
      total++;
    }
  assert.ok(max - min > 15);
  assert.ok(water > 50);
  assert.deepEqual([...biomes].sort(), ["grass", "rock", "sand"]);
  assert.ok(changed / total < 0.35, `too much earthwork: ${changed / total}`);
  assert.ok(fixture.retainingWalls.length > 0);
  for (const w of fixture.retainingWalls) {
    assert.ok(w.top > w.bottom && w.thickness > 0);
    assert.ok(
      fixture.parcels.some((p) => p.id === w.parcelId && p.validation.accepted),
    );
  }
});

for (const seed of [
  "ForgeNG-42",
  ...Array.from({ length: 20 }, (_, i) => String(i)),
])
  test(`seed ${seed}: connected streets, dry walkable grades, 8–16 collision-free parcels and real buildings`, () => {
    const world = seed === "ForgeNG-42" ? fixture : generateWorld({ seed }),
      t = new Terrain(world.settings, world.earthworks),
      accepted = world.parcels.filter((p) => p.validation.accepted);
    assert.ok(
      accepted.length >= 8 && accepted.length <= 16,
      `${accepted.length} accepted`,
    );
    const reached = new Set([world.roads[0].from]);
    let progress = true;
    while (progress) {
      progress = false;
      for (const r of world.roads)
        if (reached.has(r.from) || reached.has(r.to)) {
          if (!reached.has(r.from) || !reached.has(r.to)) progress = true;
          reached.add(r.from);
          reached.add(r.to);
        }
    }
    for (const r of world.roads) {
      assert.ok(reached.has(r.from) && reached.has(r.to));
      assert.ok(r.maxGrade <= world.settings.maxRoadGrade + 1e-8);
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1],
          b = r.points[i],
          length = Math.hypot(b[0] - a[0], b[2] - a[2]);
        let prev;
        for (let j = 0; j <= Math.ceil(length); j++) {
          const f = j / Math.ceil(length),
            x = a[0] + (b[0] - a[0]) * f,
            z = a[2] + (b[2] - a[2]) * f,
            h = t.surface(x, z),
            p = [x, h, z];
          assert.ok(h > world.settings.water + 0.1);
          if (prev)
            assert.ok(
              grade(p, prev) <= world.settings.maxRoadGrade + 0.001,
              `final road ${r.id} ${grade(p, prev)}`,
            );
          prev = p;
        }
      }
    }
    for (let i = 0; i < accepted.length; i++) {
      const p = accepted[i];
      for (let j = i + 1; j < accepted.length; j++)
        assert.equal(polygonsOverlap(p.boundary, accepted[j].boundary), false);
      assert.ok(
        world.blocks.some(
          (b) => b.id === p.blockId && b.parcelIds.includes(p.id),
        ),
      );
      if (p.use === "green") continue;
      const buildings = world.buildings.filter((b) => b.parcelId === p.id);
      assert.ok(buildings.some((b) => b.family === "house"));
      for (const b of buildings) {
        assert.equal(b.source, "existing-generateCatalog");
        assert.ok(b.parts.length > 80);
        assert.ok(b.parts.some((p) => p.kind === "foundation"));
        assert.ok(b.parts.some((p) => p.id.includes("leaf")));
        assert.equal(
          b.parts.some((p) => p.kind === "terrain"),
          false,
        );
        assert.ok(
          b.bounds.max[1] <= p.coordinates.origin[1] + p.rules.maxHeight,
        );
        for (const part of b.parts) {
          assert.ok(part.size.every((v) => v > 0 && Number.isFinite(v)));
          const m = partMatrix(part, 0);
          assert.ok([...m].every(Number.isFinite));
        }
        // Four ground-bearing facade corners must sit on graded ground above buried footings.
        for (const footprint of [b.footprint,...b.wings])
          for (const point of footprint) {
            const ground = t.surface(...point);
            assert.ok(
              ground <= b.floorElevation + 0.02,
              `buried floor ${b.family}`,
            );
            assert.ok(
              ground >= b.floorElevation - 1.2,
              `floating foundation ${b.family}`,
            );
            assert.ok(inside(point, p.buildable));
          }
      }
      for (const access of [p.street.pedestrian, p.street.vehicle]) {
        assert.ok(access);
        assert.ok(access.maxGrade <= world.settings.maxAccessGrade);
        near(
          t.surface(access.entry[0], access.entry[2]) + 0.05,
          access.points.at(-1)[1] + 0.05,
          0.08,
        );
        assert.ok(world.roads.some((r) => r.id === access.roadId));
      }
    }
    for (const p of world.parcels.filter((p) => !p.validation.accepted)) {
      assert.ok(p.validation.reasons.length);
      assert.equal(
        world.buildings.some((b) => b.parcelId === p.id),
        false,
      );
      assert.equal(
        world.earthworks.some((e) => p.earthworks.includes(e)),
        false,
      );
    }
  });

test("surface ribbons match terrain and use upward winding; invalid settings fail visibly", () => {
  const t = new Terrain(fixture.settings, fixture.earthworks),
    r = fixture.roads[0],
    mesh = ribbon(r.points, r.width, t);
  for (let i = 0; i < mesh.positions.length; i += 3)
    near(
      mesh.positions[i + 1],
      t.surface(mesh.positions[i], mesh.positions[i + 2]) + 0.035,
    );
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices
        .slice(i, i + 3)
        .map((j) => [mesh.positions[j * 3], mesh.positions[j * 3 + 2]]),
      cross = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    assert.ok(cross >= -1e-8);
  }
  assert.throws(() => generateWorld({ density: 100 }), /opseg/);
  assert.throws(() => generateWorld({ relief: NaN }), /opseg/);
});

test("prepared worker surfaces have finite vertices, legal indices and no inverted triangles", () => {
  for (const [layer, g] of Object.entries(prepareSurfaces(fixture))) {
    assert.ok(g.positions.every(Number.isFinite), layer);
    assert.equal(g.normals.length, g.positions.length);
    assert.equal(g.uvs.length, (g.positions.length / 3) * 2);
    assert.ok(
      g.indices.every(
        (i) => Number.isInteger(i) && i >= 0 && i < g.positions.length / 3,
      ),
    );
    for (let i = 0; i < g.indices.length; i += 3) {
      const [a, b, c] = g.indices
        .slice(i, i + 3)
        .map((j) => [g.positions[j * 3], g.positions[j * 3 + 2]]);
      assert.ok(
        (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) >= -1e-7,
        layer,
      );
    }
  }
});

test("walking uses rendered terrain, blocks solid walls and leaves streets traversable", () => {
  let position, target;
  const camera = new WorldCamera({
      setFOV() {},
      setClipping() {},
      setPosition(...p) {
        position = p;
      },
      setTarget(...p) {
        target = p;
      },
      updateMatrix() {},
    }),
    terrain = new Terrain(fixture.settings, fixture.earthworks).enableCache();
  camera.fit(fixture, terrain);
  camera.walk();
  camera.update(0.016);
  near(position[1], terrain.surface(...camera.position) + 1.7);
  assert.ok(target.every(Number.isFinite));
  for (const road of fixture.roads)
    for (const p of road.points)
      assert.equal(camera.canWalk(p[0], p[2]), true, road.id);
  for (const b of fixture.buildings) {
    const wall = b.parts.find(p => p.kind === "wall" && p.group === "ground" && p.size[1] > 2);
    assert.equal(camera.canWalk(wall.center[0],wall.center[2]), false, wall.id);
  }
  assert.equal(camera.canWalk(-128, -128), false);
  camera.keys.add("w");
  const before = [...camera.position];
  camera.update(0.05);
  assert.ok(
    Math.hypot(camera.position[0] - before[0], camera.position[1] - before[1]) >
      0.05,
  );
  camera.destroy();
});

test("the player crosses every house and shed threshold in both directions", () => {
  let eye;
  const camera = new WorldCamera({setFOV(){},setClipping(){},setPosition(...p){eye=p},setTarget(){},updateMatrix(){}});
  camera.fit(fixture,new Terrain(fixture.settings,fixture.earthworks).enableCache());
  camera.walk();
  camera.keys.add("w");
  for (const b of fixture.buildings) {
    const start = transform([1.2,0,0],b.entrance,b.yaw);
    const end = transform([-2/3,0,0],b.entrance,b.yaw);
    camera.position = [start[0],start[2]];
    camera.yaw = b.yaw - Math.PI/2;
    for (let i=0;i<28;i++) camera.update(1/60);
    near(eye[0],end[0],0.05);
    near(eye[2],end[2],0.05);
    near(eye[1],b.floorElevation+1.7,0.06);
    camera.yaw += Math.PI;
    for (let i=0;i<28;i++) camera.update(1/60);
    near(eye[0],start[0],0.05);
    near(eye[2],start[2],0.05);
  }
  camera.destroy();
});

test("walk strafes relative to the view and Shift works before or after the movement key", () => {
  const previousWindow=globalThis.window;
  const keyboard=new EventTarget();
  globalThis.window=keyboard;
  let eyeY;
  const orbit=new WorldCamera({setFOV(){},setClipping(){},setPosition(x,y){eyeY=y},setTarget(){},updateMatrix(){}});
  const key=(type,key)=>keyboard.dispatchEvent(Object.assign(new Event(type),{key}));
  try {
    orbit.fit(fixture,new Terrain(fixture.settings,fixture.earthworks).enableCache());
    orbit.walk();
    orbit.attach(new EventTarget());
    const start=[...orbit.position];
    orbit.update(1/60);
    const standing = eyeY;
    key("keydown","c"); orbit.update(1/60); assert.ok(eyeY < standing-0.5);
    key("keyup","c"); orbit.update(1/60); near(eyeY,standing);
    key("keydown"," "); orbit.update(1/60); key("keyup"," ");
    assert.ok(eyeY > standing);
    for(let i=0;i<12;i++) orbit.update(1/60);
    key("keydown"," "); orbit.update(1/60); key("keyup"," ");
    let peak = eyeY;
    for(let i=0;i<55;i++) {orbit.update(1/60);peak=Math.max(peak,eyeY);}
    assert.ok(peak > standing+0.6 && peak < standing+0.85);
    near(eyeY,standing);
    function step(){
      orbit.position=[...start];orbit.update(0.05);
      return orbit.position.map((v,i)=>v-start[i]);
    }
    for (const yaw of [0,0.8,Math.PI/2]){
      orbit.yaw=yaw;
      key("keydown","a");
      const [x,z]=step();
      near(x,0.2*Math.cos(yaw));near(z,-0.2*Math.sin(yaw));
      key("keyup","a");key("keydown","d");key("keydown","Shift");
      const [rx,rz]=step();near(rx,-2*x);near(rz,-2*z);
      key("keyup","D");key("keydown","W");
      near(Math.hypot(...step()),0.4);
      key("keyup","Shift");near(Math.hypot(...step()),0.2);key("keyup","w");
    }
  } finally {
    orbit.destroy();
    if(previousWindow===undefined) delete globalThis.window; else globalThis.window=previousWindow;
  }
});

test("a walker follows the triangles of refined inland slopes", () => {
  const terrain = new Terrain(fixture.settings, fixture.earthworks).enableCache();
  let refined = 0;
  for (const cx of [5, 7, 9]) {
    const {positions, indices} = terrain.chunk(cx, Math.floor((-540-NORTH)/CHUNK_SIZE), false);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3;
      if ([a,b,c].every(k => positions[k]%8 === 0 && positions[k+2]%8 === 0)) continue;
      const [x,y,z] = [0,1,2].map(k => (positions[a+k]+positions[b+k]+positions[c+k])/3);
      near(terrain.surface(x,z), y, 1e-7);
      refined++;
    }
  }
  assert.ok(refined > 0);
});

test("grid caching preserves heights and invalidates after appended earthwork", () => {
  const edits = [],
    cached = new Terrain(fixture.settings, edits).enableCache(),
    raw = new Terrain(fixture.settings, edits);
  for (const [x, z] of [
    [0, 0],
    [-64, 2],
    [11.4, 8.2],
  ])
    near(cached.height(x, z), raw.height(x, z));
  edits.push({
    id: "test",
    kind: "pad",
    points: [[0, 20, 0]],
    halfWidth: 3,
    halfDepth: 3,
    blend: 1,
    operation: "cut-fill",
  });
  near(cached.height(0, 0), 20);
  near(cached.surface(0.3, 0.3), 20);
});

test("relief, water and density settings regenerate valid data or report an explicit constraint", () => {
  const low = generateWorld({ density: 8 }),
    high = generateWorld({ density: 16 });
  assert.ok(
    low.parcels.filter((p) => p.validation.accepted).length <=
      high.parcels.filter((p) => p.validation.accepted).length,
  );
  for (const changes of [
    { relief: 0.5, water: -1 },
    { relief: 1.5, water: 2 },
    { seed: "shore", relief: 1.3, water: 1 },
  ]) {
    try {
      const world = generateWorld(changes);
      assert.deepEqual(
        Object.fromEntries(
          Object.keys(changes).map((k) => [k, world.settings[k]]),
        ),
        changes,
      );
      assert.ok(world.roads.length >= 2);
      for (const r of world.roads)
        assert.ok(r.maxGrade <= world.settings.maxRoadGrade + 0.001);
      if (world.parcels.filter((p) => p.validation.accepted).length < 8)
        assert.ok(world.warnings.length);
    } catch (error) {
      assert.match(error.message, /teren|tla|trasa|trasu|nagib|Naselje/);
    }
  }
});

test("asphalt and paving follow the terrain inside every rendered triangle", () => {
  const surfaces = prepareSurfaces(fixture);
  const terrain = new Terrain(
    fixture.settings,
    fixture.earthworks,
  ).enableCache();
  for (const [name, lift] of [
    ["roads", 0.035],
    ["access", 0.05],
  ]) {
    const { positions, indices } = surfaces[name];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3;
      const [x, y, z] = [0, 1, 2].map(
        (k) => (positions[a + k] + positions[b + k] + positions[c + k]) / 3,
      );
      near(y - terrain.surface(x, z), lift, 1e-6);
    }
  }
});
