import {wallCells,type BuildingPart,type Rect} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

interface Box3 {x0:number;x1:number;y0:number;y1:number;z0:number;z1:number}

const CELL=4;
const PLINTH='#b5afa1';
const STRINGCOURSE='#e6e0d3';
const CORNICE='#ede8dc';
const TRIM='#e2dcd0';
const IRON='#2b3138';

function partBox(p:BuildingPart):Box3 {
  return {
    x0:p.center[0]-p.size[0]/2,x1:p.center[0]+p.size[0]/2,
    y0:p.center[1]-p.size[1]/2,y1:p.center[1]+p.size[1]/2,
    z0:p.center[2]-p.size[2]/2,z1:p.center[2]+p.size[2]/2,
  };
}

function boxesOverlap(a:Box3,b:Box3,eps=1e-4):boolean {
  return a.x0<b.x1-eps&&a.x1>b.x0+eps&&a.y0<b.y1-eps&&a.y1>b.y0+eps&&a.z0<b.z1-eps&&a.z1>b.z0+eps;
}

class SpatialGuard {
  private cells=new Map<string,Box3[]>();
  constructor(parts:BuildingPart[]) {
    for(const p of parts)this.insert(partBox(p));
  }
  private keys(b:Box3):string[] {
    const out:string[]=[];
    for(let x=Math.floor(b.x0/CELL);x<=Math.floor(b.x1/CELL);x++)
      for(let y=Math.floor(b.y0/CELL);y<=Math.floor(b.y1/CELL);y++)
        for(let z=Math.floor(b.z0/CELL);z<=Math.floor(b.z1/CELL);z++)
          out.push(`${x},${y},${z}`);
    return out;
  }
  insert(b:Box3):void {
    for(const k of this.keys(b)) {
      let arr=this.cells.get(k);
      if(!arr){arr=[];this.cells.set(k,arr);}
      arr.push(b);
    }
  }
  canPlace(b:Box3):boolean {
    for(const k of this.keys(b)) {
      const arr=this.cells.get(k);
      if(arr&&arr.some(o=>boxesOverlap(b,o)))return false;
    }
    return true;
  }
}

/** Architectural facade relief for urban buildings:
 * - `tower`: exterior shadow-box spandrel bands and anodised aluminium mullions above ground-floor storefronts.
 * - `residential`, `office`, `hotel`: stone plinth, inter-storey stringcourses, crown cornice, window surrounds/sills/lintels,
 *   and wrought-iron French balconies on upper residential/hotel windows.
 * Strictly disjoint from walls, columns, downpipes, balconies, openings and storefronts. */
export function dressUrbanFacade(m:SiteModel):SiteModel {
  const family=m.family??'';
  const tower=family==='tower';
  const residential=family==='residential'||family==='hotel';
  const c=m.profile?.frame??400,pitch=m.profile?.pitch??3200,clear=pitch-c;
  const floors=m.floorCount??1;
  const rooms=new Map(m.rooms.map(r=>[r.id,r]));
  const guard=new SpatialGuard(m.parts);

  const emit=(id:string,r:Rect,bottom:number,top:number,tint:string,level:number,cutawayHidden=false)=>{
    if(r.x1-r.x0<=1||r.z1-r.z0<=1||top-bottom<=1)return false;
    const size:[number,number,number]=[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000];
    const center:[number,number,number]=[(r.x0+r.x1-m.width)/2000,(bottom+top)/2000,(r.z0+r.z1-m.depth)/2000];
    const box:Box3={
      x0:center[0]-size[0]/2,x1:center[0]+size[0]/2,
      y0:center[1]-size[1]/2,y1:center[1]+size[1]/2,
      z0:center[2]-size[2]/2,z1:center[2]+size[2]/2,
    };
    if(!guard.canPlace(box))return false;
    guard.insert(box);
    m.parts.push({
      id,
      kind:'frame',
      group:level===0?'ground':'upper',
      level,
      variant:0,
      tint,
      cutawayHidden,
      size,
      center,
    });
    return true;
  };

  // Cap per-building frame additions so tall 44-56 storey towers stay well within the 30,000 instance budget.
  const maxParts=26000;

  for(const w of m.walls) {
    if(!w.exterior||m.parts.length>maxParts)continue;
    const match=w.id.match(/^L(-?\d+):/);
    if(!match)continue;
    const level=Number(match[1]);
    if(!Number.isInteger(level)||level<0)continue;
    const room=rooms.get(w.rooms[0]);
    if(!room)continue;
    const along=w.axis==='x';
    const sign=(along?(room.z0+room.z1)/2:(room.x0+room.x1)/2)>w.at?-1:1;
    const hidden=along?w.at===m.depth:w.at===m.width;
    const y=m.groundElevation+level*pitch;
    const ext=(u0:number,u1:number,near:number,far:number):Rect=>{
      const v0=w.at+sign*(w.thickness/2+near),v1=w.at+sign*(w.thickness/2+far);
      return along?{x0:u0,x1:u1,z0:Math.min(v0,v1),z1:Math.max(v0,v1)}:{x0:Math.min(v0,v1),x1:Math.max(v0,v1),z0:u0,z1:u1};
    };
    const u0=w.start+c/2+180,u1=w.end-c/2-180;
    if(u1-u0<400)continue;

    if(tower) {
      if(level===0)continue;
      // Clean light-stone architectural bands matching Obala's tall punched-window buildings (no dark cage stripes).
      if(level===floors-1) {
        emit(`urban-facade:${w.id}:cornice`,ext(u0,u1,0,200),y+pitch-160,y+pitch,CORNICE,level,hidden);
      } else {
        emit(`urban-facade:${w.id}:band`,ext(u0,u1,0,85),y+clear,y+clear+120,STRINGCOURSE,level,hidden);
      }
      for(const o of w.openings) {
        if(o.type!=='window')continue;
        const bottom=y+o.sill,s0=Math.max(u0,o.offset-40),s1=Math.min(u1,o.offset+o.width+40);
        if(bottom-y>=90)emit(`urban-facade:${o.id}:sill`,ext(s0,s1,0,90),bottom-75,bottom-5,TRIM,level,hidden);
      }
      continue;
    }

    // Residential, office and hotel facade plastic:
    if(level===0) {
      const cuts=w.openings.filter(o=>o.sill===0).map(o=>({u0:o.offset-80,u1:o.offset+o.width+80,v0:0,v1:320}));
      wallCells(u0,u1,320,cuts).forEach((cell,i)=>
        emit(`urban-facade:${w.id}:plinth${i}`,ext(cell.u0,cell.u1,0,75),y+cell.v0,y+cell.v1,PLINTH,level,hidden));
    }
    // Inter-storey stringcourse or top crown cornice.
    if(level===floors-1) {
      emit(`urban-facade:${w.id}:cornice`,ext(u0,u1,0,220),y+pitch-160,y+pitch,CORNICE,level,hidden);
      emit(`urban-facade:${w.id}:frieze`,ext(u0,u1,0,115),y+pitch-270,y+pitch-160,STRINGCOURSE,level,hidden);
    } else {
      emit(`urban-facade:${w.id}:band`,ext(u0,u1,0,105),y+clear,y+clear+140,STRINGCOURSE,level,hidden);
    }

    // Exterior window sills, lintels, slim surrounds and residential/hotel French balconies.
    for(const o of w.openings) {
      if(o.type!=='window')continue;
      const bottom=y+o.sill,head=y+o.sill+o.height;
      const s0=Math.max(u0,o.offset-90),s1=Math.min(u1,o.offset+o.width+90);
      emit(`urban-facade:${o.id}:sill`,ext(s0,s1,0,130),bottom-100,bottom-10,TRIM,level,hidden);
      if(head+110<y+clear) {
        emit(`urban-facade:${o.id}:lintel`,ext(s0,s1,0,120),head+10,head+105,TRIM,level,hidden);
      }
      if(o.offset-65>=u0)emit(`urban-facade:${o.id}:jamb0`,ext(o.offset-65,o.offset-5,0,55),bottom,head,TRIM,level,hidden);
      if(o.offset+o.width+65<=u1)emit(`urban-facade:${o.id}:jamb1`,ext(o.offset+o.width+5,o.offset+o.width+65,0,55),bottom,head,TRIM,level,hidden);

      if(residential&&level>=1&&o.height>=950) {
        const b0=Math.max(u0,o.offset-50),b1=Math.min(u1,o.offset+o.width+50),railTop=bottom+720;
        const okBot=emit(`urban-facade:${o.id}:fbalc-bot`,ext(b0,b1,85,130),bottom-10,bottom+22,IRON,level,hidden);
        if(okBot) {
          emit(`urban-facade:${o.id}:fbalc-top`,ext(b0,b1,85,130),railTop-32,railTop,IRON,level,hidden);
          const bars=Math.max(3,Math.min(8,Math.round((b1-b0)/220)));
          for(let bi=0;bi<=bars;bi++) {
            const bu=b0+18+bi*(b1-b0-36)/bars;
            emit(`urban-facade:${o.id}:fbalc-bar${bi}`,ext(bu-11,bu+11,96,118),bottom+22,railTop-32,IRON,level,hidden);
          }
        }
      }
    }
  }

  return m;
}
