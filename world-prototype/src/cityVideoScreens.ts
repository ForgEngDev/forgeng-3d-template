declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
import type {GeometryData,InstancedMesh,PointLight,Scene} from "forgeng";
import type {BuildingPart} from "../../src/scene/buildingData.ts";
import type {V3,World,XZ} from "./contracts.ts";
import {sitePoint} from "./townPlan.ts";

/** Parcels forming "Obala Times Square" along the main central boulevard
 * (mid-rise 9–22 floor commercial buildings — deliberately off the supertall tower). */
export const VIDEO_SQUARE_PARCELS=new Set(["D4","E2","L3","N1","D3","E1"]);

type FeedKind="hero"|"arena"|"neon"|"expo"|"ticker";
interface ScreenSpec {
  center:V3;
  w:number;
  h:number;
  depth:number;
  nx:number;
  nz:number;
  /** UV rectangle [u0, v0, u1, v1] inside the 1024x512 animated video atlas. */
  uv:[number,number,number,number];
  feed:FeedKind;
}

export interface CityVideoScreens {
  mesh:GeometryData;
  frames:BuildingPart[];
  texture:GPUTexture;
  apply(object:InstancedMesh):void;
  setTime(time:"day"|"dawn"|"dusk"|"night"):void;
  update(seconds:number,eye:ArrayLike<number>):void;
  emitReflections(emit:(center:V3,half:V3,yaw:number,color:readonly number[],glow:number)=>void,seconds:number):void;
  destroy():void;
}

const FRAME_TINT="#181d24";
const ATLAS_W=1024,ATLAS_H=512;

type ScreenMaterial={
  setAlbedoTexture(v:GPUTextureView):void;
  setEmissiveTexture(v:GPUTextureView):void;
  setEmissive(n:number):void;
  setRoughness(n:number):void;
  setTextureSampler(s:GPUSampler):void;
};

function pushScreenQuad(
  s:ScreenSpec,
  positions:number[],normals:number[],uvs:number[],indices:number[],
){
  const yaw=Math.atan2(-s.nx,s.nz);
  const rx=Math.cos(yaw),rz=Math.sin(yaw);
  const [u0,v0,u1,v1]=s.uv;
  const hw=s.w*.5,hh=s.h*.5,hd=s.depth*.5;
  const start=positions.length/3;
  // Front glowing LED screen face (+normal)
  const corners:[number,number,number,number][]=[
    [-hw,-hh,u0,v1],[hw,-hh,u1,v1],[hw,hh,u1,v0],[-hw,hh,u0,v0],
  ];
  for(const [lx,ly,tu,tv] of corners){
    positions.push(s.center[0]+rx*lx+s.nx*hd,s.center[1]+ly,s.center[2]+rz*lx+s.nz*hd);
    normals.push(s.nx,0,s.nz);
    uvs.push(tu,tv);
  }
  indices.push(start,start+1,start+2,start,start+2,start+3);
}

/** Draw all 4 live animated LED feeds into the shared 1024x512 canvas atlas:
 *  - Top-left  (0,0,512,216):  Main cycling campaign (Airlines / Solar EV / Summer Jazz)
 *  - Top-right (512,0,512,216): Arena & Cinema animated spotlight screen
 *  - Mid-left  (0,216,512,200): Vertical/portrait Neon Music & Fashion equalizer screen
 *  - Mid-right (512,216,512,200): Coastal Luxury & Expo interactive wave screen
 *  - Bottom    (0,416,1024,96): Smooth scrolling downtown LED news & event ticker */
function drawVideoAtlas(ctx:CanvasRenderingContext2D,t:number){
  const label=(s:string,x:number,y:number,h:number,max:number,align:CanvasTextAlign="left",weight="bold")=>{
    ctx.font=`${weight} ${h}px Arial, sans-serif`;ctx.textBaseline="middle";ctx.textAlign=align;ctx.fillText(s,x,y,max);
  };

  // --- FEED 0: Top-Left (0, 0, 512, 216) — Cycling Main Hero Campaign ---
  {
    ctx.save();ctx.beginPath();ctx.rect(0,0,512,216);ctx.clip();
    const slide=Math.floor(t/6)%3;
    const phase=(t%6)/6;
    const g=ctx.createLinearGradient(0,0,512,216);
    if(slide===0){
      g.addColorStop(0,"#07254a");g.addColorStop(.55,"#0e6ba8");g.addColorStop(1,"#32c5ff");
    }else if(slide===1){
      g.addColorStop(0,"#091426");g.addColorStop(.5,"#0f4c5c");g.addColorStop(1,"#00f5d4");
    }else{
      g.addColorStop(0,"#5f0f40");g.addColorStop(.5,"#c9184a");g.addColorStop(1,"#ff9f1c");
    }
    ctx.fillStyle=g;ctx.fillRect(0,0,512,216);
    // Animated sweeping light ribbons
    ctx.globalAlpha=.22;ctx.fillStyle="#ffffff";
    for(let k=0;k<3;k++){
      const x=((t*95+k*190)%680)-120;
      ctx.beginPath();ctx.moveTo(x,216);ctx.lineTo(x+90,0);ctx.lineTo(x+135,0);ctx.lineTo(x+45,216);ctx.closePath();ctx.fill();
    }
    ctx.globalAlpha=1;
    // Pulsing accent graphic on right
    const pulse=1+.08*Math.sin(t*3.2);
    ctx.strokeStyle=slide===2?"#ffe066":"#72efdd";ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(432,108,46*pulse,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(432,108,28/pulse,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle="#ffffff";
    if(slide===0){
      label("COASTLINE AIR",28,62,44,340);
      ctx.fillStyle="#ffd166";label("DIRECT TO 48 CITIES",28,118,22,340,"left","700");
      ctx.fillStyle="#e0f4ff";label("BOOK NOW · OBALA INTERNATIONAL",28,162,15,340,"left","600");
    }else if(slide===1){
      label("SOLAR GT EV",28,62,46,340);
      ctx.fillStyle="#72efdd";label("ZERO EMISSIONS · 680 KM",28,118,22,340,"left","700");
      ctx.fillStyle="#ffffff";label("TEST DRIVE AT CENTRAL PLAZA",28,162,15,340,"left","600");
    }else{
      label("HARBOR JAZZ",28,62,46,340);
      ctx.fillStyle="#ffe066";label("LIVE TONIGHT · 8:00 PM",28,118,23,340,"left","700");
      ctx.fillStyle="#fff0f3";label("WATERFRONT STAGE · FREE ENTRY",28,162,15,340,"left","600");
    }
    // Slide progress bar
    ctx.fillStyle="rgba(255,255,255,0.28)";ctx.fillRect(28,194,310,5);
    ctx.fillStyle="#ffffff";ctx.fillRect(28,194,310*phase,5);
    ctx.restore();
  }

  // --- FEED 1: Top-Right (512, 0, 512, 216) — Arena & Cinema Spotlight ---
  {
    ctx.save();ctx.translate(512,0);ctx.beginPath();ctx.rect(0,0,512,216);ctx.clip();
    const alt=Math.floor((t+3)/7)%2;
    const g=ctx.createLinearGradient(0,0,512,216);
    if(alt===0){g.addColorStop(0,"#091b14");g.addColorStop(1,"#14532d");}
    else{g.addColorStop(0,"#140d2e");g.addColorStop(1,"#3b1d7a");}
    ctx.fillStyle=g;ctx.fillRect(0,0,512,216);
    // Sweeping stadium/cinema searchlight cones
    for(const [i,originX] of [90,420].entries()){
      const ang=Math.sin(t*1.6+i*2.1)*.42;
      ctx.save();ctx.translate(originX,220);ctx.rotate(ang);
      ctx.fillStyle=alt===0?"rgba(163,255,96,0.16)":"rgba(255,200,87,0.18)";
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-55,-260);ctx.lineTo(55,-260);ctx.closePath();ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle=alt===0?"#a8ff60":"#ffc857";
    ctx.fillRect(28,34,110,6);
    ctx.fillStyle="#ffffff";
    label(alt===0?"CAPE ARENA":"GRAND IMAX",28,84,46,450);
    ctx.fillStyle=alt===0?"#a8ff60":"#ffc857";
    label(alt===0?"CHAMPIONSHIP FINALS · LIVE":"WORLD PREMIERE · TONIGHT",28,140,22,450);
    ctx.fillStyle="rgba(255,255,255,0.85)";
    label(alt===0?"DOORS OPEN 6:30 PM · SPORTS DISTRICT":"TICKETS AT CENTRAL SQUARE BOX OFFICE",28,180,15,450,"left","600");
    ctx.restore();
  }

  // --- FEED 2: Mid-Left (0, 216, 512, 200) — Neon Music & Fashion Equalizer ---
  {
    ctx.save();ctx.translate(0,216);ctx.beginPath();ctx.rect(0,0,512,200);ctx.clip();
    const g=ctx.createLinearGradient(0,0,0,200);
    g.addColorStop(0,"#1a0933");g.addColorStop(.55,"#6d1b7b");g.addColorStop(1,"#ff2a85");
    ctx.fillStyle=g;ctx.fillRect(0,0,512,200);
    // Live animated equalizer bars along bottom
    const bars=22,bw=512/bars;
    for(let b=0;b<bars;b++){
      const amp=.25+.75*(.5+.5*Math.sin(t*4.5+b*.65)*Math.cos(t*2.3-b*.35));
      const bh=16+amp*68;
      ctx.fillStyle=b%2?"rgba(92,225,230,0.75)":"rgba(255,224,102,0.75)";
      ctx.fillRect(b*bw+4,196-bh,bw-8,bh);
    }
    ctx.fillStyle="#ffffff";
    label("MUSIC WEEK",256,54,48,460,"center");
    ctx.fillStyle="#5ce1e6";
    label("OBALA SQUARE · LIVE STAGE",256,104,22,460,"center","700");
    ctx.restore();
  }

  // --- FEED 3: Mid-Right (512, 216, 512, 200) — Coastal Luxury & Expo Wave ---
  {
    ctx.save();ctx.translate(512,216);ctx.beginPath();ctx.rect(0,0,512,200);ctx.clip();
    const g=ctx.createLinearGradient(0,0,512,200);
    g.addColorStop(0,"#073b4c");g.addColorStop(.6,"#118ab2");g.addColorStop(1,"#06d6a0");
    ctx.fillStyle=g;ctx.fillRect(0,0,512,200);
    // Animated glowing ocean sine waves
    ctx.strokeStyle="rgba(255,255,255,0.35)";ctx.lineWidth=3;
    for(let w=0;w<3;w++){
      ctx.beginPath();
      for(let x=0;x<=512;x+=16){
        const y=148+w*14+Math.sin(x*.025+t*3+w*1.4)*10;
        if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.fillStyle="#ffd166";
    label("EXPO OBALA 2026",256,56,42,460,"center");
    ctx.fillStyle="#ffffff";
    label("FUTURE ARCHITECTURE & DESIGN",256,106,20,460,"center","700");
    ctx.restore();
  }

  // --- FEED 4: Bottom Strip (0, 416, 1024, 96) — Continuous Scrolling LED News Ticker ---
  {
    ctx.save();ctx.translate(0,416);ctx.beginPath();ctx.rect(0,0,1024,96);ctx.clip();
    ctx.fillStyle="#0a0e14";ctx.fillRect(0,0,1024,96);
    ctx.fillStyle="#00e5ff";ctx.fillRect(0,0,1024,5);
    ctx.fillStyle="#ffd166";ctx.fillRect(0,91,1024,5);
    const ticker="   ★  OBALA CENTRAL SQUARE  ★  HARBOR JAZZ FESTIVAL TONIGHT 8:00 PM  ★  EXPRESS METRO M1 EVERY 4 MIN  ★  CLEAR COASTAL SKIES 24°C  ★  MODERN ART MUSEUM OPEN DAILY  ★  CAPE ARENA CHAMPIONSHIP SATURDAY  ★  ";
    ctx.font="bold 42px Arial, sans-serif";ctx.textBaseline="middle";ctx.textAlign="left";
    const textW=ctx.measureText(ticker).width;
    const scroll=(t*140)%textW;
    ctx.fillStyle="#ffe8a3";
    ctx.fillText(ticker,-scroll,50);
    ctx.fillText(ticker,textW-scroll,50);
    ctx.restore();
  }
}

function feedBounceColor(feed:FeedKind,t:number):[number,number,number]{
  if(feed==="hero"){
    const slide=Math.floor(t/6)%3;
    if(slide===0)return [.28,.76,1.0];   // Coastline Air cyan-blue
    if(slide===1)return [.22,.96,.84];   // Solar GT EV teal
    return [1.0,.46,.32];                // Harbor Jazz magenta-amber
  }
  if(feed==="arena"){
    const alt=Math.floor((t+3)/7)%2;
    return alt===0?[.42,.95,.46]:[.68,.46,1.0]; // Cape Arena green / Grand IMAX violet-gold
  }
  if(feed==="neon")return [.96,.36,.78];        // Music Week neon magenta-cyan
  if(feed==="expo")return [.24,.84,.88];        // Expo Obala coastal turquoise
  return [1.0,.86,.58];
}

export function createCityVideoScreens(world:World,device:GPUDevice,scene?:Scene):CityVideoScreens|undefined{
  const region=world.region;
  if(!region?.models.length)return undefined;
  const screens:ScreenSpec[]=[],frames:BuildingPart[]=[];
  let centerSumX=0,centerSumZ=0,screenCount=0;

  const addScreen=(id:string,center:V3,w:number,h:number,nx:number,nz:number,uv:ScreenSpec["uv"],feed:FeedKind,depth=.22)=>{
    screens.push({center,w,h,depth,nx,nz,uv,feed});
    const yaw=Math.atan2(-nx,nz),border=.20;
    frames.push({
      id:id+"-casing",kind:"frame",variant:0,
      center:[center[0]-nx*.08,center[1],center[2]-nz*.08],
      size:[w+border*2,h+border*2,depth],yaw,tint:FRAME_TINT,
    });
    centerSumX+=center[0];centerSumZ+=center[2];screenCount++;
  };

  // UV rects inside 1024x512 atlas
  const UV_HERO:[number,number,number,number]=[.004,.008,.496,.414];
  const UV_ARENA:[number,number,number,number]=[.504,.008,.996,.414];
  const UV_NEON:[number,number,number,number]=[.004,.428,.496,.806];
  const UV_EXPO:[number,number,number,number]=[.504,.428,.996,.806];
  const UV_TICKER:[number,number,number,number]=[.004,.820,.996,.992];

  for(const [i,site] of region.sites.entries()){
    if(!site.civicParcel||!VIDEO_SQUARE_PARCELS.has(site.civicParcel))continue;
    const model=region.models[site.model];
    if(!model)continue;
    const exLen=Math.hypot(model.exit[0],model.exit[1])||1;
    const ex=model.exit[0]/exLen,ez=model.exit[1]/exLen;
    const tx=-ez,tz=ex;
    const halfDepth=Math.abs(ex)*model.width*.5+Math.abs(ez)*model.depth*.5;
    const halfWidth=Math.abs(ez)*model.width*.5+Math.abs(ex)*model.depth*.5;
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
    const toWorldDir=(lx:number,lz:number):XZ=>[c*lx-s*lz,s*lx+c*lz];
    const [fnx,fnz]=toWorldDir(ex,ez);
    const sillY=site.origin[1]+model.entryHeight;
    const pid=site.civicParcel;

    // Determine which side corner faces the central boulevard intersection (u = 105 or u = 0)
    const eastCorner=pid==="D4"||pid==="E2"||pid==="D3"||pid==="E1";
    const cornerSign=(pid==="D4"||pid==="D3"||pid==="N1")?-1:1;

    // 1. Continuous glowing LED News Ticker wrapping above ground-floor shopfronts
    const tickerW=Math.min(18,halfWidth*1.45);
    const tickerShift=cornerSign*(halfWidth-tickerW*.5-.6);
    const [tkx,tkz]=sitePoint(site,ex*(halfDepth+.42)+tx*tickerShift,ez*(halfDepth+.42)+tz*tickerShift);
    addScreen(`vs-ticker-${pid}`,[tkx,sillY+4.45,tkz],tickerW,1.18,fnx,fnz,UV_TICKER,"ticker",.18);

    // 2. Monumental Main Boulevard Animated LED Video Wall (2nd–4th floor level)
    const mainW=Math.min(11.6,halfWidth*1.05),mainH=mainW*.48;
    const mainShift=cornerSign*(halfWidth-mainW*.5-.9);
    const [mx,mz]=sitePoint(site,ex*(halfDepth+.46)+tx*mainShift,ez*(halfDepth+.46)+tz*mainShift);
    const mainFeed:FeedKind=(pid==="D4"||pid==="N1")?"hero":(pid==="E2"||pid==="D3")?"arena":"expo";
    const mainUv=mainFeed==="hero"?UV_HERO:mainFeed==="arena"?UV_ARENA:UV_EXPO;
    addScreen(`vs-main-${pid}`,[mx,sillY+8.6,mz],mainW,mainH,fnx,fnz,mainUv,mainFeed,.24);

    // 3. Cross-street Wrap-Around Companion LED Video Screen on the adjacent corner wall
    const [snx,snz]=toWorldDir(tx*cornerSign,tz*cornerSign);
    const sideW=Math.min(9.2,halfDepth*.85),sideH=sideW*.50;
    const alongFront=halfDepth-sideW*.5-1.1;
    const [sx,sz]=sitePoint(site,tx*cornerSign*(halfWidth+.46)+ex*alongFront,tz*cornerSign*(halfWidth+.46)+ez*alongFront);
    const sideFeed:FeedKind=(pid==="D4"||pid==="L3")?"neon":(pid==="E2"||pid==="E1")?"hero":"arena";
    const sideUv=sideFeed==="neon"?UV_NEON:sideFeed==="hero"?UV_HERO:UV_ARENA;
    addScreen(`vs-side-${pid}`,[sx,sillY+8.6,sz],sideW,sideH,snx,snz,sideUv,sideFeed,.24);

    // 4. Upper-tier Vertical Neon LED Feature Screen on 16+ floor corner buildings (D4, E2, D3, E1)
    if(eastCorner&&model.floors>=14){
      const vertW=5.2,vertH=8.6;
      const vShift=cornerSign*(halfWidth-vertW*.5-1.0);
      const [vx,vz]=sitePoint(site,ex*(halfDepth+.46)+tx*vShift,ez*(halfDepth+.46)+tz*vShift);
      const vFeed:FeedKind=i%2?"neon":"expo";
      addScreen(`vs-tall-${pid}`,[vx,sillY+17.2,vz],vertW,vertH,fnx,fnz,vFeed==="neon"?UV_NEON:UV_EXPO,vFeed,.24);
    }
  }

  if(!screens.length)return undefined;
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(const sc of screens)pushScreenQuad(sc,positions,normals,uvs,indices);
  const mesh:GeometryData={
    positions:Float32Array.from(positions),normals:Float32Array.from(normals),
    uvs:Float32Array.from(uvs),indices:Uint32Array.from(indices),
  };

  const canvas=document.createElement("canvas");
  canvas.width=ATLAS_W;canvas.height=ATLAS_H;
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  const texture=device.createTexture({
    label:"Obala Square animated LED video screens",
    size:[ATLAS_W,ATLAS_H],format:"rgba8unorm-srgb",mipLevelCount:1,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,
  });
  const upload=(t:number)=>{
    drawVideoAtlas(ctx,t);
    const {data}=ctx.getImageData(0,0,ATLAS_W,ATLAS_H);
    device.queue.writeTexture({texture,mipLevel:0},data,{bytesPerRow:ATLAS_W*4},[ATLAS_W,ATLAS_H]);
  };
  upload(0);

  const sqX=centerSumX/screenCount,sqZ=centerSumZ/screenCount;
  let mat:ScreenMaterial|undefined,lastUpload=-1;
  let mode:"day"|"dawn"|"dusk"|"night"="day";
  const emissiveFor=(time:"day"|"dawn"|"dusk"|"night")=>time==="night"?1.35:time==="day"?.55:.95;

  // Dynamic colored bounce lights cast by the 2 closest large LED video walls onto nearby
  // tree canopies, palms, facades, vehicles, and sidewalks at dusk/night.
  type BounceLight=PointLight&{setEnabled(on:boolean):void;setShadowParticipation(on:boolean):void;setColor?(r:number,g:number,b:number):void;setIntensity?(v:number):void};
  const emitterScreens=screens.filter(s=>s.feed!=="ticker");
  const bounceLights:BounceLight[]=[];
  const ensureBounceLights=()=>{
    if(!scene||bounceLights.length||!emitterScreens.length)return;
    for(let i=0;i<Math.min(4,emitterScreens.length);i++){
      const light=scene.add.pointLight({position:[sqX,60,sqZ],color:[.5,.85,.96],intensity:2.8,range:30}) as BounceLight;
      light.setAttenuation(1,.052,.018);
      light.setShadowParticipation(false);
      light.setEnabled(false);
      bounceLights.push(light);
    }
  };
  const syncBounceLights=(t:number,eye:ArrayLike<number>)=>{
    if(!scene)return;
    const active=mode==="night"||mode==="dusk";
    const sqDist=Math.hypot(eye[0]-sqX,eye[2]-sqZ);
    if(!active||sqDist>380){
      for(const l of bounceLights)l.setEnabled(false);
      return;
    }
    ensureBounceLights();
    const ranked=emitterScreens
      .map(s=>({s,d:(s.center[0]-eye[0])**2+(s.center[2]-eye[2])**2}))
      .filter(e=>e.d<260*260)
      .sort((a,b)=>a.d-b.d);
    const chosen:ScreenSpec[]=[];
    for(const {s} of ranked){
      if(chosen.some(c=>(c.center[0]-s.center[0])**2+(c.center[2]-s.center[2])**2<18*18))continue;
      chosen.push(s);
      if(chosen.length>=bounceLights.length)break;
    }
    const distFade=sqDist<=240?1:Math.max(0,1-(sqDist-240)/140);
    const power=(mode==="night"?2.8:1.5)*distFade*distFade*(3-2*distFade);
    for(let i=0;i<bounceLights.length;i++){
      const light=bounceLights[i],sc=chosen[i];
      if(!sc){light.setEnabled(false);continue;}
      const raw=feedBounceColor(sc.feed,t);
      // Soften saturation slightly toward warm white so LED walls tint palms & facades naturally.
      const col:[number,number,number]=[raw[0]*.75+.24,raw[1]*.75+.23,raw[2]*.75+.22];
      light.setPosition(sc.center[0]+sc.nx*3.8,sc.center[1],sc.center[2]+sc.nz*3.8);
      if(light.setColor)light.setColor(col[0],col[1],col[2]);else light.color.set(col);
      if(light.setIntensity)light.setIntensity(power);else light.intensity=power;
      light.setEnabled(true);
    }
  };

  return {
    mesh,frames,texture,
    apply(object:InstancedMesh){
      mat=object.getMaterial() as ScreenMaterial;
      mat.setAlbedoTexture(texture.createView());
      mat.setEmissiveTexture(texture.createView());
      mat.setEmissive(emissiveFor(mode));
      mat.setRoughness(.28);
      mat.setTextureSampler(device.createSampler({minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4}));
      (object as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
    },
    setTime(time){
      mode=time;
      mat?.setEmissive(emissiveFor(time));
      if(time==="day")for(const l of bounceLights)l.setEnabled(false);
    },
    update(seconds,eye){
      // Only animate when camera is within 700 m of Central Square, throttled to ~8 FPS (< 0.15 ms)
      if((eye[0]-sqX)**2+(eye[2]-sqZ)**2>700*700){
        for(const l of bounceLights)l.setEnabled(false);
        return;
      }
      if(seconds-lastUpload<.125)return;
      lastUpload=seconds;
      upload(seconds);
      syncBounceLights(seconds,eye);
    },
    emitReflections(emit,seconds){
      const glow=mode==="night"?1:mode==="dusk"?.75:.45;
      for(const sc of screens){
        const yaw=Math.atan2(sc.nz,sc.nx);
        emit(sc.center,[Math.max(.35,sc.depth),sc.h*.5,sc.w*.5],yaw,feedBounceColor(sc.feed,seconds),glow);
      }
    },
    destroy(){
      if(scene){
        for(const l of bounceLights){l.setEnabled(false);scene.getRenderApi().unregisterLight(l);}
      }
      bounceLights.length=0;
    },
  };
}
