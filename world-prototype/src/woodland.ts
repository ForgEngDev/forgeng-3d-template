import {finishWork} from "./workSlices.ts";
import type { Road, V3, XZ } from "./contracts.ts";
import { fieldNoise, segment, smooth, seedOf } from "./math.ts";
import { EAST, NORTH, SOUTH, type Terrain } from "./terrain.ts";

interface Corridor { points: V3[]; width: number }

/** Signed clearance from a corridor edge within reach, in metres. */
export function corridorDistance(routes: Corridor[], reach: number) {
  return finishWork(corridorIndex(routes,reach));
}

export function* corridorIndex(routes:Corridor[],reach:number){
  let entries=0;
  type Edge = { a: V3; b: V3; half: number };
  const cells = new Map<number, Edge[]>();
  const key = (i: number, j: number) => i + j * 256;
  for (const {points, width} of routes) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], half = width / 2, r = half + reach;
    const edge = {a, b, half};
    for (let j = Math.floor((Math.min(a[2], b[2])-r)/32); j <= Math.floor((Math.max(a[2], b[2])+r)/32); j++)
      for (let k = Math.floor((Math.min(a[0], b[0])-r)/32); k <= Math.floor((Math.max(a[0], b[0])+r)/32); k++) {
        if((++entries & 2047)===0)yield;
        const id = key(k,j), cell = cells.get(id);
        if (cell) cell.push(edge); else cells.set(id,[edge]);
      }
  }
  return (x: number, z: number, level?:{y:number;tolerance:number}) => {
    let nearest = Infinity;
    const edges = cells.get(key(Math.floor(x/32),Math.floor(z/32)));
    if (edges) for (const e of edges) {
      const s=segment(x,z,e.a,e.b);
      if(level && Math.abs(s.height-level.y)>level.tolerance)continue;
      nearest=Math.min(nearest,s.distance-e.half);
    }
    return nearest;
  };
}

/** Follow the hillside through a corridor of possible contours. Each station chooses
 * its predecessor using walking distance, climb and the grade of both half-segments. */
function hillsideTrail(start: XZ, end: XZ, bend: number, terrain: Terrain, clearance: (x:number,z:number)=>number) {
  const count = Math.ceil((end[0]-start[0])/10);
  const meadow=seedOf(terrain.settings.seed,"meadow");
  const layers: {point:V3; cost:number; parent:number}[][] = [];
  for (let i=0;i<=count;i++) {
    const t=i/count, arc=Math.sin(Math.PI*t), x=start[0]+(end[0]-start[0])*t;
    const center=start[1]+(end[1]-start[1])*t+bend*arc;
    const layer: typeof layers[number] = [];
    const offsets=i===0 || i===count ? [0] : Array.from({length:33},(_,k)=>(k-16)*4);
    for (const offset of offsets) {
      const z=center+offset, y=terrain.surface(x,z);
      if (x>=EAST-3 || z<NORTH+3 || z>SOUTH-3 || y<=terrain.settings.water+.6 || clearance(x,z)<2.2) continue;
      let cost=i===0 ? 0 : Infinity, parent=-1;
      for (const [k,prev] of (layers[i-1]??[]).entries()) {
        const [px,py,pz]=prev.point, dz=z-pz;
        if (Math.abs(dz)>23) continue;
        const mx=(x+px)/2,mz=(z+pz)/2;
        if (clearance(mx,mz)<2.2) continue;
        const h=terrain.surface(mx,mz), run=Math.hypot(x-px,dz);
        if (h<=terrain.settings.water+.6) continue;
        const grade=2*Math.max(Math.abs(y-h),Math.abs(h-py))/run;
        const woods=fieldNoise((mx+.45*mz)/118,(mz-.45*mx)/118,meadow+7)+.37*fieldNoise(mx/38,mz/38,meadow+8);
        const score=prev.cost+run*(1+9*grade*grade+220*Math.max(0,grade-.18)**2+.08*(1-woods))+.00065*offset*offset;
        if (score<cost) {cost=score;parent=k;}
      }
      if (Number.isFinite(cost)) layer.push({point:[x,y,z],cost,parent});
    }
    if (!layer.length) return [];
    layers.push(layer);
  }
  const path:V3[]=[];
  let k=0;
  for (let i=count;i>=0;i--) {const node=layers[i][k];path.push(node.point);k=node.parent;}
  path.reverse();
  // Round the station corners only inside the validated earthen corridor.
  const rounded:V3[]=[path[0]];
  for(let i=1;i<path.length-1;i++){
    const p=path[i], a=path[i-1], b=path[i+1];
    for(const neighbor of [a,b]){
      const x=p[0]+.23*(neighbor[0]-p[0]), z=p[2]+.23*(neighbor[2]-p[2]);
      rounded.push([x,terrain.surface(x,z),z]);
    }
  }
  rounded.push(path.at(-1)!);
  for(let i=1;i<rounded.length;i++){
    const a=rounded[i-1],b=rounded[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/1.5);
    for(let j=0;j<=n;j++){
      const x=a[0]+(b[0]-a[0])*j/n,z=a[2]+(b[2]-a[2])*j/n;
      if(clearance(x,z)<2 || terrain.surface(x,z)<=terrain.settings.water+.5)return [];
    }
  }
  return rounded;
}

export function forestTrails(terrain: Terrain, roads: Road[], eastStreet: V3[], link: Road) {
  const clearance=corridorDistance(roads,20);
  function verge(a:V3,b:V3, radius=5.9):XZ {
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    const side=dz<0?-1:1;
    return [(a[0]+b[0])/2+side*dz/len*radius,(a[2]+b[2])/2-side*dx/len*radius];
  }
  const north=verge(eastStreet[0],eastStreet[1]),south=verge(eastStreet[2],eastStreet[3]);
  const end:XZ=[Math.max(north[0],south[0])+270,(north[1]+south[1])/2];
  // Join the two paths on a bench wide enough to leave the junction on foot.
  const [cx,cz]=end;
  let lowest=Infinity;
  for(let iz=-5;iz<=5;iz++)for(let ix=-4;ix<=4;ix++){
    const x=cx+ix*12,z=cz+iz*12;
    let steep=0,wet=false;
    for(const [dx,dz] of [[0,0],[-12,0],[12,0],[0,-12],[0,12]]){
      const nx=x+dx,nz=z+dz,n=terrain.surfaceNormal(nx,nz);
      steep=Math.max(steep,Math.hypot(n[0],n[2])/n[1]);
      if(terrain.surface(nx,nz)<=terrain.waterLevel(nx,nz)+1 || clearance(nx,nz)<3)wet=true;
    }
    const cost=Math.hypot(ix,iz)*.014+Math.max(0,steep-.21);
    if(!wet && cost<lowest){lowest=cost;end[0]=x;end[1]=z;}
  }
  const paths=[hillsideTrail(north,end,-37,terrain,clearance),hillsideTrail(south,end,37,terrain,clearance)];
  // Give the road through the woods a trailhead on its forest side as well.
  const middle=Math.floor(link.points.length/2);
  for(let i=middle;i<link.points.length-2;i+=4){
    const a=link.points[i],b=link.points[i+1],head=verge(a,b,link.width/2+3.2);
    if(clearance(...head)<2.2)continue;
    const path=hillsideTrail(head,[head[0]+170,head[1]+45],-24,terrain,clearance);
    if(path.length){paths.push(path);break;}
  }
  return paths.filter(p=>p.length);
}

/** Rasterize only the narrow segment footprints. The walker gets the same track
 * at 25 cm resolution while the whole-map view uses a one-metre texel. */
export function trailMask(paths: V3[][], left:number, top:number, span:number, size:number) {
  const data=new Uint8Array(size*size), step=span/size;
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],radius=2;
    const x0=Math.max(0,Math.floor((Math.min(a[0],b[0])-radius-left)/step));
    const x1=Math.min(size-1,Math.ceil((Math.max(a[0],b[0])+radius-left)/step));
    const z0=Math.max(0,Math.floor((Math.min(a[2],b[2])-radius-top)/step));
    const z1=Math.min(size-1,Math.ceil((Math.max(a[2],b[2])+radius-top)/step));
    for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
      const x=left+(k+.5)*step,z=top+(j+.5)*step;
      const noise=fieldNoise(x/2.8,z/2.8,374)+.42*fieldNoise(x/.85,z/.85,182);
      const width=.65+.17*noise;
      const distance=segment(x,z,a,b).distance;
      const blend=1-smooth((distance-width*.55)/(.53+step*.3));
      const index=j*size+k;
      data[index]=Math.max(data[index],Math.round(255*blend));
    }
  }
  return data;
}
