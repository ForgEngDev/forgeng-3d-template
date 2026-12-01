import { PROFILE, FLOOR_HEIGHT, wallCells, type BuildingPart, type BuildingModel, type Vec3, type Wall } from "./buildingData.ts";
import type { HouseModel } from "./houseData.ts";

export const ATTIC = { knee: 2100, rise: 1800, overhang: 450, rafterDepth: 180, skin: 100 };

/** Reuse the upper deck and stair geometry, then close an open loft with a gable roof. */
export function addAttic(house: HouseModel, existing: BuildingPart[]): BuildingPart[] {
  const { width, depth, stairOpening: hole } = house;
  const c = PROFILE.column, pitch = PROFILE.clearHeight, base = FLOOR_HEIGHT + 2*pitch;
  const shiftUp = (p: BuildingPart, prefix: string, group: BuildingPart["group"]): BuildingPart => ({
    ...p, id: prefix+p.id, group, cutawayHidden: false,
    center: [p.center[0],p.center[1]+pitch/1000,p.center[2]],
  });
  const parts = existing.filter(p => !(p.group === "roof" && p.kind === "ceiling") &&
    !p.id.startsWith("stair-guard-end")).map(p => p.group === "roof" ? {...p, group: "atticDeck" as const} : p);
  parts.push(...existing.filter(p => p.group === "middle" && (p.kind === "floor" || p.id.startsWith("stair-trimmer-")))
    .map(p => shiftUp(p,"attic-deck:","atticDeck")));
  parts.push(...existing.filter(p => p.group === "stairs").map(p => shiftUp(p,"A:","atticStairs")));
  parts.push(...existing.filter(p => p.id.startsWith("stair-guard-")).map(p => shiftUp(p,"A:","attic")));
  const envelope: BuildingPart[] = [];
  const add = (id: string, kind: BuildingPart["kind"], size: Vec3, center: Vec3,
    group: BuildingPart["group"] = "attic", extra: Partial<BuildingPart> = {}) => {
    const p: BuildingPart = { id: "A:"+id, kind, group, variant: 0,
      size: size.map(n=>n/1000) as Vec3,
      center: [(center[0]-width/2)/1000,center[1]/1000,(center[2]-depth/2)/1000], ...extra };
    parts.push(p); envelope.push(p);
  };
  const walls: Wall[] = [];
  const nodes = house.axesX.flatMap(x=>house.axesZ.filter(z=>x===0||x===width||z===0||z===depth).map(z=>[x,z]));
  const kneeClear=ATTIC.knee-c;
  for(const [i,[x,z]] of nodes.entries()) {
    add(`column-${i}`,"column",[c,kneeClear,c],[x,base+kneeClear/2,z]);
    add(`joint-${i}`,"joint",[c,c,c],[x,base+ATTIC.knee-c/2,z]);
  }
  for(const z of [0,depth])for(let i=0;i<house.axesX.length-1;i++) {
    const a=house.axesX[i],b=house.axesX[i+1];
    add(`ring-x-${z}-${i}`,"beam",[b-a-c,c,c],[(a+b)/2,base+ATTIC.knee-c/2,z]);
  }
  for(const x of [0,width])for(let i=0;i<house.axesZ.length-1;i++) {
    const a=house.axesZ[i],b=house.axesZ[i+1];
    add(`ring-z-${x}-${i}`,"beam",[c,c,b-a-c],[x,base+ATTIC.knee-c/2,(a+b)/2]);
  }
  for (const [i,z] of [0,depth].entries()) {
    const wall: Wall = { id: `A:gable-wall-${i}`, axis:"x", at:z, start:0,end:width,
      thickness:c,exterior:true,onFrame:true,rooms:["A:loft"],openings:[] };
    const bays=house.axesX.slice(1).map((b,j)=>({a:house.axesX[j],b}));
      // Front glazing stays in the left bay, away from the stair/guard zone.
      const bay=i?bays[0]:bays.sort((a,b)=>Math.abs((a.a+a.b)/2-width/2)-Math.abs((b.a+b.b)/2-width/2))[0];
    const offset=(bay.a+bay.b)/2-900, sill=800, height=900;
    wall.openings.push({id:`A:window-${i}`,wallId:wall.id,type:"window",offset,width:1800,height,sill,connects:[]});
    walls.push(wall);
    wallCells(-c/2,width+c/2,kneeClear,[{u0:offset,u1:offset+1800,v0:sill,v1:sill+height},...house.axesX.map(x=>({u0:x-c/2,u1:x+c/2,v0:0,v1:kneeClear}))]).forEach((cell,j)=>
      add(`wall-${i}-${j}`,"wall",[cell.u1-cell.u0,cell.v1-cell.v0,c],[(cell.u0+cell.u1)/2,base+(cell.v0+cell.v1)/2,z],"attic",{wallId:wall.id,cutawayHidden:!!i}));
    for (const [j,x,y,sx,sy] of [
      [0,offset+25,sill+height/2,50,height],[1,offset+1775,sill+height/2,50,height],
      [2,offset+900,sill+25,1700,50],[3,offset+900,sill+height-25,1700,50],
    ]) add(`window-frame-${i}-${j}`,"frame",[sx,sy,c],[x,base+y,z],"attic",{openingId:`A:window-${i}`,cutawayHidden:!!i});
    add(`gable-${i}`,"wall",[width+c,ATTIC.rise,c],[width/2,base+ATTIC.knee+ATTIC.rise/2,z],"attic",
      {shape:"gable",cutawayHidden:!!i,wallId:wall.id});
  }
  const slope = ATTIC.rise/((width+c)/2);
  for (const [i,x] of [0,width].entries()) {
    walls.push({id:`A:side-${i}`,axis:"z",at:x,start:0,end:depth,thickness:c,exterior:true,onFrame:true,rooms:["A:loft"],openings:[]});
    for(let j=0;j<house.axesZ.length-1;j++) {
      const a=house.axesZ[j]+c/2,b=house.axesZ[j+1]-c/2;
      add(`side-${i}-${j}`,"wall",[c,kneeClear,b-a],[x,base+kneeClear/2,(a+b)/2],"attic",{wallId:`A:side-${i}`,cutawayHidden:!!i});
    }
    add(`side-cap-${i}`,"wall",[c,slope*c,depth-c],[x,base+ATTIC.knee+slope*c/2,depth/2],"attic",
      {shape:i?"rampReverse":"ramp",cutawayHidden:!!i});
  }
  const x0=-c/2-ATTIC.overhang, x1=width+c/2+ATTIC.overhang;
  const z0=-c/2-ATTIC.overhang, z1=depth+c/2+ATTIC.overhang;
  for (const [side,a,b] of [[0,x0,width/2],[1,width/2,x1]]) {
    const shear=side?-slope:slope, x=(a+b)/2;
    const under=base+ATTIC.knee+ATTIC.rise-Math.abs(x-width/2)*slope;
    const count=Math.ceil((z1-z0)/900), spacing=(z1-z0)/count;
    for(let i=0;i<count;i++) {
      add(`roof-panel-${side}-${i}`,"roofing",[b-a,ATTIC.skin,spacing],
        [x,under+ATTIC.rafterDepth+ATTIC.skin/2,z0+(i+.5)*spacing],"roof",
        {shearYx:shear,variant:i%2,cutawayHidden:!!side});
    }
    for(let i=0;i<=count;i++) {
      const z=z0+50+i*(z1-z0-100)/count;
      add(`rafter-${side}-${i}`,"beam",[b-a,ATTIC.rafterDepth,100],
        [x,under+ATTIC.rafterDepth/2,z],"roof",{shearYx:shear,variant:1});
    }
  }
  const clear={x0:c/2,x1:width-c/2,z0:c/2,z1:depth-c/2};
  const loft={id:"A:loft",name:"Otvoreno potkrovlje",color:"#bfa784",corridor:false,
    x0:0,x1:width,z0:0,z1:depth,clear,
    area:((width-c)*(depth-c)-(hole.x1-hole.x0)*(hole.z1-hole.z0))/1e6};
  const model: BuildingModel = {presetId:house.presetId,seed:house.seed,width,depth,axesX:house.axesX,axesZ:house.axesZ,
    rooms:[loft], walls, openings:walls.flatMap(w=>w.openings),
    parts:envelope.filter(p=>p.group==="attic").map(p=>({...p,center:[p.center[0],p.center[1]-2*pitch/1000,p.center[2]]}))};
  house.storeys.push({name:"Potkrovlje",elevation:2*pitch,model});
  house.rooms.push(loft); house.walls.push(...walls);
  house.circulation.push(["L1:foyer","A:loft"]);
  house.height=base+ATTIC.knee+ATTIC.rise+ATTIC.rafterDepth+ATTIC.skin;
  return parts;
}
