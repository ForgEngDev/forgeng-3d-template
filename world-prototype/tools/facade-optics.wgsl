fn cityRecord(i:i32)->vec2i {
  let p=round(textureLoad(emissiveTexture,vec2i(512+(i%512),512+i/512),0)*255.);
  return vec2i(p.xz*256.+p.yw);
}
fn citySky(r:vec3f,lod:f32)->vec3f{
  let skyHeight=1024./f32(textureDimensions(emissiveTexture).y);
  let uv=vec2f(fract(atan2(r.z,r.x)*.15915494+.5),clamp(acos(clamp(r.y,-1.,1.))*.15915494,.004,.496)*skyHeight);
  return pow(textureSampleLevel(emissiveTexture,materialSampler,uv,lod).rgb,vec3f(2.2));
}
fn citySafe(v:vec3f)->vec3f{
  return select(vec3f(-1.),vec3f(1.),v>=vec3f(0.))*max(abs(v),vec3f(.00001));
}
fn localReflectionTexel(i:i32)->vec4f {
  return textureLoad(emissiveTexture,vec2i(i%1024,1024+i/1024),0);
}
fn localReflectionPair(i:i32)->vec2i {
  let p=round(localReflectionTexel(i)*255.);
  return vec2i(p.xz*256.+p.yw);
}
fn localReflectionHit(q:vec3f,v:vec3f,h:vec3f,rounded:bool)->f32 {
  if(rounded){
    let origin=q/h;
    let direction=v/h;
    let a=dot(direction,direction);
    let b=dot(origin,direction);
    let discriminant=b*b-a*(dot(origin,origin)-1.);
    if(discriminant<=0.){return 1000.;}
    return (-b-sqrt(discriminant))/a;
  }
  let inv=1./citySafe(v);
  let a=(-h-q)*inv;
  let b=(h-q)*inv;
  let near=min(a,b);
  let far=max(a,b);
  let hit=max(near.x,max(near.y,near.z));
  return select(1000.,hit,hit<=min(far.x,min(far.y,far.z)));
}
fn palmWord(i:u32)->u32 {
  let value=vec4u(round(textureLoad(emissiveTexture,vec2u(i%1024u,2360u+i/1024u),0)*255.));
  return value.x|(value.y<<8u)|(value.z<<16u)|(value.w<<24u);
}
fn palmPair(value:u32)->vec2f {
  return vec2f(vec2u(value&65535u,value>>16u))/65535.;
}
struct PalmVertex {p:vec3f, uv:vec2f}
fn palmVertex(base:u32,id:u32)->PalmVertex {
  let at=base+3u*id;
  let xy=palmPair(palmWord(at));let zu=palmPair(palmWord(at+1u));
  return PalmVertex(vec3f(xy,zu.x)*2.-1.,vec2f(zu.y,palmPair(palmWord(at+2u)).x));
}
fn palmSurface(o:vec3f,d:vec3f,near:f32,far:f32,count:u32)->vec2f {
  let triangles=palmWord(1u);let vertices=palmWord(2u);let mask=palmWord(3u);
  let inv=1./citySafe(d);
  var best=vec2f(far,0.);var node=0u;
  for(var step=0u;step<48u&&node<count;step++){
    let at=4u+5u*node;
    let x=palmPair(palmWord(at));let y=palmPair(palmWord(at+1u));let z=palmPair(palmWord(at+2u));
    let a=(2.*vec3f(x.x,y.x,z.x)-1.00006-o)*inv;
    let b=(2.*vec3f(x.y,y.y,z.y)-.99994-o)*inv;
    let lo=min(a,b);let hi=max(a,b);
    if(max(near,max(lo.x,max(lo.y,lo.z)))>min(best.x,min(hi.x,min(hi.y,hi.z)))){
      node=palmWord(at+3u);continue;
    }
    node++;let leaf=palmWord(at+4u);
    for(var i=0u;i<(leaf&255u);i++){
      let face=triangles+2u*((leaf>>8u)+i);let ids=palmWord(face);
      let va=palmVertex(vertices,ids&65535u);let vb=palmVertex(vertices,ids>>16u);let vc=palmVertex(vertices,palmWord(face+1u));
      let ab=vb.p-va.p;let ac=vc.p-va.p;let p=cross(d,ac);let det=dot(ab,p);
      if(abs(det)<1e-9){continue;}
      let offset=o-va.p;let u=dot(offset,p)/det;let q=cross(offset,ab);let v=dot(d,q)/det;
      let hit=dot(ac,q)/det;
      if(u<0.||v<0.||u+v>1.||hit<near||hit>=best.x){continue;}
      let uv=clamp(va.uv+u*(vb.uv-va.uv)+v*(vc.uv-va.uv),vec2f(0.),vec2f(.999999));
      let tile=vec2u(uv*8.);let id=tile.x+8u*tile.y;
      var matter=5.;
      if(id<2u){
        let texel=vec2u(fract(uv*8.)*192.);let bit=texel.x+192u*(texel.y+192u*id);
        if(((palmWord(mask+bit/32u)>>(bit%32u))&1u)==0u){continue;}
        matter=8.+60.*abs(normalize(cross(ab,ac)).y);
      }
      best=vec2f(hit,matter);
    }
  }
  return select(vec2f(1000.,0.),best,best.y>0.);
}
fn reflectedMesh(q:vec3f,v:vec3f,h:vec3f,kind:i32,limit:f32)->vec2f {
  let inv=1./citySafe(v);
  let a=(-h-q)*inv;
  let b=(h-q)*inv;
  let lo=min(a,b);let hi=max(a,b);
  var t=max(.15,max(lo.x,max(lo.y,lo.z)));
  let end=min(limit,min(hi.x,min(hi.y,hi.z)));
  if(t>=end){return vec2f(1000.,0.);}
  if(kind==130){
    let nodes=palmWord(0u);if(nodes>0u){return palmSurface(q/h,v/h,t,end,nodes);}
  }
  let tree=kind>=130;
  let resolution=select(24,64,tree);
  let size=2.*h/f32(resolution);
  var cell=clamp(vec3i(floor((q+v*(t+.0001)+h)/size)),vec3i(0),vec3i(resolution-1));
  let step=select(vec3i(-1),vec3i(1),v>=vec3f(0.));
  var edge=((vec3f(cell)+select(vec3f(0.),vec3f(1.),step>vec3i(0)))*size-h-q)*inv;
  let stride=size*abs(inv);
  let id=kind-2;
  let start=select(vec2i(128*(id%8),1160+27*(id/8)),vec2i(0,1592+64*(kind-130)),tree);
  let width=select(128,1024,tree);
  for(var i=0;i<36;i++){
    if(t>=end || any(cell<vec3i(0)) || any(cell>=vec3i(resolution))){break;}
    let address=cell.x+resolution*(cell.y+resolution*cell.z);
    let texel=textureLoad(emissiveTexture,start+vec2i((address/4)%width,(address/4)/width),0);
    let matter=round(texel[address%4]*255.);
    if(matter>0.){return vec2f(t,matter);}
    t=min(edge.x,min(edge.y,edge.z));
    if(edge.x==t){edge.x+=stride.x;cell.x+=step.x;}
    else if(edge.y==t){edge.y+=stride.y;cell.y+=step.y;}
    else{edge.z+=stride.z;cell.z+=step.z;}
  }
  return vec2f(1000.,0.);
}
fn localReflection(ray:vec3f,p:vec3f,limit:f32)->vec4f {
  let vertical=localReflectionPair(1);
  if(vertical.y==0){return vec4f(0.);}
  let corner=vec2f(localReflectionPair(0))-32768.;
  let pos=vec3f(p.x-corner.x,p.y-f32(vertical.x-32768),p.z-corner.y);
  let inverse=1./citySafe(ray).xz;
  let a=-pos.xz*inverse;
  let b=(vec2f(192.)-pos.xz)*inverse;
  let low=min(a,b);
  let high=max(a,b);
  var t=max(.15,max(low.x,low.y));
  let end=min(min(92.,limit),min(high.x,high.y));
  if(t>=end){return vec4f(0.);}
  var cell=clamp(vec2i(floor((pos.xz+ray.xz*(t+.001))/16.)),vec2i(0),vec2i(11));
  let step=select(vec2i(-1),vec2i(1),ray.xz>=vec2f(0.));
  var edge=(16.*(vec2f(cell)+select(vec2f(0.),vec2f(1.),step>vec2i(0)))-pos.xz)*inverse;
  let stride=16.*abs(inverse);
  var hit=end;
  var color=vec3f(0.);
  for(var i=0;i<8;i++){
    if(t>=hit || any(cell<vec2i(0)) || any(cell>=vec2i(12))){break;}
    let bucket=localReflectionPair(2+cell.x+12*cell.y);
    for(var j=0;j<bucket.y;j+=2){
      let ids=localReflectionPair(bucket.x+j/2);
      for(var k=0;k<2;k++){
        if(j+k>=bucket.y){break;}
        let record=146+5*ids[k];
        let xz=vec2f(localReflectionPair(record))/128.-32.;
        let pose=localReflectionPair(record+1);
        let xy=vec2f(localReflectionPair(record+2))/512.;
        let shape=localReflectionPair(record+3);
        let yaw=f32(pose.y)*.00009587526;
        let along=vec2f(cos(yaw),sin(yaw));
        let across=vec2f(-along.y,along.x);
        let delta=pos.xz-xz;
        var q=vec3f(dot(delta,along),pos.y-f32(pose.x)/128.+128.,dot(delta,across));
        var v=vec3f(dot(ray.xz,along),ray.y,dot(ray.xz,across));
        let size=max(vec3f(.009),vec3f(xy,f32(shape.x)/512.));
        var detail=vec2f(1000.,1.);
        if(shape.y>=2){
          let pitch=(localReflectionTexel(record+4).a*255.-128.)/127.;
          let rotation=vec2f(cos(pitch),sin(pitch));
          q=vec3f(dot(q.xy,rotation),dot(q.xy,vec2f(-rotation.y,rotation.x)),q.z);
          v=vec3f(dot(v.xy,rotation),dot(v.xy,vec2f(-rotation.y,rotation.x)),v.z);
          detail=reflectedMesh(q,v,size,shape.y,hit);
        }else{detail.x=localReflectionHit(q,v,size,shape.y==1);}
        let depth=detail.x;
        if(depth<.15 || depth>=hit){continue;}
        hit=depth;
        let rawTone=localReflectionTexel(record+4);
        let tone=rawTone.rgb;
        let side=clamp((q.y+v.y*hit)/size.y,-1.,1.);
        var pigment=tone*tone;
        switch i32(detail.y){
          case 2:{pigment=vec3f(.095,.143,.185);}
          case 3:{pigment=mix(vec3f(.075,.085,.097),pigment,.35);}
          case 4:{pigment=vec3f(.026,.028,.033);}
          case 5:{pigment=vec3f(.123,.091,.057);}
          case 6:{pigment=vec3f(.080,.153,.045);}
          case 7:{pigment=vec3f(.79,.44,.49);}
          default:{if(detail.y>=8.){pigment*=mix(.62,1.55,(detail.y-8.)/60.);}}
        }
        let lightNow=clamp(getIblIntensity(),.025,1.5);
        let nightNow=1.-smoothstep(.087,.48,lightNow);
        let glowFlag=select(0.,clamp((rawTone.a-.55)/.45,0.,1.),shape.y==0);
        if(glowFlag>.01){
          // Self-lit LED video screens, billboards, and streetlamp heads stay vibrant day & night.
          let nightBoost=nightNow/max(lightNow,.06);
          color=pigment*(1.35+glowFlag*(.85+1.15*nightBoost));
        }else{
          // Street-lit vehicles, pedestrians & trees remain visible in night glass reflections.
          color=pigment*(.80+.20*side)*(1.+2.6*nightNow);
        }
      }
    }
    t=min(edge.x,edge.y);
    if(edge.x<edge.y){cell.x+=step.x;edge.x+=stride.x;}else{cell.y+=step.y;edge.y+=stride.y;}
  }
  return vec4f(color,select(0.,1.-smoothstep(68.,92.,hit),hit<end));
}
fn reflectedGroundCell(xz:vec2f)->vec3f {
  if(any(xz<vec2f(0.))||any(xz>=vec2f(192.))){return vec3f(0.);}
  let encoded=round(textureLoad(emissiveTexture,vec2i(xz/1.5)+vec2i(0,1032),0)*255.);
  return vec3f((encoded.x*256.+encoded.y-32768.)/64.,encoded.z,encoded.w);
}
fn reflectedGround(p:vec3f,ray:vec3f,limit:f32)->vec2f {
  let start=reflectedGroundCell(p.xz);
  if(start.z==0.){return vec2f(1000.,-1.);}
  var previous=.12;
  for(var i=0;i<12;i++){
    let t=min(limit,previous+8.);
    let point=p+ray*t;
    let cell=reflectedGroundCell(point.xz);
    if(cell.z==0.){break;}
    if(point.y<=cell.x){
      var left=previous;
      var right=t;
      var surface=cell.y;
      for(var j=0;j<3;j++){
        let mid=(left+right)*.5;
        let sample=p+ray*mid;
        let ground=reflectedGroundCell(sample.xz);
        if(sample.y>ground.x){left=mid;}
        else{right=mid;surface=ground.y;}
      }
      return vec2f(right,surface);
    }
    if(t>=limit){break;}
    previous=t;
  }
  return vec2f(1000.,-1.);
}
fn cityLight(ray:vec3f,p:vec3f,host:vec2f,foot:f32,spread:f32,reflectActors:bool)->vec3f{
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
  var coveredGround=0.;
  if(reflectActors && textureDimensions(emissiveTexture).y>1160u){
    let groundLeft=vec2f(localReflectionPair(0))-32768.;
    let groundXZ=p.xz-groundLeft;
    if(reflectedGroundCell(groundXZ).z>0. && ray.y<-.01){
      let inverse=1./citySafe(ray).xz;
      let exit=max(-groundXZ*inverse,(vec2f(192.)-groundXZ)*inverse);
      coveredGround=min(92.,min(exit.x,exit.y)-.01);
      let base=f32(localReflectionPair(1).x-32768);
      let ground=reflectedGround(vec3f(groundXZ.x,p.y-base,groundXZ.y),ray,coveredGround);
      hit=ground.x;surface=i32(ground.y);
    }
  }
  for(var iter=0;iter<18;iter++){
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
    let groundBegin=max(begin,coveredGround);
    if(groundBegin<min(end,hit)){
      let sample=pos+ray*((groundBegin+end)*.5);
      let texel=clamp(vec2i(floor(sample.xz/scale)),vec2i(0),vec2i(511));
      let ground=round(textureLoad(emissiveTexture,texel+vec2i(0,512),0)*255.);
      let altitude=ground.r-32.;
      let entryY=pos.y+ray.y*groundBegin;
      if(entryY<=altitude || (ray.y<-.001 && pos.y+ray.y*end<=altitude)){
        let t=select(groundBegin,max(groundBegin,(altitude-pos.y)/min(ray.y,-.001)),entryY>altitude);
        if(t<hit){hit=t;surface=select(select(0,1,ground.b<25.),2,ground.b>=48. && ground.b<80.);}
      }
    }
    if(hit<=end){break;}
    begin=end;
    if(edge.x<edge.y){cell.x+=step.x;edge.x+=stride.x;}else{cell.y+=step.y;edge.y+=stride.y;}
  }
  let lightNow=clamp(getIblIntensity(),.025,1.5);
  let nightNow=1.-smoothstep(.087,.48,lightNow);
  let nightLift=nightNow/max(lightNow,.06);
  var actor=vec4f(0.);
  if(reflectActors && textureDimensions(emissiveTexture).y>1024u){actor=localReflection(ray,p,hit);}
  if(surface<0){return mix(sky,actor.rgb,actor.a);}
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
    if(nightNow>.02 && glazing>.05){
      let winKey=vec3f(floor(at.x*.35),floor(at.y/3.6),floor(at.z*.35));
      let winRand=cityAddress(winKey);
      let winOn=select(0.,1.,winRand<.36);
      let winTint=mix(vec3f(.78,.88,1.),vec3f(1.,.74,.42),cityAddress(winKey+17.));
      radiance+=winTint*winOn*glazing*.52*nightLift;
    }
  }else if(surface==1){
    let grazing=pow(1.-abs(ray.y),4.);
    radiance=mix(vec3f(.032,.18,.21),skylight,.26+.68*grazing);
  }else{
    let land=.5+.25*sin(at.x*.027+at.z*.019)+.25*cos(at.z*.051-at.x*.008);
    var ground=select(mix(vec3f(.086,.117,.051),vec3f(.23,.26,.135),land),vec3f(.080,.084,.093),surface==2);
    if(surface==5){ground=vec3f(.31,.33,.32);}
    if(surface==6){ground=vec3f(.58,.58,.52);}
    radiance=select(ground,mix(vec3f(.17,.18,.18),vec3f(.35,.33,.29),tint),surface==3);
    radiance*=.79+.28*skylight;
    if(nightNow>.02 && (surface==2||surface==5||surface==6)){
      radiance+=vec3f(.15,.105,.060)*nightLift;
    }
  }
  return mix(mix(radiance,sky,.12+.65*smoothstep(220.,990.,hit)),actor.rgb,actor.a);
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
