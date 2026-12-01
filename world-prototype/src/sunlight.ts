import type {DirectionalLight} from "forgeng";
import {MAP_HALF,NORTH,WEST} from "./terrain.ts";

export const SUN_MAP_SIZE=2048;
export const ISLAND_SHADOW_EXTENT=Math.ceil(Math.hypot(MAP_HALF,MAP_HALF,900))+160;
export const ISLAND_LIGHT_CENTER:[number,number,number]=[WEST+MAP_HALF,300,NORTH+MAP_HALF];
const radii=[144,240,384,576,896,1408,2176,3328,ISLAND_SHADOW_EXTENT];
// The first camera cascade covers the street; the second includes the far
// side of a viaduct. The manual light frustum encloses both sets of casters.
export const streetShadows={near:48,far:460,upstream:900,blend:7} as const;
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
  night:{direction:[.42,-.62,-.68],sun:[.57,.70,.98],intensity:.15,
    sky:[.52,.64,.96],ambient:.068,ibl:.087,background:.028,shadowStrength:.86}
} as const;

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
