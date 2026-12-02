import test from "node:test";
import assert from "node:assert/strict";
import { cachedWorld as generateWorld } from "./worldFixture.mjs";
import { isTree, planPlanting } from "../src/planting.ts";
import { Terrain } from "../src/terrain.ts";
import { inside, segment } from "../src/math.ts";
import { beachPlantCutoff, beachSand } from "../src/beachSand.ts";

for (const settings of [
  { seed: "ForgeNG-42" },
  { seed: "coast" },
  { seed: "ForgeNG-42", water: 0.4 },
]) {
  test(
    "grounded repeatable planting with clear streets and entrances: " +
      settings.seed,
    () => {
      const world = generateWorld(settings);
      const plants = planPlanting(world);
      assert.deepEqual(plants, planPlanting(world));
      assert.deepEqual(new Set(plants.map(p=>p.kind)),new Set(["alderA","alderB","hornbeam","palm","pine","willow","poplar","fir","scrub","fern","boxwood","grass","reeds","daisies"]));
      // On the reference map this strip is open land. Other layouts can place
      // roads and parcels here, which must take precedence over woodland.
      if (settings.seed === "ForgeNG-42" && settings.water === undefined) {
        const rim = plants.filter(p => isTree(p.kind) && p.origin[0] > 115);
        assert.ok(rim.length >= 45);
        for (let start = -128; start < 128; start += 32)
          assert.ok(rim.some(p => p.origin[2] >= start && p.origin[2] < start + 32));
      }
      const terrain = new Terrain(
        world.settings,
        world.earthworks,
      ).enableCache();
      const routes = [
        ...world.roads,
        ...world.parcels.flatMap((p) =>
          [p.street.pedestrian, p.street.vehicle].filter(Boolean),
        ),
      ];
      for (const {
        kind,
        origin: [x, y, z],
      } of plants) {
        assert.equal(y, terrain.surface(x, z));
        assert.ok(y > terrain.waterLevel(x,z));
        if (beachSand(terrain,x,z,y)>beachPlantCutoff)
          assert.ok(kind !== "reeds" && world.parcels.some(p=>p.validation.accepted && inside([x,z],p.boundary)));
        if (kind === "reeds") assert.ok(y <= world.settings.water + 1.5 || terrain.landscape.wetAt(x,z)>.75);
        for (const route of routes) {
          assert.ok(
            route.points
              .slice(1)
              .every(
                (b, i) =>
                  segment(x, z, route.points[i], b).distance > route.width / 2,
              ),
          );
        }
      }
    },
  );
}
