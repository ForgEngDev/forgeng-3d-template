/** Architectural data uses integer millimetres; only render transforms use metres. */
export type Vec3 = [number, number, number];
export type PartKind =
  | "column"
  | "beam"
  | "joint"
  | "wall"
  | "floor"
  | "ceiling"
  | "frame"
  | "stairs"
  | "railing"
  | "foundation"
  | "roofing"
  | "paving"
  | "terrain";
export type PartGroup =
  "ground" | "middle" | "upper" | "roof" | "terrace" | "stairs" | "basement" | "foundation" | "terrain" | "attic" | "atticDeck" | "atticStairs" | "yard";
export type ViewMode = "cutaway" | "complete" | "frame";
export type Axis = "x" | "z";
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export interface Room extends Rect {
  id: string;
  name: string;
  corridor: boolean;
  color: string;
  polygon?: [number,number][];
  clear: Rect;
  area: number; // Net floor area, subtracting column intrusions.
}
export interface Opening {
  id: string;
  wallId: string;
  type: "door" | "window" | "passage";
  offset: number;
  width: number;
  height: number;
  sill: number;
  connects: string[];
  fixed?: boolean;
  maxPaneWidth?: number; // mm per fixed glazing panel; defaults to 1500
  glazed?: boolean;
  mountOffset?: number; // signed mm from wall axis to the closed leaf centre
  baseY?: number; // finished floor in world metres
  level?: number;
}
export interface Wall {
  id: string;
  axis: Axis;
  at: number;
  start: number;
  end: number;
  thickness: number;
  exterior: boolean;
  curtain?: boolean;
  onFrame: boolean;
  rooms: string[];
  openings: Opening[];
}
export interface BuildingPart {
  id: string;
  kind: PartKind;
  size: Vec3;
  center: Vec3;
  variant: number;
  cutawayHidden?: boolean;
  wallId?: string;
  openingId?: string;
  group?: PartGroup;
  /** Terrain slope dy/dx; cube faces remain a continuous plane across tiles. */
  shearYx?: number;
  soilSectionHidden?: boolean;
  slopeXZ?: [number,number]; // World-space dy/dx and dy/dz for graded approach triangles.
  terrainSlope?: number; // World-space downhill X gradient on affine terrain triangles.
  level?: number;
  basis?: [number,number,number,number]; // XZ affine triangle basis in metres
  yaw?: number;
  tint?: string;
  roofFinish?: 'membrane' | 'flashing';
  shape?: "gable" | "ramp" | "rampReverse" | "hexRing" | "hexSolid" | "hexTaper" | "triFloor" | "roundColumn" | "dome" | "arch" | "vault" | 'pipeHorizontal' | 'pipeElbowUp' | 'pipeElbowDown';
}
export interface BuildingModel {
  presetId: string;
  seed: number;
  width: number;
  depth: number;
  axesX: number[];
  axesZ: number[];
  rooms: Room[];
  walls: Wall[];
  openings: Opening[];
  parts: BuildingPart[];
}
// One frame width keeps columns, beams and exterior infill flush on both faces.
const FRAME_WIDTH = 350;
export const PROFILE = {
  id: "concrete-frame",
  name: "Betonski skelet",
  module: 100,
  column: FRAME_WIDTH,
  beamWidth: FRAME_WIDTH,
  beamDepth: FRAME_WIDTH,
  // Infill and frame share both the finished floor and the ceiling soffit.
  slab: FRAME_WIDTH,
  clearHeight: 3000,
  exteriorWall: FRAME_WIDTH,
  partition: 150,
  doorWidth: 1000,
  doorHeight: 2150,
  frame: 50,
} as const;
// Every wall ends at the beam soffit, including partitions off the beam grid.
export const WALL_HEIGHT = PROFILE.clearHeight - PROFILE.beamDepth;
export const FLOOR_HEIGHT = PROFILE.beamDepth;
export const PRESETS = [
  {
    id: "compact",
    name: "Kompaktan",
    spansX: [4200, 4800],
    spansZ: [3300, 3900],
    corridor: 1400,
    splitBack: [2800, 3200],
  },
  {
    id: "family",
    name: "Porodični",
    spansX: [4800, 6000],
    spansZ: [3600, 4800],
    corridor: 1500,
    splitBack: [3600, 3200],
  },
  {
    id: "large",
    name: "Prostran",
    spansX: [5400, 6600],
    spansZ: [4200, 5400],
    corridor: 1600,
    splitBack: [3900, 3400],
  },
] as const;
export const KINDS: PartKind[] = [
  "column",
  "beam",
  "joint",
  "wall",
  "floor",
  "ceiling",
  "frame",
  "stairs",
  "railing",
  "foundation",
  "roofing",
  "paving",
  "terrain",
];
export const PALETTE: Record<PartKind, [string, string]> = {
  column: ["#7796a5", "#7796a5"],
  beam: ["#527f93", "#719eac"],
  joint: ["#d7b56d", "#d7b56d"],
  wall: ["#adc6b5", "#c2d1ba"],
  floor: ["#6c8190", "#6c8190"],
  ceiling: ["#b8acc8", "#b8acc8"],
  frame: ["#d8ad71", "#73adb9"],
  stairs: ["#d3b894", "#bba17f"],
  railing: ["#6f929a", "#d7b56d"],
  foundation: ["#8b8b85", "#a4a59b"],
  roofing: ["#826e68", "#9c8376"],
  paving: ["#c1b9a5", "#b0aa98"],
  terrain: ["#796858", "#718971"],
};
export const DEFAULT_LAYERS: Record<PartKind, boolean> = {
  column: true,
  beam: true,
  joint: true,
  wall: true,
  floor: true,
  ceiling: true,
  frame: true,
  stairs: true,
  railing: true,
  foundation: true,
  roofing: true,
  paving: true,
  terrain: true,
};
interface CutRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const axes = (spans: readonly number[]) => spans.reduce<number[]>((a,v)=>[...a,a.at(-1)!+v],[0]);
const positiveOverlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.min(a1, b1) - Math.max(a0, b0) > 0.01;

/** Split an orthogonal wall into disjoint boxes around openings and structure.
 * Merge adjacent cells, retaining true reveals and holes, not painted rectangles.
 */
export function wallCells(
  start: number,
  end: number,
  height: number,
  cuts: CutRect[],
): CutRect[] {
  const clipped = cuts
    .map((c) => ({
      u0: Math.max(start, c.u0),
      u1: Math.min(end, c.u1),
      v0: Math.max(0, c.v0),
      v1: Math.min(height, c.v1),
    }))
    .filter((c) => c.u1 > c.u0 && c.v1 > c.v0);
  const us = [
    ...new Set([start, end, ...clipped.flatMap((c) => [c.u0, c.u1])]),
  ].sort((a, b) => a - b);
  const vs = [
    ...new Set([0, height, ...clipped.flatMap((c) => [c.v0, c.v1])]),
  ].sort((a, b) => a - b);
  const result: CutRect[] = [];
  for (let row = 0; row < vs.length - 1; row++) {
    const v0 = vs[row],
      v1 = vs[row + 1],
      v = (v0 + v1) / 2;
    let run: number | null = null;
    for (let col = 0; col < us.length; col++) {
      const u = col < us.length - 1 ? (us[col] + us[col + 1]) / 2 : NaN;
      const solid =
        col < us.length - 1 &&
        !clipped.some((c) => u > c.u0 && u < c.u1 && v > c.v0 && v < c.v1);
      if (solid && run === null) run = us[col];
      if (!solid && run !== null) {
        const previous = result.find(
          (c) => c.u0 === run && c.u1 === us[col] && c.v1 === v0,
        );
        if (previous) previous.v1 = v1;
        else result.push({ u0: run, u1: us[col], v0, v1 });
        run = null;
      }
    }
  }
  return result;
}

export interface RoomGrid {columns:number;rows:number;seed:number}

export function generateBuilding(
  presetId = "family",
  seed = 1,
  layout: "single" | "ground" | "upper" | "basement" = "single",
  grid?: RoomGrid,
  livingBalcony = false,
  domesticPlan = false,
  groundTerrace = false,
): BuildingModel {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) throw new Error("Nepoznat raspored: " + presetId);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 999999)
    throw new Error("Varijanta mora biti ceo broj 0–999999.");
  let randomState = seed >>> 0;
  const jitter = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return ((randomState % 5) - 2) * PROFILE.module;
  };
  const roomScale=(["compact","family","large"].indexOf(presetId)-1)*300;
  const variation=(i:number)=>((Math.imul((grid?.seed??seed)+i*101+17,2654435761)>>>16)%5)*150;
  const spansX=grid?[...Array.from({length:grid.columns},(_,i)=>3600+roomScale+variation(i)),5100]:[...preset.spansX];
  const spansZ=grid?Array.from({length:grid.rows/2},(_,i)=>[3600+roomScale+variation(i+20),1500,3900+roomScale+variation(i+30)]).flat():[...preset.spansZ];
  const width = sum(spansX),depth = sum(spansZ);
  const axesX = axes(spansX),axesZ = axes(spansZ);
  const onFrame = (axis: Axis, at: number) =>
    (axis === "x" ? axesZ : axesX).includes(at);
  const wallThickness = (axis: Axis, at: number) =>
    onFrame(axis, at) ? PROFILE.beamWidth : PROFILE.partition;
  const hallBack = axesZ[1],
    hallFront = hallBack + preset.corridor + (domesticPlan ? 200 : 0);
  const backA = preset.splitBack[0] + jitter();
  const backB = backA + preset.splitBack[1] + jitter();
  // This partition deliberately does not follow the column grid.
  const frontSplit = layout === "single" ? axesX[1] + 700 + jitter() : axesX[1];
  const rooms: Room[] = [];
  function room(
    id: string,
    name: string,
    color: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    corridor = false,
  ) {
    const clear = {
      x0: x0 + wallThickness("z", x0) / 2,
      x1: x1 - wallThickness("z", x1) / 2,
      z0: z0 + (id === "foyer" ? 0 : wallThickness("x", z0) / 2),
      z1: z1 - wallThickness("x", z1) / 2,
    };
    let areaMM = (clear.x1 - clear.x0) * (clear.z1 - clear.z0);
    // The hall opens into the foyer across the full clear structural bay.
    if (!grid && layout !== "single" && id === "hall")
      areaMM += (PROFILE.partition / 2) * (width - frontSplit - PROFILE.column);
    for (const cx of axesX)
      for (const cz of axesZ) {
        const dx = Math.max(
          0,
          Math.min(clear.x1, cx + PROFILE.column / 2) -
            Math.max(clear.x0, cx - PROFILE.column / 2),
        );
        const dz = Math.max(
          0,
          Math.min(clear.z1, cz + PROFILE.column / 2) -
            Math.max(clear.z0, cz - PROFILE.column / 2),
        );
        areaMM -= dx * dz;
      }
    rooms.push({
      id,
      name,
      color,
      x0,
      x1,
      z0,
      z1,
      corridor,
      clear,
      area: areaMM / 1e6,
    });
  }
  if(grid) {
    for(let row=0;row<grid.rows;row++)for(let col=0;col<grid.columns;col++) {
      const band=Math.floor(row/2)*3+(row%2?2:0),living=row===grid.rows-1&&col===0;
      const service=row>0&&row<grid.rows-1&&col>0&&col<grid.columns-1;
      const bathroom=col===1&&row===0||service&&(col+row)%3===0;
      const id=living?"living":bathroom?`bathroom-${col}-${row}`:`bedroom-${col}-${row}`;
      room(id,living?(layout==="upper"?"Dnevni boravak sprata":"Dnevni boravak i trpezarija"):bathroom?"Kupatilo / garderoba":service?"Radna / hobi soba":`Spavaća soba ${row*grid.columns+col+1}`,living?"#baab91":bathroom?"#8cb7ae":"#779cac",axesX[col],axesX[col+1],axesZ[band],axesZ[band+1]);
    }
    const coreX=axesX[grid.columns],foyerZ=axesZ.at(-2)!;
    for(let i=0;i<grid.rows/2;i++)room(i?`hall-${i}`:"hall","Hodnik", "#bcaa85",0,coreX,axesZ[i*3+1],axesZ[i*3+2],true);
    room("hall-link","Galerijski hodnik", "#bcaa85",coreX,width,0,foyerZ,true);
    room("foyer",layout==="ground"?"Ulazni hol":"Stepenišni hol","#8ca3b9",coreX,width,foyerZ,depth,true);
  }else if(domesticPlan&&layout!=='single') {
    // A short circulation spine serves the stair core and both rear rooms.
    // Keep the exterior frame; give the entire left bay to the main room.
    const bathEnd=frontSplit+1800+Math.max(0,roomScale);
    room('living',layout==='upper'?'Glavna spavaća':'Dnevna + kuhinja','#baab91',0,frontSplit,0,depth);
    room('bathroom','Kupatilo','#8cb7ae',frontSplit,bathEnd,0,hallBack);
    room('study',layout==='upper'?'Spavaća soba':'Radna / gostinska soba','#779cac',bathEnd,width,0,hallBack);
    room('hall','Hodnik','#bcaa85',frontSplit,width,hallBack,hallFront,true);
    room('foyer',layout==='ground'?'Ulazni hol':'Spratni hol','#8ca3b9',frontSplit,width,hallFront,depth,true);
  }else {
  room("bedroom-1", "Spavaća 1", "#779cac", 0, backA, 0, hallBack);
  room("bathroom", "Kupatilo", "#8cb7ae", backA, backB, 0, hallBack);
  room("study", "Radna soba", "#a49ebd", backB, width, 0, hallBack);
  room("hall", "Hodnik", "#bcaa85", 0, width, hallBack, hallFront, true);
  room(
    "living",
    layout === "upper" ? "Glavna spavaća" : "Dnevna + kuhinja",
    "#baab91",
    0,
    frontSplit,
    hallFront,
    depth,
  );
  room(
    layout === "single" ? "bedroom-2" : "foyer",
    layout === "single"
      ? "Spavaća 2"
      : layout === "ground"
        ? "Ulazni hol"
        : "Spratni hol",
    "#8ca3b9",
    frontSplit,
    width,
    hallFront,
    depth,
  );

  }

  // Canonical, deduplicated boundaries: neighbouring rooms own the same wall.
  const edges: {
    axis: Axis;
    at: number;
    start: number;
    end: number;
    room: string;
  }[] = [];
  for (const r of rooms) {
    edges.push(
      { axis: "x", at: r.z0, start: r.x0, end: r.x1, room: r.id },
      { axis: "x", at: r.z1, start: r.x0, end: r.x1, room: r.id },
      { axis: "z", at: r.x0, start: r.z0, end: r.z1, room: r.id },
      { axis: "z", at: r.x1, start: r.z0, end: r.z1, room: r.id },
    );
  }
  const walls: Wall[] = [];
  for (const key of new Set(edges.map((e) => e.axis + ":" + e.at))) {
    const group = edges.filter((e) => e.axis + ":" + e.at === key);
    const stops = [...new Set(group.flatMap((e) => [e.start, e.end]))].sort(
      (a, b) => a - b,
    );
    for (let i = 0; i < stops.length - 1; i++) {
      const mid = (stops[i] + stops[i + 1]) / 2;
      const owners = group
        .filter((e) => mid > e.start && mid < e.end)
        .map((e) => e.room)
        .sort();
      if (!owners.length) continue;
      if (owners.length > 2)
        throw new Error("Više od dve prostorije dele istu granicu.");
      const { axis, at } = group[0],
        exterior = owners.length === 1;
      walls.push({
        id: key + ":" + stops[i] + ":" + stops[i + 1],
        axis,
        at,
        start: stops[i],
        end: stops[i + 1],
        thickness: wallThickness(axis, at),
        exterior,
        onFrame: onFrame(axis, at),
        rooms: owners,
        openings: [],
      });
    }
  }
  const parts: BuildingPart[] = [];
  const add = (
    id: string,
    kind: PartKind,
    sizeMM: Vec3,
    centerMM: Vec3,
    variant = 0,
    hidden = false,
    wallId?: string,
    openingId?: string,
  ) => {
    if (sizeMM.some((n) => n <= 0 || !Number.isFinite(n)))
      throw new Error("Neispravna dimenzija elementa " + id);
    parts.push({
      id,
      kind,
      size: sizeMM.map((n) => n / 1000) as Vec3,
      center: [
        (centerMM[0] - width / 2) / 1000,
        centerMM[1] / 1000,
        (centerMM[2] - depth / 2) / 1000,
      ],
      variant,
      cutawayHidden: hidden,
      wallId,
      openingId,
    });
  };
  const floorY = FLOOR_HEIGHT,
    topY = floorY + PROFILE.clearHeight,
    c = PROFILE.column;
  // Panels fill the clear bays; they never cover or intersect the frame.
  for (let ix = 0; ix < axesX.length - 1; ix++)
    for (let iz = 0; iz < axesZ.length - 1; iz++)
      for (const level of ["base", "top"] as const) {
        const surfaceY = level === "base" ? floorY : topY;
        add(
          `panel-${level}-${ix}-${iz}`,
          level === "base" ? "floor" : "ceiling",
          [
            axesX[ix + 1] - axesX[ix] - c,
            PROFILE.slab,
            axesZ[iz + 1] - axesZ[iz] - c,
          ],
          [
            (axesX[ix] + axesX[ix + 1]) / 2,
            surfaceY - PROFILE.slab / 2,
            (axesZ[iz] + axesZ[iz + 1]) / 2,
          ],
          0,
          level === "top",
        );
      }
  for (let ix = 0; ix < axesX.length; ix++)
    for (let iz = 0; iz < axesZ.length; iz++) {
      add(
        "column-" + ix + "-" + iz,
        "column",
        [c, WALL_HEIGHT, c],
        [axesX[ix], floorY + WALL_HEIGHT / 2, axesZ[iz]],
      );
      for (const level of ["base", "top"] as const) {
        const beamY = (level === "base" ? floorY : topY) - c / 2;
        add(
          `joint-${level}-${ix}-${iz}`,
          "joint",
          [c, c, c],
          [axesX[ix], beamY, axesZ[iz]],
        );
        if (ix < axesX.length - 1)
          add(
            `beam-${level}-x-${ix}-${iz}`,
            "beam",
            [
              axesX[ix + 1] - axesX[ix] - c,
              PROFILE.beamDepth,
              PROFILE.beamWidth,
            ],
            [(axesX[ix + 1] + axesX[ix]) / 2, beamY, axesZ[iz]],
            (ix + iz) % 2,
          );
        if (iz < axesZ.length - 1)
          add(
            `beam-${level}-z-${ix}-${iz}`,
            "beam",
            [
              PROFILE.beamWidth,
              PROFILE.beamDepth,
              axesZ[iz + 1] - axesZ[iz] - c,
            ],
            [axesX[ix], beamY, (axesZ[iz + 1] + axesZ[iz]) / 2],
            (ix + iz) % 2,
          );
      }
    }
  // Project structural solids into the local plane of each wall.
  const structureCuts = (wall: Wall): CutRect[] =>
    parts
      .filter((p) => p.kind === "column" || p.kind === "beam")
      .flatMap((p) => {
        const center: Vec3 = [
          p.center[0] * 1000 + width / 2,
          p.center[1] * 1000,
          p.center[2] * 1000 + depth / 2,
        ];
        const half = p.size.map((n) => n * 500);
        const along = wall.axis === "x" ? 0 : 2,
          perpendicular = wall.axis === "x" ? 2 : 0;
        if (
          !positiveOverlap(
            center[perpendicular] - half[perpendicular],
            center[perpendicular] + half[perpendicular],
            wall.at - wall.thickness / 2,
            wall.at + wall.thickness / 2,
          )
        )
          return [];
        return [
          {
            u0: Math.round(center[along] - half[along]),
            u1: Math.round(center[along] + half[along]),
            v0: Math.round(center[1] - half[1] - floorY),
            v1: Math.round(center[1] + half[1] - floorY),
          },
        ];
      });
  function addOpening(
    wall: Wall,
    type: "door" | "window",
    requestedWidth: number,
    height: number,
    sill: number,
  ) {
    if (sill < 0 || sill + height > WALL_HEIGHT)
      throw new Error("Otvor prelazi visinu zida " + wall.id);
    const blocks = structureCuts(wall).filter((cut) =>
      positiveOverlap(cut.v0, cut.v1, sill, sill + height),
    );
    let free = [{ start: wall.start + 100, end: wall.end - 100 }];
    for (const cut of blocks)
      free = free.flatMap((segment) => {
        if (
          !positiveOverlap(segment.start, segment.end, cut.u0 - 50, cut.u1 + 50)
        )
          return [segment];
        return [
          { start: segment.start, end: Math.min(segment.end, cut.u0 - 50) },
          { start: Math.max(segment.start, cut.u1 + 50), end: segment.end },
        ].filter((s) => s.end > s.start);
      });
    const best = free.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    if (
      !best ||
      best.end - best.start < (type === "door" ? PROFILE.doorWidth : 600)
    )
      throw new Error("Nema mesta za otvor u zidu " + wall.id);
    const openingWidth = Math.min(
      requestedWidth,
      Math.floor((best.end - best.start) / 100) * 100,
    );
    const offset =
      Math.round((best.start + best.end - openingWidth) / 2 / 50) * 50;
    if (offset < best.start || offset + openingWidth > best.end)
      throw new Error("Otvor izlazi iz slobodnog segmenta.");
    wall.openings.push({
      id: type + "-" + wall.id,
      wallId: wall.id,
      type,
      offset,
      width: openingWidth,
      height,
      sill,
      connects:
        type === "door"
          ? [...wall.rooms, ...(wall.exterior ? ["outside"] : [])]
          : [],
    });
  }
  for (const wall of walls) {
    const hasHall=wall.rooms.some(id=>id==="hall"||grid&&id.startsWith("hall-"));
    if (!wall.exterior && hasHall) {
      if (wall.rooms.includes("foyer")||grid&&wall.rooms.every(id=>id.startsWith("hall")))
        wall.openings.push({
          id: "passage-" + wall.id,
          wallId: wall.id,
          type: "passage",
          offset: wall.start + PROFILE.column / 2,
          width: wall.end - wall.start - PROFILE.column,
          height: WALL_HEIGHT,
          sill: 0,
          connects: [...wall.rooms],
        });
      else addOpening(wall, "door", PROFILE.doorWidth, PROFILE.doorHeight, 0);
    }
    // Underground shell stays closed; access is through the internal stair.
    if (layout === "basement") continue;
    if (
      wall.exterior &&
      hasHall &&
      (layout!=="upper"||(!grid&&!livingBalcony)) &&
      wall.axis === "z" &&
      wall.at === width
    )
      addOpening(wall, "door", domesticPlan || grid ? 1400 : PROFILE.doorWidth, 2300, 0);
    if (wall.exterior && (wall.axis === "x"||grid) && !hasHall) {
      if(((grid||livingBalcony)&&layout==="upper"||groundTerrace&&layout==="ground")&&wall.axis==="x"&&wall.at===depth&&wall.rooms.includes("living")) {
        addOpening(wall,"door",2400,2300,0);wall.openings.at(-1)!.glazed=true;continue;
      }
      const bathroom = wall.rooms.some(id=>id.startsWith("bathroom"));
      const stairWindow=wall.axis==='x'&&wall.at===depth&&wall.rooms.includes('foyer');
      addOpening(
        wall,
        "window",
        bathroom || stairWindow ? 800 : 1600,
        bathroom ? 700 : 1200,
        bathroom ? 1600 : 1100,
      );
      // The last 950 mm of the foyer is the clear landing, beside the flights.
      if(stairWindow)wall.openings.at(-1)!.offset=width-PROFILE.column/2-100-800;
    }
  }
  for (const wall of walls) {
    // The exterior shell owns every facade/partition junction. Within each
    // class, x walls own corners and T-junctions; z walls stop at their faces.
    let start = wall.start,
      end = wall.end;
    if (wall.axis === "x") {
      const inset = ((wall.exterior ? -1 : 1) * PROFILE.exteriorWall) / 2;
      if (start === 0) start += inset;
      if (end === width) end -= inset;
    } else {
      const atStart = walls.filter(
        (w) =>
          w.axis === "x" &&
          (!wall.exterior || w.exterior) &&
          w.at === start &&
          wall.at >= w.start &&
          wall.at <= w.end,
      );
      const atEnd = walls.filter(
        (w) =>
          w.axis === "x" &&
          (!wall.exterior || w.exterior) &&
          w.at === end &&
          wall.at >= w.start &&
          wall.at <= w.end,
      );
      start += Math.max(0, ...atStart.map((w) => w.thickness / 2));
      end -= Math.max(0, ...atEnd.map((w) => w.thickness / 2));
    }
    const hidden =
      wall.exterior &&
      (wall.axis === "x" ? wall.at === depth : wall.at === width);
    const localBox = (
      id: string,
      kind: PartKind,
      u0: number,
      u1: number,
      v0: number,
      v1: number,
      thickness: number,
      variant: number,
      openingId?: string,
    ) => {
      const along = (u0 + u1) / 2,
        y = floorY + (v0 + v1) / 2;
      add(
        id,
        kind,
        wall.axis === "x"
          ? [u1 - u0, v1 - v0, thickness]
          : [thickness, v1 - v0, u1 - u0],
        wall.axis === "x" ? [along, y, wall.at] : [wall.at, y, along],
        variant,
        hidden,
        wall.id,
        openingId,
      );
    };
    const cuts = [
      ...structureCuts(wall),
      ...wall.openings.map((o) => ({
        u0: o.offset,
        u1: o.offset + o.width,
        v0: o.sill,
        v1: o.sill + o.height,
      })),
    ];
    wallCells(start, end, WALL_HEIGHT, cuts).forEach((cell, i) => {
      localBox(
        wall.id + "-solid-" + i,
        "wall",
        cell.u0,
        cell.u1,
        cell.v0,
        cell.v1,
        wall.thickness,
        wall.exterior ? 0 : 1,
      );
    });
    for (const opening of wall.openings) {
      if (opening.type === "passage") continue; // Open circulation: no door leaf, jambs or header.
      const u = opening.offset,
        v = opening.sill,
        w = opening.width,
        h = opening.height,
        t = PROFILE.frame;
      const variant = opening.type === "window" ? 1 : 0;
      // Frames sit wholly inside the rough opening. Doors have no bottom sill.
      localBox(
        opening.id + "-left",
        "frame",
        u,
        u + t,
        v,
        v + h,
        wall.thickness,
        variant,
        opening.id,
      );
      localBox(
        opening.id + "-right",
        "frame",
        u + w - t,
        u + w,
        v,
        v + h,
        wall.thickness,
        variant,
        opening.id,
      );
      localBox(
        opening.id + "-top",
        "frame",
        u + t,
        u + w - t,
        v + h - t,
        v + h,
        wall.thickness,
        variant,
        opening.id,
      );
      if (opening.type === "window")
        localBox(
          opening.id + "-sill",
          "frame",
          u + t,
          u + w - t,
          v,
          v + t,
          wall.thickness,
          variant,
          opening.id,
        );
    }
  }
  return {
    presetId,
    seed,
    width,
    depth,
    axesX,
    axesZ,
    rooms,
    walls,
    parts,
    openings: walls.flatMap((w) => w.openings),
  };
}

export function isPartVisible(
  part: BuildingPart,
  mode: ViewMode,
  layers: Record<PartKind, boolean>,
): boolean {
  return (
    layers[part.kind] &&
    (mode !== "frame" ||
      part.kind === "beam" ||
      part.kind === "column" ||
      part.kind === "joint") &&
    (mode !== "cutaway" || !part.cutawayHidden)
  );
}
export function partMatrix(
  part: BuildingPart,
  separation: number,
): Float32Array {
  const [sx, sy, sz] = part.size,
    [x, y, z] = part.center;
  const c=Math.cos(part.yaw??0),s=Math.sin(part.yaw??0);
  return new Float32Array([
    part.basis?.[0] ?? sx*c,
    part.slopeXZ ? part.slopeXZ[0]*(part.basis?.[0]??sx*c)+part.slopeXZ[1]*(part.basis?.[1]??sx*s) : part.terrainSlope!==undefined ? -part.terrainSlope*(part.basis?.[0]??sx*c) : (part.shearYx ?? 0) * sx,
    part.basis?.[1] ?? sx*s,
    0,
    0,
    sy,
    0,
    0,
    part.basis?.[2] ?? -sz*s,
    part.slopeXZ ? part.slopeXZ[0]*(part.basis?.[2]??-sz*s)+part.slopeXZ[1]*(part.basis?.[3]??sz*c) : part.terrainSlope!==undefined ? -part.terrainSlope*(part.basis?.[2]??-sz*s) : 0,
    part.basis?.[3] ?? sz*c,
    0,
    x * (1 + separation),
    y * (1 + separation),
    z * (1 + separation),
    1,
  ]);
}
