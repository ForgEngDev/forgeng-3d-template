import { generateCatalog } from "../../src/scene/catalogData.ts";
import { generateJoinery, leafMatrix } from "../../src/scene/joineryData.ts";
import { partMatrix } from "../../src/scene/buildingData.ts";
import type {
  Parcel,
  BuildingOutput,
  V3,
  WorldBuildingPart,
} from "./contracts.ts";
import { transform, inside, rect, seedOf } from "./math.ts";
import { placeHouse } from "./houseSiting.ts";
import { exteriorMaterials } from "./exteriorMaterials.ts";

export function buildingCatalog(
  family: "house" | "shed",
  seed: number,
  floors: number,
  basement: boolean,
) {
  const house = family === "house";
  const model = generateCatalog("compact", seed, {
    family,
    floors: family === "house" ? floors : 1,
    basement: house && basement,
    basementFloors: Number(house && basement),
    slope: 0,
    clearance: 350,
    attic: house,
    yard: house,
    form: house ? "auto" : "rectangle",
    roomColumns: house && seedOf(seed,"house-plan") % 2 === 0 ? -1 : 2,
    roomRows: 2,
  });
  // The standalone site's stair starts at the widest patio edge. On a narrower
  // section of apron, move the whole flight to the slab directly behind it.
  for (const step of model.parts.filter(p => p.id.startsWith("yard-step-"))) {
    const z = step.center[2];
    const slabs = model.parts.filter(p => p.group === "yard" && p.kind === "paving");
    const edge = (p: typeof step) => p.center[0] + p.size[0] / 2;
    const adjacent = slabs.filter(p => Math.abs(p.center[2] - z) + step.size[2] / 2 <= p.size[2] / 2 + 1e-6);
    if (!adjacent.length) throw Error("Ulazno stepenište nema oslonac uz ploču");
    step.center[0] += Math.max(...adjacent.map(edge)) - Math.max(...slabs.map(edge));
  }
  return model;
}

/** Explicit adapter for the current Buildings source, not an assumed engine plugin.
 * Keep the existing architecture, foundations, roofs, frames and hinged joinery.
 * World owns terrain, excavation and approaches. */
export function adaptBuilding(
  parcel: Parcel,
  family: "house" | "shed" = "house",
  localOrigin: V3 = [0, 0, 0],
  streetSeed?: number,
): BuildingOutput {
  if (!parcel.validation.accepted || !parcel.rules.types.includes(family))
    throw Error("Odbijena parcela ili nedozvoljen tip objekta");
  const model = buildingCatalog(
    family,
    family === "house" ? parcel.buildingSeed : parcel.seed % 1000000,
    parcel.rules.floors,
    parcel.rules.basement,
  );
  if (
    model.width / 1000 > parcel.rules.maxWidth ||
    model.depth / 1000 > parcel.rules.maxDepth
  )
    throw Error("Gabarit generatora prelazi dozvoljenu zonu");
  const joinery = generateJoinery(model),
    doors = joinery.openings.filter(
      (o) => o.exterior && o.type === "door" && (o.level ?? 0) === 0,
    ),
    door = doors.sort((a, b) => b.leaves[0].pivot[0] - a.leaves[0].pivot[0])[0];
  if (!door) throw Error("Generator nije dao prizemni spoljni ulaz");
  const {origin,yaw} = family === "house" ? placeHouse(model,parcel) : {
    origin: transform(localOrigin,parcel.coordinates.origin,parcel.coordinates.yaw),
    yaw: parcel.coordinates.yaw,
  };
  const parts: WorldBuildingPart[] = model.parts
    .filter(
      (p) =>
        p.kind !== "terrain" && p.group !== "terrain" &&
        !(family === "shed" && p.id.startsWith("vehicle:")),
    )
    .map((p) => ({
      ...p,
      id: parcel.id + "/" + family + "/" + p.id,
      center: transform(p.center, origin, yaw),
      yaw: (p.yaw ?? 0) - yaw,
      hideInBasementSection: model.settings.basement && !["yard","foundation","basement"].includes(p.group ?? ""),
    }));
  for (const opening of joinery.openings)
    for (const leaf of opening.leaves) {
      const pieces = joinery.pieces.filter(p => p.leafId === leaf.id);
      const angle = opening.type === "door" && !opening.fixed ? Math.min(Math.PI/2, opening.maxAngle) : 0;
      const orientation = leaf.along[0]*leaf.outward[2] - leaf.along[2]*leaf.outward[0];
      const entryHinge = angle && opening.exterior && pieces.some(p => p.kind === "door" && p.id.endsWith(":panel"))
        ? {pivot:transform(leaf.pivot,origin,yaw),closeAngle:-angle*Math.sign(orientation)} : undefined;
      for (const piece of pieces) {
        const m = leafMatrix(leaf, angle, piece.local, piece.size),
          p: WorldBuildingPart = {
            id: parcel.id + "/" + family + "/" + piece.id,
            kind: "frame",
            joineryKind: piece.kind,
            ...(entryHinge && {entryHinge}),
            ...(piece.kind === "glass" && {glassSide:-Math.sign(orientation)}),
            level: opening.level,
            hideInBasementSection: model.settings.basement && (opening.level ?? 0) >= 0,
            variant: 0,
            size: piece.size,
            center: transform([m[12], m[13], m[14]], origin, yaw),
            yaw: Math.atan2(m[2], m[0]) - yaw,
            tint:
              piece.kind === "glass"
                ? "#719faa"
                : piece.kind === "door"
                  ? (piece.id.includes("raised-panel") ? "#9b7150" : "#886143")
                  : piece.kind === "hardware" ? "#9a9e9c"
                  : (parcel.buildingSeed % 3 === 0 ? "#656a61" : "#d4d2c8"),
          };
        parts.push(p);
      }
    }
  const min: V3 = [Infinity, Infinity, Infinity],
    max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const m = partMatrix(p, 0);
    for (let k = 0; k < 3; k++) {
      const extent =
        (Math.abs(m[k]) + Math.abs(m[4 + k]) + Math.abs(m[8 + k])) / 2;
      min[k] = Math.min(min[k], p.center[k] - extent);
      max[k] = Math.max(max[k], p.center[k] + extent);
    }
    for (const x of [-0.5, 0.5])
      for (const z of [-0.5, 0.5]) {
        const corner: [number, number] = [
          p.center[0] + m[0] * x + m[8] * z,
          p.center[2] + m[2] * x + m[10] * z,
        ];
        if (!inside(corner, parcel.buildable))
          throw Error("Izvan dozvoljene zone gradnje: " + p.id);
      }
  }
  if (max[1] - origin[1] > parcel.rules.maxHeight)
    throw Error("Zgrada prelazi dozvoljenu visinu");
  const leaf = door.leaves[0],
    entry = transform(
      [
        leaf.pivot[0] + (leaf.along[0] * leaf.width) / 2,
        model.groundElevation / 1000,
        leaf.pivot[2] + (leaf.along[2] * leaf.width) / 2,
      ],
      origin,
      yaw,
    );
  const bottomStep = model.parts.filter(p => p.id.startsWith("yard-step-")).at(-1);
  const approach = bottomStep ? transform([
    bottomStep.center[0] + bottomStep.size[0] / 2,
    bottomStep.center[1] + bottomStep.size[1] / 2,
    bottomStep.center[2],
  ], origin, yaw) : entry;
  // The basement is under the main raft. Catalog wings have independent solid footings.
  const raft = model.parts.find(p => p.id === "foundation-raft");
  const footprint = rect([origin[0],origin[2]], yaw,
    raft ? raft.size[0]/2 : (model.footprint.x1-model.footprint.x0)/2000,
    raft ? raft.size[2]/2 : (model.footprint.z1-model.footprint.z0)/2000);
  const wings = parts.filter(p => p.kind === "foundation" && p.id.includes("/wing:") && p.id.endsWith(":root"))
    .map(p => rect([p.center[0],p.center[2]], yaw, p.size[0]/2,p.size[2]/2));
  if (model.footprint.x1-model.footprint.x0 > parcel.rules.maxWidth*1000 ||
      model.footprint.z1-model.footprint.z0 > parcel.rules.maxDepth*1000)
    throw Error("Osnova sa krilima prelazi dozvoljeni gabarit");
  return {
    parcelId: parcel.id,
    source: "existing-generateCatalog",
    seed: family === "house" ? parcel.buildingSeed : parcel.seed % 1000000,
    family,
    form: model.settings.form ?? "rectangle",
    materials: exteriorMaterials(parcel.buildingSeed, streetSeed),
    origin,
    yaw,
    wings,
    floorElevation: origin[1] + model.groundElevation / 1000,
    entrance: entry,
    approach,
    footprint,
    excavation: model.settings.basement ? footprint : undefined,
    parts,
    bounds: { min, max },
  };
}

