import type { V3, WorldBuildingPart } from "./contracts.ts";
import type { MeshData } from "./geometry.ts";


/** Disjoint panes in the same wall plane can share a transparent sort key.
 * Keep other wall planes, buildings and basement visibility ranges independent. */
export function glassFacades(panes: WorldBuildingPart[]) {
  const walls = new Map<string, WorldBuildingPart[]>();
  for (const p of panes) {
    const yaw = p.yaw ?? 0;
    const angle = ((yaw % Math.PI) + Math.PI) % Math.PI;
    const depth = -Math.sin(angle)*p.center[0] + Math.cos(angle)*p.center[2];
    const key = [Math.round(angle*1e6), Math.round(depth*1000), p.hideInBasementSection].join("/");
    if (!walls.has(key)) walls.set(key,[]);
    walls.get(key)!.push(p);
  }
  return Array.from(walls.values(), parts => {
    const center: V3 = [0,0,0];
    for (const p of parts) for (let k=0;k<3;k++) center[k]+=p.center[k]/parts.length;
    const mesh: MeshData = {positions:[],normals:[],indices:[],uvs:[]};
    for (const p of parts) {
      const c=Math.cos(p.yaw ?? 0), s=Math.sin(p.yaw ?? 0);
      const offset=mesh.positions.length/3;
      // The transparent pipeline disables backface culling and depth writes.
      // A six-sided 6 mm box blends two nearly coincident faces on every pixel.
      // Draw one optical interface, with the normal facing out of the room.
      const side=p.glassSide??1;
      for (const [u,v] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]) {
        const x=u*p.size[0],y=v*p.size[1];
        mesh.positions.push(p.center[0]-center[0]+c*x,p.center[1]-center[1]+y,p.center[2]-center[2]+s*x);
        mesh.normals.push(-s*side,0,c*side);
        mesh.uvs.push(u+.5,v+.5);
      }
      mesh.indices.push(...(side>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]).map(i=>offset+i));
    }
    return {center, mesh, hidden:parts[0].hideInBasementSection, name:parts[0].id};
  });
}
