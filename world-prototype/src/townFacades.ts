
import {windowUV} from "./windowAtlas.ts";
import {seedOf} from "./math.ts";
import {masonryElevation} from "./masonryElevation.ts";
import {curtainFinish,landmarkFinish,townCurtainWall} from "./curtainAtlas.ts";
import {wallCells} from "../../src/scene/buildingData.ts";
import {isYTower} from "../../src/scene/families.ts";
import {joinerySurface,rgb,surface} from "../../src/scene/materials.ts";
import type {JoineryData} from "../../src/scene/joineryData.ts";
import type {SiteModel} from "../../src/scene/siteData.ts";
import type {TownPart} from "./townArchitecture.ts";
import type {V3} from "./contracts.ts";

/** Solid balcony infill between the deck and the open handrail. The outer
 * posts locate the weather face even when a balcony faces a courtyard. */
export function balconyScreens(parts:TownPart[],hotel:boolean):TownPart[]{
  const posts=new Map<string,TownPart[]>();
  const panels:TownPart[]=[];
  for(const p of parts){
    if(p.kind==="railing" && /:balcony\d+:(outer|left|right)$/.test(p.id)){
      // The catalog also supplies continuous guards. Keep their original
      // extent for collision and bake the two faces on each axis for all LODs.
      p.collisionOnly=true;
      for(const face of [1,-1,3,-3])panels.push({...p,id:p.id+"/infill-"+face,collisionOnly:false,
        face,finish:hotel?"glass":"plain",tint:hotel?"#8eafb1":"#bfc2b5"});
      continue;
    }
    const split=p.id.indexOf(":outer:post");
    if(split<0)continue;
    const key=p.id.slice(0,split),group=posts.get(key)??[];
    group.push(p);posts.set(key,group);
  }
  for(const slab of parts){
    if(!slab.id.includes(":balcony") || !slab.id.endsWith(":slab"))continue;
    const row=posts.get(slab.id.slice(0,-5));if(!row||row.length<2)continue;
    const a=row[0].center,b=row.at(-1)!.center,alongX=Math.abs(a[0]-b[0])>Math.abs(a[2]-b[2]);
    const axis=alongX?0:2,normal=alongX?2:0,side=Math.sign(a[normal]-slab.center[normal]);
    const span=Math.abs(b[axis]-a[axis]),width=span*(hotel?.72:.82);
    if(width<1 || !side)continue;
    const height=hotel?.64:.78,depth=.09,y=slab.center[1]+slab.size[1]/2+height/2;
    const p:V3=[slab.center[0],y,slab.center[2]];
    p[axis]=Math.min(a[axis],b[axis])+.10+width/2;
    p[normal]=a[normal]-side*.10;
    const size:V3=alongX?[width,height,depth]:[depth,height,width];
    for(const face of [alongX?3:1,alongX?-3:-1,alongX?1:3,alongX?-1:-3]){
      panels.push({id:slab.id+"/infill-"+face,kind:"paving",variant:0,center:p,size,face,finish:"plain",
        tint:hotel?"#c3ae94":"#bfc2b5"});
    }
  }
  return panels;
}

/** One weather skin with exclusive areas for masonry, glass and frame.
 * Parts retain physical dimensions for collision. The renderer packs only
 * the outward quad of each part into a mesh shared by all model instances. */
export function townFacades(model:SiteModel,facade:string,catalogFacade=false,facadeTint=""):TownPart[]{
  const rooms=new Map(model.rooms.map(r=>[r.id,r]));
  const pitch=model.profile?.pitch??3000,tower=model.family==="tower";
  const wallTint=facadeTint||(facade==="plain"?surface("wall").color:"#ffffff");
  const walls=model.walls.filter(w=>w.exterior&&!w.curtain).map(w=>{
    const level=Number(/^L(-?\d+):/.exec(w.id)?.[1]??w.openings[0]?.level??0);
    const along=w.axis==="x",room=rooms.get(w.rooms[0]);
    const midpoint=room?(along?(room.z0+room.z1)/2:(room.x0+room.x1)/2):(along?model.depth:model.width)/2;
    const side=w.at<midpoint?-1:1;
    // Clear both the facade infill and the projecting structural frame.
    const face=Math.max(w.thickness,model.profile?.frame??0)/2+36;
    return {w,along,level,side,face};
  });
  const junctions=new Map<string,typeof walls>();
  for(const wall of walls)for(const u of [wall.w.start,wall.w.end]){
    const key=[wall.level,wall.along?u:wall.w.at,wall.along?wall.w.at:u].join(",");
    const joined=junctions.get(key)??[];joined.push(wall);junctions.set(key,joined);
  }
  const panels:TownPart[]=[];
  // Exterior windows opening into the same catalog room share a switch.
  // Spread the rooms over a cycle so even a small house has dark windows.
  const roomIds=[...new Set(walls.filter(({w})=>w.openings.some(o=>o.type==="window")).map(({w})=>w.rooms[0]))]
    .sort((a,b)=>seedOf(model.seed,a)-seedOf(model.seed,b));
  const use=model.family==="house"||model.family==="hotel"||model.family==="residential"?0:
    model.family==="industrial"||model.family==="warehouse"||model.family==="workshop"?2:1;
  const roomCodes=new Map(roomIds.map((id,i)=>[id,use*64+Math.floor(i*64/roomIds.length)]));
  for(const wall of walls){
    const {w,along,level,side,face}=wall;
    const base=w.openings[0]?.baseY??(model.groundElevation+level*pitch)/1000;
    const corner=(u:number)=>{
      const key=[level,along?u:w.at,along?w.at:u].join(",");
      const neighbours=junctions.get(key)??[];
      if(neighbours.some(other=>other!==wall && other.along===along))return u;
      const cross=neighbours.find(other=>other.along!==along);
      return u+(cross?cross.face*cross.side:0);
    };
    let serial=0;
    function panel(tag:string,u0:number,u1:number,h0:number,h1:number,finish:string,tint:string,returnNormal?:number){
      if(u1<=u0||h1<=h0)return;
      const u=(u0+u1)/2000,v=(w.at+side*face)/1000,y=base+(h0+h1)/2000;
      const center:V3=along?[u-model.width/2000,y,v-model.depth/2000]:[v-model.width/2000,y,u-model.depth/2000];
      const run=(u1-u0)/1000,h=(h1-h0)/1000,thickness=.008;
      panels.push({id:w.id+"/skin-"+tag+"-"+serial++,kind:"frame",variant:0,finish,tint,
        face:along?side*3:side,reveal:returnNormal?{normal:returnNormal,depth:(face-w.thickness/2)/1000+.004}:undefined,center,size:along?[run,h,thickness]:[thickness,h,run]});
    }
    const start=corner(w.start),end=corner(w.end);
    if(tower && !catalogFacade && w.openings.length && !w.openings.some(o=>o.type==="door"||o.type==="passage")){
      const floorBand=pitch*.16,divisions=Math.max(1,Math.round((end-start)/1700));
      panel("floor-band",start,end,0,floorBand,"metal",townCurtainWall.spandrel);
      for(let i=0;i<divisions;i++){
        const lo=start+(end-start)*i/divisions,hi=start+(end-start)*(i+1)/divisions;
        panel("mullion",lo,lo+54,floorBand,pitch,"metal",townCurtainWall.metal);
        panel("pane",lo+54,hi,floorBand,pitch,"glass",townCurtainWall.glass);
        panels[panels.length-1].glazedStorey=[floorBand/pitch,1];
      }
      continue;
    }
    const cuts=w.openings.map(o=>({u0:o.offset,u1:o.offset+o.width,v0:o.sill,v1:o.sill+o.height}));
    // The splash course follows the house round its corners. Taller street
    // buildings use a dressed masonry storey beneath the residential floors.
    const baseCourse=!catalogFacade&&level===0?(model.family==="house"?.62*pitch/3:model.family==="industrial"?.28*pitch:pitch):0;
    const frameTint=catalogFacade&&tower?joinerySurface("plastic").color:
      model.family==="house"?"#cfc5ac":model.family==="industrial"?"#637571":"#77786b";
    for(const r of wallCells(start,end,pitch,cuts)){
      if(r.v0<baseCourse)panel("plinth",r.u0,r.u1,r.v0,Math.min(r.v1,baseCourse),"stone-base","#cbbfae");
      if(r.v1>baseCourse)panel("wall",r.u0,r.u1,Math.max(r.v0,baseCourse),r.v1,facade,wallTint);
    }
    for(const o of w.openings){
      if(o.type==="passage")continue;
      const lo=o.offset,hi=o.offset+o.width,bottom=o.sill,top=bottom+o.height,frame=55;
      panel("jamb",lo,lo+frame,bottom,top,"metal",frameTint,along?1:3);
      panel("jamb",hi-frame,hi,bottom,top,"metal",frameTint,along?-1:-3);
      panel("head",lo+frame,hi-frame,top-frame,top,"metal",frameTint,-2);
      if(o.type==="door")continue;
      panel("sill",lo+frame,hi-frame,bottom,bottom+frame,"metal",frameTint,2);
      panel("pane",lo+frame,hi-frame,bottom+frame,top-frame,"glass","#ffffff");
      panels[panels.length-1].windowOpening=o.id;
      panels[panels.length-1].roomCode=roomCodes.get(w.rooms[0]);
    }
  }
  return panels;
}

/** The landmark generator splits its three wings into glazing runs at each
 * setback. Keep its real entry gaps, and tessellate floor bands in the same
 * plane as the glass so they cannot compete in the depth buffer. */
export function landmarkFacades(model:SiteModel,joinery:JoineryData):TownPart[]{
  const panels:TownPart[]=[],pitch=(model.profile?.pitch??4000)/1000,ground=model.groundElevation/1000;
  const yTower=isYTower(model);
  for(const opening of joinery.openings.filter(o=>o.glazing==="curtain"))for(const leaf of opening.leaves){
    const [dx,,dz]=leaf.along,[x,bottom,z]=leaf.pivot;
    const yaw=Math.atan2(dz,dx),sign=Math.sign(yTower?-dz*x+dx*z:-dz*leaf.outward[0]+dx*leaf.outward[2])||1;
    const outward=(yTower?.14:0)*sign;
    const panel=(a:number,b:number,lo:number,hi:number,finish:string,tint:string,tag:string)=>{
      if(hi-lo<.001 || b-a<.001)return;
      const u=(a+b)/2;
      panels.push({id:opening.id+"/skin-"+tag+"-"+panels.length,kind:"frame",variant:0,
        face:sign*3,yaw,finish,tint,center:[x+dx*u-dz*outward,(lo+hi)/2,z+dz*u+dx*outward],size:[b-a,hi-lo,.008]});
    };
    const top=bottom+leaf.height;
    for(let level=Math.floor((bottom-ground+.01)/pitch);ground+level*pitch<top;level++){
      const ceiling=ground+(level+1)*pitch,lo=Math.max(bottom,ceiling-pitch),hi=Math.min(top,ceiling);
      const transom=Math.max(lo,Math.min(hi,ceiling-.84));
      panel(0,leaf.width,transom,hi,"metal",townCurtainWall.spandrel,"floor-band");
      const bays=Math.max(1,Math.round(leaf.width/1.8));
      for(let i=0;i<bays;i++){
        const a=i*leaf.width/bays,b=(i+1)*leaf.width/bays;
        panel(a,a+.06,lo,transom,"metal",townCurtainWall.metal,"mullion");
        panel(a+.06,b,lo,transom,"glass",townCurtainWall.glass,"pane");
        if(transom>lo+.001)panels[panels.length-1].glazedStorey=[(lo-(ceiling-pitch))/pitch,(transom-(ceiling-pitch))/pitch];
      }
    }
  }
  return panels;
}

/** At skyline distance vertical mullions fall below a pixel. Fold their
 * coverage into the colour of one continuous band per facade run and floor. */
export function skylineCurtain(panels:TownPart[]){
  const rows=new Map<string,TownPart[]>(),keep:TownPart[]=[];
  for(const p of panels){
    if(!p.id.includes("/skin-mullion-")&&!p.id.includes("/skin-pane-")){keep.push(p);continue;}
    const key=p.id.split("/skin-")[0]+"/"+p.center[1]+"/"+p.size[1];
    const row=rows.get(key)??[];row.push(p);rows.set(key,row);
  }
  for(const row of rows.values()){
    const pane=row.find(p=>p.finish==="glass");
    if(!pane||!row.some(p=>p.finish==="metal")){keep.push(...row);continue;}
    const yaw=pane.yaw??0,along=Math.abs(pane.face!)===3;
    const dx=along?Math.cos(yaw):-Math.sin(yaw),dz=along?Math.sin(yaw):Math.cos(yaw);
    const coord=(p:TownPart)=>p.center[0]*dx+p.center[2]*dz;
    let lo=Infinity,hi=-Infinity,cap=0;
    for(const p of row){
      const u=coord(p),w=p.size[along?0:2];lo=Math.min(lo,u-w/2);hi=Math.max(hi,u+w/2);
      if(p.finish==="metal")cap+=w;
    }
    const delta=(lo+hi)/2-coord(pane),ratio=cap/(hi-lo),size:V3=[...pane.size];
    size[along?0:2]=hi-lo;
    const glass=parseInt(pane.tint!.slice(1),16),metal=parseInt(townCurtainWall.metal.slice(1),16);
    const mixed=[16,8,0].map(bits=>Math.round(((glass>>bits)&255)*(1-ratio)+((metal>>bits)&255)*ratio).toString(16).padStart(2,"0"));
    keep.push({...pane,id:pane.id+"-skyline",size,tint:"#"+mixed.join(""),center:[pane.center[0]+delta*dx,pane.center[1],pane.center[2]+delta*dz]});
  }
  return keep;
}

/** Replace the two bands of each curtain-wall floor with one textured
 * elevation. Contiguous floors with the same footprint form one quad. */
export function filteredCurtain(coarse:TownPart[]){
  const bands=new Map<string,TownPart[]>(),used=new Set<TownPart>();
  const columns=new Map<string,TownPart[]>();
  const root=(p:TownPart)=>p.id.slice(0,p.id.indexOf("/skin-"));
  for(const p of coarse){
    if(!p.id.includes("/skin-floor-band-"))continue;
    const id=root(p),group=bands.get(id)??[];group.push(p);bands.set(id,group);
  }
  for(const pane of coarse){
    if(!pane.id.endsWith("-skyline"))continue;
    const bottom=pane.center[1]-pane.size[1]/2,top=pane.center[1]+pane.size[1]/2;
    const band=bands.get(root(pane))?.find(p=>!used.has(p) && (
      Math.abs(p.center[1]+p.size[1]/2-bottom)<.00001 || Math.abs(p.center[1]-p.size[1]/2-top)<.00001));
    if(!band)continue;
    const along=Math.abs(pane.face!)===3,width=pane.size[along?0:2],topBand=band.center[1]>pane.center[1];
    const pitch=band.size[1]+pane.size[1],bays=Math.max(1,Math.round(width/(topBand?1.8:1.7)));
    const low=topBand?bottom:bottom-band.size[1];
    const panel:TownPart={...pane,finish:topBand?landmarkFinish:curtainFinish,tint:"#ffffff",
      center:[pane.center[0],low+pitch/2,pane.center[2]],size:[pane.size[0],pitch,pane.size[2]],
      curtainUV:{bays,pitch,topBand}};
    const key=[...panel.center.filter((_,i)=>i!==1),width,pane.face!,pane.yaw??0,pitch,bays,Number(topBand)]
      .map(v=>Math.round(v*1e5)).join("/");
    const group=columns.get(key)??[];group.push(panel);columns.set(key,group);
    used.add(band);used.add(pane);
  }
  const result=coarse.filter(p=>!used.has(p));
  for(const runs of columns.values()){
    runs.sort((a,b)=>a.center[1]-b.center[1]);
    let last:TownPart|undefined;
    for(const p of runs){
      if(last && Math.abs(last.center[1]+last.size[1]/2-(p.center[1]-p.size[1]/2))<.00001){
        last.center[1]+=p.size[1]/2;last.size[1]+=p.size[1];
      }else{result.push(p);last=p;}
    }
  }
  return result;
}

export function facadeGeometry(parts:TownPart[]){
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  const palette=new Map<string,number[]>();
  for(const p of parts){
    const [x,y,z]=p.center,[w,h,d]=p.size,along=Math.abs(p.face!)===3,side=Math.sign(p.face!);
    const sign=along?side:-side,half=(along?w:d)*.5;
    const first=positions.length/3;
    let color=palette.get(p.tint!);
    if(!color){color=rgb(p.tint!);palette.set(p.tint!,color);}
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const xx=x+(along?u*half*sign:side*w*.5), yy=y+v*h*.5, zz=z+(along?side*d*.5:u*half*sign);
      const c=Math.cos(p.yaw??0),s=Math.sin(p.yaw??0),rx=xx-x,rz=zz-z;
      positions.push(x+c*rx-s*rz,yy,z+s*rx+c*rz);
      const nx=along?0:side,nz=along?side:0;
      normals.push(c*nx-s*nz,0,s*nx+c*nz);
      if(p.curtainUV){
        const {bays,pitch,topBand}=p.curtainUV;
        uvs.push((1+u)*bays/2,(topBand?1-v:1+v)*h/(2*pitch));
      }else if(p.windowOpening)uvs.push(...windowUV(p.windowOpening,u,v,half*2,p.roomCode));
      else if(p.finish==="glass"){
        // Individual curtain panes and the filtered elevation express height
        // in storeys. Balcony glass has no occupied room behind the panel.
        const h=p.glazedStorey;
        uvs.push(h&&p.yaw!==undefined?-3:(u+1)*.5,h?h[0]+(v+1)*.5*(h[1]-h[0]):-1);
      }
      else uvs.push(along?xx:zz,yy);
      colors.push(...color,1);
    }
    indices.push(first,first+1,first+2,first,first+2,first+3);
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),uvs:new Float32Array(uvs),
    colors:new Float32Array(colors),indices:new Uint32Array(indices)};
}


export function buildTownSkins(faces:TownPart[],tower:boolean,model:SiteModel,facade:string){
  const coarse=tower?skylineCurtain(faces):faces;
  const groups=(parts:TownPart[])=>{
    const byFinish=new Map<string,TownPart[]>();
    for(const p of parts){const finish=p.windowOpening?"street-glazing":p.finish!;const group=byFinish.get(finish)??[];group.push(p);byFinish.set(finish,group);}
    return byFinish;
  };
  const fineGroups=groups(faces),coarseGroups=tower?groups(filteredCurtain(coarse)):fineGroups;
  const finishes=new Set([...fineGroups.keys(),...coarseGroups.keys()]);
  const skins=Array.from(finishes,finish=>{
    const fine=fineGroups.get(finish)??[],distant=coarseGroups.get(finish)??[];
    if(finish===facade && facade==="plain"){
      const geometry=facadeGeometry(fine);
      return {finish,geometry,middleUsesNear:true,distant:geometry};
    }
    if(finish===facade||finish==="stone-base")return {finish,geometry:masonryElevation(fine,model),
      middleUsesNear:true,distant:masonryElevation(distant,model,true)};
    return {finish,geometry:facadeGeometry(fine),distant:finish==="street-glazing" ||
      tower&&(finish==="glass"||finish==="metal"||finish===curtainFinish||finish===landmarkFinish)?facadeGeometry(distant):undefined};
  });
  return {skins,coarse};
}
