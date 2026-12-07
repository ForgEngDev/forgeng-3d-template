import type {DirectionalLight} from "forgeng";
import {MAP_HALF,NORTH,WEST} from "./terrain.ts";

export const SUN_MAP_SIZE=2048;
export const ISLAND_SHADOW_EXTENT=Math.ceil(Math.hypot(MAP_HALF,MAP_HALF,900))+160;
export const ISLAND_LIGHT_CENTER:[number,number,number]=[WEST+MAP_HALF,300,NORTH+MAP_HALF];
const radii=[144,240,384,576,896,1408,2176,3328,ISLAND_SHADOW_EXTENT];
// The first camera cascade covers the street; the second includes the far
// side of a viaduct. The manual light frustum encloses both sets of casters.
export const streetShadows={near:72,far:460,upstream:900,blend:14} as const;
export function streetShadowView(walking:boolean,distance:number,wasStreet:boolean){
  return walking||distance<(wasStreet?220:175);
}

// Direction, direct illuminance and diffuse sky fill change together. The
// photographic environment supplies the reflection and the broad sky light.
export const daylight={
  day:{direction:[-.65,-.61,-.42],sun:[1,.934,.82],intensity:2.07,
    sky:[.66,.81,1],ambient:.175,ibl:.51,background:.82,shadowStrength:.97},
  dusk:{direction:[-.83,-.23,-.30],sun:[1,.57,.32],intensity:.94,
    sky:[.65,.74,1],ambient:.155,ibl:.30,background:.23,shadowStrength:.93},
  night:{direction:[.42,-.62,-.68],sun:[.56,.68,.96],intensity:.075,
    sky:[.42,.54,.88],ambient:.048,ibl:.065,background:.018,shadowStrength:.88}
} as const;

export type SolarMode="day"|"dusk"|"night";
export interface SolarState {
  hour:number;
  mode:SolarMode;
  label:string;
  direction:[number,number,number];
  sun:[number,number,number];
  intensity:number;
  sky:[number,number,number];
  ambient:number;
  ibl:number;
  background:number;
  shadowStrength:number;
  fog:[number,number,number];
  fogDensityClear:number;
  fogDensityHazy:number;
}

export const presetHours:Record<SolarMode,number>={day:15.5,dusk:18.85,night:22.0};

const clamp01=(v:number)=>Math.min(1,Math.max(0,v));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const lerp3=(a:readonly number[],b:readonly number[],t:number):[number,number,number]=>[
  lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t),
];
const smoothstep=(edge0:number,edge1:number,x:number)=>{
  const t=clamp01((x-edge0)/(edge1-edge0));
  return t*t*(3-2*t);
};

/** Continuous 24-hour solar arc (0..24 h) driving sun direction, sky/IBL, fog, and day/dusk/night mode. */
export function sunStateAt(rawHour:number):SolarState {
  const hour=((rawHour%24)+24)%24;
  // Solar altitude: rises around 06:00, peaks at 12:30, sets around 19:00.
  const solarAngle=(hour-6.0)/13.0*Math.PI; // 0 at 06:00, pi/2 at 12:30, pi at 19:00
  const sunSin=Math.sin(solarAngle);
  const daylightWeight=smoothstep(-0.08,0.38,sunSin);
  const twilightBand=smoothstep(-0.22,0.02,sunSin)*(1-smoothstep(0.08,0.42,sunSin));
  const nightWeight=1-smoothstep(-0.20,0.08,sunSin);

  // Direction vector points FROM sun/moon TOWARD the ground (negative Y).
  let dx:number,dy:number,dz:number;
  if(sunSin>-0.08){
    // East (+X) in morning -> South (+Z) at noon -> West (-X) in evening.
    const az=lerp(-Math.PI*.42,Math.PI*.42,clamp01((hour-6.0)/13.0));
    const elev=lerp(0.18,1.02,clamp01(sunSin));
    const cosE=Math.cos(elev);
    dx=-Math.sin(az)*cosE;
    dy=-Math.sin(elev);
    dz=-Math.cos(az)*cosE*.58-.12;
  }else{
    // Cool moonlight arc across the night sky.
    const nightPhase=((hour>=19?hour-19:hour+5)/11.0)*Math.PI;
    dx=0.42*Math.cos(nightPhase-Math.PI*.3);
    dy=-0.62;
    dz=-0.68;
  }
  const len=Math.hypot(dx,dy,dz)||1;
  const direction:[number,number,number]=[dx/len,dy/len,dz/len];

  // Blend night -> dusk/dawn -> full day smoothly.
  const baseSun=lerp3(daylight.night.sun,daylight.day.sun,daylightWeight);
  const sun=lerp3(baseSun,daylight.dusk.sun,twilightBand*.92);
  const baseSky=lerp3(daylight.night.sky,daylight.day.sky,daylightWeight);
  const sky=lerp3(baseSky,daylight.dusk.sky,twilightBand*.7);
  const intensity=lerp(daylight.night.intensity,daylight.day.intensity,daylightWeight)*(1-twilightBand*.35)+daylight.dusk.intensity*twilightBand*.35;
  const ambient=lerp(daylight.night.ambient,daylight.day.ambient,daylightWeight)*(1-twilightBand*.3)+daylight.dusk.ambient*twilightBand*.3;
  const ibl=lerp(daylight.night.ibl,daylight.day.ibl,daylightWeight)*(1-twilightBand*.3)+daylight.dusk.ibl*twilightBand*.3;
  const background=lerp(daylight.night.background,daylight.day.background,daylightWeight)*(1-twilightBand*.45)+daylight.dusk.background*twilightBand*.45;
  const shadowStrength=lerp(daylight.night.shadowStrength,daylight.day.shadowStrength,daylightWeight);

  const dayFog=[.44,.56,.69] as const;
  const duskFog=[.31,.20,.165] as const;
  const nightFog=[.0015,.0025,.005] as const;
  const fog=lerp3(lerp3(nightFog,dayFog,daylightWeight),duskFog,twilightBand*.95);
  const fogDensityClear=lerp(.015,.012,daylightWeight)+twilightBand*.010;
  const fogDensityHazy=lerp(.021,.028,daylightWeight)+twilightBand*.010;

  const mode:SolarMode=nightWeight>.55?"night":twilightBand>.28||daylightWeight<.45?"dusk":"day";
  const label=mode==="night"?"Noć":hour<8.5?"Jutro":hour<11.5?"Prepodne":hour<14.5?"Podne":hour<17.5?"Popodne":"Sumrak";
  return {hour,mode,label,direction,sun,intensity,sky,ambient,ibl,background,shadowStrength,fog,fogDensityClear,fogDensityHazy};
}

export function formatSolarHour(hour:number):string {
  const h=((hour%24)+24)%24;
  const hh=Math.floor(h);
  const mm=Math.floor((h-hh)*60);
  return `${String(hh).padStart(2,"0")}:${String(mm).padStart(2,"0")}`;
}

/** A hill can shade a visible receiver even when the hill is behind the camera. */
export function terrainInShadowWindow(x:number,y:number,z:number,radius:number,focus:ArrayLike<number>,extent:number,sun:ArrayLike<number>){
  const fall=Math.max(0,y-focus[1])/Math.max(.1,-sun[1]);
  const margin=extent+radius*(1+Math.hypot(sun[0],sun[2])/Math.max(.1,-sun[1]));
  return Math.hypot(x+fall*sun[0]-focus[0],z+fall*sun[2]-focus[2])<margin;
}

/** The projection moves by integral texels in the sun's axes. Sampling the same
 * wall on two successive walks therefore doesn't slide its leaf-shadow mask. */
export class SunShadowWindow{
  private tier=-1;
  private u=Infinity;
  private v=Infinity;
  private depth=Infinity;
  private dx=0;
  private dy=0;
  private dz=0;

  update(sun:DirectionalLight, walking:boolean, eye:ArrayLike<number>, orbitTarget:ArrayLike<number>,
    orbitDistance:number,aspect:number,fov=48,street=false){
    const needed=street?streetShadows.far+32:walking?0:32+orbitDistance*Math.tan(fov*Math.PI/360)*Math.hypot(1,aspect)*1.25;
    let tier=this.tier;
    if(tier<0)tier=0;
    while(tier<radii.length-1 && needed>radii[tier])tier++;
    while(tier>0 && needed<radii[tier-1]*.84)tier--;
    const radius=radii[tier],full=tier===radii.length-1;
    const focus=full?ISLAND_LIGHT_CENTER:walking?eye:orbitTarget;
    const [dx,dy,dz]=sun.direction,h=Math.hypot(dx,dz);
    // Axes of lookAt with world +Y up as used by ForgeNG's directional light.
    const rx=-dz/h,rz=dx/h,bx=-dy*rz,bz=dy*rx;
    const u=focus[0]*rx+focus[2]*rz;
    const v=focus[0]*bx+focus[1]*h+focus[2]*bz;
    const depth=focus[0]*dx+focus[1]*dy+focus[2]*dz;
    // 32 texels allow walking a few metres before changing the shadow frustum.
    const step=32*2*radius/SUN_MAP_SIZE,depthStep=Math.max(16,step);
    const reset=this.tier!==tier || dx!==this.dx || dy!==this.dy || dz!==this.dz;
    if(!reset && Math.abs(this.u-u)<=.65*step && Math.abs(this.v-v)<=.65*step &&
      Math.abs(this.depth-depth)<=.65*depthStep)return false;
    const snap=(value:number,old:number,spacing:number)=>reset||Math.abs(value-old)>.65*spacing
      ?Math.round(value/spacing)*spacing:old;
    this.u=snap(u,this.u,step);this.v=snap(v,this.v,step);this.depth=snap(depth,this.depth,depthStep);
    this.tier=tier;this.dx=dx;this.dy=dy;this.dz=dz;
    sun.shadowExtent=radius;
    // Allow tall towers and mountain faces upstream of a local receiver to cast.
    sun.shadowDistance=radius+1250;
    sun.shadowNear=1;sun.shadowFar=2*sun.shadowDistance;
    sun.setTarget(rx*this.u+bx*this.v+dx*this.depth,h*this.v+dy*this.depth,rz*this.u+bz*this.v+dz*this.depth);
    sun.update();
    return true;
  }
}
