import { ruralAlignment } from "./ruralAlignment.ts";
import type { XZ, V3, Road, Earthwork } from "./contracts.ts";
import { WEST, EAST, NORTH, SOUTH, Terrain } from "./terrain.ts";
import { distance, grade, mix, seedOf, noise, random } from "./math.ts";

export function selectSettlement(terrain: Terrain): XZ {
  let best: XZ | null = null,
    score = Infinity;
  for (let z = -12; z <= 12; z += 12)
    for (let x = 0; x <= 36; x += 12) {
      let s = 0,
        valid = true;
      for (let dz = -80; dz <= 80; dz += 16)
        for (let dx = -56; dx <= 56; dx += 16) {
          const p = terrain.sample(x + dx, z + dz);
          if (p.height < terrain.settings.water + 1.6) valid = false;
          s += p.slope * p.slope * 12 + Math.max(0, p.slope - 0.2) * 20;
        }
      s += noise(x / 35, z / 35, seedOf(terrain.settings.seed, "roads")) * 0.08;
      if (valid && s < score) {
        score = s;
        best = [x, z];
      }
    }
  if (!best)
    throw Error(
      "Nema dovoljno suvog i upotrebljivog tla. Smanjite vodu ili reljef.",
    );
  return best;
}
/** Coordinates at three cross streets/stations. Both streets and land ownership use these lines. */
export interface StreetStation {
  z: number;
  main: number;
  lane: number;
}
export interface StreetPlan {
  stations: StreetStation[];
  roads: Road[];
}

function profile(
  terrain: Terrain,
  id: string,
  from: string,
  to: string,
  a: XZ,
  b: XZ,
  width: number,
): Road | undefined {
  const steps = Math.ceil(distance(a, b) / 4);
  const points: V3[] = [];
  const span = distance(a, b) / steps;
  const delta = terrain.settings.maxRoadGrade * 0.88 * span;
  const endHeight = terrain.base(...b);
  let maxGrade = 0;
  for (let i = 0; i <= steps; i++) {
    const x = mix(a[0], b[0], i / steps),
      z = mix(a[1], b[1], i / steps);
    const natural = terrain.base(x, z);
    if (
      x < WEST + width / 2 || x > EAST - width / 2 ||
      (z < NORTH - .000001 || z > SOUTH + .000001) ||
      natural <= terrain.settings.water + 1.1
    )
      return;
    // A level last span meets the level start of the next street at the junction.
    let h = natural;
    if (i) {
      const previous = points[i - 1][1],
        reach = Math.max(0, steps - i - 1) * delta;
      const stepLimit = i === 1 || i === steps ? 0 : delta;
      const low = Math.max(previous - stepLimit, endHeight - reach);
      const high = Math.min(previous + stepLimit, endHeight + reach);
      if (low > high + 1e-6) return;
      h = Math.max(low, Math.min(high, natural));
    }
    if (
      Math.abs(h - natural) > terrain.settings.maxEarthwork ||
      h <= terrain.settings.water + 1
    )
      return;
    points.push([x, h, z]);
    if (i) maxGrade = Math.max(maxGrade, grade(points[i - 1], points[i]));
  }
  return { id, from, to, width, points, maxGrade };
}

export function planStreets(terrain: Terrain, [x, z]: XZ): StreetPlan {
  const rng = random(seedOf(terrain.settings.seed, "roads/alignments"));
  const halfLength = Math.max(
    55,
    Math.ceil(terrain.settings.density / 3) * 17.5,
  );
  let best: StreetPlan | undefined,
    lowestCost = Infinity;
  for (let attempt = 0; attempt < 12; attempt++) {
    const drift = 5 + rng() * 10,
      bend = (rng() - 0.5) * 19;
    const stations = [-1, 0, 1].map((k) => {
      const main = x - 19 + drift * k + (1 - Math.abs(k)) * bend;
      return {
        z: z + k * halfLength,
        main,
        lane: main + 86 + (rng() - 0.5) * 10,
      };
    });
    const roads: Road[] = [];
    const add = (
      id: string,
      from: string,
      to: string,
      a: XZ,
      b: XZ,
      width: number,
    ) => {
      const road = profile(terrain, id, from, to, a, b, width);
      if (road) roads.push(road);
    };
    const point = (i: number, street: "main" | "lane"): XZ => [
      stations[i][street],
      stations[i].z,
    ];
    for (const street of ["main", "lane"] as const) {
      for (let i = 0; i < 2; i++)
        add(
          street + "-" + i,
          street + i,
          street + (i + 1),
          point(i, street),
          point(i + 1, street),
          street === "main" ? 6 : 4.5,
        );
    }
    for (const i of [0, 2]) {
      add(
        "cross-" + i,
        "main" + i,
        "lane" + i,
        point(i, "main"),
        point(i, "lane"),
        4.5,
      );
      const a = point(i, "main"),
        b = point(1, "main");
      const extension = i === 0 ? a[1] + 128 : 128 - a[1];
      if (extension < 6) continue;
      add(
        "approach-" + i,
        "main" + i,
        "approach" + i,
        a,
        [
          a[0] + ((a[0] - b[0]) * extension) / halfLength,
          a[1] + (i === 0 ? -extension : extension),
        ],
        6,
      );
    }
    if (roads.length !== 8) continue;
    const cost = roads.reduce((sum, r) => sum + r.maxGrade * r.maxGrade, 0);
    if (cost < lowestCost) {
      best = { stations, roads };
      lowestCost = cost;
    }
  }
  if (!best)
    throw Error("Naselje nema suvu i prohodnu trasu pri zadatom nagibu.");
  // Preserve the original neighbourhood alignment. Continue its dry approaches
  // across the added countryside after choosing the streets inside the quarter.
  for (const road of best.roads.filter(r => r.id.startsWith("approach"))) {
    const start=road.points.at(-1)!,previous=road.points.at(-2)!;
    const dx=start[0]-previous[0],dz=start[2]-previous[2],len=Math.hypot(dx,dz),sign=Math.sign(dz);
    let bestTail:ReturnType<typeof ruralAlignment>;
    for(const x of [start[0],start[0]+36,start[0]+84,start[0]-24]){
      if(bestTail && x===start[0]-24)break;
      // The coastal road serves the settled part of the island.
        const z=sign*1024;
      const tail=ruralAlignment({
        start:{point:start,direction:[dx/len,dz/len]},
        end:{point:[x,terrain.base(x,z),z],direction:[0,sign]},
        ground:(x,z)=>terrain.base(x,z),water:terrain.settings.water,limit:terrain.settings.maxRoadGrade,
        allowed:(_x,z)=>sign*z>=sign*start[2]-.001
      });
      if(tail && (!bestTail || tail.cost<bestTail.cost))bestTail=tail;
    }
    if(!bestTail){
      // Find the inland tip of the intervening bay. A single straight search
      // corridor cannot reach both its head and the far stretch of coast.
      let tipX=WEST,tipZ=0;
      const ground=(x:number,z:number)=>terrain.base(x,z);
      const options={ground,water:terrain.settings.water,limit:terrain.settings.maxRoadGrade,
        allowed:(_x:number,z:number)=>sign*z>=sign*start[2]-.001};
      for(let offset=224;offset<=940;offset+=32){
        const z=sign*offset;
        let x=WEST+24;
        while(x<650 && ground(x,z)<options.water+2)x+=8;
        if(x>tipX){tipX=x;tipZ=z;}
      }
      const northSouth:XZ=[0,sign];
      for(const setback of [44,88,144]){
        const x=tipX+setback,point:V3=[x,ground(x,tipZ),tipZ];
        const bend={point,direction:northSouth};
        const first=ruralAlignment({...options,start:{point:start,direction:[dx/len,dz/len]},end:bend});
        if(!first)continue;
        for(const endX of [40,120,200,280,360,450]){
          const endZ=sign*1024;
          const last=ruralAlignment({...options,start:bend,end:{point:[endX,ground(endX,endZ),endZ],direction:northSouth}});
          if(!last)continue;
          bestTail={points:[...first.points,...last.points.slice(1)],cost:first.cost+last.cost,maxGrade:Math.max(first.maxGrade,last.maxGrade)};
          break;
        }
        if(bestTail)break;
      }
    }
    if(bestTail){
      road.points.push(...bestTail.points.slice(1));
      road.maxGrade=Math.max(road.maxGrade,bestTail.maxGrade);
    }
  }
  return best;
}

export function roadEarthworks(roads:Road[]):Earthwork[] {
  return roads.flatMap(road=>{
    const formation=(points:V3[],rural:boolean):Earthwork=>({
      id:road.id,kind:"road",points,operation:"cut-fill",
      // The outer mesh has 8 m cells. Grade its supporting vertices beneath
      // both pavement edges before blending the cut/fill into the hillside.
      halfWidth:road.width/2+(rural?11.4:.5),blend:rural?16:3,
    });
    const seam=road.id.startsWith("approach") ? road.points.findIndex(p=>Math.abs(p[2])>=128-.0001) : -1;
    if(seam>0 && seam<road.points.length-1)
      return [formation(road.points.slice(0,seam+1),false),formation(road.points.slice(seam),true)];
    return [formation(road.points,road.id==="regional-link")];
  });
}
