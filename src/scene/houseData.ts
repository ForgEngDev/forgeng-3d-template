import {
  generateBuilding,
  PROFILE,
  FLOOR_HEIGHT,
  wallCells,
  type BuildingModel,
  type RoomGrid,
  type BuildingPart,
  type PartGroup,
  type PartKind,
  type Rect,
  type Vec3,
} from "./buildingData.ts";

export interface Storey {
  name: string;
  elevation: number;
  model: BuildingModel;
}
export interface HouseModel extends BuildingModel {
  storeys: Storey[];
  height: number;
  stairOpening: Rect;
  terrace: Rect;
  circulation: [string, string][];
}
export const GROUP_LABELS: Record<PartGroup, string> = {
  ground: "Prizemlje",
  middle: "Međuspratni okvir",
  upper: "Sprat",
  roof: "Gornji okvir / krov",
  terrace: "Terasa",
  stairs: "Stepenište",
  basement: "Podrum i silazno stepenište",
  foundation: "Temelj i sokla",
  terrain: "Tlo",
  attic: "Potkrovlje",
  atticDeck: "Pod potkrovlja",
  atticStairs: "Stepenice do potkrovlja",
  yard: "Staza i prizemna terasa",
};
export const DEFAULT_GROUPS: Record<PartGroup, boolean> = {
  ground: true,
  middle: true,
  upper: true,
  roof: true,
  terrace: true,
  stairs: true,
  basement: true,
  foundation: true,
  terrain: true,
  attic: true,
  atticDeck: true,
  atticStairs: true,
  yard: true,
};

/** P+1 with open stairs in the entrance circulation, one shared middle deck. */
export function generateHouse(presetId = "family", seed = 1, grid?:RoomGrid,livingBalcony=false,groundTerrace=false): HouseModel {
  const ground = generateBuilding(presetId, seed, "ground",grid,false,livingBalcony,groundTerrace);
  const upper = generateBuilding(presetId, (seed + 37) % 1000000, "upper",grid,livingBalcony,livingBalcony);
  const { width, depth, axesX, axesZ } = ground;
  const pitch = PROFILE.clearHeight,
    c = PROFILE.column;
  const floor = FLOOR_HEIGHT,
    middle = floor + pitch,
    roof = middle + pitch;
  const foyer = ground.rooms.find((r) => r.id === "foyer")!;
  // Two 950 mm flights, 100 mm well; 18 risers, 240 mm goings, 850 mm half landing.
  const startX = foyer.clear.x1 - 950;
  const run = 8 * 240,
    landing = 850,
    flight = 950,
    gap = 100;
  // Keep the outer flight flush with the facade's inner face, not in the
  // middle of the foyer. The facade beam also forms this edge of the opening.
  const z0 = foyer.clear.z1 - (2 * flight + gap);
  const hole: Rect = {
    x0: startX - run - landing,
    x1: startX,
    z0,
    z1: z0 + 2 * flight + gap,
  };
  if (
    hole.x0 - 100 < foyer.clear.x0 ||
    hole.z0 - 100 < foyer.clear.z0 ||
    hole.z1 > foyer.clear.z1
  )
    throw new Error("Stepenište ne staje u rezervisano polje.");
  const parts: BuildingPart[] = [];
  const rooms: BuildingModel["rooms"] = [],
    walls: BuildingModel["walls"] = [];
  const add = (
    id: string,
    kind: PartKind,
    size: Vec3,
    center: Vec3,
    group: PartGroup,
    variant = 0,
  ) => {
    if (size.some((n) => !Number.isFinite(n) || n <= 0))
      throw new Error("Neispravan element: " + id);
    parts.push({
      id,
      kind,
      size: size.map((n) => n / 1000) as Vec3,
      center: [
        (center[0] - width / 2) / 1000,
        center[1] / 1000,
        (center[2] - depth / 2) / 1000,
      ],
      group,
      variant,
    });
  };
  for (const [level, source] of [ground, upper].entries()) {
    const prefix = `L${level}:`;
    rooms.push(
      ...source.rooms.map((r) => ({
        ...r,
        id: prefix + r.id,
        name: `${level ? "S" : "P"} · ${r.name}`,
      })),
    );
    walls.push(
      ...source.walls.map((w) => ({
        ...w,
        id: prefix + w.id,
        rooms: w.rooms.map((id) => prefix + id),
        openings: w.openings.map((o) => ({
          ...o,
          id: prefix + o.id,
          wallId: prefix + o.wallId,
          connects: o.connects.map((id) =>
            id === "outside" ? (level ? "terrace" : "outside") : prefix + id,
          ),
        })),
      })),
    );
    for (const part of source.parts) {
      const base = part.id.includes("-base-");
      const top = part.id.includes("-top-");
      // The upper storey reuses the lower storey's upper frame and deck.
      if (level === 1 && base) continue;
      const group: PartGroup = top
        ? level
          ? "roof"
          : "middle"
        : level
          ? "upper"
          : "ground";
      const copy: BuildingPart = {
        ...part,
        id: prefix + part.id,
        center: [
          part.center[0],
          part.center[1] + (level * pitch) / 1000,
          part.center[2],
        ],
        group,
        wallId: part.wallId ? prefix + part.wallId : undefined,
        openingId: part.openingId ? prefix + part.openingId : undefined,
        kind:
          group === "middle" && part.kind === "ceiling" ? "floor" : part.kind,
        cutawayHidden: group === "middle" ? false : part.cutawayHidden,
      };
      if (group === "middle" && part.kind === "ceiling") {
        const px = part.center[0] * 1000 + width / 2,
          pz = part.center[2] * 1000 + depth / 2;
        const sx = part.size[0] * 1000,
          sz = part.size[2] * 1000;
        wallCells(px - sx / 2, px + sx / 2, sz, [
          {
            u0: hole.x0 - 100,
            u1: hole.x1 + 100,
            v0: hole.z0 - 100 - (pz - sz / 2),
            v1: hole.z1 + 100 - (pz - sz / 2),
          },
        ]).forEach((cell, i) =>
          add(
            `${copy.id}:${i}`,
            "floor",
            [cell.u1 - cell.u0, PROFILE.slab, cell.v1 - cell.v0],
            [
              (cell.u0 + cell.u1) / 2,
              middle - PROFILE.slab / 2,
              pz - sz / 2 + (cell.v0 + cell.v1) / 2,
            ],
            "middle",
          ),
        );
      } else parts.push(copy);
    }
  }
  // The stair opening has its own frame, entirely inside one structural bay.
  for (const [id, a, b] of [
    ["near", hole.x0 - 100, hole.x0],
    ["far", hole.x1, hole.x1 + 100],
  ] as const)
    add(
      `stair-trimmer-${id}`,
      "beam",
      [b - a, c, hole.z1 - hole.z0 + 100],
      [(a + b) / 2, middle - c / 2, (hole.z0 - 100 + hole.z1) / 2],
      "middle",
    );
  for (const [id, a, b] of [["left", hole.z0 - 100, hole.z0]] as const)
    add(
      `stair-trimmer-${id}`,
      "beam",
      [hole.x1 - hole.x0, c, b - a],
      [(hole.x0 + hole.x1) / 2, middle - c / 2, (a + b) / 2],
      "middle",
    );
  // Open treads carried by two stepped stringers; the space below remains open.
  const tread = 60,
    stringer = 60,
    flange = 70;
  for (let i = 0; i < 8; i++) {
    const h1 = Math.round((pitch * (i + 1)) / 18),
      h2 = Math.round((pitch * (i + 10)) / 18);
    add(
      `stair-out-${i}`,
      "stairs",
      [240, tread, flight],
      [startX - (i + 0.5) * 240, floor + h1 - tread / 2, z0 + flight / 2],
      "stairs",
    );
    add(
      `stair-return-${i}`,
      "stairs",
      [240, tread, flight],
      [
        startX - run + (i + 0.5) * 240,
        floor + h2 - tread / 2,
        z0 + flight + gap + flight / 2,
      ],
      "stairs",
    );
    for (const [leg, top, previous, x, z, direction] of [
      [
        "out",
        h1,
        i ? Math.round((pitch * i) / 18) : 0,
        startX - (i + 0.5) * 240,
        z0,
        -1,
      ],
      [
        "return",
        h2,
        Math.round((pitch * (i + 9)) / 18),
        startX - run + (i + 0.5) * 240,
        z0 + flight + gap,
        1,
      ],
    ] as const) {
      const bottom = Math.max(0, previous - tread - flange);
      const webTop = top - tread - flange;
      for (const [side, edge] of [
        z + stringer / 2,
        z + flight - stringer / 2,
      ].entries()) {
        add(
          `stair-stringer-${leg}-${i}-${side}-flange`,
          "stairs",
          [240, flange, stringer],
          [x, floor + top - tread - flange / 2, edge],
          "stairs",
          1,
        );
        add(
          `stair-stringer-${leg}-${i}-${side}-web`,
          "stairs",
          [stringer, webTop - bottom, stringer],
          [
            x - direction * (120 - stringer / 2),
            floor + (bottom + webTop) / 2,
            edge,
          ],
          "stairs",
          1,
        );
      }
    }
  }
  add(
    "stair-half-landing",
    "stairs",
    [landing, 120, hole.z1 - hole.z0],
    [
      startX - run - landing / 2,
      floor + pitch / 2 - 60,
      (hole.z0 + hole.z1) / 2,
    ],
    "stairs",
    1,
  );

  // Handrails follow both flights; posts bear on tread edges, keeping the centre clear.
  for(const leg of ['out','return'] as const) {
    const z=leg==='out'?z0+25:z0+2*flight+gap-25;
    const points=[0,4,7].map(i=>({x:leg==='out'?startX-(i+.5)*240:startX-run+(i+.5)*240,y:floor+Math.round(pitch*(i+(leg==='out'?1:10))/18)}));
    points.forEach((p,i)=>add(`handrail-${leg}-post-${i}`,'railing',[30,967.5,30],[p.x,p.y+967.5/2,z],'stairs'));
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],slope=(b.y-a.y)/(b.x-a.x),lo=Math.min(a.x,b.x)+15,hi=Math.max(a.x,b.x)-15,x=(lo+hi)/2;
      add(`handrail-${leg}-rail-${i}`,'railing',[hi-lo,35,35],[x,a.y+(x-a.x)*slope+950,z],'stairs');
      parts.at(-1)!.shearYx=slope;
    }
  }
  // Guardrails use shared posts and rails ending at post faces, never duplicate corner solids.
  const posts = new Set<string>();
  const guard = (
    id: string,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    base: number,
    group: PartGroup,
  ) => {
    const length = Math.hypot(bx - ax, bz - az),
      count = Math.ceil(length / 800);
    const dx = (bx - ax) / count,
      dz = (bz - az) / count,
      t = 40;
    for (let i = 0; i <= count; i++) {
      const x = ax + i * dx,
        z = az + i * dz,
        key = `${group}:${x}:${z}:${base}`;
      if (!posts.has(key)) {
        posts.add(key);
        add(
          `${id}-post-${i}`,
          "railing",
          [t, 1100, t],
          [x, base + 550, z],
          group,
        );
      }
      if (i < count)
        for (const y of [350, 700, 1075])
          add(
            `${id}-rail-${i}-${y}`,
            "railing",
            dx ? [Math.abs(dx) - t, 30, t] : [t, 30, Math.abs(dz) - t],
            [x + dx / 2, base + y, z + dz / 2],
            group,
            1,
          );
    }
  };
  guard('handrail-half-landing',hole.x0+25,hole.z0+25,hole.x0+25,hole.z1-25,floor+pitch/2,'stairs');
  guard(
    "stair-guard-left",
    hole.x0 - 50,
    hole.z0 - 50,
    hole.x1 + 50,
    hole.z0 - 50,
    middle,
    "upper",
  );
  guard(
    "stair-guard-far",
    hole.x0 - 50,
    hole.z0 - 50,
    hole.x0 - 50,
    hole.z1 - 30,
    middle,
    "upper",
  );
  // No duplicate railing or trimmer along the facade wall/beam.
  // Close only the lower-flight edge. The returning upper flight exits freely onto its landing.
  guard(
    "stair-guard-end",
    hole.x1 + 50,
    hole.z0 - 50,
    hole.x1 + 50,
    hole.z0 + flight,
    middle,
    "upper",
  );

  // The terrace extends the shared middle frame; no supports descend to ground.
  const tx = width + 2000,
    za = axesZ[1],
    zb = depth;
  for (const [i, z] of [za, zb].entries()) {
    add(
      `terrace-joint-1-${i}`,
      "joint",
      [c, c, c],
      [tx, middle - c / 2, z],
      "terrace",
    );
    add(
      `terrace-beam-x-1-${i}`,
      "beam",
      [2000 - c, c, c],
      [width + 1000, middle - c / 2, z],
      "terrace",
    );
  }
  add(
    "terrace-beam-z-1",
    "beam",
    [c, c, zb - za - c],
    [tx, middle - c / 2, (za + zb) / 2],
    "terrace",
  );
  add(
    "terrace-panel",
    "floor",
    [2000 - c, PROFILE.slab, zb - za - c],
    [width + 1000, middle - PROFILE.slab / 2, (za + zb) / 2],
    "terrace",
    0,
  );
  guard("terrace-back", width + c / 2 + 30, za, tx, za, middle, "terrace");
  guard("terrace-side", tx, za, tx, zb, middle, "terrace");
  guard("terrace-front", tx, zb, width + c / 2 + 30, zb, middle, "terrace");

  const upperStair = upper.rooms.find((r) => r.id === "foyer")!;
  upperStair.area -= ((hole.x1 - hole.x0) * (hole.z1 - hole.z0)) / 1e6;
  rooms.find((r) => r.id === "L1:foyer")!.area = upperStair.area;
  return {
    ...ground,
    rooms,
    walls,
    parts,
    openings: walls.flatMap((w) => w.openings),
    height: roof,
    stairOpening: hole,
    terrace: {
      x0: width + c / 2,
      x1: tx + c / 2,
      z0: za - c / 2,
      z1: zb + c / 2,
    },
    storeys: [
      { name: "Prizemlje", elevation: 0, model: ground },
      { name: "Sprat", elevation: pitch, model: upper },
    ],
    circulation: [["L0:foyer", "L1:foyer"]],
  };
}
