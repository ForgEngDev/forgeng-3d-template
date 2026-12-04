import {capeCoreOverview, capeCorePlots} from "./capeCoreStreets.ts";
import {capeParking} from "./capeStationParking.ts";
import type {V3, XZ} from "./contracts.ts";
import type {Region} from "./region.ts";
import {sitePoint} from "./townPlan.ts";

/** Points used to frame the same streets and rooftops before and after the full world arrives. */
export function capeOverviewFrame(region: Region, height: (x: number, z: number) => number,
  outline: XZ[] = capeCoreOverview, district?: string): V3[] {
  const frame = outline.map(([x,z]): V3 => [x,height(x,z),z]);
  if (!district) frame.push(capeParking.avenue.gate, capeParking.approach.point);
  for (const site of region.sites) {
    const block = capeCorePlots.get(site.civicParcel ?? "")?.block;
    if (!block || (district && block.district !== district)) continue;
    const model = region.models[site.model];
    const top = site.origin[1] + model.far.reduce((h, part) => Math.max(h, part.center[1] + part.size[1]/2), 0);
    for (const plate of model.envelope?.plates ?? []) {
      for (const corner of plate) {
        const [x,z] = sitePoint(site, ...corner);
        frame.push([x,top,z]);
      }
    }
  }
  return frame;
}
