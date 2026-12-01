import type { Parcel, V3 } from "./contracts.ts";
import { transform } from "./math.ts";

/** The public path joins the street access and passes in front of both seats. */
export function parkPath(p: Parcel): V3[] {
  const local = (x: number, z: number) =>
    transform([x, 0, z], p.coordinates.origin, p.coordinates.yaw);
  const entry = p.street.pedestrian?.entry ?? local(8, 0);
  return [entry, local(2.2, -2), local(1.4, -4.4), local(1.4, 4.4)];
}
