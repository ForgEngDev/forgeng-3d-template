import type { World, XZ } from "./contracts.ts";
import { pointKey } from "./parcelTopology.ts";

export const SIDEWALK_WIDTH = 1.65;
export const CURB_WIDTH = 0.16;

interface StreetLine {
  start: XZ;
  tangent: XZ;
  normal: XZ;
  length: number;
  radius: number;
}
export interface Sidewalk {
  outline: [XZ, XZ, XZ, XZ]; // fence start/end, corresponding asphalt end/start
  normal: XZ;
  tangent: XZ;
  openings: [number, number][];
}
const dot = (a: XZ, b: XZ) => a[0]*b[0] + a[1]*b[1];

/** Offset the exposed parcel edges to the actual edge of the adjoining street.
 * At a corner both runs end on the intersection of the two asphalt edge lines. */
export function planSidewalks(world: World): Sidewalk[] {
  const lines: StreetLine[] = world.roads.map(road => {
    const a = road.points[0], b = road.points.at(-1)!;
    const length = Math.hypot(b[0]-a[0], b[2]-a[2]);
    const tangent: XZ = [(b[0]-a[0])/length, (b[2]-a[2])/length];
    return {start:[a[0],a[2]], tangent, normal:[-tangent[1],tangent[0]], length, radius:road.width/2};
  });
  const joints = new Map<string, { curb: XZ; normal: XZ }[]>();
  const runs: Sidewalk[] = [];
  for (const edge of world.parcelEdges) {
    if (edge.parcelIds.length !== 1) continue;
    for (const line of lines) {
      const relative = (p: XZ): XZ => [p[0]-line.start[0], p[1]-line.start[1]];
      const a = relative(edge.start), b = relative(edge.end);
      const da = dot(a,line.normal), db = dot(b,line.normal);
      const station = (dot(a,line.tangent)+dot(b,line.tangent))/2;
      if (station < 0 || station > line.length || da*db <= 0 ||
          [da,db].some(d => Math.abs(d) < line.radius+SIDEWALK_WIDTH-0.02 ||
                            Math.abs(d) > line.radius+SIDEWALK_WIDTH+0.45)) continue;
      const normal: XZ = [line.normal[0]*Math.sign(da),line.normal[1]*Math.sign(da)];
      function curb(p: XZ, distance: number): XZ {
        const width = Math.abs(distance)-line.radius;
        const v: XZ = [p[0]-normal[0]*width,p[1]-normal[1]*width];
        const key = pointKey(p);
        if (!joints.has(key)) joints.set(key,[]);
        joints.get(key)!.push({curb:v,normal});
        return v;
      }
      const openings = world.gates.filter(g => g.edgeId === edge.id).map(g => {
        const a = dot(g.start,line.tangent), b = dot(g.end,line.tangent);
        return [Math.min(a,b),Math.max(a,b)] as [number,number];
      });
      // The unfenced park entry also meets the pavement at grade.
      const lot = world.parcels.find(p=>p.id===edge.parcelIds[0]);
      if (lot?.use==="green" && lot.street.pedestrian) {
        const p = lot.street.pedestrian.roadPoint, s = dot([p[0],p[2]],line.tangent);
        openings.push([s-0.85,s+0.85]);
      }
      runs.push({outline:[edge.start,edge.end,curb(edge.end,db),curb(edge.start,da)],normal,tangent:line.tangent,openings});
      break;
    }
  }
  for (const ends of joints.values()) {
    if (ends.length!==2) continue;
    const [a,b]=ends, det=a.normal[0]*b.normal[1]-a.normal[1]*b.normal[0];
    if (Math.abs(det)<1e-6) continue;
    const u=dot(a.curb,a.normal), v=dot(b.curb,b.normal);
    const x=(u*b.normal[1]-v*a.normal[1])/det, z=(a.normal[0]*v-b.normal[0]*u)/det;
    a.curb[0]=b.curb[0]=x;
    a.curb[1]=b.curb[1]=z;
  }
  return runs;
}

export function sidewalkLift(run: Sidewalk, p: XZ) {
  const station=dot(p,run.tangent);
  let ramp=1;
  for (const [a,b] of run.openings)
    ramp=Math.min(ramp,Math.max(0,a-station,station-b)/0.8);
  const inset=dot(p,run.normal)-dot(run.outline[3],run.normal);
  return 0.035 + Math.min(1,Math.max(0,inset)/CURB_WIDTH)*(0.022+0.075*ramp);
}
