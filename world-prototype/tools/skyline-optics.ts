// Append to the facade materials only. All samples use explicit LOD so tiny
// windows can avoid the street reflection search without derivative hazards.
export const skylineOptics=`
if(abs(material.params.x-.129)<.0001 && abs(material.params.y-.17317)<.00001){
  let tag=floor(in.uv.x*.25);
  let fraction=vec2f(floor(tag/129.),tag-129.*floor(tag/129.))/128.;
  let phase=vec2f(in.uv.x-4.*tag-1.,in.uv.y);
  let width=max(fwidth(in.uv),vec2f(.0001));
  let bayFoot=max(width.x,width.y);
  var filtered=fraction;
  if(width.x<1.){
    let x=textureSampleLevel(aoTexture,materialSampler,vec2f(fract(phase.x),fraction.x),clamp(log2(128.*width.x),0.,6.)).a;
    filtered.x=mix(x,fraction.x,smoothstep(.46,1.,width.x));
  }
  if(width.y<1.){
    let y=textureSampleLevel(aoTexture,materialSampler,vec2f(fract(phase.y),fraction.y),clamp(log2(128.*width.y),0.,6.)).a;
    filtered.y=mix(y,fraction.y,smoothstep(.46,1.,width.y));
  }
  let cover=filtered.x*filtered.y;
  let n=normalize(in.normal);
  let ray=reflect(-V,n);
  var reflected=citySky(normalize(vec3f(ray.x,abs(ray.y)+.08,ray.z)),3.);
  let detail=1.-smoothstep(.035,.18,bayFoot);
  let foot=max(length(dpdx(in.worldPos)),length(dpdy(in.worldPos)));
  let spread=min(.15,max(length(dpdx(ray)),length(dpdy(ray))));
  if(detail>0.){
    let street=cityLight(ray,in.worldPos+n*.10,inst.worldMatrix[3].xz,foot,spread,false);
    reflected=mix(reflected,street,detail);
  }
  let light=clamp(getIblIntensity(),.025,1.5);
  let face=clamp(abs(dot(n,V)),0.,1.);
  let coating=cityAddress(round(inst.worldMatrix[3].xyz));
  let glass=mix(vec3f(.095,.108,.112),reflected*vec3f(.74,.85,.91),.42+.12*coating+.40*pow(1.-face,5.))*light;
  let night=1.-smoothstep(.087,.48,light);
  var emission=vec3f(0.);
  if(night>0.){
    let room=floor(phase.y/256.);
    let tint=cityOccupied(inst.worldMatrix[3].xyz,vec2f(0.),vec2f(room,0.),true,false,false,0.,foot);
    emission=night*mix(tint,vec3f(.19,.14,.10),smoothstep(.22,.9,bayFoot));
  }
  finalColor=mix(finalColor,glass+emission,cover);
}
`.replace(/\s+/g," ");
