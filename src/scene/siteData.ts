import {
  generateBuilding, PROFILE, FLOOR_HEIGHT, wallCells,
  type BuildingPart, type Rect, type Vec3,
} from "./buildingData.ts";
import { generateHouse, type HouseModel } from "./houseData.ts";
import { addAttic } from "./atticData.ts";
import { yardLayout } from "./yardData.ts";

export interface SiteSettings {
  family?: string;
  roomColumns?: number;
  roomRows?: number;
  institutionStyle?: string;
  floors?: number;
  basement: boolean;
  basementFloors?: number;
  form?: import("./families.ts").BuildingForm;
  courtyardEntrance?: boolean;
  urbanGrid?: "6x4";
  streetEntrance?: boolean;
  storefronts?: boolean;
  slope: number; // percent; terrain falls along +X
  clearance: number; // mm above the highest terrain under the building and enabled paving
  attic?: boolean;
  yard?: boolean;
}
export const DEFAULT_SITE: SiteSettings = { basement: true, slope: 10, clearance: 350, attic: true, yard: true };
export interface SiteModel extends HouseModel {
  walkStart?: Vec3; // Exterior inspection start, in render metres.
  parkingSpaces?: import("./auxiliaryData.ts").ParkingSpace[];
  vehicleRamps?: import("./auxiliaryData.ts").VehicleRamp[];
  settings: SiteSettings;
  groundElevation: number; // finished ground-floor surface, mm
  minY: number; // underside of foundation, mm
  footprint: Rect;
  terrainMin: number;
  terrainMax: number;
  patio?: Rect;
  livingPatio?: Rect;
  apron?: Rect[];
  family?: string;
  floorCount?: number;
  profile?: {pitch:number;frame:number;slab:number;partition:number};
  stairOpenings?: Rect[];
  shafts?: Rect[];
  curvedFootprint?: [number,number][];
  customJoinery?: import("./joineryData.ts").JoineryData;
  tiers?: {level:number;lengths:number[]}[];
  massing?: {rect:Rect;bottom:number;top:number}[];
  balconies?: {level:number;rect:Rect}[];
}
export const terrainHeight = (x: number, width: number, slope: number) =>
  -(slope / 100) * (x - width / 2);

/** A level building and basement inside an actual excavation in sloped terrain.
 * This is a geometric siting rule, not a geotechnical or structural design.
 */
export function generateSite(
  preset = "family", seed = 1, settings: SiteSettings = DEFAULT_SITE,
): SiteModel {
  if (!Number.isFinite(settings.slope) || Math.abs(settings.slope) > 20 ||
      !Number.isFinite(settings.clearance) || settings.clearance < 350 || settings.clearance > 1000)
    throw new Error("Nagib mora biti između −20% i 20%, a izdizanje poda 350–1000 mm.");
  const grid=(settings.roomColumns??0)>0&&settings.roomRows?{columns:settings.roomColumns!,rows:settings.roomRows,seed}:undefined;
  const house = generateHouse(preset, seed,grid,settings.family==="house"&&settings.roomColumns===-1,settings.family==='house'&&!!settings.yard);
  const { width, depth } = house;
  const c = PROFILE.column, pitch = PROFILE.clearHeight;
  const footprint = { x0: -c / 2, x1: width + c / 2, z0: -c / 2, z1: depth + c / 2 };
  const yard = settings.yard ? yardLayout(width,depth,house.axesZ[1],settings.family==='house'?house.storeys[0].model.rooms.find(r=>r.id==='living')!.x1:undefined) : undefined;
  const siting = yard?.bounds ?? footprint;
  const heights = [siting.x0,siting.x1].map(x=>terrainHeight(x,width,settings.slope));
  const terrainMin = Math.min(...heights), terrainMax = Math.max(...heights);
  const groundElevation = terrainMax + settings.clearance;
  const shift = groundElevation - FLOOR_HEIGHT;
  let parts = house.parts;
  const copyDown = (part: BuildingPart, prefix: string, group: BuildingPart["group"]): BuildingPart => ({
    ...part, id: prefix + part.id, group,
    center: [part.center[0], part.center[1] - pitch / 1000, part.center[2]],
  });

  if (settings.basement) {
    const basement = generateBuilding(preset, seed, "basement",grid,false,settings.family==='house'&&settings.roomColumns===-1);
    const names: Record<string, string> = {
      "bedroom-1": "Ostava", bathroom: "Vešernica", study: "Tehnička soba",
      hall: "Podrumski hodnik", living: "Višenamenska prostorija", foyer: "Podrumski hol",
    };
    basement.rooms.forEach((r) => { r.name = names[r.id] ?? r.name; });
    // The existing base frame becomes the shared ceiling of the basement.
    // Copy the already trimmed middle deck, rather than punching a second,
    // independently calculated hole which could diverge from the staircase.
    const sharedDeck = parts.filter((p) => p.group === "middle" &&
      (p.kind === "floor" || p.id.startsWith("stair-trimmer-")));
    const basementStairs = parts.filter((p) => p.group === "stairs");
    const groundGuards = parts.filter((p) => p.id.startsWith("stair-guard-") &&
      !p.id.startsWith("stair-guard-end"));
    parts = parts.filter((p) => !(p.group === "ground" && p.kind === "floor"));
    parts.push(...sharedDeck.map((p) => copyDown(p, "ground-deck:", "ground")));
    parts.push(...basementStairs.map((p) => copyDown(p, "B:", "basement")));
    // Both directions remain open on the intermediate landing.
    parts.push(...groundGuards.map((p) => copyDown(p, "ground-guard:", "ground")));
    parts.push(...basement.parts.filter((p) => !p.id.includes("-top-")).map((p) => ({
      ...copyDown(p, "B:", "basement"),
      wallId: p.wallId ? "B:" + p.wallId : undefined,
      openingId: p.openingId ? "B:" + p.openingId : undefined,
    })));
    house.rooms.push(...basement.rooms.map((r) => ({ ...r, id: "B:" + r.id, name: "Po · " + r.name })));
    house.walls.push(...basement.walls.map((w) => ({
      ...w, id: "B:" + w.id, rooms: w.rooms.map((id) => "B:" + id),
      openings: w.openings.map((o) => ({
        ...o, id: "B:" + o.id, wallId: "B:" + o.wallId, connects: o.connects.map((id) => "B:" + id),
      })),
    })));
    house.storeys.push({ name: "Podrum", elevation: -pitch, model: basement });
    house.circulation.push(["B:foyer", "L0:foyer"]);
    const h = house.stairOpening;
    const holeArea = (h.x1 - h.x0) * (h.z1 - h.z0) / 1e6;
    house.storeys[0].model.rooms.find((r) => r.id === "foyer")!.area -= holeArea;
    house.rooms.find((r) => r.id === "L0:foyer")!.area -= holeArea;
  }
  if (settings.attic) parts = addAttic(house,parts);
  parts = parts.map((p) => ({ ...p, center: [p.center[0], p.center[1] + shift / 1000, p.center[2]] }));
  const addBox = (
    id: string, kind: "foundation" | "terrain" | "paving" | "stairs" | "railing", rect: Rect,
    bottom: number, top: number, variant = 0, shear = 0, hidden = false,
    group: BuildingPart["group"] = kind === "terrain" ? "terrain" : "foundation",
  ) => {
    if (top <= bottom) throw new Error("Neispravna dubina: " + id);
    parts.push({
      id, kind, group, variant,
      size: [(rect.x1 - rect.x0) / 1000, (top - bottom) / 1000, (rect.z1 - rect.z0) / 1000],
      center: [((rect.x0 + rect.x1) / 2 - width / 2) / 1000, (top + bottom) / 2000,
        ((rect.z0 + rect.z1) / 2 - depth / 2) / 1000] as Vec3,
      shearYx: shear, soilSectionHidden: hidden,
    });
  };
  const rootTop = shift - (settings.basement ? pitch : 0);
  const rootBottom = Math.min(terrainMin - 600, rootTop - 400);
  const minY = rootBottom - 300;
  // Perimeter plinths stop at corner faces, with one pier for the central column.
  for (const [i, z] of [0, depth].entries())
    addBox("foundation-x-" + i, "foundation", { ...footprint, z0: z - c / 2, z1: z + c / 2 }, rootBottom, rootTop);
  for (const [i, x] of [0, width].entries())
    addBox("foundation-z-" + i, "foundation", { x0: x - c / 2, x1: x + c / 2, z0: c / 2, z1: depth - c / 2 }, rootBottom, rootTop);
  addBox("foundation-center", "foundation", {
    x0: house.axesX[1] - c / 2, x1: house.axesX[1] + c / 2,
    z0: house.axesZ[1] - c / 2, z1: house.axesZ[1] + c / 2,
  }, rootBottom, rootTop);
  addBox("foundation-raft", "foundation", footprint, minY, rootBottom, 1);

  const yardCuts: Rect[] = [];
  const yardBase=terrainMin-300;
  if (yard) {
    for (const [i,rect] of yard.slabs.entries()) {
      yardCuts.push(rect);
      addBox(`yard-base-${i}`,"foundation",rect,yardBase,groundElevation-180,0,0,false,"yard");
      const living=yard.livingPatio&&rect.x0>=yard.livingPatio.x0&&rect.x1<=yard.livingPatio.x1&&rect.z0>=yard.livingPatio.z0;
      addBox(`${living?'yard-patio-slab':'yard-slab'}-${i}`,"paving",rect,groundElevation-180,groundElevation,i%2,0,false,"yard");
    }
    // Descend on the uphill side: a short stair instead of a long flight down
    // the falling grade. The final tread meets the actual terrain at its edge.
    const direction=Math.abs(settings.slope)<=5?1:settings.slope>=0?-1:1;
    const entryWall=house.walls.find(w=>w.axis==="z"&&w.at===width&&w.openings.some(o=>o.type==="door"));
    const entry=entryWall?.openings.find(o=>o.type==="door");
    const stairZ=entry?entry.offset+entry.width/2:house.axesZ[1]+750;
    const stairHalf=700;
    const edge=direction<0?yard.bounds.x0:yard.bounds.x1;
    const delta=groundElevation-terrainHeight(edge,width,settings.slope);
    const count=Math.ceil(delta/(170+Math.abs(settings.slope)/100*300));
    const end=edge+direction*count*300;
    const rise=(groundElevation-terrainHeight(end,width,settings.slope))/count;
    for(let i=0;i<count;i++) {
      const a=edge+direction*i*300,b=a+direction*300;
      const rect={x0:Math.min(a,b),x1:Math.max(a,b),z0:stairZ-stairHalf,z1:stairZ+stairHalf};
      yardCuts.push(rect);
      addBox(`yard-step-${i}`,"stairs",rect,yardBase,groundElevation-(i+1)*rise,0,0,false,"yard");
    }
    // Guard elevated outer edges; leave a full-width opening onto the yard stair.
    const path = [
      [yard.bounds.x0,yard.bounds.z0],[width+c/2+1000,yard.bounds.z0],
      [width+c/2+1000,yard.patio.z0],[yard.patio.x1,yard.patio.z0],
      [yard.patio.x1,yard.patio.z1],[width+c/2+1000,yard.patio.z1],
      [width+c/2+1000,depth+c/2+1000],
      ...(yard.livingPatio?[
        [yard.livingPatio.x1,depth+c/2+1000],[yard.livingPatio.x1,yard.livingPatio.z1],
        [yard.livingPatio.x0,yard.livingPatio.z1],[yard.livingPatio.x0,depth+c/2+1000],
      ]:[]),
      [yard.bounds.x0,depth+c/2+1000],
    ];
    const posts=new Set<string>();
    for(let i=0;i<path.length;i++) {
      const a=path[i],b=path[(i+1)%path.length],alongX=a[1]===b[1];
      if(groundElevation-Math.min(terrainHeight(a[0],width,settings.slope),terrainHeight(b[0],width,settings.slope))<=450) continue;
      const start=Math.min(a[alongX?0:1],b[alongX?0:1]),end=Math.max(a[alongX?0:1],b[alongX?0:1]);
      const segments=wallCells(start,end,1,!alongX&&a[0]===edge ? [{u0:stairZ-stairHalf,u1:stairZ+stairHalf,v0:0,v1:1}] : []);
      for(const [j,s] of segments.entries()) {
        const n=Math.ceil((s.u1-s.u0)/1000),step=(s.u1-s.u0)/n;
        for(let k=0;k<=n;k++) {
          const u=s.u0+k*step,x=alongX?u:a[0],z=alongX?a[1]:u,key=`${x.toFixed(3)}:${z.toFixed(3)}`;
          if(!posts.has(key)) {
            posts.add(key);
            addBox(`yard-post-${i}-${j}-${k}`,"railing",{x0:x-20,x1:x+20,z0:z-20,z1:z+20},groundElevation,groundElevation+1100,0,0,false,"yard");
          }
          if(k<n) for(const [r,h] of [450,800,1080].entries()) {
            const r0=u+20,r1=u+step-20;
            const rect=alongX?{x0:r0,x1:r1,z0:a[1]-15,z1:a[1]+15}:{x0:a[0]-15,x1:a[0]+15,z0:r0,z1:r1};
            addBox(`yard-rail-${i}-${j}-${k}-${r}`,"railing",rect,groundElevation+h-15,groundElevation+h+15,r===2?1:0,0,false,"yard");
          }
        }
      }
    }
  }

  // Split a sloping solid into tiles outside the footprint. No hidden flat
  // ground plane crosses the rooms. Shearing gives exact, continuous slopes.
  const margin = 3000;
  const xs = [...new Set([Math.min(-margin,...yardCuts.map(r=>r.x0-500)), 0, width / 2, width,
    Math.max(width+2000+margin,...yardCuts.map(r=>r.x1+500)), footprint.x0, footprint.x1,
    ...yardCuts.flatMap(r=>[r.x0,r.x1])])].sort((a, b) => a - b);
  const zs = [...new Set([-margin, 0, depth / 2, depth, Math.max(depth + margin,...yardCuts.map(r=>r.z1+1500)),
    footprint.z0, footprint.z1, ...yardCuts.flatMap(r=>[r.z0,r.z1])])].sort((a, b) => a - b);
  const tileDepth = Math.max(4000, terrainMax - minY + 2000);
  let tile = 0;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const z = zs[j], dz = zs[j + 1] - z;
    const cells = wallCells(xs[i], xs[i + 1], dz, [footprint,...yardCuts].map(r=>({
      u0: r.x0, u1: r.x1, v0: r.z0 - z, v1: r.z1 - z,
    })));
    for (const cell of cells) {
      const rect = { x0: cell.u0, x1: cell.u1, z0: z + cell.v0, z1: z + cell.v1 };
      const x = (rect.x0 + rect.x1) / 2, zz = (rect.z0 + rect.z1) / 2;
      const top = terrainHeight(x, width, settings.slope);
      const hidden = x > width / 2 && zz > depth / 2;
      addBox("soil-" + tile, "terrain", rect, top - tileDepth, top - 20, 0, -settings.slope / 100, hidden);
      addBox("surface-" + tile++, "terrain", rect, top - 20, top, 1, -settings.slope / 100, hidden);
    }
  }
  // Undisturbed soil remains below the raft, never inside the basement.
  for (const [i, xa, xb] of [[0, footprint.x0, width / 2], [1, width / 2, footprint.x1]])
    for (const [j, za, zb] of [[0, footprint.z0, depth / 2], [1, depth / 2, footprint.z1]])
      addBox(`soil-bed-${i}-${j}`, "terrain", { x0: xa, x1: xb, z0: za, z1: zb }, minY - 2000, minY, 0, 0, i === 1 && j === 1);
  for(const [i,r] of yardCuts.entries())
    addBox(`soil-yard-${i}`,"terrain",r,Math.min(minY-2000,yardBase-1000),yardBase,0,0,
      (r.x0+r.x1)/2>width/2&&(r.z0+r.z1)/2>depth/2);
  return { ...house, parts, openings: house.walls.flatMap((w) => w.openings),
    settings: { ...settings }, footprint, groundElevation, minY, terrainMin, terrainMax,
    height: house.height + shift,
    patio:yard?.patio, livingPatio:yard?.livingPatio, apron:yard?.slabs,
  };
}
