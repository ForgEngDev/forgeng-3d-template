import type {Rect} from "../../src/scene/buildingData.ts";
import type {SiteModel} from "../../src/scene/siteData.ts";
import type {XZ} from "./contracts.ts";

/** Occupied floor plates measured at the structural axes, in square metres.
 * Ground outlines use local metres, the same origin as the render meshes. */
export function townEnvelope(model:SiteModel){
  const {width,depth,groundElevation,tiers}=model,floors=model.floorCount??1;
  // The residential catalogue creates one main room for every distinct flat.
  // A hotel suite or a collective wing labelled "apartmani" is not a dwelling
  // with its own documented plan. Houses have a single household entrance.
  const dwellings=model.family==="house"?1:model.family==="residential"
    ?model.rooms.filter(r=>/^L\d+:stan\d+-\d+:main$/.test(r.id)).length:0;
  const plates:XZ[][]=[];
  let footprint=0,grossFloorArea=0;
  if(tiers?.length){
    const hub=model.rooms.find(r=>r.id==="L0:hub")!;
    const outline=hub.polygon!.map(([x,z]):XZ=>[(x-width/2)/1000,(z-depth/2)/1000]);
    plates.push(outline);
    const radius=Math.hypot(...outline[0]),apothem=radius*Math.sqrt(3)/2,hubArea=3*radius*apothem;
    for(let i=0;i<tiers.length;i++){
      const tier=tiers[i],storeys=(tiers[i+1]?.level??floors)-tier.level;
      const area=hubArea+tier.lengths.reduce((sum,mm)=>sum+mm/1000*radius,0);
      grossFloorArea+=area*storeys;
      if(i>0)continue;
      footprint=area;
      for(const [wing,length] of tier.lengths.entries()){
        const angle=wing*2*Math.PI/3,c=Math.cos(angle),s=Math.sin(angle);
        plates.push([[apothem,-radius/2],[apothem+length/1000,-radius/2],[apothem+length/1000,radius/2],[apothem,radius/2]]
          .map(([x,z]):XZ=>[x*c-z*s,x*s+z*c]));
      }
    }
    return {plates,footprint,grossFloorArea,dwellings};
  }
  const pitch=model.profile?.pitch??3000;
  const bays=model.massing??[{rect:{x0:0,z0:0,x1:width,z1:depth},bottom:groundElevation,top:groundElevation+floors*pitch}];
  const base:Rect[]=[];
  for(const {rect,bottom,top} of bays){
    const area=(rect.x1-rect.x0)*(rect.z1-rect.z0)/1e6;
    grossFloorArea+=area*Math.ceil((top-bottom)/pitch-1e-6);
    if(Math.abs(bottom-groundElevation)>.1)continue;
    base.push({...rect});footprint+=area;
  }
  // Fuse adjacent bays into longer bars. The map can fill a U or L without
  // drawing a line where two modules meet, or covering its open courtyard.
  const bars:Rect[]=[];
  for(const r of base.sort((a,b)=>a.z0-b.z0||a.z1-b.z1||a.x0-b.x0)){
    const last=bars.at(-1);
    if(last&&last.x1===r.x0&&last.z0===r.z0&&last.z1===r.z1)last.x1=r.x1;
    else bars.push(r);
  }
  for(const r of bars){
    const x0=(r.x0-width/2)/1000,x1=(r.x1-width/2)/1000,z0=(r.z0-depth/2)/1000,z1=(r.z1-depth/2)/1000;
    plates.push([[x0,z0],[x1,z0],[x1,z1],[x0,z1]]);
  }
  return {plates,footprint,grossFloorArea,dwellings};
}
