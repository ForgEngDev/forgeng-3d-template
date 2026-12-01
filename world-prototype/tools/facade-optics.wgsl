fn cityRecord(i:i32)->vec2i {
  let p=round(textureLoad(emissiveTexture,vec2i(512+(i%512),512+i/512),0)*255.);
  return vec2i(p.xz*256.+p.yw);
}
fn citySky(r:vec3f,lod:f32)->vec3f{
  let uv=vec2f(fract(atan2(r.z,r.x)*.15915494+.5),clamp(acos(clamp(r.y,-1.,1.))*.15915494,.004,.496));
  return pow(textureSampleLevel(emissiveTexture,materialSampler,uv,lod).rgb,vec3f(2.2));
}
fn citySafe(v:vec3f)->vec3f{
  return select(vec3f(-1.),vec3f(1.),v>=vec3f(0.))*max(abs(v),vec3f(.00001));
}
fn cityLight(ray:vec3f,p:vec3f,host:vec2f,foot:f32,spread:f32)->vec3f{
  let sky=citySky(ray,1.25);
  let header=round(textureLoad(emissiveTexture,vec2i(0,512),0)*255.);
  let survey=round(textureLoad(emissiveTexture,vec2i(1,512),0).rg*255.);
  let scale=survey.x;let grid=i32(survey.y);let cellWidth=512.*scale/survey.y;
  let origin=header.xz*256.+header.yw-16384.;
  let pos=vec3f(p.x-origin.x,p.y,p.z-origin.y);
  let owner=host-origin;
  var cell=vec2i(floor(pos.xz/cellWidth));
  let inverse=1./citySafe(ray).xz;
  let step=select(vec2i(-1),vec2i(1),ray.xz>=vec2f(0.));
  var edge=(cellWidth*(vec2f(cell)+select(vec2f(0.),vec2f(1.),step>vec2i(0)))-pos.xz)*inverse;
  let stride=cellWidth*abs(inverse);
  var begin=0.;
  var hit=1000.;
  var surface=-1;
  var hitN=vec3f(0.,1.,0.);
  var glazing=0.;
  var tint=.5;
  var masonry=vec3f(.32,.30,.27);
  for(var iter=0;iter<30;iter++){
    if(any(cell<vec2i(0)) || any(cell>=vec2i(grid)) || begin>=min(990.,hit)){break;}
    let end=min(min(edge.x,edge.y),990.);
    let bucket=cityRecord(cell.x+grid*cell.y);
    for(var j=0;j<bucket.y;j+=2){
      let ids=cityRecord(bucket.x+j/2);
      for(var k=0;k<2;k++){
        if(j+k>=bucket.y){break;}
        let base=262144-5*(ids[k]+1);
        let site=(vec2f(cityRecord(base+4))/16.-128.)*(scale/5.);
        if(distance(site,owner)<max(.2,scale*.012)){continue;}
        let centre=(vec2f(cityRecord(base))/16.-128.)*(scale/5.);
        let halfSize=vec2f(cityRecord(base+1))/32.;
        let heights=vec2f(cityRecord(base+2))/16.-128.;
        let info=cityRecord(base+3);
        let a=f32(info.x)*.00009587526;
        let axis=vec2f(cos(a),sin(a));let perp=vec2f(-axis.y,axis.x);
        let d=pos.xz-centre;
        let v=vec3f(dot(ray.xz,axis),ray.y,dot(ray.xz,perp));
        let q=vec3f(dot(d,axis),pos.y,dot(d,perp));
        let inv=1./citySafe(v);
        let lo=(vec3f(-halfSize.x,heights.x,-halfSize.y)-q)*inv;
        let hi=(vec3f(halfSize.x,heights.y,halfSize.y)-q)*inv;
        let near=min(lo,hi);let far=max(lo,hi);
        let t=max(near.x,max(near.y,near.z));
        if(t<.15 || t>=hit || t>min(far.x,min(far.y,far.z))){continue;}
        hit=t;
        if(near.y>=max(near.x,near.z)){
          surface=3;hitN=vec3f(0.,1.,0.);
        }else{
          surface=4;
          let nx=near.x>=near.z;
          let normal=select(perp,axis,nx)*select(-sign(v.z),-sign(v.x),nx);
          hitN=vec3f(normal.x,0.,normal.y);
          let at=q+v*t;
          let pane=fract(vec2f(select(at.x,at.z,nx)/2.25,(at.y-heights.x)/3.6));
          let modelId=info.y%256;
          let tower=modelId==5||modelId==6||(modelId>=11&&modelId<=13);
          let glazedWidth=select(.59,.95,tower);
          let glazedHeight=select(.58,.87,tower);
          let widthAtHit=foot+spread*t;
          let glassX=cityStrip(pane.x-.5*(1.-glazedWidth),widthAtHit/2.25,glazedWidth);
          let glassY=cityStrip(pane.y-.5*(1.-glazedHeight),widthAtHit/3.6,glazedHeight);
          glazing=glassX*glassY*select(.67,.94,tower);
        }
        tint=fract(dot(site,vec2f(.037,.013)));
        let finish=info.y/256;
        masonry=select(vec3f(.32,.30,.27),vec3f(.25,.12,.074),finish==1);
        if(finish==2){masonry=vec3f(.083,.074,.065);}else if(finish==3){masonry=vec3f(.40,.34,.27);}else if(finish==4){masonry=vec3f(.21,.20,.18);}
      }
    }
    let mid=pos+ray*((begin+end)*.5);
    let texel=clamp(vec2i(floor(mid.xz/scale)),vec2i(0),vec2i(511));
    let ground=round(textureLoad(emissiveTexture,texel+vec2i(0,512),0)*255.);
    let altitude=ground.r-32.;
    let entryY=pos.y+ray.y*begin;
    if(entryY<=altitude || (ray.y<-.001 && pos.y+ray.y*end<=altitude)){
      let t=select(begin,max(begin,(altitude-pos.y)/min(ray.y,-.001)),entryY>altitude);
      if(t<hit){hit=t;surface=select(select(0,1,ground.b<25.),2,ground.b>=48. && ground.b<80.);}
    }
    if(hit<=end){break;}
    begin=end;
    if(edge.x<edge.y){cell.x+=step.x;edge.x+=stride.x;}else{cell.y+=step.y;edge.y+=stride.y;}
  }
  if(surface<0){return sky;}
  let at=p+ray*hit;
  let upRay=normalize(vec3f(ray.x,abs(ray.y)+.04,ray.z));
  let skylight=citySky(upRay,3.);
  var radiance=skylight;
  if(surface==4){
    let bounce=reflect(ray,hitN);
    let windows=citySky(normalize(vec3f(bounce.x,abs(bounce.y)+.035,bounce.z)),2.);
    let sun=.72+.28*dot(hitN,normalize(vec3f(.46,.73,-.50)));
    let wall=masonry*(.83+.25*tint)*sun;
    radiance=mix(wall,windows*vec3f(.61,.77,.83),glazing);
  }else if(surface==1){
    let grazing=pow(1.-abs(ray.y),4.);
    radiance=mix(vec3f(.032,.18,.21),skylight,.26+.68*grazing);
  }else{
    let land=.5+.25*sin(at.x*.027+at.z*.019)+.25*cos(at.z*.051-at.x*.008);
    let ground=select(mix(vec3f(.086,.117,.051),vec3f(.23,.26,.135),land),vec3f(.126,.129,.125),surface==2);
    radiance=select(ground,mix(vec3f(.17,.18,.18),vec3f(.35,.33,.29),tint),surface==3);
    radiance*=.79+.28*skylight;
  }
  return mix(radiance,sky,.12+.65*smoothstep(220.,990.,hit));
}
fn cityStripPrimitive(x:f32,width:f32)->f32{return floor(x)*width+min(fract(x),width);}
fn cityAddress(key:vec3f)->f32 {
  let p=fract(key*vec3f(.1031,.1030,.0973));
  let q=p+dot(p,p.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
// On punched facades the integer UVs identify the real room at every LOD.
// For curtain walls the corresponding address spans several adjacent panes.
fn cityOccupied(host:vec3f,metres:vec2f,uv:vec2f,punched:bool,villa:bool,landmark:bool,level:f32,foot:f32)->vec3f {
  let building=cityAddress(round(host));
  var chance=.20+.13*building;
  var address=vec3f(floor((metres.x+building*3.)/5.2),round((metres.y-level*select(3.8,4.,landmark))/select(3.8,4.,landmark)),building*93.);
  var share=cityAddress(address);
  var warm=.4;
  if(punched){
    let code=floor(uv.x)+8.*floor(uv.y);
    let usage=floor(code/64.);
    share=fract(building+fract(code/64.));
    chance=select(select(.43,.24,usage==1.),.17,usage==2.);
    warm=select(.85,.30,usage>0.);
    address=vec3f(code,building*93.,3.);
  }else if(villa){
    chance=.40;warm=.87;
  }
  let hue=cityAddress(address+13.);
  let tint=mix(vec3f(.83,.89,1.),vec3f(1.,.60,.29),clamp(warm+(hue-.5)*.75,0.,1.));
  let lit=select(0.,1.,share<chance);
  let brightness=.26+.68*cityAddress(address+7.);
  // Unresolved curtain-wall rooms converge to their area-weighted luminance.
  let mean=select(smoothstep(1.4,7.,foot),0.,punched);
  return mix(tint*lit*brightness,mix(vec3f(.83,.89,1.),vec3f(1.,.60,.29),warm)*chance*.60,mean);
}
fn cityStrip(x:f32,foot:f32,width:f32)->f32{
  let h=max(.0002,foot)*.5;
  return clamp((cityStripPrimitive(x+h,width)-cityStripPrimitive(x-h,width))/(2.*h),0.,1.);
}
fn cityInterior(uv:vec2f,eye:vec3f,dx:vec2f,dy:vec2f)->vec4f{
  let tile=floor(uv*4.);
  let opening=(fract(uv*4.)-.0625)/.875;
  let shift=vec2f(-eye.x,eye.y)/max(.22,eye.z)*.24;
  let interior=clamp(opening+shift,vec2f(.002),vec2f(.998));
  let p=(tile+vec2f(.0625)+interior*.875)/4.;
  let swatch=textureSampleGrad(albedoTexture,materialSampler,p,dx,dy);
  return vec4f(swatch.rgb,clamp((swatch.a*255.-192.)/63.,0.,1.));
}
fn cityRoom(roomX:f32,storeyY:f32,height:f32,view:vec3f,seed:f32,foot:f32)->vec3f{
  let start=clamp(vec2f(fract(roomX),storeyY),vec2f(.001),vec2f(.999));
  let ray=-view.xy/max(.07,view.z);
  let exit=(select(vec2f(0.),vec2f(1.),ray>=vec2f(0.))-start)/citySafe(vec3f(ray,1.)).xy;
  let depth=min(.80,min(exit.x,exit.y));
  let hit=start+ray*depth;
  let address=vec2f(floor(roomX),round((height-storeyY*3.8)/3.8));
  let choice=fract(52.9829189*fract(dot(address+seed,vec2f(.06711056,.00583715))));
  let plaster=mix(vec3f(.084,.095,.102),vec3f(.20,.17,.13),choice);
  var wall=plaster;
  if(exit.y<min(exit.x,.80)){
    wall=select(plaster*.53,vec3f(.27,.269,.243),ray.y>0.);
  }else if(depth>=.80){
    wall*=.67+.17*smoothstep(.0,.35,hit.y);
  }
  wall*=1.-.48*depth;
  // A roller shade is attached to the window head in a subset of rooms.
  let shade=select(0.,(choice-.57)*1.7,choice>.57);
  let fabric=smoothstep(1.-shade,1.-shade+.035,storeyY);
  wall=mix(wall,vec3f(.29,.27,.225),fabric);
  return mix(wall,vec3f(.113,.116,.11),smoothstep(.38,2.8,foot));
}
