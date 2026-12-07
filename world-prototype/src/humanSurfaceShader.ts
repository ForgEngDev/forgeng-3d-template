import {humanFinish} from './humanSurface.ts';

const same = (name:keyof typeof humanFinish) =>
  `abs(material.params.y-${humanFinish[name].toFixed(5)})<0.000002`;

const surface = `
  let humanSkinFaceMapped=${same('skinMapped')};
  let humanSkinMapped=humanSkinFaceMapped||${same('skinBodyMapped')};
  let humanSkinFace=${same('skin')}||humanSkinFaceMapped;
  let humanSkin=humanSkinFace||${same('skinPlain')};
  let humanHair=${same('hair')};
  let humanCotton=${same('cotton')};
  let humanDenim=${same('denim')};
  let humanCottonMapped=${same('cottonMapped')};
  let humanDenimMapped=${same('denimMapped')};
  let humanFabricMapped=humanCottonMapped||humanDenimMapped;
  let humanMapped=humanSkinMapped||humanFabricMapped;
  let humanFabric=humanCotton||humanDenim||humanFabricMapped||${same('fabricPlain')};
  let humanEyes=${same('eyes')};
  let humanTexturedHair=${same('hairTextured')};
  let humanGroom=humanHair||humanTexturedHair;
  let humanNearAccessories=${same('accessoriesNear')};
  let humanSurface=humanSkin||humanGroom||humanFabric||humanEyes||humanNearAccessories||${same('accessories')};
  let humanStableSun=humanMapped||humanTexturedHair||humanNearAccessories;
  let humanUvFootprint=fwidth(in.uv);
  let humanUv=in.uv;
  let humanMapScale=select(select(1.65,2.1,humanDenimMapped),.31,humanSkinMapped);
  let humanMapUv=humanUv*humanMapScale;
  let humanMapDx=dpdx(humanMapUv);
  let humanMapDy=dpdy(humanMapUv);
  var humanFinishSample=vec3f(.5,.5,.75);
  var humanOil=0.0;
  if(humanMapped){
    let dye=textureSampleGrad(albedoTexture,materialSampler,humanMapUv,humanMapDx,humanMapDy).rgb;
    humanFinishSample=textureSampleGrad(normalTexture,materialSampler,humanMapUv,humanMapDx,humanMapDy).rgb;
    baseColor=baseColor*dye/max(albedoTexColor.rgb,vec3f(.16))/.62;
  }
  if(humanSkinFace){
    let x=abs(humanUv.x);
    let y=humanUv.y;
    let cheeks=1.0-smoothstep(.15,1.0,length((vec2f(x,y)-vec2f(1.40,-.64))*vec2f(1.9,1.6)));
    let socket=1.0-smoothstep(.10,.99,length((vec2f(x,y)-vec2f(1.00,.065))*vec2f(1.65,3.8)));
    let browY=.39+.115*cos((x-.98)*2.8);
    let brow=(1.0-smoothstep(.32,.68,abs(x-1.02)))*(1.0-smoothstep(.019,.12,abs(y-browY)));
    let lips=(1.0-smoothstep(.44,.94,x))*(1.0-smoothstep(.05,.24,abs(y+1.73+.06*x)));
    let underLip=(1.0-smoothstep(.25,.76,x))*(1.0-smoothstep(.05,.25,abs(y+1.98)));
    let nose=1.0-smoothstep(.04,.67,length((vec2f(x,y)-vec2f(0.0,-.78))*vec2f(1.5,1.1)));
    let stubble=smoothstep(.48,1.43,x)*smoothstep(-2.78,-2.16,y)*(1.0-smoothstep(-1.28,-.85,y));
    let pores=sin(233.0*humanUv.x+sin(437.0*y))*sin(281.0*y-113.0*humanUv.x);
    let poreFade=1.0-smoothstep(.009,.032,max(humanUvFootprint.x,humanUvFootprint.y));
    let faceTone=vec3f(1.0)+cheeks*vec3f(.09,-.022,-.033)+nose*vec3f(.035,-.028,-.036)
      -socket*vec3f(.09,.145,.16)-brow*vec3f(.49,.54,.56)-vec3f(underLip*.11)
      -stubble*vec3f(.07,.063,.050)+lips*vec3f(-.002,-.19,-.138);
    if(humanSkinMapped){
      let chin=1.0-smoothstep(.15,1.0,length((vec2f(x,y)-vec2f(.32,-2.14))*vec2f(1.15,1.6)));
      let forehead=1.0-smoothstep(.2,1.45,length((vec2f(x,y)-vec2f(.0,1.34))*vec2f(.8,1.3)));
      let underEye=1.0-smoothstep(.12,1.0,length((vec2f(x,y)-vec2f(.95,-.31))*vec2f(2.4,4.0)));
      let jaw=stubble+chin*.62;
      humanOil=max(nose*.45,max(forehead*.45,lips*.34));
      baseColor*=mix(vec3f(1.0),faceTone,.82)*(vec3f(1.0)+cheeks*vec3f(.04,-.018,-.021)
        +lips*vec3f(.018,-.047,-.022)-jaw*vec3f(.12,.10,.079)-underEye*vec3f(.050,.057,.032));
    }else{
      baseColor*=faceTone*(1.0+.025*pores*poreFade);
    }
  }
  if(humanHair){
    let bands=humanUv.x+.075*sin(humanUv.y*19.0)+.16*humanUv.y;
    let foot=humanUvFootprint.x+.9*humanUvFootprint.y;
    let strand=.095*sin(bands*1170.0+2.0*sin(humanUv.y*42.0))*(1.0-smoothstep(.002,.008,foot));
    let locks=.10*sin(bands*295.0+sin(bands*64.0))*(1.0-smoothstep(.006,.021,foot));
    baseColor*=1.04+strand+locks;
  }
  if(humanEyes){baseColor*=vec3f(.66,.62,.56);}
  if(humanCotton||humanDenim){
    let dye=vec3f(.85)/max(albedoTexColor.rgb,vec3f(.55));
    baseColor*=mix(vec3f(1.0),dye,.72);
  }
`.replace(/\s+/g,' ');

const weave = `
  if(humanMapped){
    let mapDet=humanMapDx.x*humanMapDy.y-humanMapDx.y*humanMapDy.x;
    if(abs(mapDet)>0.00000001){
      let tangent0=(humanWorldDx*humanMapDy.y-humanWorldDy*humanMapDx.y)*sign(mapDet);
      let bitangent0=(humanWorldDy*humanMapDx.x-humanWorldDx*humanMapDy.x)*sign(mapDet);
      let tangent=normalize(tangent0-N*dot(N,tangent0));
      let bitangent=normalize(bitangent0-N*dot(N,bitangent0));
      let detailNormal=(humanFinishSample.xy*2.0-1.0)*select(.33,.31,humanSkinMapped);
      N=normalize(N+tangent*detailNormal.x+bitangent*detailNormal.y);
    }
  }
  if(humanCotton||humanDenim){
    let yarn=select(humanUv*510.0,vec2f(humanUv.x+.60*humanUv.y,humanUv.y)*520.0,humanDenim);
    let yarnScale=1.0-smoothstep(.002,.006,max(humanUvFootprint.x,humanUvFootprint.y));
    let warp=cos(yarn.x+sin(yarn.y)*.45);
    let weft=cos(yarn.y+sin(yarn.x)*.45);
    let tangent=cross(vec3f(0.0,1.0,0.0),N);
    N=normalize(N+.023*yarnScale*(tangent*warp+cross(N,tangent)*weft));
  }
`.replace(/\s+/g,' ');

// The street bounce follows the sun's azimuth and scales down with the
// city's ambient light at night.
const ambient = `
  if(humanMapped){
    let solar=getLightAt(0).direction.xyz;
    let bounce=normalize(vec3f(solar.x+solar.z*.8,.48,solar.z-solar.x*.8));
    let openSky=clamp(N_lit.y*.5+.5,0.0,1.0);
    let reflectedSide=max(dot(N_lit,bounce),0.0);
    let directional=.44+.28*openSky+.86*reflectedSide;
    diffuseAmbient*=directional;
    diffuseAmbient+=baseColor*ambientColor*vec3f(1.06,1.0,.92)*(.06+.26*reflectedSide);
    reflection*=select(.42,.76,humanSkinMapped);
    clearcoatReflection=vec3f(0.0);
  }else if(humanSurface){
    let skylight=.28+.38*smoothstep(-.30,.90,N_lit.y);
    let pavement=.16*(1.0-smoothstep(-.62,.50,N_lit.y));
    let skinDepth=select(1.0,1.0+.45*(1.0-smoothstep(.05,.23,dot(baseColor,vec3f(.2126,.7152,.0722)))),humanSkin);
    let ambientLight=ambientColor*(skylight+pavement)*skinDepth;
    diffuseAmbient+=baseColor*ambientLight;
    reflection*=select(.70,.40,humanFabric||humanGroom);
    clearcoatReflection=vec3f(0.0);
  }
`.replace(/\s+/g,' ');

const scattering = `
  if(humanSkinMapped&&light.direction.w<.5){
    let ndl=dot(N_lit,L);
    let wrap=max(0.0,(ndl+.34)/1.34)-max(0.0,ndl);
    directLighting+=radiance*baseColor*vec3f(.18,.083,.045)*wrap;
  }
`.replace(/\s+/g,' ');

/** Patch the two instanced PBR passes in the pinned Studio and Obala runtimes. */
export function humanSurfaceShader(source:string):string {
  const start='var baseColor=albedoTexColor.rgb*material.albedo.rgb*inst.color.rgb';
  const end='var finalColor=directLighting+ambient+emissiveColor;';
  let count=0;
  const sections=source.split(start);
  for(let i=1;i<sections.length;i++){
    const index=sections[i]!.indexOf(end);
    if(index<0)continue;
    const cut=index+end.length;
    let shader=sections[i]!.slice(0,cut);
    const replace=(anchor:string,replacement:string)=>{
      if(shader.split(anchor).length!==2)throw new Error('ForgeNG human material shader anchor changed: '+anchor);
      shader=shader.replace(anchor,replacement);
    };
    const floor='baseColor=max(baseColor,vec3<f32>(0.018,0.011,0.007));';
    replace(floor,'let humanWorldDx=dpdx(in.worldPos);let humanWorldDy=dpdy(in.worldPos);'+surface+'if(!humanSurface){'+floor+'}');
    const rough='let finalRoughness=clamp(material.params.y*mrSample.g,0.03,1.0);';
    // Keep the stock roughness assignment readable by the terrain and tree
    // shader patches. Only the human material changes the resolved scalar.
    const lightingStart=shader.indexOf('let clearcoat=');
    if(lightingStart<0)throw new Error('ForgeNG PBR roughness consumers changed');
    shader=shader.slice(0,lightingStart)+shader.slice(lightingStart).replace(/\bfinalRoughness\b/g,'resolvedRoughness');
    replace(rough,rough+`let layeredRoughness=select(mix(.73,.98,humanFinishSample.b),clamp(humanFinishSample.b-.19*humanOil,.38,.84),humanSkinMapped);let resolvedRoughness=select(finalRoughness,layeredRoughness,humanMapped);`);
    replace('let concreteLike=',weave+'let concreteLike=select(1.0,0.0,humanSurface)*');
    replace('let dielectricF0=dielectricF0FromIOR(ior);',
      'let dielectricF0=select(dielectricF0FromIOR(ior),select(0.023,0.029,humanSkin),humanSurface&&!humanEyes);');
    replace('let transmissionEnv=',ambient+'let transmissionEnv=');
    // Sample the city-scale directional shadow twice outside the character.
    // Keep the fine geometry normals for the BRDF and use the same wide
    // visibility on the face, clothing and arms.
    const lightingScale='*2.0*pomSelfShadow';
    const stockCall='getLightRadianceWithDerivatives(i,light,in.worldPos,N_geom,recvShadows,L,lightDistance,applyShadow,inst.shadowReceiverBiasMul,lightingDx,lightingDy)';
    const declaration=['let','var'].map(kind=>kind+' radiance='+stockCall+lightingScale+';')
      .find(anchor=>shader.includes(anchor));
    if(declaration){
      replace(declaration,`var radiance:vec3f;
        if(humanStableSun&&light.direction.w<.5&&applyShadow){
          let actorScale=length(inst.worldMatrix[1].xyz);
          let feet=inst.worldMatrix[3].xyz;
          let center=feet+vec3f(0.0,1.30*actorScale,0.0)+L*(.53*actorScale);
          let crossLight=vec3f(L.z,0.0,-L.x);
          let offset=crossLight*(.32*actorScale/max(length(crossLight),.001));
          let up=vec3f(0.0,1.0,0.0);
          let edgeA=getLightRadianceWithDerivatives(i,light,center-offset,up,inst.receiveShadows,L,lightDistance,true,1.0,vec3f(0.0),vec3f(0.0));
          let edgeB=getLightRadianceWithDerivatives(i,light,center+offset,up,inst.receiveShadows,L,lightDistance,true,1.0,vec3f(0.0),vec3f(0.0));
          radiance=(edgeA+edgeB)*pomSelfShadow;
        }else{radiance=${stockCall}${lightingScale};}`.replace(/\s+/g,' '));
    }
    const direct='directLighting+=cookTorranceBRDF(N_lit,V,L,baseColor,finalMetallic,anisoRoughness,baseF0,transmission)*radiance;';
    if(shader.includes(direct))replace(direct,direct+scattering);
    sections[i]=shader+sections[i]!.slice(cut);
    count++;
  }
  if(count!==2)throw new Error('ForgeNG instanced human material passes changed');
  return sections.join(start);
}
