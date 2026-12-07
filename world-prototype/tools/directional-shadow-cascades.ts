/**
 * Vite-boundary shadow & BC7 PBR fixes for ForgeNG 3.5.0 without modifying vendor bundles:
 * 1. `directionalCasterReach`: extend cascade near clip plane upstream along the sun ray
 *    (`ae = Math.max(.01, re - Math.max(w, e.upstreamPadding || 0))`) so tall downtown towers
 *    and upstream hills never get clipped out of Cascade 0.
 * 2. `directionalCascadeBlend`: restore `sunCascadeWeight` smooth cascade blending and
 *    `sampleStableSun` filtering in `ShadowShaderAbi.js` when `stableDirectionalShadowPath` is on.
 * 3. `fixBc7OpaqueAlphaCutoff`: BC7 Mode 6 shares a 1-bit p-bit across RGBA, rounding opaque
 *    alpha=255 to 254 (0.99608 < 0.999) on ~35-96% of blocks. Raising the implicit alpha-mask
 *    threshold from `< 0.999` to `< 0.95` prevents opaque KTX2 surfaces (asphalt, roofs, pavers)
 *    from falsely triggering `foliageLightFloor = 0.18` in shadow and at night.
 */

export function directionalCasterReach(source: string): string {
  const aeAnchor = "ae=Math.max(.01,re-w)";
  const padAnchor = "depthPadding:Math.max(.2,Math.min(12,.06*r))";
  if (source.split(aeAnchor).length !== 2) {
    throw new Error("ForgeNG buildCascadeMatrices near-plane anchor changed");
  }
  if (source.split(padAnchor).length !== 3) {
    throw new Error("ForgeNG buildCascadeMatrices depthPadding anchor changed");
  }
  return source
    .replace(aeAnchor, "ae=Math.max(.01,re-Math.max(w,e.upstreamPadding||0))")
    .replaceAll(padAnchor, `${padAnchor},upstreamPadding:s?.directionalCasterReach??0`);
}

const stableCascadeReceiver = `
fn sunCascadeWeight(m:mat4x4<f32>,ndc:vec3<f32>,metres:f32)->f32{
  let scale=vec3<f32>(length(vec3<f32>(m[0].x,m[1].x,m[2].x)),length(vec3<f32>(m[0].y,m[1].y,m[2].y)),length(vec3<f32>(m[0].z,m[1].z,m[2].z)));
  let margin=vec3<f32>(1.0-abs(ndc.x),1.0-abs(ndc.y),min(ndc.z,1.0-ndc.z))/max(scale,vec3<f32>(1e-7));
  return smoothstep(0.0,max(0.01,metres),min(margin.x,min(margin.y,margin.z)));
}
fn calculateShadowWithDerivatives(lightIndex:i32,light:LightUniforms,worldPos:vec3<f32>,normal:vec3<f32>,receiveShadows:f32,receiverBiasMul:f32,dWorldDx:vec3<f32>,dWorldDy:vec3<f32>,)->f32{
  if(receiveShadows<=0.0||uShadowSettings.enabled<0.5){return 1.0;}
  if(lightIndex<0||lightIndex>=MAX_SHADOW_LIGHTS){return 1.0;}
  let metadata=uShadowMetadata.lights[lightIndex];
  let shadowKind=i32(round(metadata.header.y));
  let baseLayer=i32(round(metadata.header.z));
  let storedLayerCount=i32(round(metadata.header.w));
  let baseMatrix=i32(round(metadata.params.x));
  if(storedLayerCount<=0||baseLayer<0||baseLayer>=24||baseMatrix<0||baseMatrix>=24){return 1.0;}
  let fromLight=worldPos-light.position.xyz;
  let receiverDistance=length(fromLight);
  if(shadowKind==1||shadowKind==2){
    let nearPlane=max(metadata.params.z,0.0001);
    let farPlane=max(nearPlane+0.0001,min(metadata.params.w,max(light.params.y,nearPlane+0.0001)));
    if(receiverDistance<=nearPlane||receiverDistance>=farPlane){return 1.0;}
  }
  var accumulated=0.0;
  var remaining=1.0;
  let stableSun=shadowKind==0&&(i32(uShadowSettings.shadowPolicyFlags)&2)!=0;
  var firstLocalLayer=0;
  var layersToCheck=storedLayerCount;
  if(shadowKind==1&&storedLayerCount>=6){firstLocalLayer=pointShadowFaceIndex(fromLight);layersToCheck=1;}
  let shadowStrength=clamp(uShadowSettings.strength,0.0,1.0);
  let rb=max(receiverBiasMul,0.0);
  for(var localOffset:i32=0;localOffset<24;localOffset=localOffset+1){
    if(localOffset>=layersToCheck){break;}
    let localLayer=firstLocalLayer+localOffset;
    let layer=baseLayer+localLayer;
    let matrixIndex=baseMatrix+localLayer;
    if(layer<0||layer>=24||matrixIndex<0||matrixIndex>=24){continue;}
    let matrix=uShadowMatrices.matrices[matrixIndex];
    var L=-normalize(light.direction.xyz);
    if(shadowKind==1||shadowKind==2){L=normalize(light.position.xyz-worldPos);}
    var Nn=normalize(normal);
    if(length(normal)<1e-5){Nn=vec3<f32>(0.0,1.0,0.0);}
    let nDotLRaw=dot(Nn,L);
    let sunFacing=max(nDotLRaw,0.0);
    let ndlAbs=clamp(abs(nDotLRaw),0.0,1.0);
    let angWeight=sqrt(max(0.0,1.0-ndlAbs*ndlAbs));
    let nb=getShadowNormalBiasBase(light)*rb;
    let isDirectional=shadowKind==0;
    let litGate=smoothstep(0.12,0.30,max(nDotLRaw,0.0));
    let towardMag=nb*(0.18+0.48*angWeight)*litGate;
    let biasedOther=worldPos+L*towardMag+Nn*(nb*0.045*litGate);
    let ndlCast=clamp(dot(Nn,L),-1.0,1.0);
    let sinNlCast=sqrt(max(0.0,1.0-ndlCast*ndlCast));
    let directionalPos=worldPos+L*(nb*sinNlCast*SHADOW_DIRECTIONAL_CASTER_VERT_MATCH);
    let biasedPos=select(biasedOther,directionalPos,isDirectional);
    let shadowClipPos=matrix*vec4<f32>(biasedPos,1.0);
    if(shadowClipPos.w<=1e-5){continue;}
    let shadowNDC=shadowClipPos.xyz/shadowClipPos.w;
    let uv=vec2<f32>(shadowNDC.x*0.5+0.5,0.5-shadowNDC.y*0.5);
    if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0||shadowNDC.z<0.0||shadowNDC.z>1.0){continue;}
    let baseBias=max(uShadowSettings.bias,0.00001);
    let slopeBias=max(uShadowSettings.slopeScaleBias,0.0)*angWeight*0.12;
    var depthBias=(baseBias+slopeBias)*rb;
    if(isDirectional){
      let topFacing=smoothstep(0.92,0.995,Nn.y)*smoothstep(0.85,0.99,sunFacing);
      depthBias+=baseBias*0.15*topFacing*rb;
    }
    let invRes=1.0/max(uShadowSettings.resolution,1.0);
    let receiverPlane=invRes*(0.003+0.010*angWeight)*rb;
    depthBias+=receiverPlane;
    let currentDepth=clamp(shadowNDC.z-depthBias,0.0,1.0);
    let dClipDx=matrix*vec4<f32>(dWorldDx,0.0);
    let dClipDy=matrix*vec4<f32>(dWorldDy,0.0);
    let invW=1.0/shadowClipPos.w;
    let invW2=invW*invW;
    let dNdcDx=dClipDx.xyz*invW-shadowClipPos.xyz*(dClipDx.w*invW2);
    let dNdcDy=dClipDy.xyz*invW-shadowClipPos.xyz*(dClipDy.w*invW2);
    let duvdx=vec2<f32>(dNdcDx.x*0.5,-dNdcDx.y*0.5);
    let duvdy=vec2<f32>(dNdcDy.x*0.5,-dNdcDy.y*0.5);
    let dzdx=dNdcDx.z;
    let dzdy=dNdcDy.z;
    let jDet=duvdx.x*duvdy.y-duvdx.y*duvdy.x;
    var receiverPlaneBias=vec2<f32>(0.0,0.0);
    if(abs(jDet)>max(length(duvdx)*length(duvdy)*1e-4,1e-20)){
      let invDet=1.0/jDet;
      let dzdu=(dzdx*duvdy.y-dzdy*duvdx.y)*invDet;
      let dzdv=(dzdy*duvdx.x-dzdx*duvdy.x)*invDet;
      let lim=64.0;
      receiverPlaneBias=clamp(vec2<f32>(dzdu,dzdv),vec2<f32>(-lim,-lim),vec2<f32>(lim,lim));
    }
    let hwTexelUv=1.0/max(uShadowSettings.resolution,1.0);
    let hwPcfPrebiasRaw=(abs(receiverPlaneBias.x)+abs(receiverPlaneBias.y))*(0.5*hwTexelUv);
    let hwPcfPrebias=select(hwPcfPrebiasRaw,min(hwPcfPrebiasRaw,baseBias*6.0),isDirectional);
    let fm=uShadowSettings.filterMode;
    var rawShadow=0.0;
    if(fm<0.5){
      rawShadow=textureSampleCompareLevel(shadowMap,shadowSampler,uv,layer,currentDepth-hwPcfPrebias);
    }else{
      let res=max(uShadowSettings.resolution,1.0);
      let q=clamp(i32(round(uShadowSettings.quality)),0,4);
      var kernelRadius=2.4;
      if(q>=2){kernelRadius=3.4;}
      if(q>=3){kernelRadius=4.6;}
      if(q>=4){kernelRadius=6.0;}
      let filterSoftness=max(uShadowSettings.softness,0.35);
      if(fm>1.5){
        let sourceScale=clamp(uShadowSettings.pcssSourceRadius/0.03,0.35,2.5);
        let angularScale=clamp(uShadowSettings.pcssLightAngularDiameter/0.53,0.35,2.5);
        let maxPcssRadius=kernelRadius*sourceScale*sqrt(angularScale);
        let searchRadiusUv=(max(2.0,maxPcssRadius*0.72)/res)*filterSoftness;
        let blockers=findShadowBlockers(uv,layer,currentDepth,searchRadiusUv,max(baseBias*0.5,0.00001),);
        if(blockers.y>0.5){
          let separation=max(currentDepth-blockers.x,0.0);
          let contactStart=max(baseBias*4.0,0.00005);
          let contactEnd=max(contactStart+0.0001,0.018*angularScale);
          let penumbra=smoothstep(contactStart,contactEnd,separation);
          kernelRadius=mix(0.65,maxPcssRadius,penumbra);
        }else{
          kernelRadius=maxPcssRadius;
        }
      }
      let radiusUv=(kernelRadius/res)*filterSoftness;
      if(stableSun&&fm<1.5){
        rawShadow=sampleStableSun(uv,layer,currentDepth-hwPcfPrebias,min(radiusUv,1.30/res),receiverPlaneBias);
      }else{
        rawShadow=sampleShadowPcfVogel(uv,layer,currentDepth,radiusUv,receiverPlaneBias,hwPcfPrebias);
      }
    }
    if(isDirectional){
      let topFacingLit=smoothstep(0.72,0.98,Nn.y)*smoothstep(0.45,0.95,sunFacing);
      let mostlyLit=smoothstep(0.70,0.98,rawShadow);
      rawShadow=mix(rawShadow,1.0,0.96*topFacingLit*mostlyLit);
      let terminatorFade=smoothstep(0.02,0.20,nDotLRaw);
      rawShadow=mix(1.0,rawShadow,terminatorFade);
    }
    let visibility=mix(1.0,rawShadow,shadowStrength*receiveShadows);
    if(!stableSun||storedLayerCount<2||uShadowSettings.cascadeBlendDistance<=0.0){
      return visibility;
    }
    let weight=sunCascadeWeight(matrix,shadowNDC,uShadowSettings.cascadeBlendDistance);
    accumulated+=remaining*weight*visibility;
    remaining*=1.0-weight;
    if(remaining<0.001){return accumulated+remaining;}
  }
  return accumulated+remaining;
}`.replace(/\s+/g, " ").trim();

export function directionalCascadeBlend(source: string): string {
  const startMarker = "fn calculateShadowWithDerivatives(";
  const endMarker = "fn calculateShadowV2(";
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  if (start < 0 || end < 0) return source;
  return source.slice(0, start) + stableCascadeReceiver + source.slice(end);
}

export function fixBc7OpaqueAlphaCutoff(source: string): string {
  const anchor = "albedoTexColor.a<0.999";
  if (!source.includes(anchor)) {
    throw new Error("ForgeNG textureMaskCutoff alpha threshold anchor changed");
  }
  return source.replaceAll(anchor, "albedoTexColor.a<0.95");
}

/**
 * Physically grounded Hemisphere Sky/Ground & Urban Bounce GI for both day and night:
 * - Daytime: cool sky fill on upward shaded faces + warm sunlit ground/stone bounce on
 *   undersides, eaves, tree canopies, and shaded vertical facades.
 * - Nighttime: cool moonlight above + warm amber street/window/storefront up-bounce on
 *   lower facades and tree canopies so downtown trees & palms catch city light naturally.
 */
export function hemisphereBounceGi(source: string): string {
  const anchor = "diffuseAmbient*=hemi*mix(1.0,1.0,undersideLift);";
  if (!source.includes(anchor)) {
    throw new Error("ForgeNG diffuseAmbient hemisphere GI anchor changed");
  }
  const gi = `
    let giDay=smoothstep(0.08,0.42,iblIntensity);
    let giNight=1.0-smoothstep(0.06,0.30,iblIntensity);
    let giUp=smoothstep(-0.15,0.85,ambientNormal.y);
    let giDown=smoothstep(0.25,-0.75,ambientNormal.y);
    let giSide=1.0-abs(ambientNormal.y);
    let giDayBounce=mix(vec3<f32>(1.14,1.06,0.94),vec3<f32>(0.88,0.96,1.12),giUp)
      +vec3<f32>(0.34,0.25,0.14)*giDown+vec3<f32>(0.10,0.07,0.03)*giSide;
    let giNightBounce=mix(vec3<f32>(1.38,0.95,0.56),vec3<f32>(0.70,0.84,1.22),giUp)
      +vec3<f32>(0.52,0.34,0.16)*(giDown+0.45*giSide);
    let giColor=mix(mix(vec3<f32>(1.08,1.00,0.92),giDayBounce,giDay),giNightBounce,giNight);
    diffuseAmbient*=hemi*giColor;
    if(giNight>0.01){
      let giStreetBand=(1.0-smoothstep(135.0,210.0,in.worldPos.y))*smoothstep(-1.5,1.0,in.worldPos.y);
      let giUpCatch=0.52+0.48*(giDown+0.60*giSide);
      if(alphaMaskedOpaque){
        diffuseAmbient+=kD*baseColor*vec3<f32>(0.165,0.135,0.082)*giUpCatch*giStreetBand*giNight*ao;
      }else{
        diffuseAmbient+=kD*baseColor*vec3<f32>(0.055,0.043,0.026)*giUpCatch*giStreetBand*giNight*ao;
      }
    }
  `.replace(/\s+/g, " ").trim();
  return source.replaceAll(anchor, gi);
}
