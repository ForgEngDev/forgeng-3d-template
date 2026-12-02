import type {BuildingPart,Rect} from './buildingData.ts';
import type {SiteModel} from './siteData.ts';

interface StorefrontTheme {
  id: string;
  fascia: string;
  awning: string;
  trim: string;
  counter: string;
  top: string;
  foliage: string;
}

const THEMES: readonly StorefrontTheme[] = [
  {id:'bistro',fascia:'#1f3a31',awning:'#8f3a2c',trim:'#d4b26a',counter:'#6b4b34',top:'#efe8d8',foliage:'#35593c'},
  {id:'espresso',fascia:'#252b35',awning:'#30455e',trim:'#cf9b63',counter:'#593e2d',top:'#e9e1d2',foliage:'#3c6342'},
  {id:'bakery',fascia:'#4c2a27',awning:'#a65038',trim:'#deb974',counter:'#8a6547',top:'#f3ede0',foliage:'#446941'},
  {id:'bookshop',fascia:'#253447',awning:'#2d5244',trim:'#c7a668',counter:'#5c4433',top:'#eae3d4',foliage:'#2f5438'},
];

const IRON = '#242a31';
const WARM_GLOW = '#ffd48e';
const PLANTER = '#3b4148';

interface Box3 {x0:number;x1:number;y0:number;y1:number;z0:number;z1:number}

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

/** Ground-floor downtown storefronts (awnings, signboards, brass trim, planters
 * and interior display counters) for towers and urban commercial buildings.
 * Strictly disjoint from structural walls, columns, downpipes, yards and door/window swings. */
export function dressStorefronts(m:SiteModel):SiteModel {
  const c=m.profile?.frame??400,pitch=m.profile?.pitch??3200,clear=pitch-c;
  const y=m.groundElevation;
  const rooms=new Map(m.rooms.map(r=>[r.id,r]));
  const existingBoxes=m.parts.map(partBox);
  const addedBoxes:Box3[]=[];

  const canPlace=(box:Box3)=>
    !existingBoxes.some(b=>boxesOverlap(box,b))&&
    !addedBoxes.some(b=>boxesOverlap(box,b));

  const emit=(id:string,r:Rect,bottom:number,top:number,tint:string,cutawayHidden=false)=>{
    if(r.x1-r.x0<=1||r.z1-r.z0<=1||top-bottom<=1)return false;
    const size:[number,number,number]=[(r.x1-r.x0)/1000,(top-bottom)/1000,(r.z1-r.z0)/1000];
    const center:[number,number,number]=[(r.x0+r.x1-m.width)/2000,(bottom+top)/2000,(r.z0+r.z1-m.depth)/2000];
    const box:Box3={
      x0:center[0]-size[0]/2,x1:center[0]+size[0]/2,
      y0:center[1]-size[1]/2,y1:center[1]+size[1]/2,
      z0:center[2]-size[2]/2,z1:center[2]+size[2]/2,
    };
    if(!canPlace(box))return false;
    addedBoxes.push(box);
    m.parts.push({
      id:'storefront:'+id,
      kind:'frame',
      group:'ground',
      level:0,
      variant:0,
      tint,
      cutawayHidden,
      size,
      center,
    });
    return true;
  };

  const groundWalls=m.walls.filter(w=>w.exterior&&w.id.startsWith('L0:'));
  const furnishedRooms=new Set<string>();
  let bayIndex=0;

  for(const w of groundWalls) {
    const along=w.axis==='x';
    const room=rooms.get(w.rooms[0]);
    if(!room)continue;
    const sign=(along?(room.z0+room.z1)/2:(room.x0+room.x1)/2)>w.at?-1:1;
    const hidden=along?w.at===m.depth:w.at===m.width;
    const ext=(u0:number,u1:number,near:number,far:number):Rect=>{
      const v0=w.at+sign*(w.thickness/2+near),v1=w.at+sign*(w.thickness/2+far);
      return along?{x0:u0,x1:u1,z0:Math.min(v0,v1),z1:Math.max(v0,v1)}:{x0:Math.min(v0,v1),x1:Math.max(v0,v1),z0:u0,z1:u1};
    };
    const uMin=w.start+c/2+260,uMax=w.end-c/2-260;
    const doors=w.openings.filter(o=>o.type!=='window');

    for(const o of w.openings.filter(op=>op.type==='window')) {
      const bay0=Math.max(uMin,o.offset-150),bay1=Math.min(uMax,o.offset+o.width+150);
      if(bay1-bay0<1200)continue;
      if(doors.some(d=>bay0<d.offset+d.width+220&&bay1>d.offset-220))continue;

      const theme=THEMES[(m.seed+bayIndex++)%THEMES.length];
      const bid=`${w.id}:b${bayIndex}`;
      const bottom=y+o.sill,head=y+o.sill+o.height;

      // 1. Dark architectural portal piers, plinth kickplate and brass sill rail.
      const pierW=Math.min(130,o.offset-bay0);
      const rightPierW=Math.min(130,bay1-(o.offset+o.width));
      const frameTop=Math.min(y+clear,head+120);
      if(pierW>=40)emit(bid+':pier0',ext(o.offset-pierW,o.offset-10,0,90),y,frameTop,IRON,hidden);
      if(rightPierW>=40)emit(bid+':pier1',ext(o.offset+o.width+10,o.offset+o.width+rightPierW,0,90),y,frameTop,IRON,hidden);
      if(bottom-y>120) {
        emit(bid+':kick',ext(o.offset,o.offset+o.width,0,75),y,bottom-50,theme.fascia,hidden);
        emit(bid+':sill-rail',ext(o.offset-10,o.offset+o.width+10,0,105),bottom-50,bottom-5,theme.trim,hidden);
      }

      // 2. Boutique signboard fascia band across the transom / ground-floor spandrel beam.
      const fasciaBot=frameTop,fasciaTop=Math.min(y+pitch-40,fasciaBot+440);
      if(fasciaTop-fasciaBot>=240) {
        emit(bid+':fascia-back',ext(bay0,bay1,0,85),fasciaBot,fasciaTop,IRON,hidden);
        emit(bid+':fascia-board',ext(bay0+45,bay1-45,85,125),fasciaBot+40,fasciaTop-40,theme.fascia,hidden);
        emit(bid+':fascia-trim-bot',ext(bay0+25,bay1-25,85,145),fasciaBot+10,fasciaBot+38,theme.trim,hidden);
        emit(bid+':fascia-trim-top',ext(bay0+25,bay1-25,85,145),fasciaTop-38,fasciaTop-10,theme.trim,hidden);
        // Projecting blade sign on the right end of the fascia band (strictly in front of trim).
        const bu=bay1-26;
        emit(bid+':blade-arm',ext(bu-16,bu+16,145,540),fasciaTop-85,fasciaTop-55,IRON,hidden);
        emit(bid+':blade-sign',ext(bu-14,bu+14,175,515),fasciaBot+55,fasciaTop-85,theme.fascia,hidden);
        emit(bid+':blade-trim',ext(bu-18,bu+18,175,515),fasciaBot+35,fasciaBot+55,theme.trim,hidden);
      }

      // 3. Stepped boutique awning with valance and slim iron support bars.
      const aw0=o.offset+10,aw1=o.offset+o.width-10;
      if(aw1-aw0>=900&&head-y>=1850) {
        const awTop=Math.min(frameTop,head+170);
        emit(bid+':aw-bar',ext(aw0,aw1,0,100),awTop-60,awTop,IRON,hidden);
        emit(bid+':aw-step0',ext(aw0,aw1,100,360),awTop-110,awTop-45,theme.awning,hidden);
        emit(bid+':aw-step1',ext(aw0,aw1,360,620),awTop-175,awTop-110,theme.awning,hidden);
        emit(bid+':aw-step2',ext(aw0,aw1,620,860),awTop-240,awTop-175,theme.awning,hidden);
        emit(bid+':aw-valance',ext(aw0,aw1,830,860),awTop-370,awTop-240,theme.awning,hidden);
        emit(bid+':aw-trim',ext(aw0,aw1,830,868),awTop-395,awTop-370,theme.trim,hidden);
        emit(bid+':aw-strut0',ext(aw0+20,aw0+50,90,830),awTop-250,awTop-220,IRON,hidden);
        emit(bid+':aw-strut1',ext(aw1-50,aw1-20,90,830),awTop-250,awTop-220,IRON,hidden);
      }

      // 4. Flanking street-edge planters when a paved yard/apron is present.
      if(m.settings.yard) {
        const pPositions=[bay0+190,bay1-190];
        for(const [pi,pu] of pPositions.entries()) {
          if(pu-175<uMin||pu+175>uMax)continue;
          if(emit(bid+':planter'+pi,ext(pu-170,pu+170,110,450),y,y+440,PLANTER,hidden)) {
            emit(bid+':foliage'+pi,ext(pu-140,pu+140,140,420),y+440,y+760,theme.foliage,hidden);
          }
        }
      }

      // 5. Interior storefront "story" props (counter + marble top + warm backlit strip + display shelf),
      // placed well past inward window/door swing clearance so openings and walkthrough stay completely free.
      if(!room.corridor&&!furnishedRooms.has(room.id)) {
        const rc=room.clear;
        const roomW=rc.x1-rc.x0,roomD=rc.z1-rc.z0;
        const span=along?roomW:roomD,depth=along?roomD:roomW;
        if(span>=3200&&depth>=3400) {
          const inner=(u0:number,u1:number,inNear:number,inFar:number):Rect=>{
            const v0=w.at-sign*(w.thickness/2+inNear),v1=w.at-sign*(w.thickness/2+inFar);
            return along?{x0:u0,x1:u1,z0:Math.min(v0,v1),z1:Math.max(v0,v1)}:{x0:Math.min(v0,v1),x1:Math.max(v0,v1),z0:u0,z1:u1};
          };
          const uCenter=along?(rc.x0+rc.x1)/2:(rc.z0+rc.z1)/2;
          const counterLen=Math.min(2400,span-1800);
          // Place counter 1650..2250 mm inward from the exterior wall — safely past inward casement swings.
          if(counterLen>=1200) {
            const c0=uCenter-counterLen/2,c1=uCenter+counterLen/2;
            const placed=emit(`prop:${room.id}:counter-base`,inner(c0,c1,1700,2250),y,y+920,theme.counter,false);
            if(placed) {
              emit(`prop:${room.id}:counter-glow`,inner(c0+60,c1-60,1670,1700),y+860,y+915,WARM_GLOW,false);
              emit(`prop:${room.id}:counter-top`,inner(c0-40,c1+40,1650,2290),y+920,y+980,theme.top,false);
              // Display case / espresso silhouette on the counter.
              emit(`prop:${room.id}:display`,inner(c0+140,c0+680,1800,2140),y+980,y+1340,IRON,false);
              emit(`prop:${room.id}:display-trim`,inner(c0+140,c0+680,1800,2140),y+1340,y+1380,theme.trim,false);
              furnishedRooms.add(room.id);
            }
          }
        }
      }
    }
  }

  return m;
}
