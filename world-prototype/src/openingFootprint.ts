import type {OpeningHeightfield} from "./sectorBackdrop.ts";
import type {IslandSectorManifest} from "./islandSectors.ts";

interface View {position:ArrayLike<number>;target:ArrayLike<number>;fov:number;aspect:number;getForward():ArrayLike<number>}

/** Intersect screen rays with island elevations and weight sectors by their share of the first frame. */
export function openingFootprint(camera:View,grid:IslandSectorManifest,field:OpeningHeightfield){
  const [x,y,z]=Array.from(camera.position),[tx,ty,tz]=Array.from(camera.target);
  const [dx,dy,dz]=Array.from(camera.getForward()),horizontal=Math.hypot(dx,dz);
  const rx=horizontal?-dz/horizontal:1,rz=horizontal?dx/horizontal:0,ux=-rz*dy,uy=rz*dx-rx*dz,uz=rx*dy;
  const tangent=Math.tan(camera.fov*Math.PI/360);
  const scores=new Map<string,number>();
  function score(px:number,pz:number,weight:number){
    const col=Math.floor((px-grid.originX)/grid.span),row=Math.floor((pz-grid.originZ)/grid.span);
    const id=col+"_"+row;
    scores.set(id,(scores.get(id)??0)+weight);
  }
  score(tx,tz,100);
  const depthLimit=Math.hypot(x-tx,y-ty,z-tz)+2*grid.span;
  for(let row=0;row<7;row++)for(let col=0;col<9;col++){
    const sx=(col/4-1)*tangent*camera.aspect,sy=(row/3-1)*tangent;
    const vx=dx+sx*rx+sy*ux,vy=dy+sy*uy,vz=dz+sx*rz+sy*uz;
    if(vy>=-.015)continue;
    let depth=(ty-y)/vy;
    for(let i=0;i<2;i++){
      const u=Math.max(0,Math.min(field.n-1,Math.round((x+vx*depth-field.west)/field.step)));
      const v=Math.max(0,Math.min(field.n-1,Math.round((z+vz*depth-field.north)/field.step)));
      depth=(field.heights[v*field.n+u]/8-y)/vy;
    }
    if(depth>0&&depth<=depthLimit)score(x+vx*depth,z+vz*depth,1);
  }
  return grid.sectors.filter(s=>scores.has(s.id)).sort((a,b)=>scores.get(b.id)!-scores.get(a.id)!).slice(0,12);
}
