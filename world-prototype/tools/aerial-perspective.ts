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

const perspective=`
if(sceneDepth<1.){
  let ndc=vec4f(uv.x*2.-1.,1.-uv.y*2.,sceneDepth,1.);
  let point4=params.invViewProj*ndc;
  let eye4=params.invViewProj[2];
  let point=point4.xyz/point4.w;
  let eye=eye4.xyz/eye4.w;
  let path=distance(eye,point);
  let aerosol=islandLayer(eye.y,point.y,680.);
  let molecular=islandLayer(eye.y,point.y,8000.);
  let opticalDepth=path*params.atmosphereFogAmount*.0008*(.80*aerosol+.20*molecular);
  let transmission=exp(-opticalDepth*smoothstep(0.,160.,path));
  color=mix(fogColor*max(params.toneExposure,0.),color,transmission);
}`.replace(/\s+/g," ");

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
  return (source.slice(0,pos)+integration+source.slice(pos)).replace(original,perspective)
    .replace(planner,"buildFrameFeaturePolicySnapshot(){const islandAirEnabled=!!this.lightingState.getLightingSettings()?.fogEnabled;return function(e){")
    .replace(depthPolicy,depthPolicy+"||e.postProcessEnabled&&islandAirEnabled");
}
