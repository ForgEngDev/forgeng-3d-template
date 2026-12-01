import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateBuilding,
  PRESETS,
  PROFILE,
  WALL_HEIGHT,
  FLOOR_HEIGHT,
  DEFAULT_LAYERS,
  wallCells,
  isPartVisible,
  partMatrix,
} from "../src/scene/buildingData.ts";

const overlaps = (a, b) =>
  [0, 1, 2].every(
    (axis) =>
      Math.abs(a.center[axis] - b.center[axis]) <
      (a.size[axis] + b.size[axis]) / 2 - 1e-7,
  );
const close = (a, b) => Math.abs(a - b) < 1e-6;
for (const preset of PRESETS) {
  test(
    preset.id +
      ": 100 variants have disjoint solids, clear openings and reachable rooms",
    () => {
      for (let seed = 0; seed < 100; seed++) {
        const model = generateBuilding(preset.id, seed);
        assert.equal(
          new Set(model.parts.map((p) => p.id)).size,
          model.parts.length,
        );
        for (const part of model.parts)
          assert.ok(part.size.every((n) => Number.isFinite(n) && n > 0));
        const soffit = (FLOOR_HEIGHT + WALL_HEIGHT) / 1000;
        for (const wall of model.walls) {
          const solids = model.parts.filter(
            (p) => p.kind === "wall" && p.wallId === wall.id,
          );
          assert.ok(
            close(
              Math.max(...solids.map((p) => p.center[1] + p.size[1] / 2)),
              soffit,
            ),
            "Wall must end exactly at common beam soffit: " + wall.id,
          );
        }
        for (const part of model.parts.filter(
          (p) => p.kind === "wall" || p.kind === "frame",
        ))
          assert.ok(
            part.center[1] + part.size[1] / 2 <= soffit + 1e-7,
            "Wall or opening rises into beam band: " + part.id,
          );
        // Regression: partitions must never occupy any part of the facade
        // thickness, even when a different wall owns the T-junction.
        const interiorWalls = new Set(
          model.walls.filter((w) => !w.exterior).map((w) => w.id),
        );
        for (const part of model.parts.filter((p) =>
          interiorWalls.has(p.wallId),
        )) {
          for (const [axis, length] of [
            [0, model.width],
            [2, model.depth],
          ]) {
            const innerFace = (length - PROFILE.exteriorWall) / 2000;
            assert.ok(
              Math.abs(part.center[axis]) + part.size[axis] / 2 <=
                innerFace + 1e-7,
              "Partition penetrates facade: " + part.id,
            );
          }
        }
        // Side facades must remain solid at corridor T-junctions, including
        // exactly at the seam between their two semantic wall segments.
        const hall = model.rooms.find((r) => r.id === "hall");
        for (const side of [-1, 1]) {
          const point = [
            (side * model.width) / 2000,
            FLOOR_HEIGHT / 1000 + 1,
            (hall.z1 - model.depth / 2) / 1000,
          ];
          assert.ok(
            model.parts.some((p) => {
              const wall = model.walls.find((w) => w.id === p.wallId);
              return (
                p.kind === "wall" &&
                wall?.exterior &&
                [0, 1, 2].every(
                  (axis) =>
                    Math.abs(point[axis] - p.center[axis]) <=
                    p.size[axis] / 2 + 1e-7,
                )
              );
            }),
            "Gap in facade at corridor junction",
          );
        }
        for (let i = 0; i < model.parts.length; i++)
          for (let j = i + 1; j < model.parts.length; j++) {
            assert.equal(
              overlaps(model.parts[i], model.parts[j]),
              false,
              preset.id +
                "/" +
                seed +
                ": " +
                model.parts[i].id +
                " overlaps " +
                model.parts[j].id,
            );
          }
        for (const opening of model.openings) {
          const wall = model.walls.find((w) => w.id === opening.wallId);
          const width = opening.width - 2 * PROFILE.frame;
          const sill =
            opening.sill + (opening.type === "window" ? PROFILE.frame : 0);
          const height =
            opening.height -
            PROFILE.frame -
            (opening.type === "window" ? PROFILE.frame : 0);
          const u = opening.offset + opening.width / 2,
            y = FLOOR_HEIGHT + sill + height / 2;
          const centerMM =
            wall.axis === "x" ? [u, y, wall.at] : [wall.at, y, u];
          const clear = {
            center: [
              (centerMM[0] - model.width / 2) / 1000,
              y / 1000,
              (centerMM[2] - model.depth / 2) / 1000,
            ],
            size: (wall.axis === "x"
              ? [width, height, wall.thickness]
              : [wall.thickness, height, width]
            ).map((n) => n / 1000),
          };
          for (const part of model.parts)
            assert.equal(
              overlaps(clear, part),
              false,
              "Blocked opening " + opening.id + " by " + part.id,
            );
          if (opening.type === "door") assert.equal(opening.connects.length, 2);
        }
        const reachable = new Set(["outside"]);
        for (let pass = 0; pass < model.rooms.length + 1; pass++) {
          for (const door of model.openings.filter((o) => o.type === "door")) {
            if (door.connects.some((id) => reachable.has(id)))
              door.connects.forEach((id) => reachable.add(id));
          }
        }
        for (const room of model.rooms)
          assert.ok(reachable.has(room.id), "Unreachable " + room.id);
        // Rectangles partition the footprint exactly. Net areas remove walls/columns.
        const gross = model.rooms.reduce(
          (a, r) => a + (r.x1 - r.x0) * (r.z1 - r.z0),
          0,
        );
        assert.equal(gross, model.width * model.depth);
        for (const room of model.rooms)
          assert.ok(
            room.area > 0 &&
              room.area < ((room.x1 - room.x0) * (room.z1 - room.z0)) / 1e6,
          );
        assert.equal(model.rooms.length, 6);
        assert.equal(model.openings.filter((o) => o.type === "door").length, 6);
        assert.equal(
          model.openings.filter((o) => o.type === "window").length,
          5,
        );
      }
    },
  );
}
test("shared boundaries are unique and each interior wall belongs to two rooms", () => {
  const model = generateBuilding();
  assert.equal(PROFILE.exteriorWall, PROFILE.beamWidth);
  assert.equal(PROFILE.exteriorWall, PROFILE.column);
  assert.ok(model.walls.some((w) => w.onFrame && !w.exterior));
  for (const wall of model.walls) {
    const expectedOnFrame = (
      wall.axis === "x" ? model.axesZ : model.axesX
    ).includes(wall.at);
    assert.equal(wall.onFrame, expectedOnFrame);
    assert.equal(
      wall.thickness,
      expectedOnFrame ? PROFILE.beamWidth : PROFILE.partition,
    );
  }
  for (const wall of model.walls.filter((w) => w.onFrame)) {
    const perpendicular = wall.axis === "x" ? 2 : 0;
    const offset = wall.axis === "x" ? model.depth / 2 : model.width / 2;
    const beam = model.parts.find(
      (p) =>
        p.kind === "beam" &&
        close(p.center[perpendicular], (wall.at - offset) / 1000) &&
        close(p.size[perpendicular], PROFILE.beamWidth / 1000),
    );
    assert.ok(beam, "Missing beam on facade axis");
    for (const part of model.parts.filter((p) => p.wallId === wall.id)) {
      assert.ok(close(part.center[perpendicular], beam.center[perpendicular]));
      assert.ok(close(part.size[perpendicular], beam.size[perpendicular]));
    }
  }
  assert.equal(
    new Set(model.walls.map((w) => [w.axis, w.at, w.start, w.end].join(":")))
      .size,
    model.walls.length,
  );
  for (const wall of model.walls)
    assert.equal(wall.rooms.length, wall.exterior ? 1 : 2);
  assert.ok(
    model.walls.some(
      (w) => !w.exterior && w.axis === "z" && !model.axesX.includes(w.at),
    ),
  );
  assert.notEqual(model.axesX[1], model.axesX[2] - model.axesX[1]);
  assert.notEqual(model.axesZ[1], model.axesZ[2] - model.axesZ[1]);
});
test("same preset and seed reproduce the model; variants change rooms without moving structure", () => {
  const a = generateBuilding("family", 17),
    b = generateBuilding("family", 17),
    c = generateBuilding("family", 18);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.rooms, c.rooms);
  assert.deepEqual(a.axesX, c.axesX);
  assert.deepEqual(
    a.parts.filter((p) => p.kind === "column" || p.kind === "beam"),
    c.parts.filter((p) => p.kind === "column" || p.kind === "beam"),
  );
});
test("wall decomposition preserves solid area around multiple openings", () => {
  const cuts = [
    { u0: 1000, u1: 2000, v0: 0, v1: 2100 },
    { u0: 3000, u1: 4500, v0: 900, v1: 2100 },
  ];
  const cells = wallCells(0, 6000, 3000, cuts);
  assert.equal(
    cells.reduce((a, c) => a + (c.u1 - c.u0) * (c.v1 - c.v0), 0),
    6000 * 3000 - 1000 * 2100 - 1500 * 1200,
  );
});
test("both frame levels have cubic joints, connected beams and inset panels", () => {
  const model = generateBuilding(),
    columns = model.parts.filter((p) => p.kind === "column");
  assert.equal(columns.length, 9);
  const joints = model.parts.filter((p) => p.kind === "joint");
  assert.equal(joints.length, 18);
  assert.equal(model.parts.filter((p) => p.kind === "beam").length, 24);
  for (const joint of joints) {
    assert.ok(joint.size.every((n) => close(n, PROFILE.column / 1000)));
    assert.ok(isPartVisible(joint, "cutaway", DEFAULT_LAYERS));
    assert.ok(isPartVisible(joint, "frame", DEFAULT_LAYERS));
  }
  for (const column of columns) {
    for (const direction of [-1, 1]) {
      const end = column.center[1] + (direction * column.size[1]) / 2;
      assert.ok(
        joints.some(
          (j) =>
            close(j.center[0], column.center[0]) &&
            close(j.center[2], column.center[2]) &&
            close(j.center[1] - (direction * j.size[1]) / 2, end),
        ),
      );
    }
  }
  for (const beam of model.parts.filter((p) => p.kind === "beam")) {
    if (beam.id.includes("-top-"))
      assert.ok(
        beam.center[1] - beam.size[1] / 2 >=
          (FLOOR_HEIGHT + PROFILE.doorHeight) / 1000,
      );
    const axis = beam.size[0] > beam.size[2] ? 0 : 2;
    for (const direction of [-1, 1]) {
      const expected =
        beam.center[axis] +
        (direction * (beam.size[axis] + PROFILE.column / 1000)) / 2;
      assert.ok(
        joints.some(
          (c) =>
            close(c.center[1], beam.center[1]) &&
            close(c.center[axis], expected) &&
            close(
              c.center[axis === 0 ? 2 : 0],
              beam.center[axis === 0 ? 2 : 0],
            ),
        ),
      );
    }
  }
  for (const [kind, level, surface] of [
    ["floor", "base", FLOOR_HEIGHT],
    ["ceiling", "top", FLOOR_HEIGHT + PROFILE.clearHeight],
  ]) {
    const panels = model.parts.filter((p) => p.kind === kind);
    assert.equal(panels.length, 4);
    const plane = model.parts.filter((p) => p.id.includes(`-${level}-`));
    for (const part of plane)
      assert.ok(close(part.center[1] + part.size[1] / 2, surface / 1000));
    const area = plane.reduce((total, p) => total + p.size[0] * p.size[2], 0);
    assert.ok(
      close(
        area,
        ((model.width + PROFILE.column) * (model.depth + PROFILE.column)) / 1e6,
      ),
      "Panels, beams and cubes must tile the complete floor/ceiling without gaps",
    );
  }
});
test("render modes and explosion preserve dimensions", () => {
  const model = generateBuilding();
  assert.equal(
    model.parts.filter((p) => isPartVisible(p, "complete", DEFAULT_LAYERS))
      .length,
    model.parts.length,
  );
  assert.equal(
    model.parts.filter((p) => isPartVisible(p, "frame", DEFAULT_LAYERS)).length,
    51,
  );
  assert.ok(
    model.parts.filter((p) => isPartVisible(p, "cutaway", DEFAULT_LAYERS))
      .length < model.parts.length,
  );
  assert.equal(
    model.parts.filter(
      (p) =>
        p.kind === "ceiling" && isPartVisible(p, "cutaway", DEFAULT_LAYERS),
    ).length,
    0,
  );
  for (const part of model.parts) {
    const matrix = partMatrix(part, 0.6);
    assert.ok([...matrix].every(Number.isFinite));
    assert.ok(
      close(matrix[0], part.size[0]) &&
        close(matrix[5], part.size[1]) &&
        close(matrix[10], part.size[2]),
    );
    assert.ok(matrix[13] - part.size[1] / 2 >= -1e-6);
  }
});
test("invalid profile or seed fails before generating geometry", () => {
  assert.throws(() => generateBuilding("missing"));
  for (const seed of [-1, NaN, 1.5, 1000000, Infinity])
    assert.throws(() => generateBuilding("family", seed));
});
