struct Water {
  viewProjection: mat4x4f,
  eyeTime: vec4f,
  sunDay: vec4f,
  controls: vec4f,
  mapBounds: vec4f,
  coastLight: vec4f,
  ferryPose: vec4f,
  ferrySurface: vec4f,
  air: vec4f,
}
@group(0) @binding(0) var<uniform> u: Water;
@group(0) @binding(1) var sky: texture_2d<f32>;
@group(0) @binding(2) var skySampler: sampler;
@group(0) @binding(3) var waves: texture_2d<f32>;
@group(0) @binding(4) var repeatWave: sampler;
@group(0) @binding(5) var foamCells: texture_2d<f32>;
@group(0) @binding(6) var coastImage: texture_2d<f32>;

struct Varying {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) direction: vec3f,
  @location(2) station: vec2f,
  @location(3) water: vec4f,
  @location(4) surf: vec4f,
  @location(5) breaker: vec4f,
  @location(6) collision: vec4f,
  @location(7) foldLight: vec4f,
  @location(8) foamTrail: f32,
}

const windBasis=mat2x2f(.92,-.392,.392,.92);
const swellBasis=mat2x2f(.63,.777,-.777,.63);
const rippleBasis=mat2x2f(.82,-.572,.572,.82);

fn wave(uv:vec2f,pixelWidth:f32)->vec4f {
  let lod=log2(max(1.,pixelWidth*128.))+.35;
  let value=textureSampleLevel(waves,repeatWave,uv,lod);
  return vec4f(2.*value.rgb-1.,value.a);
}

struct Sea {
  height:f32,
  gradient:vec2f,
  envelope:f32,
}

fn seaState(p:vec2f,t:f32,footprint:f32)->Sea {
  // Two directional wave trains with different wavelengths, speeds and fetches.
  // The swell steers the shorter wind waves and modulates their energy.
  let swell=wave(swellBasis*p/761.+vec2f(-.0084*t,.0017*t),footprint/761.);
  let chop=wave(windBasis*p/383.+vec2f(-.0129*t,-.0011*t)+.049*swell.rg,footprint/383.);
  let weight=.64+.72*swell.a;
  var sea:Sea;
  sea.height=.92*swell.b+.91*weight*chop.b;
  sea.gradient=transpose(swellBasis)*swell.rg*(.92*56./761.)+
    transpose(windBasis)*chop.rg*(.91*56./383.)*weight;
  sea.envelope=.54*swell.a+.46*chop.a;
  return sea;
}

@vertex fn vs_main(@location(0) p:vec3f,@location(1) direction:vec3f,@location(2) station:vec2f,@location(3) water:vec4f)->Varying{
  var v:Varying;
  var world=p;
  v.water=water;v.station=station;
  v.surf=vec4f(0.,-64.,0.,0.);
  v.breaker=vec4f(1.,0.,0.,0.);
  v.collision=vec4f(0.);
  v.foldLight=vec4f(1.,0.,0.,0.);
  v.foamTrail=0.;
  if(water.y>=-1.5 && water.y<.5){
    let t=u.eyeTime.w;let wind=u.controls.y;
    let border=min(p.xz-u.mapBounds.xy,u.mapBounds.zw-p.xz);
    let sea=seaState(p.xz,t,0.);
    var elevation=sea.height*wind*smoothstep(-.5,5.,water.x);
    let seaWeight=clamp(1.+water.y,0.,1.);
    let coastal=station.y*(1.-smoothstep(.36,.78,direction.y))*seaWeight;
    if(coastal>0.){
      let d=station.x;
      // Phase travels up the surveyed beach. Wave fronts wrap around the bay,
      // with slow alongshore variation and groups of larger and smaller sets.
      let coastCoord=p.xz-direction.xz*d;
      let bend=sin(dot(coastCoord,vec2f(.036,.053))-.08*t);
      let along=dot(coastCoord,vec2f(-.061,.087));
      let clock=t/8.4+.22*bend+.14*sin(along+.11*t)+.075*sin(.63*along-.31*t);
      let group=.80+.24*cos(t*.139+dot(coastCoord,vec2f(.017,.023)))+
        .13*sin(.27*t+1.28*along);
      // A shorter wavelength towards shore slows the crest as the water shoals.
      let near=clamp((d+45.)/45.,0.,1.);
      let phase=6.2831853*(clock-d/35.-.44*near*near);
      let k=6.2831853*(1./35.+select(0.,.88*near/45.,d > -45. && d < 0.));
      let skew=phase+.48*cos(phase)-.18*sin(phase);
      let crest=exp(2.8*(cos(skew)-1.));
      let tau=6.2831853;
      let coastBend=sin(dot(coastCoord,vec2f(.036,.053)));
      let breakAt=-clamp(1.45/max(.07,direction.y),6.,13.)+.85*coastBend;
      let shoal=1.-smoothstep(1.4,7.5,water.x);
      let breakDepth=max(.6,-breakAt*direction.y);
      let amplitude=min((.72+.94*shoal)*group*wind,.90*breakDepth);
      let roller=(crest-.25)*amplitude+.14*sin(phase-.8)*wind;
      let rollerSlope=k*(amplitude*2.8*crest*sin(skew)*(1.-.48*sin(phase)-.18*cos(phase))-.14*cos(phase-.8)*wind);
      // Start the swash when this crest arrives at the break point.
      // Invert the same shoaling phase that drives the offshore geometry.
      let breakNear=(breakAt+45.)/45.;
      let impactClock=breakAt/35.+.44*breakNear*breakNear-.49/tau;
      let cycle=fract(clock-impactClock);
      let event=floor(clock-impactClock);
      let eventGroup=.80+.24*cos(event*1.168+dot(coastCoord,vec2f(.017,.023)))+
        .13*sin(event*2.268+1.28*along);
      let run=clamp(1.12/max(.055,direction.y),1.6,18.)*eventGroup*wind;
      let reach=run*(1.+.15*sin(dot(coastCoord,vec2f(.19,.31))+.57*coastBend)+.085*coastBend);
      let launch=breakAt+1.45;
      let rise=clamp(cycle/.44,0.,1.);
      let drain=clamp((cycle-.44)/.56,0.,1.);
      let initialSpeed=clamp(.44/((1./35.+.88*breakNear/45.)*(reach-launch)),.65,2.);
      let uprush=smoothstep(0.,1.,rise)+initialSpeed*rise*(1.-rise)*(1.-rise);
      let tip=mix(launch,reach,uprush*(1.-smoothstep(0.,1.,drain)));
      // On a steep beach the crest can pass the start of the swash mesh
      // before breaking. Keep its incoming profile intact up to that point.
      let wash=smoothstep(max(-8.,breakAt),-.8,d);
      // The previous swash drains seaward while the next crest is still
      // travelling inland. Their phase velocities have opposite signs.
      let returnPhase=tau*(clock-impactClock+(d-breakAt)/22.);
      let returnZone=smoothstep(breakAt-15.,breakAt-5.,d)*(1.-smoothstep(breakAt+.4,breakAt+4.,d));
      let returning=exp(3.8*(cos(returnPhase)-1.))*returnZone;
      let returnHeight=.29*group*wind*returning*(1.-.84*crest);
      let returnSlope=-3.8*tau/22.*sin(returnPhase)*returnHeight;

      // q labels the water particles through a crest. Push its crown past
      // the particles in front of it, then drop it into the returning sheet.
      // Evaluate the breaking stage at the crest so the whole lip turns together.
      let q=-atan2(sin(phase+.49),cos(phase+.49))/k;
      let crestD=d-q;
      let travel=crestD-breakAt;
      let steepen=smoothstep(-.47*tau/k,-.04*tau/k,travel);
      let airborne=1.-smoothstep(-.15,2.65,travel);
      // Drop the lip first. Release its horizontal displacement only after
      // touchdown, across a longer distance than the maximum forward throw.
      let curlPower=steepen*clamp(1.48*group*wind,0.,1.48)*(1.-smoothstep(2.7,13.,travel));
      // Keep the high point on the shoaling phase. Shape the forward face
      // relative to that point so the jet can overturn without launching
      // the entire crest horizontally or adding a second vertical crest.
      let width=clamp(.72+.24*amplitude,.70,1.13);
      let lipStation=q/width-.62;
      let lip=exp(-.5*lipStation*lipStation);
      let shoulder=exp(-.5*q*q/16.)*.82514; // lip at q=0
      let throwLength=2.65*width;
      let curlX=throwLength*curlPower*(lip-shoulder);
      let orbit=(1.55*sin(phase)+.73*crest)*group*wind*(1.-smoothstep(breakAt,breakAt+8.,d));
      let push=(orbit*(1.-wash)+curlX)*coastal;
      world.x+=direction.x*push;world.z+=direction.z*push;
      let shoreD=d+push;
      let gap=tip-shoreD;
      let bed=-water.x+direction.y*push;
      let sheet=bed+clamp(gap*(.034+.24*min(direction.y,.4)),-.50,.54);
      let sheetWeight=smoothstep(-8.,-.8,shoreD);
      v.station.x=shoreD;v.water.x=-bed;
      // Hand the broken crest to the advancing sheet. Its white leading
      // edge dissipates before slack water and cannot travel back as a bore.
      let boreStation=(gap-.8)/(1.1+.95*rise);
      let bore=smoothstep(0.,.075,cycle)*(1.-smoothstep(.22,.44,cycle))*exp(-.5*boreStation*boreStation);
      let intact=mix(1.-smoothstep(breakAt,breakAt+2.65,d),airborne,smoothstep(.06,.38,crest));
      let resting=mix(.12*elevation,sheet,sheetWeight);
      let movingWater=mix(resting,mix(roller+.19*elevation,sheet,wash),intact)+
        returnHeight+.34*group*wind*bore;
      elevation=mix(elevation,movingWater,coastal);
      let compression=max(.50,1.-1.55*k*cos(phase)*group*wind);
      // A reversal of the horizontal tangent exposes the underside. The
      // water just in front of it sits in the shadow of the pitching lip.
      let tangentX=1.-1.55*k*cos(phase)*group*wind*(1.-wash)+
        throwLength*curlPower*(-lip*lipStation/width+shoulder*q/16.);
      let belowLip=(q-1.6*width)/width;
      v.foldLight=vec4f(mix(1.,tangentX,airborne),airborne*curlPower*exp(-.5*belowLip*belowLip),
        smoothstep(breakAt-3.,breakAt+.6,shoreD),tip-launch);
      v.breaker=vec4f(cos(skew),sin(skew),intact*rollerSlope/compression+returnSlope,
        (1.-rise)-4.*drain*(1.-drain));
      v.collision=vec4f(returning,airborne*curlPower*lip,bore,returnZone*sin(returnPhase));
      // Track the water aerated at impact as it runs up the beach. The
      // band spreads and drains over several seconds after the bore dies.
      let foamAge=8.4*cycle;
      let parcel=shoreD-.84*(tip-launch);
      let trailWidth=2.6+.48*foamAge;
      let trailStation=(parcel-launch+.85)/trailWidth;
      v.foamTrail=smoothstep(0.,.72,foamAge)*exp(-foamAge/4.3-.5*trailStation*trailStation)*
        (1.-smoothstep(.83,1.,cycle))*smoothstep(-.20,.65,gap);
      // The backwash uncovers a damp strip. Its seaward edge follows this
      // front, its landward edge follows the high mark of the wave group.
      let damp=coastal*smoothstep(-2.2,.2,shoreD)*smoothstep(-.28,.55,-gap)*
        smoothstep(-1.20,2.75,reach-shoreD)*(.64+.36*(1.-smoothstep(.42,1.,cycle)));
      // Support the transparent film beyond its visible edge. Dropping dry
      // vertices below the sand here clips whole wedges out of a fading patch.
      let filmBed=coastal*sheetWeight*(1.-smoothstep(reach+3.,reach+5.,shoreD));
      elevation=mix(elevation,max(elevation,bed+.055),filmBed);
      v.surf=vec4f(intact*crest,gap,coastal,damp);
    }
    world.y+=elevation*seaWeight*smoothstep(0.,128.,min(border.x,border.y));
  }
  v.clip=u.viewProjection*vec4f(world,1.);
  v.world=world;v.direction=direction;
  return v;
}

fn wetColor(v:Varying)->vec4f {
  let p=v.world;let t=u.eyeTime.w;let look=normalize(u.eyeTime.xyz-p);
  let day=u.sunDay.w;let wind=u.controls.y;let sun=normalize(u.sunDay.xyz);
  let screenDx=dpdx(p.xz);let screenDy=dpdy(p.xz);
  let footprint=max(length(screenDx),length(screenDy));
  // Project the actual distance travelled by a drop into screen pixels.
  // These derivatives are independent of the clock, including at a steep riffle.
  let lake=v.water.y < -1.5;
  let marine=!lake && v.water.y<.5;
  let influence=clamp(-v.water.y,0.,1.);
  let marineFlow=vec2f(u.controls.z,0.)+v.water.zw/max(.00001,influence);
  let flowSpace=select(vec2f(v.water.y-1.,v.station.x),marineFlow,marine);
  let flowDx=dpdx(flowSpace);let flowDy=dpdy(flowSpace);
  let flowFoot=max(length(flowDx),length(flowDy));
  let det=screenDx.x*screenDy.y-screenDx.y*screenDy.x;
  let tangent=vec2f(screenDx.x*flowDy.y-screenDy.x*flowDx.y,
                    screenDx.y*flowDy.y-screenDy.y*flowDx.y)*sign(det);
  let face=cross(dpdy(p),dpdx(p));
  let geometric=face*select(-1.,1.,face.y>=0.)/max(.000001,length(face));
  var n:vec3f;var body:vec3f;var foam=0.;var roughness:f32;
  var opacity=1.;var dampness=v.surf.w;var sandLight=0.;var crestLight=0.;var foamLight=1.;
  if(lake){
    // Short waves affect the reflection only. The basin sits at its surveyed
    // stage and has no swell, current, breakers or swash.
    let depth=max(0.,v.water.x);
    let breeze=clamp((wind-.28)/.90,0.,1.);
    let ripples=wave(windBasis*p.xz/16.+vec2f(-.019*t,.004*t),footprint/16.);
    let crossRipples=wave(rippleBasis*p.xz/8.+vec2f(-.027*t,-.008*t),footprint/8.);
    let slope=(transpose(windBasis)*ripples.rg*.058+transpose(rippleBasis)*crossRipples.rg*.027)*breeze;
    n=normalize(vec3f(-slope.x,1.,-slope.y));
    body=mix(vec3f(.115,.154,.092),vec3f(.021,.073,.053),smoothstep(.15,3.1,depth));
    opacity=.24+.76*smoothstep(.02,.85,depth);
    roughness=.085+.042*breeze+.075*smoothstep(.3,4.,footprint);
  }else if(marine){
    let depth=v.water.x;
    let sea=seaState(p.xz,t,footprint);
    let shallow=1.-smoothstep(.3,14.,depth);
    var slope=sea.gradient;
    if(footprint<3.5){
      let ripple=wave(rippleBasis*p.xz/16.7+vec2f(-.042*t,.013*t)+sea.gradient*.65,footprint/16.7);
      let resolved=1.-smoothstep(.6,3.5,footprint);
      slope+=transpose(rippleBasis)*ripple.rg*(.28+.22*sea.envelope)*resolved;
    }
    n=normalize(vec3f(-wind*slope.x,1.,-wind*slope.y));
    let surf=v.surf.z;
    let currentDepth=max(0.,depth+p.y-u.controls.x);
    if(surf>.001){
      let shore=v.direction.xz;
      let d=v.station.x;let gap=v.surf.y;let wash=smoothstep(-8.,-.8,d);
      let tangent=vec2f(-shore.y,shore.x);
      // Carry bubble islands with the uprush, then stretch them downslope.
      // All offsets along the curved shoreline stay bounded over a long session.
      let tip=d+gap;
      let drift=shore*mix(2.1*v.breaker.y-1.5*v.collision.w,.84*v.foldLight.w,v.foldLight.z)+
        tangent*(.65*sin(.43*t+.09*d));
      let advected=p.xz-drift;
      let eddy=wave(rippleBasis*advected/21.+vec2f(.012,-.005)*t,footprint/21.);
      let fleck=wave((advected+.83*eddy.rg)/6.3,footprint/6.3);
      let drawdown=smoothstep(.0,.65,-v.breaker.w);
      // The foam and the water share the same flow. Retain the long rafts
      // through drawdown, then erode holes inside them as the bubbles drain.
      let stretched=advected-shore*(.35*wash*drawdown*(d-.65*tip))+.58*eddy.rg+.20*fleck.rg;
      let foamUv=rippleBasis*stretched/4.2;
      let foamDx=rippleBasis*screenDx/4.2;let foamDy=rippleBasis*screenDy/4.2;
      let raft=textureSampleGrad(foamCells,repeatWave,foamUv,foamDx,foamDy).r;
      let bubbles=textureSampleGrad(foamCells,repeatWave,windBasis*stretched/1.62+.19*eddy.rg,
        windBasis*screenDx/1.62,windBasis*screenDy/1.62).g;
      let patches=smoothstep(-.25,.35,eddy.b+.65*fleck.b);
      let porous=raft*(.43+.57*bubbles)*(.24+.76*patches);
      // Blend the analytic cross-shore slope with the surveyed beach slope.
      // Flat triangle normals alone split a glossy wave face into bright facets.
      let slopeAlong=mix(v.breaker.z,max(0.,v.direction.y-.07),wash);
      let slopeAcross=dot(geometric.xz,tangent)*.22;
      let resolved=normalize(vec3f(-shore.x*slopeAlong+tangent.x*slopeAcross,1.,
        -shore.y*slopeAlong+tangent.y*slopeAcross)+vec3f(n.x,0.,n.z)*mix(.69,.28,wash));
      n=normalize(mix(n,resolved,surf));
      // Use the actual folded surface for light on the back and underside.
      let curled=clamp(v.collision.y,0.,1.);
      // The lip can hang over sand that the swash has not reached yet. Only
      // the film on the bed may inherit that sand's damp colour or opacity.
      let raised=smoothstep(.08,.38,currentDepth)*smoothstep(.015,.30,max(curled,v.surf.x));
      let visibleFace=select(-geometric,geometric,dot(geometric,look)>=0.);
      n=normalize(mix(n,visibleFace,.89*curled));
      let zone=smoothstep(-58.,-27.,d)*(1.-smoothstep(-5.,1.,d))*
        (1.-smoothstep(1.55,5.4,depth/max(.32,wind)));
      let age=atan2(v.breaker.y,v.breaker.x);
      let peeling=smoothstep(-.29,.30,eddy.b+.19*sin(.031*p.x+.069*p.z+.49*t)+.15);
      let lip=smoothstep(.40,.97,v.surf.x)*zone*peeling;
      let wake=smoothstep(-.32,.58,age)*(1.-smoothstep(.90,3.02,age))*zone*(1.-v.foldLight.z);
      let edge=1.-smoothstep(.07,1.05,abs(gap-.55+.80*eddy.b+.36*fleck.b));
      let fresh=clamp(.40*lip+curled*(.34+.67*peeling)+v.collision.z*(.63+.52*patches),0.,1.);
      let residual=clamp(1.5*v.foamTrail+.66*wake+.20*v.collision.x,0.,1.);
      let fringe=wash*edge*(.89-.64*drawdown);
      // Fresh impact froth fills the gaps between rafts. Once the front
      // passes, open water shows between loosely connected bubble patches.
      let freshCover=fresh*(.15+.38*raft+.34*bubbles+.25*patches);
      let oldCover=porous*min(1.,residual+fringe)+fringe*.16*bubbles*patches;
      foam=surf*(1.-(1.-min(.98,freshCover))*(1.-min(.96,oldCover)));
      // A small self-shadow on the lee edge gives clusters relief in a low
      // beach view. Filter the offset with the same mip as the raft itself.
      let litNeighbour=textureSampleGrad(foamCells,repeatWave,foamUv+.014*(rippleBasis*sun.xz),foamDx,foamDy).r;
      foamLight=clamp(.72+.18*max(dot(n,sun),0.)+.13*bubbles+.16*(raft-litNeighbour),.57,1.07);
      // Sand ripples lie across the swash; the bright caustic bands drift
      // across that fixed bed. Filter both before they shrink to a pixel.
      let bed=wave(rippleBasis*p.xz/7.5,footprint/7.5);
      let ripplePhase=17.*d+4.4*bed.b+.65*sin(.65*p.z+.23*p.x);
      let bedRipple=sin(ripplePhase)*(1.-smoothstep(.035,.19,footprint));
      let caustic=pow(max(0.,sin(.58*ripplePhase+6.*eddy.b+.72*t)),8.);
      sandLight=surf*exp(-1.7*currentDepth)*smoothstep(.08,.39,currentDepth)*
        (.18*bedRipple+.32*caustic*(1.-smoothstep(.06,.28,footprint)));
      crestLight=surf*zone*v.surf.x*(1.-.7*foam)*(.12+.18*max(0.,dot(-shore,sun.xz)));
      dampness*=clamp(.96+.18*eddy.b,0.,1.)*(1.-smoothstep(.07,.23,currentDepth));
      let sheetDepth=mix(currentDepth,min(currentDepth,max(0.,gap)*(.034+.24*min(.4,v.direction.y))),wash*(1.-raised));
      let transmission=exp(-sheetDepth*1.12);
      foam*=mix(1.,smoothstep(-.18,.30,gap),wash*(1.-raised));
      opacity=mix(1.,max(max(dampness*.44,.91*raised),smoothstep(.012,.12,sheetDepth)*(1.-.81*transmission)),surf);
    }
    let shoalColor=mix(vec3f(.17,.22,.165),vec3f(.028,.145,.132),smoothstep(.14,2.8,currentDepth));
    body=mix(vec3f(.009,.071,.113),shoalColor,shallow)*(1.+sandLight)+vec3f(.041,.21,.15)*crestLight;
    roughness=.12+.08*wind+.11*smoothstep(.2,4.,footprint);
  }
  if(!lake && (!marine || influence>.00001)){
    let transverse=flowSpace.y;
    let grade=select(clamp(-v.direction.y,0.,.7),0.,marine);
    let flow=select(v.direction.xz,tangent/max(.000001,length(tangent)),marine);
    let width=select(v.water.x,u.controls.w,marine);
    let offshore=select(0.,smoothstep(0.,125.,flowSpace.x-u.controls.z),marine);
    let lateral=abs(transverse)/max(.12,width);
    let weight=select(1.,influence,marine)*(1.-.82*offshore*smoothstep(.25,2.1,lateral));
    let left=vec2f(-flow.y,flow.x);
    // Integrating travel time along the course avoids t * localSpeed, which
    // stretches wave fronts across an entire reach as the clock advances.
    let current=wave((flowSpace-vec2f(t,0.))/13.6,flowFoot/13.6);
    let eddy=wave(rippleBasis*(flowSpace-vec2f(.71*t,0.))/6.9+.11*current.rg,flowFoot/6.9);
    let riffle=smoothstep(.02,.16,grade);
    let waveSlope=current.rg*(.095+.17*riffle)+transpose(rippleBasis)*eddy.rg*.085;
    let grad=flow*(grade-waveSlope.x)-left*waveSlope.y;
    n=normalize(mix(n,vec3f(grad.x,1.,grad.y),weight));
    // The banks end at the mouth. In deep water a widening plume must
    // blend into the bay without carrying two bright shoals out to sea.
    let bank=smoothstep(.38,1.,lateral)*(1.-offshore*smoothstep(.5,3.,v.water.x));
    let pool=smoothstep(1.1,12.,width)*(1.-bank);
    var riverBody=mix(vec3f(.083,.171,.139),vec3f(.016,.083,.092),pool);
    if(bank>.02 && footprint<1.4){
      let gravel=wave(p.xz/2.84,footprint/2.84).b;
      riverBody+=vec3f(.035,.029,.019)*gravel*bank*(1.-smoothstep(.5,1.4,footprint));
    }
    // Whitewater gathers behind obstacles or in isolated turbulent pockets.
    // Fair-weather stretches retain a dark, translucent-looking surface.
    let delta=(transverse-v.water.z)/max(.55,.09*width);
    let wake=select(v.water.w*exp(-.6*delta*delta),0.,marine);
    let turbulence=riffle*smoothstep(.49,.77,current.a)*smoothstep(.10,.46,current.b);
    let bubbles=smoothstep(.28,.68,eddy.a);
    let parcelScale=vec2f(.11,.24);
    let flecks=textureSampleGrad(foamCells,repeatWave,(flowSpace-vec2f(t,0.))*parcelScale+.09*current.rg,
      flowDx*parcelScale,flowDy*parcelScale).r;
    let streak=.20*flecks*smoothstep(.16,.52,current.b)*(1.-smoothstep(.6,3.5,flowFoot));
    foam=mix(foam,(.53*wake+.23*turbulence)*(.21+.79*bubbles)+streak,weight);
    body=mix(body,riverBody,weight);
    roughness=mix(roughness,.15+.10*riffle+.12*smoothstep(.3,3.,flowFoot),weight);
  }
  let refl=reflect(-look,n);
  let envUv=vec2f(atan2(refl.z,refl.x)*.159155+.5,acos(clamp(refl.y,-1.,1.))*.31831);
  var radiance=textureSampleLevel(sky,skySampler,envUv,2.+roughness*5.).rgb;
  radiance*=.12+.88*day;
  let horizon=1.-smoothstep(0.,.19,abs(refl.y));
  radiance=mix(radiance,coastalAir(u.air.rgb,refl,sun,u.air.w),.97*horizon);
  if(marine && u.coastLight.w>.5){
    // The wave-normal offset must vanish at the hull: a reflected point at
    // the waterline coincides with the point on the hull even at grazing angles.
    var contact=0.;
    if(u.ferrySurface.y>.5){
      let offset=p.xz-u.ferryPose.xy;
      let along=dot(offset,u.ferryPose.zw);
      let across=abs(dot(offset,vec2f(-u.ferryPose.w,u.ferryPose.z)));
      let beam=mix(3.35,.1,smoothstep(3.,13.2,along));
      let gap=length(max(vec2f(max(-12.6-along,along-13.2),across-beam),vec2f(0.)));
      contact=1.-smoothstep(.3,3.5,gap);
    }
    let flat=u.viewProjection*vec4f(p.x,mix(u.controls.x,u.ferrySurface.x,contact),p.z,1.);
    let uv=flat.xy/max(flat.w,.001)*vec2f(.5,-.5)+.5;
    let ripple=wave(rippleBasis*p.xz/9.3+vec2f(.017*t,0.),footprint/9.3).rg;
    let warp=(u.viewProjection*vec4f(n.x+.12*ripple.x,0.,n.z+.12*ripple.y,0.)).xy*vec2f(.036,-.043);
    let sampleUV=uv+(1.-contact)*clamp(warp,vec2f(-.026),vec2f(.026));
    let edge=min(sampleUV,1.-sampleUV);
    let weight=smoothstep(0.,.025,min(edge.x,edge.y))*(1.-smoothstep(2100.,2600.,distance(p.xz,vec2f(6250.,-1270.))));
    let blur=(1.-contact)*vec2f(.003,.006)*(.5+roughness*4.);
    let proxy=.5*textureSampleLevel(coastImage,skySampler,sampleUV,0.)+
        .25*textureSampleLevel(coastImage,skySampler,sampleUV+blur,0.)+
        .25*textureSampleLevel(coastImage,skySampler,sampleUV-blur,0.);
    radiance=radiance*(1.-weight*proxy.a)+proxy.rgb*weight;
  }
  let fresnel=.025+.85*pow(1.-clamp(dot(n,look),0.,1.),5.);
  let glint=pow(max(dot(normalize(sun+look),n),0.),mix(145.,46.,roughness));
  let solar=u.coastLight.rgb;
  var color=mix(body*(.21+.79*day),radiance,fresnel)+solar*glint*(u.air.w/2.07);
  let underside=(1.-smoothstep(-.14,.58,v.foldLight.x))*smoothstep(0.,.35,v.collision.y);
  let shelter=clamp(max(underside,.61*v.foldLight.y)*v.surf.z,0.,1.);
  color=mix(color,body*(.12+.63*day),shelter*.82);
  foam*=1.-.71*shelter;
  if(dampness>.001){
    let damp=vec3f(.029,.023,.017)*(.19+.81*day)+radiance*(.03+.24*fresnel);
    color=mix(color,damp,smoothstep(.015,.40,dampness));
  }
  // Foam scatters light even where the underlying sheet transmits the sand.
  let coverage=foam*(1.-smoothstep(.02,.29,dampness));
  let alpha=coverage+(1.-coverage)*opacity;
  let foamColor=mix(vec3f(.48,.59,.57),vec3f(.93,.96,.91),min(1.,.28+.84*foam))*(.13+.87*day)*foamLight;
  // At the far grazing edge, the whole sea surface shares the view-ray
  // airlight of the sky. Nearby waves and reflected silhouettes retain contrast.
  if(marine){
    let path=distance(u.eyeTime.xyz,p);
    let farSea=smoothstep(900.,4100.,path)*(1.-smoothstep(.018,.17,abs(look.y)));
    color=mix(color,coastalAir(u.air.rgb,-look,sun,u.air.w),farSea);
  }
  return vec4f(mix(color,foamColor,coverage/max(.001,alpha)),alpha);
}

@fragment fn fs_main(v:Varying)->@location(0) vec4f{
  let color=wetColor(v);
  if(v.water.y>.5 && v.world.y<u.controls.x-.0001){discard;}
  if(color.a<.012){discard;}
  return color;
}
struct MotionTargets {@location(0) color:vec4f,@location(1) velocity:vec2f}
@fragment fn fs_velocity(v:Varying)->MotionTargets{
  let color=wetColor(v);
  if(v.water.y>.5 && v.world.y<u.controls.x-.0001){discard;}
  if(color.a<.012){discard;}
  var o:MotionTargets;o.color=color;o.velocity=vec2f(0.);return o;
}

