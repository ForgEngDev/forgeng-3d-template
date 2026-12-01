import type { SiteModel } from "../../src/scene/siteData.ts";
import { partMatrix } from "../../src/scene/buildingData.ts";
import type { Parcel, V3, XZ } from "./contracts.ts";
import {
  inside,
  polygonsOverlap,
  random,
  rect,
  seedOf,
  transform,
} from "./math.ts";

/** Enclose the main volume, each wing and each paved rectangle independently.
 * The empty corners of an L-shaped house remain available for the yard. */
function envelopes(model: SiteModel) {
  const groups = new Map<
    string,
    { left: number; right: number; back: number; front: number }
  >();
  for (const p of model.parts) {
    if (p.group === "terrain" || p.kind === "terrain") continue;
    const key =
      p.group === "yard"
        ? p.id
        : (p.id.match(/^wing:[^:]+/)?.[0] ?? p.group ?? "main");
    const m = partMatrix(p, 0);
    const hx = (Math.abs(m[0]) + Math.abs(m[8])) / 2;
    const hz = (Math.abs(m[2]) + Math.abs(m[10])) / 2;
    const box = groups.get(key) ?? {
      left: Infinity,
      right: -Infinity,
      back: Infinity,
      front: -Infinity,
    };
    box.left = Math.min(box.left, p.center[0] - hx);
    box.right = Math.max(box.right, p.center[0] + hx);
    box.back = Math.min(box.back, p.center[2] - hz);
    box.front = Math.max(box.front, p.center[2] + hz);
    groups.set(key, box);
  }
  return [...groups.values()].map((b) =>
    rect(
      [(b.left + b.right) / 2, (b.back + b.front) / 2],
      0,
      (b.right - b.left) / 2,
      (b.front - b.back) / 2,
    ),
  );
}

export const parkingEnd: V3 = [6.4, 0.04, 7.8];
export const shedSite: V3 = [-10.2, 0, 7.1];
export const shedWalk: V3[] = [
  [4.8, 0.04, 8.85],
  [-7.7, 0.04, 8.85],
  [-7.7, 0.04, 7.1],
];

function corridor(a: V3, b: V3, halfWidth: number) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  return rect(
    [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2],
    -Math.atan2(dz, dx),
    Math.hypot(dx, dz) / 2,
    halfWidth,
  );
}

export function placeHouse(model: SiteModel, parcel: Parcel) {
  const boxes = envelopes(model);
  const reserved = [corridor(parkingEnd, [32, 0, parkingEnd[2]], 1.45)];
  if (parcel.seed % 4 === 0) {
    reserved.push(rect([shedSite[0], shedSite[2]], 0, 2.05, 2.65));
    const path = [parkingEnd, ...shedWalk];
    for (let i = 1; i < path.length; i++)
      reserved.push(corridor(path[i - 1], path[i], 0.6));
  }
  const rng = random(seedOf(parcel.buildingSeed, "house-orientation"));
  const desired = (rng() < 0.5 ? -1 : 1) * (18 + rng() * 57);
  const { origin, yaw } = parcel.coordinates;
  const toParcel = ([x, z]: XZ): XZ => {
    const p = transform([x - origin[0], 0, z - origin[2]], [0, 0, 0], -yaw);
    return [p[0], p[2]];
  };
  const zone = parcel.buildable.map(toParcel);
  const frontZ = parcel.street.frontage.map(p => toParcel(p)[1]);
  const step = model.parts.filter((p) => p.id.startsWith("yard-step-")).at(-1)!;
  for (const degrees of [
    desired,
    -desired,
    desired * 0.65,
    -desired * 0.65,
    desired * 0.35,
    -desired * 0.35,
    0,
  ]) {
    const angle = (degrees * Math.PI) / 180;
    const rotated = boxes.map((box) =>
      box.map(([x, z]) => transform([x, 0, z], [0, 0, 0], angle)),
    );
    for (const dz of [0, -0.8, 0.8, -1.6, 1.6]) {
      for (const dx of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2]) {
        const local: V3 = [dx, 0, dz];
        const landing = transform(
          [step.center[0] + step.size[0] / 2, 0, step.center[2]],
          local,
          angle,
        );
        // The walk and drive meet the same frontage through separate gates.
        const lead = transform([1.25, 0, 0], landing, angle);
        // Allow room for both edges of the gate where the path meets the frontage.
        if (lead[2] < Math.min(...frontZ) + 1.25 || lead[2] > Math.max(...frontZ) - 1.25) continue;
        if (Math.max(lead[2], landing[2]) > parkingEnd[2] - 2.8) continue;
        const walk = corridor(lead, [32, 0, lead[2]], 0.75);
        if (
          rotated.every((box) => {
            const placed: XZ[] = box.map(([x, , z]) => [x + dx, z + dz]);
            return (
              placed.every((v) => inside(v, zone)) &&
              !polygonsOverlap(placed, walk) &&
              reserved.every((r) => !polygonsOverlap(placed, r))
            );
          })
        )
          return { origin: transform(local, origin, yaw), yaw: yaw + angle };
      }
    }
  }
  throw Error("Osnova kuće i prilazi ne staju zajedno u zonu gradnje");
}
