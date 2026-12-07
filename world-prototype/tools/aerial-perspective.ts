import {coastalAirWGSL} from "../src/coastalAir.ts";

/** Integrate a height-dependent extinction coefficient along the actual camera
 * ray. Colours are still scene-linear here. The engine tone-maps the result. */
const integration=`
fn islandLayer(startHeight:f32,endHeight:f32,scaleHeight:f32)->f32 {
  let low=max(0.,min(startHeight,endHeight));
  let high=max(0.,max(startHeight,endHeight));
  let delta=(high-low)/scaleHeight;
  // The series also covers horizontal rays without subtractive cancellation.
  let mean=select((1.-exp(-delta))/max(delta,.001),1.-.5*delta,delta<.001);
  return exp(-low/scaleHeight)*mean;
}
`.replace(/\/\/[^\n]*/g,"").replace(/\s+/g," ");

export const perspective=`
let eye4=params.invViewProj[2];
let eye=eye4.xyz/eye4.w;
let ndc=vec4f(uv.x*2.-1.,1.-uv.y*2.,select(sceneDepth,.9999,sceneDepth>=1.),1.);
let point4=params.invViewProj*ndc;
let offset=point4.xyz/point4.w-eye;
let path=max(.001,length(offset));
let ray=offset/path;
let air=coastalAir(fogColor,ray,params.islandSun.xyz,params.islandSun.w)*max(params.toneExposure,0.);
if(sceneDepth<1.){
  let aerosol=islandLayer(eye.y,eye.y+offset.y,680.);
  let molecular=islandLayer(eye.y,eye.y+offset.y,8000.);
  let extinction=mix(.00040,.0019,smoothstep(550.,3100.,path));
  let opticalDepth=path*params.atmosphereFogAmount*extinction*(.80*aerosol+.20*molecular);
  let transmission=exp(-opticalDepth*smoothstep(0.,160.,path));
  color=mix(air,color,transmission);
}else{
  let band=1.-smoothstep(.0,.19,abs(ray.y));
  color=mix(color,air,band*.97);
}`.replace(/\s+/g," ");

// The aligned matrix starts at float 28. Reuse the four padding floats
// before it, keeping the original postprocess bind group and buffer size.
export function bindCoastalSun(source:string){
  const layout="_pad0:f32,_pad1:f32,invViewProj:";
  const lights="writeLightUniform(e,t){";
  const padding=/([a-z]+)\.fill\(0,23,28\),\1\.set\(e\.invViewProj,28\)/;
  if(!source.includes(layout)||!source.includes(lights)||!padding.test(source))throw Error("Missing coastal sun uniform binding");
  return source.replace(layout,"_pad0:f32,islandSun:vec4f,invViewProj:")
    .replace(lights,lights+'const solar=t.find(light=>light.enabled&&light.getKind?.()==="directional"),air=this.heavy.postProcess.policy.paramsData;if(solar){air[24]=-solar.direction[0];air[25]=-solar.direction[1];air[26]=-solar.direction[2];air[27]=solar.intensity;}else{air.fill(0,24,28);}')
    .replace(padding,"$1[23]=0,$1.set(e.invViewProj,28)");
}

export function aerialPerspective(source:string){
  const original=/if\(sceneDepth<0\.99999\)\{let near=params\.cameraNear;[^{}]+?color=mix\(color,fogColor,fogFactor\);\}/;
  if(!original.test(source))throw Error("Missing ForgeNG depth composite");
  const pos=source.indexOf("fn ACESFilm(",source.lastIndexOf("struct PostParams",source.search(original)));
  if(pos<0)throw Error("Missing ForgeNG tone mapping stage");
  // Forge 3.4.2 otherwise resolves the scene depth only for depth-aware bloom.
  // Declare the dependency in the frame plan for both render-graph paths.
  const planner="buildFrameFeaturePolicySnapshot(){return function(e){";
  const depthPolicy="resolvedPostProcessDepthRequired:e.bloomEnabled&&e.depthAwareBloomEnabled";
  if(!source.includes(planner)||!source.includes(depthPolicy))throw Error("Missing ForgeNG depth policy");
  return bindCoastalSun(source.slice(0,pos)+integration+coastalAirWGSL.replace(/\s+/g," ")+" "+source.slice(pos)).replace(original,perspective)
    .replace(planner,"buildFrameFeaturePolicySnapshot(){const islandAirEnabled=!!this.lightingState.getLightingSettings()?.fogEnabled;return function(e){")
    .replace(depthPolicy,depthPolicy+"||e.postProcessEnabled&&islandAirEnabled");
}
