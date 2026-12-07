import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWorld } from "../src/world.ts";
import { cachedWorld } from "./worldFixture.mjs";
import { neighborhoodContactGroups, neighborhoodFinishes } from "../src/buildingFinishes.ts";
import { TEXTURE_CATALOG } from "../../src/scene/textureCatalog.ts";
import { seedOf } from "../src/math.ts";
import {entryPose,entryOpenFraction} from "../src/entryDoors.ts";
import {buildingCatalog} from "../src/buildingAdapter.ts";
import {partMatrix} from "../../src/scene/buildingData.ts";
import {generateJoinery,leafMatrix} from "../../src/scene/joineryData.ts";
import {transform} from "../src/math.ts";
import { exteriorMaterials } from "../src/exteriorMaterials.ts";
import { bakeTownContacts, townContactGeometry } from "../src/townContacts.ts";

const world = cachedWorld();
const finishes = neighborhoodFinishes(world);

test("town contact faces stay visible when the covering interior is hidden", () => {
  const wall = (id, x, flags = {}) => ({
    id, kind: "wall", center: [x, 0, 0], size: [1, 2, 1], variant: 0, ...flags,
  });
  const left = wall("left", -1), middle = wall("middle", 0), right = wall("right", 1, { indoor: true });
  const parts = bakeTownContacts([left, middle, right]);
  assert.deepEqual(parts[1].contactMasks, [63, 51]);
  assert.equal(middle.contactMasks, undefined);
  assert.equal(townContactGeometry(51).indices.length / 3, 8);
  assert.equal(townContactGeometry(51).positions.length / 3, 16);
  assert.ok(townContactGeometry(51).normals.every((normal, index) => index % 3 !== 0 || normal === 0));
  const transparent = wall("glass", 1, { finish: "street-glazing" });
  assert.equal(bakeTownContacts([left, middle, transparent])[1], middle);
});

test("neighborhood contact trimming keeps shared batches and basement cut faces", () => {
  const floor=(id,y,hideInBasementSection=false)=>({
    id,kind:"floor",center:[0,y,0],size:[2,1,2],variant:0,hideInBasementSection,
  });
  const bottom=floor("bottom",-1),middle=floor("middle",0),top=floor("top",1);
  const trim=(outer)=>neighborhoodContactGroups(
    {buildings:[{parts:[bottom,middle,outer]}]},
    [{geometry:"cube",parts:[bottom,outer]},{geometry:"cube",parts:[middle]}],
  );
  const groups=trim(top);
  assert.equal(groups.length,2);
  assert.equal(groups[0].geometry,"cube");
  assert.equal(groups[1].geometry.indices.length/3,8);
  const cut=trim(floor("top",1,true))[1].geometry;
  assert.equal(cut.indices.length/3,10);
  assert.ok(cut.normals.some((normal,index)=>index%3===1&&normal===1));
});

test("glass panes keep their transforms outside opaque batches and the primary finishes have visible faces", () => {
  const { panes, groups } = finishes;
  const all = world.buildings.flatMap((b) => b.parts);
  assert.deepEqual(
    panes,
    all.filter((p) => p.joineryKind === "glass"),
  );
  assert.ok(panes.length > 0 && panes.every((p) => p.size.every((n) => n > 0)));
  assert.ok(
    groups.every((g) => g.parts.every((p) => p.joineryKind !== "glass")),
  );
  for (const role of ["facade", "roof", "floor", "timber"]) {
    assert.ok(
      groups.some(
        (g) => g.role === role && g.geometry.indices.length && g.parts.length,
      ),
    );
  }
});

test("every exterior face batch uses its owner's seeded catalog material", () => {
  const owners = new Map(world.buildings.flatMap(b => b.parts.map(p => [p,b])));
  const houses = world.buildings.filter(b => b.family === "house");
  for (const role of ["facade","roof"]) {
    assert.ok(new Set(houses.map(b => b.materials[role])).size >= 2);
    const rendered = new Set();
    for (const group of finishes.groups.filter(g => g.role === role)) {
      assert.ok(TEXTURE_CATALOG.find(m => m.id === group.textureId)?.roles.includes(role));
      for (const part of group.parts) {
        const building = owners.get(part);
        assert.equal(group.textureId, building.materials[role]);
        rendered.add(building);
      }
    }
    for (const b of houses) {
      assert.ok(rendered.has(b));
      const lot = world.parcels.find(p => p.id === b.parcelId);
      const streetSeed = seedOf(world.settings.seed,"palette/"+lot.street.roadId.split("-")[0]);
      assert.equal(b.materials[role],exteriorMaterials(b.seed,streetSeed)[role]);
    }
  }
});

test("seeds produce visibly oblique side fences and varied street frontages on occupied plots", () => {
  for (const w of [world, generateWorld({ seed: "coast" })]) {
    const lots = w.parcels.filter((p) => p.validation.accepted);
    const oblique = lots.filter(
      ({ boundary: [a, b, c, d] }) =>
        Math.max(Math.abs(a[1] - d[1]), Math.abs(b[1] - c[1])) > 2.5,
    );
    assert.ok(oblique.length >= 3);
    const widths = lots.map(
      ({
        street: {
          frontage: [a, b],
        },
      }) => Math.hypot(a[0] - b[0], a[1] - b[1]),
    );
    assert.ok(Math.max(...widths) - Math.min(...widths) > 3);
  }
});

test("distant shells keep the same exterior material IDs and every exposed triangle",()=>{
  for(const shell of finishes.shells) {
    const groups=finishes.groups.filter(g=>g.textureId===shell.textureId && g.role===shell.role);
    assert.ok(groups.length);
    assert.equal(shell.geometry.indices.length,groups.reduce((sum,g)=>sum+g.geometry.indices.length*g.parts.length,0));
    assert.equal(shell.geometry.normals.length,shell.geometry.positions.length);
    assert.equal(shell.geometry.uvs.length*3,shell.geometry.positions.length*2);
  }
  assert.deepEqual(new Set(finishes.shells.map(s=>s.textureId)),new Set(finishes.groups.map(g=>g.textureId).filter(Boolean)));
});

test("recessed windows draw one transparent interface from either side and drapes sit inside the room",()=>{
  assert.equal(finishes.glass.reduce((n,g)=>n+g.mesh.indices.length,0),6*finishes.panes.length);
  for(const {mesh:m} of finishes.glass){
    for(let i=0;i<m.indices.length;i+=6){
      const points=m.indices.slice(i,i+3).map(ix=>m.positions.slice(ix*3,ix*3+3));
      const [a,b,c]=points,ab=b.map((p,k)=>p-a[k]),ac=c.map((p,k)=>p-a[k]);
      const normal=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
      const ni=m.indices[i]*3;
      assert.ok(normal.reduce((s,v,k)=>s+v*m.normals[ni+k],0)>.001);
    }
  }
  assert.ok(finishes.drapes.length);
  for(const curtain of finishes.drapes){
    const panes=finishes.panes.filter(p=>p.id.startsWith(curtain.id.split("/drape/")[0]+":leaf-"));
    assert.ok(panes.length);
    const p=panes[0],dx=curtain.center[0]-p.center[0],dz=curtain.center[2]-p.center[2],angle=p.yaw??0;
    const offset=(-Math.sin(angle)*dx+Math.cos(angle)*dz)*p.glassSide;
    assert.ok(Math.abs(offset+.24)<1e-7);
    assert.ok(curtain.size[0]<panes.reduce((s,q)=>s+q.size[0],0)*.32);
  }
});

test("street entrance panels align with the catalog when shut and with walk collision at the threshold",()=>{
  let leaves=0;
  for(const b of world.buildings){
    const parcel=world.parcels.find(p=>p.id===b.parcelId),model=buildingCatalog(b.family,b.seed,parcel.rules.floors,parcel.rules.basement);
    const data=generateJoinery(model);
    const placed=new Map(b.parts.map(p=>[p.id,p]));
    const prefix=b.parcelId+"/"+b.family+"/";
    for(const door of data.openings.filter(o=>o.exterior && o.type==="door"))for(const leaf of door.leaves){
      const definition=data.pieces.find(p=>p.leafId===leaf.id && p.id.endsWith(":panel"));
      if(!definition)continue;
      const part=placed.get(prefix+definition.id),hinge=part.entryHinge;
      assert.ok(hinge);
      const closed=leafMatrix(leaf,0,definition.local,definition.size);
      const expected=transform([closed[12],closed[13],closed[14]],b.origin,b.yaw);
      const shut=entryPose(part,entryOpenFraction(hinge,[0,0,0],false));
      assert.ok(Math.hypot(...expected.map((v,k)=>v-shut[12+k]))<.0001);
      const angle=Math.atan2(closed[2],closed[0])-b.yaw;
      assert.ok(Math.abs(shut[0]/part.size[0]-Math.cos(angle))<1e-5);
      const [x,y,z]=hinge.pivot;
      assert.equal(entryOpenFraction(hinge,[x+1,y+1.7,z],true),1);
      assert.deepEqual(entryPose(part,1),partMatrix(part,0));
      assert.ok(entryOpenFraction(hinge,[x+3,y+1.5,z],true)>.3);
      leaves++;
    }
  }
  assert.ok(leaves>=world.buildings.length);
});
