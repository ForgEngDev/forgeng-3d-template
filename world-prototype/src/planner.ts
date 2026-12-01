import type { Parcel, XZ } from "./contracts.ts";
import type { StreetPlan } from "./roads.ts";
import { Terrain } from "./terrain.ts";
import { clamp, inside, mix, random, rect, seedOf } from "./math.ts";

import { SIDEWALK_WIDTH } from "./sidewalks.ts";
type Row = "outer" | "main" | "lane";

/** Subdivide each ribbon between two common polylines. Opposite yards use the
 * same rear boundary even when the two street frontages have different widths. */
export function planParcels(
  terrain: Terrain,
  { stations, roads }: StreetPlan,
): Parcel[] {
  const parcels: Parcel[] = [];
  const target = Math.round(terrain.settings.density);
  const rowSize = Math.floor(target / 3);
  const rows: [Row, number][] = [
    ["outer", rowSize],
    ["main", rowSize + Number(target % 3 > 0)],
    ["lane", rowSize + Number(target % 3 > 1)],
  ];
  // Adjacent rows evaluate the same spine. Each station can change both yard depths.
  const spine = stations.map((s, i) =>
    mix(
      s.main,
      s.lane,
      0.39 +
        0.22 * random(seedOf(terrain.settings.seed, "parcel-spine/" + i))(),
    ),
  );
  const outerDepth = stations.map(
    (_, i) =>
      45 + 13 * random(seedOf(terrain.settings.seed, "outer-depth/" + i))(),
  );
  const roadOffset = (i: number, street: "main" | "lane") => {
    const slopes = [i - 1, i]
      .filter((j) => j >= 0 && j < 2)
      .map(
        (j) =>
          (stations[j + 1][street] - stations[j][street]) /
          (stations[j + 1].z - stations[j].z),
      );
    const road = roads.find((r) => r.id === street + "-0")!;
    return (
      (road.width / 2 + SIDEWALK_WIDTH) *
      Math.hypot(1, Math.max(...slopes.map(Math.abs)))
    );
  };
  for (const [row, count] of rows) {
    const street = row === "lane" ? "lane" : "main";
    const sign = row === "main" ? 1 : -1;
    for (let section = 0; section < 2; section++) {
      const road = roads.find((r) => r.id === street + "-" + section)!;
      const first = stations[section],
        last = stations[section + 1];
      const firstOffset = roadOffset(section, street),
        lastOffset = roadOffset(section + 1, street);
      const line = (t: number) => mix(first[street], last[street], t);
      const front = (t: number): XZ => [
        line(t) + sign * mix(firstOffset, lastOffset, t),
        mix(first.z, last.z, t),
      ];
      const rear = (t: number): XZ => [
        row === "outer"
          ? line(t) - mix(outerDepth[section], outerDepth[section + 1], t)
          : mix(spine[section], spine[section + 1], t),
        mix(first.z, last.z, t),
      ];
      const crossWidth = roads.find(
        (r) => r.id === "cross-" + (section === 0 ? 0 : 2),
      )!.width;
      const trim = (crossWidth / 2 + SIDEWALK_WIDTH) / (last.z - first.z);
      const start = section === 0 ? trim : 0,
        end = section === 1 ? 1 - trim : 1;
      const slots =
        section === 0 ? Math.floor(count / 2) : Math.ceil(count / 2);
      const divisions = [start];
      const rng = random(
        seedOf(
          terrain.settings.seed,
          "parcel-divisions/" + row + "/" + section,
        ),
      );
      const rearCorners: XZ[] = [rear(start)];
      for (let i = 1; i < slots; i++) {
        const station = (i + (rng() - 0.5) * 0.43) / slots;
        divisions.push(mix(start, end, station));
        const slant = ((rng() < 0.5 ? -1 : 1) * (0.12 + 0.16 * rng())) / slots;
        const corner = rear(mix(start, end, station + slant));
        if (row === "outer") corner[0] += (rng() - 0.5) * 16;
        rearCorners.push(corner);
      }
      divisions.push(end);
      rearCorners.push(rear(end));
      for (let i = 0; i < slots; i++) {
        const a = divisions[i],
          b = divisions[i + 1],
          mid = (a + b) / 2;
        const boundary = [
          front(a),
          front(b),
          rearCorners[i + 1],
          rearCorners[i],
        ];
        const id = row + "/" + section + "/" + i;
        const seed = seedOf(terrain.settings.seed, "parcel/" + id);
        const tangentX = last[street] - first[street],
          tangentZ = last.z - first.z;
        const length = Math.hypot(tangentX, tangentZ);
        const inward: XZ = [
          (sign * tangentZ) / length,
          (-sign * tangentX) / length,
        ];
        const yaw = Math.atan2(inward[1], -inward[0]);
        const frontage = front(mid);
        const setback = 16.0 - SIDEWALK_WIDTH + (seed % 29) / 10;
        const backZ = (rearCorners[i][1] + rearCorners[i + 1][1]) / 2;
        const backX = (rearCorners[i][0] + rearCorners[i + 1][0]) / 2;
        const centreZ = mix(
          frontage[1],
          backZ,
          clamp(setback / Math.abs(backX - frontage[0]), 0, 1),
        );
        const preferred: XZ = [
          frontage[0] +
            setback / inward[0] +
            ((centreZ - frontage[1]) * tangentX) / tangentZ,
          centreZ,
        ];
        // Shift along the street when an angled side boundary narrows one end of the yard.
        const centre =
          [0, -1.5, 1.5, -2.5, 2.5]
            .flatMap((depth) =>
              [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -3, 3, -4, 4].map(
                (shift): XZ => [
                  preferred[0] +
                    (shift * tangentX) / length +
                    depth * inward[0],
                  preferred[1] +
                    (shift * tangentZ) / length +
                    depth * inward[1],
                ],
              ),
            )
            .find((c) =>
              rect(c, yaw, 12.5, 9.5).every((v) => inside(v, boundary)),
            ) ?? preferred;
        const buildable = rect(centre, yaw, 12.5, 9.5);
        const heights = buildable.map((p) => terrain.base(...p));
        const roadPosition =
            clamp(
              mid + (centre[1] - preferred[1]) / (last.z - first.z),
              0,
              0.999999,
            ) *
            (road.points.length - 1),
          sample = Math.floor(roadPosition);
        const streetHeight = mix(
          road.points[sample][1],
          road.points[sample + 1][1],
          roadPosition - sample,
        );
        const pad =
          streetHeight +
          clamp(
            (Math.min(...heights) + Math.max(...heights)) / 2 - streetHeight,
            -1.6,
            1.6,
          );
        const slope = Math.max(
          ...[...buildable, centre].map((p) => terrain.sample(...p).slope),
        );
        const earth = Math.max(...heights.map((h) => Math.abs(h - pad)));
        const use =
          row === "main" && section === 1 && i === 0 ? "green" : "house";
        const reasons: string[] = [];
        if (!buildable.every((v) => inside(v, boundary)))
          reasons.push("Nema mesta za zonu gradnje");
        if (
          boundary.some((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > 124)
        )
          reasons.push("Izvan granice mape");
        for (let k = 0; k < boundary.length; k++) {
          const p = boundary[k],
            q = boundary[(k + 1) % boundary.length];
          const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
          if (
            Array.from({ length: steps + 1 }, (_, j) =>
              terrain.base(
                mix(p[0], q[0], j / steps),
                mix(p[1], q[1], j / steps),
              ),
            ).some((h) => h < terrain.settings.water + 0.15)
          ) {
            reasons.push("Voda na parceli");
            break;
          }
        }
        if (Math.min(...heights) < terrain.settings.water + 1.2)
          reasons.push("Niska zona gradnje");
        if (slope > terrain.settings.maxPlotSlope)
          reasons.push("Nagib parcele " + (slope * 100).toFixed(1) + "%");
        if (use === "house" && earth > terrain.settings.maxEarthwork)
          reasons.push("Usek/nasip " + earth.toFixed(1) + " m");

        parcels.push({
          id,
          seed,
          // The catalog selects form from seed % 4. Mix the whole parcel hash
          // before reducing it so adjacent numeric IDs do not repeat in pairs.
          buildingSeed: Math.floor(random(seedOf(terrain.settings.seed, "building/" + id))()*1000000),
          blockId: row === "outer" ? "outer" : "residential",
          use,
          coordinates: {
            units: "metres",
            up: "Y",
            origin: [centre[0], pad, centre[1]],
            yaw,
            front: "+X",
          },
          boundary,
          buildable,
          terrain: {
            min: Math.min(...heights),
            max: Math.max(...heights),
            slope,
            normal: terrain.normal(...centre),
            padElevation: pad,
          },
          street: { roadId: road.id, frontage: [boundary[0], boundary[1]] },
          rules: {
            types: ["house", "shed"],
            floors: seed % 3 === 0 ? 2 : 1,
            basement: pad - 3.7 > terrain.settings.water + 0.15,
            maxWidth: 16,
            maxDepth: 14,
            maxHeight: 11,
            setback: 2,
          },
          earthworks:
            reasons.length || use === "green"
              ? []
              : [
                  {
                    id: "pad/" + id,
                    kind: "pad",
                    points: [[centre[0], pad, centre[1]]],
                    halfWidth: 10.6,
                    halfDepth: 8.2,
                    yaw,
                    blend: earth > 1.2 ? 1 : 2.5,
                    operation: "cut-fill",
                    retainingWall: earth > 1.2,
                  },
                ],
          validation: { accepted: !reasons.length, reasons },
        });
      }
    }
  }
  return parcels;
}
